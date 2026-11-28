import {
    Injectable,
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, Not } from 'typeorm';
import { User } from '../auth/entities/user.entity';
import { ContactRequest, ContactRequestStatus } from './entities/contact-request.entity';
import { Conversation } from './entities/conversation.entity';
import { Message, MessageType } from './entities/message.entity';
import { Profile } from '../profile/entities/profile.entity';
import { Block } from '../profile/entities/block.entity';
import { SendContactRequestDto } from './dto/send-contact-request.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { ProfanityService } from '../moderation/profanity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TypedEventBus, AppEvents } from '../../shared/events/app-events';
import { ConversationsService } from './conversations.service';
import { isModuleEnabled } from '../../../common/tenant/tenant-config.loader';

const MESSAGES_PAGE = 50;
// Nach einem Nein darf dieselbe Person erst nach dieser Frist wieder anfragen
const DECLINE_COOLDOWN_DAYS = 14;
// Gegen Massen-Anfragen: hoechstens so viele neue Anfragen je Absender in 24 Stunden
export const CONTACT_REQUESTS_PER_DAY = 20;

function encodeMessageCursor(t: string, id: string): string {
    return Buffer.from(JSON.stringify([t, id])).toString('base64url');
}

function decodeMessageCursor(cursor: string): { t: string; id: string } {
    try {
        const [t, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString());
        if (typeof t === 'string' && typeof id === 'string') return { t, id };
    } catch { /* faellt unten durch */ }
    throw new BadRequestException('Ungueltiger Cursor');
}

@Injectable()
export class ChatService {
    constructor(
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        @InjectRepository(ContactRequest)
        private readonly contactRequestRepository: Repository<ContactRequest>,
        @InjectRepository(Conversation)
        private readonly conversationRepository: Repository<Conversation>,
        private readonly conversationsService: ConversationsService,
        @InjectRepository(Message)
        private readonly messageRepository: Repository<Message>,
        @InjectRepository(Profile)
        private readonly profileRepository: Repository<Profile>,
        @InjectRepository(Block)
        private readonly blockRepository: Repository<Block>,
        private readonly profanityService: ProfanityService,
        private readonly notificationsService: NotificationsService,
        private readonly eventEmitter: EventEmitter2,
        private readonly typedEventBus: TypedEventBus,
    ) { }

    async sendContactRequest(senderId: string, dto: SendContactRequestDto) {
        if (senderId === dto.receiver_id) {
            throw new BadRequestException('Anfrage an sich selbst nicht erlaubt');
        }
        if (dto.message_preview && this.profanityService.check(dto.message_preview)) {
            throw new BadRequestException('Die Nachricht enthält Wörter, die hier nicht erlaubt sind');
        }

        const [sender, receiver] = await Promise.all([
            this.userRepository.findOne({ where: { id: senderId } }),
            this.userRepository.findOne({ where: { id: dto.receiver_id, deleted_at: IsNull() } }),
        ]);
        if (!receiver) throw new NotFoundException('Benutzer nicht gefunden');
        if (sender?.role === 'admin' || receiver.role === 'admin') {
            throw new ForbiddenException('Verbindungsanfragen mit Admin-Accounts sind nicht möglich');
        }

        // Wie die Suche (ProfileService.searchProfiles): geschuetzte und als
        // schutzbeduerftig markierte Nutzer und Blockierungen in beide
        // Richtungen sind nicht anfragbar. Vorher prueften das nur UI und Suche.
        if (receiver.enhanced_protection || receiver.vulnerable_flag) {
            throw new ForbiddenException('Anfrage nicht möglich');
        }
        if (await this.isBlockedEitherWay(senderId, dto.receiver_id)) {
            throw new ForbiddenException('Anfrage nicht möglich');
        }

        const existing = await this.contactRequestRepository.findOne({
            where: { sender_id: senderId, receiver_id: dto.receiver_id, status: ContactRequestStatus.PENDING },
        });
        if (existing) throw new ConflictException('Anfrage bereits gesendet');

        // responded_at steht nur in der Tabelle, nicht in der Entity; alte
        // Absagen ohne responded_at zaehlen ab created_at.
        const [recent] = await this.contactRequestRepository.manager.query(
            `SELECT 1 FROM contact_requests
              WHERE sender_id = $1 AND receiver_id = $2 AND status = 'declined'
                AND COALESCE(responded_at, created_at) > now() - make_interval(days => $3)
              LIMIT 1`,
            [senderId, dto.receiver_id, DECLINE_COOLDOWN_DAYS],
        );
        if (recent) throw new ConflictException('Anfrage wurde kürzlich abgelehnt');

        const [sent] = await this.contactRequestRepository.manager.query(
            `SELECT count(*)::int AS count FROM contact_requests
              WHERE sender_id = $1 AND created_at > now() - interval '24 hours'`,
            [senderId],
        );
        if (Number(sent?.count ?? 0) >= CONTACT_REQUESTS_PER_DAY) {
            throw new ForbiddenException('Tageslimit für Kontaktanfragen erreicht');
        }

        const request = this.contactRequestRepository.create({
            sender_id: senderId,
            receiver_id: dto.receiver_id,
            message_preview: dto.message_preview ?? null,
        });

        const saved = await this.contactRequestRepository.save(request);
        this.typedEventBus.emit(AppEvents.contactRequest, {
            requestId: saved.id,
            senderId: senderId,
            receiverId: dto.receiver_id,
        });

        return saved;
    }

    async getIncomingRequests(userId: string) {
        const requests = await this.contactRequestRepository.find({
            where: { receiver_id: userId, status: ContactRequestStatus.PENDING },
            order: { created_at: 'DESC' },
        });
        if (!isModuleEnabled('caretaker') || requests.length === 0) return requests;
        // Schon Ja gesagt, wartet auf die Betreuung (siehe acceptRequest)
        const held: { id: string }[] = await this.contactRequestRepository.manager.query(
            `SELECT id FROM contact_requests WHERE receiver_id = $1 AND caretaker_status = 'pending'`,
            [userId],
        );
        const heldIds = new Set(held.map((h) => h.id));
        return requests.map((r) => ({ ...r, awaiting_caretaker: heldIds.has(r.id) }));
    }

    async getOutgoingRequests(userId: string) {
        return this.contactRequestRepository.find({
            where: { sender_id: userId },
            order: { created_at: 'DESC' },
        });
    }

    async acceptRequest(userId: string, requestId: string) {
        const request = await this.contactRequestRepository.findOne({
            where: { id: requestId },
        });

        if (!request) throw new NotFoundException('Anfrage nicht gefunden');
        if (request.receiver_id !== userId) throw new ForbiddenException('Keine Berechtigung');
        if (request.status !== ContactRequestStatus.PENDING) {
            throw new ConflictException('Anfrage ist nicht mehr ausstehend');
        }

        // Betreuung (Modul caretaker): Bei vulnerable_flag und aktiver
        // Betreuung mit can_set_protection zaehlt das Ja erst, wenn die
        // Betreuung freigibt (CareService.decide). Rohes SQL, weil die
        // Spalten aus 006 nur in Mandanten mit dem Modul gebraucht werden.
        if (isModuleEnabled('caretaker')) {
            const held = await this.contactRequestRepository.manager.query(
                `UPDATE contact_requests cr SET receiver_accepted_at = now(), caretaker_status = 'pending'
                  WHERE cr.id = $1 AND cr.caretaker_status IS NULL AND EXISTS (
                        SELECT 1 FROM managed_accounts ma JOIN users u ON u.id = ma.user_id
                         WHERE ma.user_id = cr.receiver_id AND u.vulnerable_flag AND ma.can_set_protection
                           AND ma.accepted_at IS NOT NULL AND ma.revoked_at IS NULL
                           AND (ma.expires_at IS NULL OR ma.expires_at > now()))
                 RETURNING cr.id`,
                [request.id],
            );
            // UPDATE ... RETURNING liefert bei pg [rows, rowCount]
            const heldRows: unknown[] = Array.isArray(held[0]) ? held[0] : held;
            if (heldRows.length > 0) {
                this.eventEmitter.emit('care.approval_needed', { receiverId: userId });
                return { pendingCaretaker: true };
            }
            const [state] = await this.contactRequestRepository.manager.query(
                'SELECT caretaker_status FROM contact_requests WHERE id = $1', [request.id],
            );
            if (state?.caretaker_status === 'pending') {
                throw new ConflictException('Wartet schon auf die Freigabe der Betreuung');
            }
        }

        request.status = ContactRequestStatus.ACCEPTED;
        await this.contactRequestRepository.save(request);

        const savedConversation = await this.conversationsService.getOrCreate(
            request.sender_id,
            request.receiver_id,
            { contactRequestId: request.id },
        );

        const acceptorProfile = await this.profileRepository.findOne({
            where: { user_id: userId },
            select: { id: true, nickname: true },
        });

        this.eventEmitter.emit('contact_request.accepted', {
            senderId: request.sender_id,
            conversationId: savedConversation.id,
            acceptedByNickname: acceptorProfile?.nickname ?? 'Jemand',
        });

        this.notificationsService.createNotification(
            request.sender_id,
            'match',
            'notifications.request_accepted',
            'Kontaktanfrage angenommen',
            savedConversation.id,
            { nickname: acceptorProfile?.nickname ?? '' },
        ).catch(() => {});

        return savedConversation;
    }

    async declineRequest(userId: string, requestId: string) {
        const request = await this.contactRequestRepository.findOne({
            where: { id: requestId },
        });

        if (!request) throw new NotFoundException('Anfrage nicht gefunden');
        if (request.receiver_id !== userId) throw new ForbiddenException('Keine Berechtigung');
        if (request.status !== ContactRequestStatus.PENDING) {
            throw new ConflictException('Anfrage ist nicht mehr ausstehend');
        }

        // responded_at ist der Startpunkt der Sperrfrist in sendContactRequest
        await this.contactRequestRepository.manager.query(
            `UPDATE contact_requests SET status = 'declined', responded_at = now() WHERE id = $1`,
            [requestId],
        );
        return { message: 'Anfrage abgelehnt' };
    }

    async getConversationPartners(userId: string): Promise<{ user_id: string; nickname: string; photo_url: string | null }[]> {
        return this.conversationRepository.manager.query<{ user_id: string; nickname: string; photo_url: string | null }[]>(`
            SELECT DISTINCT
                p.user_id,
                p.nickname,
                m.file_url AS photo_url
            FROM conversations c
            JOIN profiles p ON p.user_id = CASE
                WHEN c.user_a_id = $1 THEN c.user_b_id
                ELSE c.user_a_id
            END
            LEFT JOIN media_uploads m ON m.id = p.photo_id AND m.moderation_status = 'approved' AND m.deleted_at IS NULL
            WHERE (c.user_a_id = $1 AND c.deleted_at_a IS NULL)
               OR (c.user_b_id = $1 AND c.deleted_at_b IS NULL)
            ORDER BY p.nickname
        `, [userId]);
    }

    async getConversations(userId: string) {
        const conversations = await this.conversationRepository.find({
            where: [
                { user_a_id: userId, deleted_at_a: IsNull() },
                { user_b_id: userId, deleted_at_b: IsNull() },
            ],
            order: { created_at: 'DESC' },
        });

        if (conversations.length === 0) return [];

        const ids = conversations.map(c => c.id);

        const partnerUserIds = [...new Set(conversations.map(c => c.user_a_id === userId ? c.user_b_id : c.user_a_id))];

        const [latestMessages, partnerProfiles] = await Promise.all([
            // LATERAL JOIN: idx_msg_conversation (conversation_id, sent_at DESC) + LIMIT 1
            // avoids a correlated MAX subquery that scanned every row per conversation
            this.conversationRepository.manager.query<{
                id: string; conversation_id: string; sender_id: string;
                content: string | null; sent_at: Date; read_at: Date | null; is_deleted: boolean;
            }[]>(
                `SELECT lm.id, lm.conversation_id, lm.sender_id, lm.content,
                        lm.sent_at, lm.read_at, lm.is_deleted
                 FROM   unnest($1::uuid[]) AS cid
                 JOIN LATERAL (
                     SELECT m.id, m.conversation_id, m.sender_id, m.content,
                            m.sent_at, m.read_at, m.is_deleted
                     FROM   messages m
                     WHERE  m.conversation_id = cid
                     ORDER  BY m.sent_at DESC, m.id DESC
                     LIMIT  1
                 ) lm ON true`,
                [ids],
            ),
            this.profileRepository
                .createQueryBuilder('p')
                .select(['p.user_id', 'p.last_active_at', 'p.status_visible', 'p.status_message'])
                .where('p.user_id IN (:...partnerUserIds)', { partnerUserIds })
                .getMany(),
        ]);

        const latestByConversation = new Map(latestMessages.map(m => [m.conversation_id, m]));
        const profileByUserId = new Map(partnerProfiles.map(p => [p.user_id, p]));
        const onlineThreshold = new Date(Date.now() - 3 * 60 * 1000);

        return conversations.map(conv => {
            const latest = latestByConversation.get(conv.id);
            const partnerUserId = conv.user_a_id === userId ? conv.user_b_id : conv.user_a_id;
            const partner = profileByUserId.get(partnerUserId);
            const is_online = !!partner?.status_visible && partner.last_active_at !== null && partner.last_active_at > onlineThreshold;

            return {
                ...conv,
                last_message_content: latest && !latest.is_deleted ? latest.content : null,
                last_message_sender_id: latest?.sender_id ?? null,
                last_message_at: latest?.sent_at ?? null,
                read_at: latest?.read_at ?? null,
                // Unsichtbar-Modus: keine Zuletzt-aktiv-Zeit nach aussen
                partner_last_active_at: partner?.status_visible ? partner.last_active_at : null,
                partner_status_visible: partner?.status_visible ?? null,
                partner_status_message: partner?.status_message ?? null,
                partner_is_online: is_online,
            };
        }).sort((a, b) => {
            const ta = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
            const tb = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
            return tb - ta;
        });
    }

    async deleteConversation(userId: string, conversationId: string) {
        const conversation = await this.verifyConversationAccess(userId, conversationId);
        const now = new Date();

        if (conversation.user_a_id === userId) {
            conversation.deleted_at_a = now;
        } else {
            conversation.deleted_at_b = now;
        }

        if (conversation.deleted_at_a && conversation.deleted_at_b) {
            conversation.purged_at = now;
        }

        await this.conversationRepository.save(conversation);
        this.eventEmitter.emit('chat.room_closed', { conversationId, userIds: [userId] });
        return { message: 'Konversation gelöscht' };
    }

    async getConversation(userId: string, conversationId: string) {
        const conversation = await this.conversationRepository.findOne({
            where: [
                { id: conversationId, user_a_id: userId },
                { id: conversationId, user_b_id: userId },
            ],
        });

        if (!conversation) throw new NotFoundException('Konversation nicht gefunden');

        const partnerUserId = conversation.user_a_id === userId ? conversation.user_b_id : conversation.user_a_id;

        const [blockedByMe, blockedByThem] = await Promise.all([
            this.blockRepository.findOne({ where: { blocker_id: userId, blocked_id: partnerUserId } }),
            this.blockRepository.findOne({ where: { blocker_id: partnerUserId, blocked_id: userId } }),
        ]);

        const is_blocked = !!(blockedByMe || blockedByThem);
        const blocked_by: 'me' | 'them' | null = blockedByMe ? 'me' : blockedByThem ? 'them' : null;

        return { ...conversation, is_blocked, blocked_by };
    }

    // Seitenweise, neueste zuerst geholt, je Seite aufsteigend geliefert. before = nextCursor der vorigen Seite
    // (aeltere Nachrichten). Vorher kam immer der ganze Verlauf. Der Cursor traegt den exakten Zeitstempel aus
    // Postgres (sent_at::text), damit Nachrichten in derselben Millisekunde weder doppelt noch verloren sind;
    // sortiert wird auf der rohen Spalte, damit der Index (conversation_id, sent_at DESC) greift.
    async getMessages(userId: string, conversationId: string, before?: string) {
        const qb = this.messageRepository
            .createQueryBuilder('msg')
            .addSelect('msg.sent_at::text', 'cursor_ts')
            .where('msg.conversation_id = :conversationId', { conversationId });
        if (before) {
            const c = decodeMessageCursor(before);
            qb.andWhere('(msg.sent_at, msg.id) < (CAST(:cursorT AS timestamptz), CAST(:cursorId AS uuid))', {
                cursorT: c.t,
                cursorId: c.id,
            });
        }
        qb.orderBy('msg.sent_at', 'DESC').addOrderBy('msg.id', 'DESC').limit(MESSAGES_PAGE + 1);

        // Access check and messages fetch run in parallel. assertCanChat
        // throws if the user has no access — messages are then discarded.
        const [, { entities, raw }] = await Promise.all([
            this.assertCanChat(userId, conversationId),
            qb.getRawAndEntities<{ cursor_ts: string }>(),
        ]);

        const newestFirst = entities.slice(0, MESSAGES_PAGE);
        const oldest = newestFirst.length - 1;
        const nextCursor = entities.length > MESSAGES_PAGE && oldest >= 0
            ? encodeMessageCursor(raw[oldest].cursor_ts, newestFirst[oldest].id)
            : null;

        // Gelesen nur beim Oeffnen (neueste Seite), nicht beim Nachladen aelterer.
        if (!before) {
            await this.messageRepository.update(
                { conversation_id: conversationId, sender_id: Not(userId), read_at: IsNull() },
                { read_at: () => 'clock_timestamp()' },
            );
        }

        return {
            nextCursor,
            data: newestFirst.reverse().map(msg => ({
                ...msg,
                content: msg.is_deleted ? null : msg.content,
            })),
        };
    }

    async sendMessage(userId: string, conversationId: string, dto: SendMessageDto) {
        const conversation = await this.assertCanChat(userId, conversationId);

        const message = this.messageRepository.create({
            conversation_id: conversationId,
            sender_id: userId,
            content: dto.content ?? null,
            type: dto.type ?? MessageType.TEXT,
        });

        const saved = await this.messageRepository.save(message);

        if (dto.content && this.profanityService.check(dto.content)) {
            this.profanityService.flagUser(userId, '', 'chat').catch(() => {});
        }

        const recipientId = conversation.user_a_id === userId ? conversation.user_b_id : conversation.user_a_id;
        this.notificationsService.notifyNewMessage(recipientId, conversationId).catch(() => {});

        return saved;
    }

    async deleteMessage(userId: string, messageId: string) {
        const message = await this.messageRepository.findOne({
            where: { id: messageId },
        });

        if (!message) throw new NotFoundException('Nachricht nicht gefunden');
        if (message.sender_id !== userId) throw new ForbiddenException('Keine Berechtigung');

        await this.messageRepository.update(messageId, {
            is_deleted: true,
            deleted_at: new Date(),
        });

        return { message: 'Nachricht gelöscht' };
    }

    async disconnectUser(requestingUserId: string, targetUserId: string) {
        const conversation = await this.conversationRepository.findOne({
            where: [
                { user_a_id: requestingUserId, user_b_id: targetUserId },
                { user_a_id: targetUserId, user_b_id: requestingUserId },
            ],
        });

        if (!conversation) throw new NotFoundException('Keine Verbindung gefunden');

        const now = new Date();
        conversation.deleted_at_a = now;
        conversation.deleted_at_b = now;
        conversation.purged_at = now;
        await this.conversationRepository.save(conversation);

        const contactRequest = await this.contactRequestRepository.findOne({
            where: [
                { sender_id: requestingUserId, receiver_id: targetUserId, status: ContactRequestStatus.ACCEPTED },
                { sender_id: targetUserId, receiver_id: requestingUserId, status: ContactRequestStatus.ACCEPTED },
            ],
        });

        if (contactRequest) {
            conversation.contact_request_id = null;
            await this.conversationRepository.save(conversation);
            await this.contactRequestRepository.save({ ...contactRequest, status: ContactRequestStatus.DECLINED });
        }

        this.eventEmitter.emit('chat.room_closed', {
            conversationId: conversation.id,
            userIds: [requestingUserId, targetUserId],
        });
        return { message: 'Verbindung getrennt' };
    }

    // Eine Pruefung fuer Lesen und Schreiben, REST und Socket (ChatGateway):
    // Teilnehmer, eigene Seite nicht geloescht, Unterhaltung nicht getrennt
    // (purged_at) und keine Blockierung in irgendeine Richtung. Vorher
    // blockierte nur die Oberflaeche.
    async assertCanChat(userId: string, conversationId: string): Promise<Conversation> {
        const conversation = await this.verifyConversationAccess(userId, conversationId);
        const ownDeletedAt = conversation.user_a_id === userId ? conversation.deleted_at_a : conversation.deleted_at_b;
        if (ownDeletedAt || conversation.purged_at) throw new NotFoundException('Konversation nicht gefunden');

        const partnerId = conversation.user_a_id === userId ? conversation.user_b_id : conversation.user_a_id;
        if (await this.isBlockedEitherWay(userId, partnerId)) {
            throw new ForbiddenException('Unterhaltung ist blockiert');
        }
        return conversation;
    }

    private async isBlockedEitherWay(a: string, b: string): Promise<boolean> {
        const n = await this.blockRepository.count({
            where: [{ blocker_id: a, blocked_id: b }, { blocker_id: b, blocked_id: a }],
        });
        return n > 0;
    }

    private async verifyConversationAccess(userId: string, conversationId: string) {
        const conversation = await this.conversationRepository.findOne({
            where: [
                { id: conversationId, user_a_id: userId },
                { id: conversationId, user_b_id: userId },
            ],
        });

        if (!conversation) throw new NotFoundException('Konversation nicht gefunden');
        return conversation;
    }
}
