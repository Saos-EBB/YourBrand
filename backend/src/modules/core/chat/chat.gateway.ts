
import {
    WebSocketGateway,
    WebSocketServer,
    SubscribeMessage,
    OnGatewayConnection,
    MessageBody,
    ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { OnEvent } from '@nestjs/event-emitter';
import { AppEvents, type ShopAlertEvent } from '../../shared/events/app-events';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, IsNull, Not } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { Inject, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../../../common/redis/redis.constants';
import { userStatusCached } from '../../../common/guards/jwt-verify.helper';
import { Conversation } from './entities/conversation.entity';
import { Message, MessageType } from './entities/message.entity';
import { Profile } from '../profile/entities/profile.entity';
import { ProfanityService } from '../moderation/profanity.service';
import { ChatService } from './chat.service';
import { getCorsOrigins } from '../../../common/config/cors-origins.helper';
import { isModuleEnabled } from '../../../common/tenant/tenant-config.loader';
import { LastActiveService } from '../../../common/last-active/last-active.service';

// Pro Socket hoechstens so viele Nachrichten je Fenster; reicht fuer schnelles Tippen, nicht fuer Spam
const MSG_LIMIT = 20;
const MSG_WINDOW_MS = 10_000;
// typing/read_messages: eigenes, groesseres Fenster (jeder Tastendruck kann ein Event sein)
const EVT_LIMIT = 60;
const MESSAGE_TYPES = Object.values(MessageType) as string[];
// Offener Socket = User online: alle verbundenen User dieser Instanz einmal pro Minute als aktiv melden.
// Ersetzt den HTTP-Heartbeat des Frontends (GET /profile/me alle 2 min pro Tab); Online-Schwelle ist 3 min.
const PRESENCE_TOUCH_MS = 60_000;

@WebSocketGateway({
    // Groesste erlaubte Nachricht sind 10.000 Zeichen; Default waeren 1 MB pro Paket
    maxHttpBufferSize: 16 * 1024,
    cors: {
        origin: getCorsOrigins('http://localhost:3001'),
        credentials: true,
        allowedHeaders: ['Content-Type', 'Authorization'],
    },
})
export class ChatGateway implements OnGatewayConnection, OnModuleInit, OnModuleDestroy {
    @WebSocketServer()
    server!: Server;

    constructor(
        private readonly jwtService: JwtService,
        @InjectDataSource()
        private readonly dataSource: DataSource,
        @InjectRepository(Conversation)
        private readonly conversationRepo: Repository<Conversation>,
        @InjectRepository(Message)
        private readonly messageRepo: Repository<Message>,
        @InjectRepository(Profile)
        private readonly profileRepo: Repository<Profile>,
        private readonly profanityService: ProfanityService,
        private readonly chatService: ChatService,
        @Inject(REDIS_CLIENT)
        private readonly redis: Redis,
        private readonly lastActive: LastActiveService,
    ) {}

    private presenceTimer?: ReturnType<typeof setInterval>;

    onModuleInit(): void {
        this.presenceTimer = setInterval(() => this.touchConnectedUsers(), PRESENCE_TOUCH_MS);
        this.presenceTimer.unref();
    }

    onModuleDestroy(): void {
        clearInterval(this.presenceTimer);
    }

    // Nur die Sockets dieser Instanz (lokale Map, kein Adapter-Roundtrip); ein Redis-Roundtrip fuer alle
    touchConnectedUsers(): void {
        const sockets = this.server?.sockets?.sockets;
        if (!sockets) return;
        const ids = new Set<string>();
        for (const socket of sockets.values()) {
            const id = socket.data?.userId as string | undefined;
            if (id) ids.add(id);
        }
        if (ids.size > 0) this.lastActive.touchMany(ids).catch(() => {});
    }

    // Token nur aus auth oder Authorization-Header: in der URL (query) landet es in Proxy- und Access-Logs
    private verifyToken(client: Socket): { sub: string; role?: string } | null {
        try {
            const header = client.handshake.headers?.authorization;
            const token = client.handshake.auth?.token ?? (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
            if (typeof token !== 'string') return null;
            return this.jwtService.verify<{ sub: string; role?: string }>(token);
        } catch {
            return null;
        }
    }

    // Gesetzt beim Handshake: Events pruefen das Token nicht erneut, sonst verwirft der Server nach Ablauf
    // des Access-Tokens (15 min) jedes Event, obwohl der Socket offen bleibt. Bann/Loeschen trennen den Socket.
    private extractUserId(client: Socket): string | null {
        return (client.data?.userId as string | undefined) ?? null;
    }

    async handleConnection(client: Socket) {
        const payload = this.verifyToken(client);
        // Wie JwtGuard: geloeschte und gesperrte User kommen nicht rein
        if (!payload || await userStatusCached(payload.sub, this.redis, this.dataSource) !== 'ok') {
            client.disconnect(true);
            return;
        }
        const userId = payload.sub;
        client.data.userId = userId;
        this.lastActive.touch(userId).catch(() => {});

        // Admin clients join a shared room so ticket.new can be broadcast to all of them
        if (payload.role === 'admin' || payload.role === 'owner') void client.join('admin');

        const conversations = await this.conversationRepo.find({
            where: [
                { user_a_id: userId, deleted_at_a: IsNull() },
                { user_b_id: userId, deleted_at_b: IsNull() },
            ],
            select: ['id'],
        });

        for (const conv of conversations) {
            void client.join(conv.id);
        }

        void client.join(`user:${userId}`);
    }

    emitToUser(userId: string, event: string, data: unknown): void {
        this.server.to(`user:${userId}`).emit(event, data);
    }

    @OnEvent('notification.created')
    handleNotificationCreated(payload: { userId: string; notification: any }) {
        this.emitToUser(payload.userId, 'notification', payload.notification);
    }

    @OnEvent(AppEvents.contactRequest)
    handleContactRequestCreated(payload: { requestId: string; senderId: string; receiverId: string }) {
        this.emitToUser(payload.receiverId, 'contact_request', {
            requestId: payload.requestId,
            senderId: payload.senderId,
        });
    }

    @OnEvent('contact_request.accepted')
    handleContactRequestAccepted(payload: { senderId: string; conversationId: string; acceptedByNickname: string }) {
        this.emitToUser(payload.senderId, 'contact_request_accepted', {
            conversationId: payload.conversationId,
            acceptedByNickname: payload.acceptedByNickname,
        });
    }

    // Bann, Loeschen, Rollenwechsel: offene Sockets trennen (Bann/Loeschen sperrt dann der Handshake,
    // eine neue Rolle gilt fuer den admin-Raum erst nach Neuverbindung)
    private disconnectUser(userId: string): void {
        this.server.in(`user:${userId}`).disconnectSockets(true);
    }

    @OnEvent('user.banned')
    handleUserBanned(payload: { userId: string }) {
        this.emitToUser(payload.userId, 'user.banned', {});
        this.disconnectUser(payload.userId);
    }

    @OnEvent('user.deleted')
    handleUserDeleted(payload: { userId: string }) {
        this.disconnectUser(payload.userId);
    }

    @OnEvent('user.role_changed')
    handleUserRoleChanged(payload: { userId: string }) {
        this.disconnectUser(payload.userId);
    }

    // Block, Konversation geloescht/getrennt: die Sockets der Betroffenen verlassen den Raum,
    // sonst bekaemen sie weiter new_message/user_typing/messages_read
    @OnEvent('chat.room_closed')
    handleRoomClosed(payload: { conversationId: string; userIds: string[] }) {
        for (const id of payload.userIds) {
            this.server.in(`user:${id}`).socketsLeave(payload.conversationId);
        }
    }

    @OnEvent('user.unbanned')
    handleUserUnbanned(payload: { userId: string }) {
        this.emitToUser(payload.userId, 'user.unbanned', {});
    }

    @OnEvent('ticket.new')
    handleTicketNew(): void {
        this.server.to('admin').emit('ticket.new', {});
    }

    @OnEvent(AppEvents.shopAlert)
    handleShopAlert(payload: ShopAlertEvent): void {
        this.server.to('admin').emit('shop.alert', payload);
    }

    @OnEvent('media.pending_review')
    handleMediaPendingReview(payload: { mediaId: string; fileType: string; uploadedAt: Date; uploadedBy: string }): void {
        this.server.to('admin').emit('media:pending_review', {
            mediaId: payload.mediaId,
            fileType: payload.fileType,
            uploadedAt: payload.uploadedAt,
            uploadedBy: payload.uploadedBy,
        });
    }

    @SubscribeMessage('join_conversation')
    async handleJoinConversation(
        @ConnectedSocket() client: Socket,
        @MessageBody() conversationId: string,
    ) {
        if (typeof conversationId !== 'string') return;
        conversationId = conversationId.replace(/^"|"$/g, '').trim();
        const userId = this.extractUserId(client);
        // Gateway bleibt fuer Notifications/Bans immer aktiv, nur die
        // Chat-Events haengen am Mandanten-Modul (siehe app.module.ts).
        if (!userId || !isModuleEnabled('chat')) return;

        const conversation = await this.conversationRepo.findOne({
            where: [
                { id: conversationId, user_a_id: userId, deleted_at_a: IsNull() },
                { id: conversationId, user_b_id: userId, deleted_at_b: IsNull() },
            ],
        });

        if (!conversation) return;
        void client.join(conversationId);
    }

    @SubscribeMessage('send_message')
    async handleSendMessage(
        @ConnectedSocket() client: Socket,
        @MessageBody() data: { conversationId: string; content?: string; type?: MessageType },
    ) {
        const userId = this.extractUserId(client);
        if (!userId || !isModuleEnabled('chat')) return;

        // Wie SendMessageDto (REST), dort prueft das der ValidationPipe
        if (typeof data?.conversationId !== 'string'
            || typeof data.content !== 'string' || data.content.length < 1 || data.content.length > 10000
            || (data.type !== undefined && !MESSAGE_TYPES.includes(data.type))) return;
        if (this.rateLimited(client)) return;

        // Dieselbe Pruefung wie REST (Teilnehmer, geloescht, getrennt, Blockierung)
        const allowed = await this.chatService.assertCanChat(userId, data.conversationId).then(() => true, () => false);
        if (!allowed) return;

        const message = await this.messageRepo.save(
            this.messageRepo.create({
                conversation_id: data.conversationId,
                sender_id: userId,
                content: data.content ?? null,
                type: data.type ?? MessageType.TEXT,
            }),
        );

        if (data.content && this.profanityService.check(data.content)) {
            this.profanityService.flagUser(userId, '', 'chat').catch(() => {});
        }

        const senderProfile = await this.profileRepo.findOne({
            where: { user_id: userId },
            select: { id: true, nickname: true },
        });

        this.server.to(data.conversationId).emit('new_message', {
            ...message,
            sender_nickname: senderProfile?.nickname ?? 'Unbekannt',
        });
    }

    // Einfacher Zaehler pro Socket (festes Fenster), im Speicher: haengt ohnehin an der Verbindung
    private rateLimited(client: Socket, key: 'msgRate' | 'evtRate' = 'msgRate', limit = MSG_LIMIT): boolean {
        const now = Date.now();
        const rl = client.data[key] as { start: number; count: number } | undefined;
        if (!rl || now - rl.start > MSG_WINDOW_MS) {
            client.data[key] = { start: now, count: 1 };
            return false;
        }
        return ++rl.count > limit;
    }

    @SubscribeMessage('typing')
    async handleTyping(
        @ConnectedSocket() client: Socket,
        @MessageBody() conversationId: string,
    ) {
        if (typeof conversationId !== 'string' || conversationId.length > 64) return;
        const userId = this.extractUserId(client);
        if (!userId || !isModuleEnabled('chat')) return;
        if (this.rateLimited(client, 'evtRate', EVT_LIMIT)) return;

        const conversation = await this.conversationRepo.findOne({
            where: [
                { id: conversationId, user_a_id: userId, deleted_at_a: IsNull() },
                { id: conversationId, user_b_id: userId, deleted_at_b: IsNull() },
            ],
        });

        if (!conversation) return;

        client.to(conversationId).emit('user_typing', { userId, conversationId });
    }

    @SubscribeMessage('read_messages')
    async handleReadMessages(
        @ConnectedSocket() client: Socket,
        @MessageBody() conversationId: string,
    ) {
        if (typeof conversationId !== 'string' || conversationId.length > 80) return;
        conversationId = conversationId.replace(/^"|"$/g, '').trim();
        const userId = this.extractUserId(client);
        if (!userId || !isModuleEnabled('chat')) return;
        if (this.rateLimited(client, 'evtRate', EVT_LIMIT)) return;

        const conversation = await this.conversationRepo.findOne({
            where: [
                { id: conversationId, user_a_id: userId, deleted_at_a: IsNull() },
                { id: conversationId, user_b_id: userId, deleted_at_b: IsNull() },
            ],
        });

        if (!conversation) return;

        await this.messageRepo.update(
            { conversation_id: conversationId, sender_id: Not(userId), read_at: IsNull() },
            { read_at: () => 'clock_timestamp()' },
        );

        this.server.to(conversationId).emit('messages_read', { userId, conversationId });
    }
}
