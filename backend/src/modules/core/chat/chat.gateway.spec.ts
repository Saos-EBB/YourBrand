import { ChatGateway } from './chat.gateway';

jest.mock('../../../common/tenant/tenant-config.loader', () => ({ isModuleEnabled: () => true }));
jest.mock('../../../common/config/cors-origins.helper', () => ({ getCorsOrigins: () => [] }));

// send_message nutzt dieselbe Pruefung wie REST (ChatService.assertCanChat)
describe('ChatGateway – send_message', () => {
    const client: any = { handshake: { auth: { token: 't' } } };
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
            chatService as any,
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
