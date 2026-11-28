import { ModerationService } from './moderation.service';

// Eine offene Meldung je Melder und Gemeldetem
describe('ModerationService – createReport', () => {
    let reportRepo: { findOne: jest.Mock; create: jest.Mock; save: jest.Mock };
    let queue: { add: jest.Mock };
    let service: ModerationService;

    beforeEach(() => {
        reportRepo = { findOne: jest.fn(), create: jest.fn((x) => x), save: jest.fn((x) => ({ id: 'new', ...x })) };
        queue = { add: jest.fn() };
        const none = {} as any;
        service = new ModerationService(
            reportRepo as any, none, none, none, none, none, none, { emit: jest.fn() } as any, queue as any, none,
        );
    });

    it('legt keine zweite offene Meldung an', async () => {
        reportRepo.findOne.mockResolvedValue({ id: 'old' });
        await expect(service.createReport('a', { reported_user_id: 'b', reason: 'spam' } as any)).resolves.toEqual({ id: 'old' });
        expect(reportRepo.save).not.toHaveBeenCalled();
        expect(queue.add).not.toHaveBeenCalled();
        expect(reportRepo.findOne.mock.calls[0][0].where).toMatchObject({ reporter_id: 'a', reported_user_id: 'b', status: 'open' });
    });

    it('legt die erste Meldung an und prueft Auto-Suspend', async () => {
        reportRepo.findOne.mockResolvedValue(null);
        await expect(service.createReport('a', { reported_user_id: 'b', reason: 'spam' } as any)).resolves.toMatchObject({ id: 'new' });
        expect(queue.add).toHaveBeenCalledWith('check-auto-suspend', { reportedUserId: 'b', reportId: 'new' });
    });
});
