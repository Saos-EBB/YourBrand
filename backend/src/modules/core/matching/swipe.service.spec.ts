import { SwipeService } from './swipe.service';

let caretaker = false;
jest.mock('../../../common/tenant/tenant-config.loader', () => ({ isModuleEnabled: () => caretaker }));

// Gegenseitiges Like: Blockierung und Betreuung vor Match und Unterhaltung
describe('SwipeService – Match-Pruefungen', () => {
    let query: jest.Mock;
    let matchRepo: { findOne: jest.Mock; create: jest.Mock; save: jest.Mock };
    let conversations: { getOrCreate: jest.Mock };
    let emit: jest.Mock;
    let service: SwipeService;

    // Antworten auf dataSource.query nach SQL-Inhalt
    const answer = (blocked: boolean, protectedId: string | null) =>
        query.mockImplementation((sql: string) => {
            if (sql.includes('FROM swipes')) return Promise.resolve([{ count: '0' }]);
            if (sql.includes('FROM blocks')) return Promise.resolve(blocked ? [{ '?column?': 1 }] : []);
            if (sql.includes('FROM managed_accounts')) return Promise.resolve(protectedId ? [{ user_id: protectedId }] : []);
            return Promise.resolve([]);
        });

    beforeEach(() => {
        caretaker = false;
        query = jest.fn();
        matchRepo = { findOne: jest.fn().mockResolvedValue(null), create: jest.fn((x) => x), save: jest.fn() };
        conversations = { getOrCreate: jest.fn().mockResolvedValue({ id: 'c1' }) };
        emit = jest.fn();
        service = new SwipeService(
            { findOne: jest.fn().mockResolvedValue({ id: 's1' }) } as any, matchRepo as any, conversations as any,
            { findOne: jest.fn().mockResolvedValue({ user_id: 'b' }) } as any,
            { findOne: jest.fn().mockResolvedValue(null) } as any,
            { query } as any, {} as any, { emit } as any,
        );
    });

    const like = () => service.swipe('a', { target_user_id: 'b', action: 'like' } as any);

    it('kein Match bei Blockierung', async () => {
        answer(true, null);
        await expect(like()).resolves.toEqual({ matched: false, conversation_id: null });
        expect(conversations.getOrCreate).not.toHaveBeenCalled();
        expect(matchRepo.save).not.toHaveBeenCalled();
    });

    it('haelt bei betreuter Person an: Anfrage zur Freigabe statt Match', async () => {
        caretaker = true;
        answer(false, 'b');
        await expect(like()).resolves.toEqual({ matched: false, conversation_id: null, pending_caretaker: true });
        const insert = query.mock.calls.find(([sql]) => sql.includes('INSERT INTO contact_requests'));
        expect(insert?.[1]).toEqual(['a', 'b']);
        expect(insert?.[0]).toContain("'pending'");
        expect(emit).toHaveBeenCalledWith('care.approval_needed', { receiverId: 'b' });
        expect(conversations.getOrCreate).not.toHaveBeenCalled();
    });

    it('Match sonst wie bisher', async () => {
        caretaker = true;
        answer(false, null);
        await expect(like()).resolves.toEqual({ matched: true, conversation_id: 'c1' });
        expect(matchRepo.save).toHaveBeenCalled();
    });
});
