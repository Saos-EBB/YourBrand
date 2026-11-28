import { ProfileService } from './profile.service';

// Blockieren raeumt offene Kontaktanfragen in beide Richtungen ab
describe('ProfileService – blockUser', () => {
    it('lehnt offene Anfragen beider Richtungen ab', async () => {
        const query = jest.fn().mockResolvedValue([]);
        const blockRepo = {
            findOne: jest.fn().mockResolvedValue(null), create: jest.fn((x) => x), save: jest.fn(), manager: { query },
        };
        const none = {} as any;
        const service = new ProfileService(none, none, none, none, none, none, none, blockRepo as any, none, none, none);

        await service.blockUser('a', 'b');

        expect(blockRepo.save).toHaveBeenCalledWith({ blocker_id: 'a', blocked_id: 'b' });
        const [sql, params] = query.mock.calls[0];
        expect(sql).toContain("UPDATE contact_requests SET status = 'declined'");
        expect(sql).toContain("status = 'pending'");
        expect(sql).toContain('(sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)');
        expect(params).toEqual(['a', 'b']);
    });
});
