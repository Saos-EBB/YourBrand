import { ChatGateway } from './chat.gateway';

jest.mock('../../../common/tenant/tenant-config.loader', () => ({ isModuleEnabled: () => true }));
jest.mock('../../../common/config/cors-origins.helper', () => ({ getCorsOrigins: () => [] }));

// send_message nutzt dieselbe Pruefung wie REST (ChatService.assertCanChat)
describe('ChatGateway – send_message', () => {
    const client: any = { handshake: { auth: { token: 't' } }, data: { userId: 'a' } };
    let messageRepo: { create: jest.Mock; save: jest.Mock };
    let chatService: { assertCanChat: jest.Mock };
    let emit: jest.Mock;
    let gateway: ChatGateway;

    beforeEach(() => {
        messageRepo = { create: jest.fn((x) => x), save: jest.fn((x) => ({ id: 'm1', ...x })) };
        chatService = { assertCanChat: jest.fn() };
        emit = jest.fn();
        gateway = new ChatGateway(
            { verify: () => ({ sub: 'a' }) } as any, {} as any, {} as any, messageRepo as any,
            { findOne: jest.fn().mockResolvedValue({ nickname: 'A' }) } as any, { check: () => false } as any,
            chatService as any, {} as any, { touch: jest.fn().mockResolvedValue(undefined) } as any,
        );
        gateway.server = { to: () => ({ emit }) } as any;
    });

    it('speichert nichts, wenn die Pruefung scheitert (z. B. blockiert)', async () => {
        chatService.assertCanChat.mockRejectedValue(new Error('blockiert'));
        await gateway.handleSendMessage(client, { conversationId: 'c1', content: 'hi' });
        expect(chatService.assertCanChat).toHaveBeenCalledWith('a', 'c1');
        expect(messageRepo.save).not.toHaveBeenCalled();
        expect(emit).not.toHaveBeenCalled();
    });

    it('sendet bei erlaubter Unterhaltung', async () => {
        chatService.assertCanChat.mockResolvedValue({ id: 'c1' });
        await gateway.handleSendMessage(client, { conversationId: 'c1', content: 'hi' });
        expect(messageRepo.save).toHaveBeenCalled();
        expect(emit).toHaveBeenCalledWith('new_message', expect.objectContaining({ content: 'hi' }));
    });
});

describe('ChatGateway – Absicherung', () => {
    const lastActive = { touch: jest.fn().mockResolvedValue(undefined), touchMany: jest.fn().mockResolvedValue(undefined) };
    const make = (opts: { verify?: () => any; redis?: any } = {}) => {
        const messageRepo = { create: jest.fn((x) => x), save: jest.fn((x) => ({ id: 'm1', ...x })) };
        const chatService = { assertCanChat: jest.fn().mockResolvedValue({ id: 'c1' }) };
        const conversationRepo = { find: jest.fn().mockResolvedValue([]) };
        const gateway = new ChatGateway(
            { verify: opts.verify ?? (() => ({ sub: 'a', role: 'user' })) } as any, {} as any, conversationRepo as any,
            messageRepo as any, { findOne: jest.fn().mockResolvedValue({ nickname: 'A' }) } as any,
            { check: () => false } as any, chatService as any,
            opts.redis ?? { mget: jest.fn().mockResolvedValue(['1', null, 'user']) },
            lastActive as any,
        );
        const disconnectSockets = jest.fn();
        gateway.server = { to: () => ({ emit: jest.fn() }), in: jest.fn(() => ({ disconnectSockets })) } as any;
        return { gateway, messageRepo, disconnectSockets };
    };
    const socket = (handshake: any) => ({ handshake: { headers: {}, ...handshake }, data: { userId: 'a' }, join: jest.fn(), disconnect: jest.fn() }) as any;

    it('lehnt Token aus der URL (query) ab', async () => {
        const { gateway } = make();
        const client = socket({ query: { token: 't' } });
        await gateway.handleConnection(client);
        expect(client.disconnect).toHaveBeenCalled();
        expect(client.join).not.toHaveBeenCalled();
    });

    it('nimmt Bearer-Header an', async () => {
        const { gateway } = make();
        const client = socket({ headers: { authorization: 'Bearer t' } });
        await gateway.handleConnection(client);
        expect(client.disconnect).not.toHaveBeenCalled();
        expect(client.join).toHaveBeenCalledWith('user:a');
    });

    it('Events gelten nach Ablauf des Access-Tokens weiter (userId vom Handshake)', async () => {
        let expired = false;
        const { gateway, messageRepo } = make({
            verify: () => { if (expired) throw new Error('jwt expired'); return { sub: 'a', role: 'user' }; },
        });
        const client = socket({ auth: { token: 't' } });
        client.data = {};
        await gateway.handleConnection(client);
        expired = true;
        await gateway.handleSendMessage(client, { conversationId: 'c1', content: 'hi' });
        expect(messageRepo.save).toHaveBeenCalled();
    });

    it('ohne Handshake keine Events', async () => {
        const { gateway, messageRepo } = make();
        const client = socket({ auth: { token: 't' } });
        client.data = {};
        await gateway.handleSendMessage(client, { conversationId: 'c1', content: 'hi' });
        expect(messageRepo.save).not.toHaveBeenCalled();
    });

    it('meldet verbundene User als aktiv (Connect und minuetlich, je User einmal)', async () => {
        const { gateway } = make();
        const client = socket({ auth: { token: 't' } });
        client.data = {};
        await gateway.handleConnection(client);
        expect(lastActive.touch).toHaveBeenCalledWith('a');
        gateway.server = { sockets: { sockets: new Map<string, any>([
            ['s1', { data: { userId: 'a' } }], ['s2', { data: { userId: 'a' } }],
            ['s3', { data: { userId: 'b' } }], ['s4', { data: {} }],
        ]) } } as any;
        gateway.touchConnectedUsers();
        expect(lastActive.touchMany).toHaveBeenCalledWith(new Set(['a', 'b']));
    });

    it('trennt gesperrte User beim Handshake', async () => {
        const { gateway } = make({ redis: { mget: jest.fn().mockResolvedValue(['1', '1', 'user']) } });
        const client = socket({ auth: { token: 't' } });
        await gateway.handleConnection(client);
        expect(client.disconnect).toHaveBeenCalled();
        expect(client.join).not.toHaveBeenCalled();
    });

    it.each([
        [{ conversationId: 'c1' }],
        [{ conversationId: 'c1', content: '' }],
        [{ conversationId: 'c1', content: 'x'.repeat(10001) }],
        [{ conversationId: 'c1', content: 'hi', type: 'video' }],
        [{ conversationId: 'c1', content: { $gt: '' } }],
    ])('verwirft ungueltige Nachricht %j', async (data) => {
        const { gateway, messageRepo } = make();
        await gateway.handleSendMessage(socket({ auth: { token: 't' } }), data as any);
        expect(messageRepo.save).not.toHaveBeenCalled();
    });

    it('begrenzt Nachrichten pro Socket', async () => {
        const { gateway, messageRepo } = make();
        const client = socket({ auth: { token: 't' } });
        for (let i = 0; i < 25; i++) await gateway.handleSendMessage(client, { conversationId: 'c1', content: 'hi' });
        expect(messageRepo.save).toHaveBeenCalledTimes(20);
    });

    it.each(['handleUserBanned', 'handleUserDeleted', 'handleUserRoleChanged'] as const)('%s trennt die Sockets des Users', (handler) => {
        const { gateway, disconnectSockets } = make();
        gateway[handler]({ userId: 'u1' });
        expect(gateway.server.in).toHaveBeenCalledWith('user:u1');
        expect(disconnectSockets).toHaveBeenCalledWith(true);
    });

    it('nimmt Sockets beim Schliessen der Konversation aus dem Raum', () => {
        const { gateway } = make();
        const socketsLeave = jest.fn();
        const inFn = jest.fn(() => ({ socketsLeave }));
        gateway.server = { in: inFn } as any;
        gateway.handleRoomClosed({ conversationId: 'c1', userIds: ['a', 'b'] });
        expect(inFn).toHaveBeenCalledWith('user:a');
        expect(inFn).toHaveBeenCalledWith('user:b');
        expect(socketsLeave).toHaveBeenCalledWith('c1');
    });

    it('typing/read_messages: Nicht-String wirft nicht, Limit greift', async () => {
        const { gateway } = make();
        const client = socket({ auth: { token: 't' } });
        await expect(gateway.handleTyping(client, 123 as any)).resolves.toBeUndefined();
        await expect(gateway.handleReadMessages(client, { x: 1 } as any)).resolves.toBeUndefined();
        const findOne = jest.fn().mockResolvedValue(null);
        (gateway as any).conversationRepo = { findOne };
        for (let i = 0; i < 70; i++) await gateway.handleTyping(client, 'c1');
        expect(findOne).toHaveBeenCalledTimes(60);
    });
});
