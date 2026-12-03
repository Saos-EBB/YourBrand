import { NotFoundException } from '@nestjs/common';
import { ModerationService } from './moderation.service';

// Eine offene Meldung je Melder und Gemeldetem
describe('ModerationService – createReport', () => {
  let reportRepo: { findOne: jest.Mock; create: jest.Mock; save: jest.Mock };
  let userRepo: { findOne: jest.Mock };
  let ds: { query: jest.Mock };
  let queue: { add: jest.Mock };
  let emitter: { emit: jest.Mock };
  let service: ModerationService;

  beforeEach(() => {
    reportRepo = {
      findOne: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn((x) => ({ id: 'new', ...x })),
    };
    userRepo = { findOne: jest.fn().mockResolvedValue({ id: 'b' }) };
    ds = { query: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    queue = { add: jest.fn() };
    const none = {} as any;
    emitter = { emit: jest.fn() };
    service = new ModerationService(
      reportRepo as any,
      none,
      userRepo as any,
      ds as any,
      emitter as any,
      queue as any,
      none,
      none,
    );
  });

  it('legt keine zweite offene Meldung an', async () => {
    reportRepo.findOne.mockResolvedValue({ id: 'old' });
    await expect(
      service.createReport('a', {
        reported_user_id: 'b',
        reason: 'spam',
      } as any),
    ).resolves.toEqual({ id: 'old' });
    expect(reportRepo.save).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
    expect(reportRepo.findOne.mock.calls[0][0].where).toMatchObject({
      reporter_id: 'a',
      reported_user_id: 'b',
      status: 'open',
    });
  });

  it('legt die erste Meldung an und prueft Auto-Suspend', async () => {
    reportRepo.findOne.mockResolvedValue(null);
    await expect(
      service.createReport('a', {
        reported_user_id: 'b',
        reason: 'spam',
      } as any),
    ).resolves.toMatchObject({ id: 'new' });
    expect(queue.add).toHaveBeenCalledWith('check-auto-suspend', {
      reportedUserId: 'b',
      reportId: 'new',
    });
    // safeguard hoert mit, falls an
    expect(emitter.emit).toHaveBeenCalledWith('moderation.report.created', {
      reportId: 'new',
      reporterId: 'a',
      reportedUserId: 'b',
      messageId: null,
      reason: 'spam',
      description: null,
    });
  });

  it('404 fuer unbekannte gemeldete Person', async () => {
    reportRepo.findOne.mockResolvedValue(null);
    userRepo.findOne.mockResolvedValue(null);
    await expect(
      service.createReport('a', {
        reported_user_id: 'x',
        reason: 'spam',
      } as any),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(reportRepo.save).not.toHaveBeenCalled();
  });

  it('404 fuer Nachricht aus fremder Konversation', async () => {
    reportRepo.findOne.mockResolvedValue(null);
    ds.query.mockResolvedValue([]);
    await expect(
      service.createReport('a', {
        reported_user_id: 'b',
        message_id: 'm',
        reason: 'spam',
      } as any),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(ds.query.mock.calls[0][1]).toEqual(['m', 'a']);
    expect(reportRepo.save).not.toHaveBeenCalled();
  });
});

// Strike aus der Meldungs-Queue: Person wird benachrichtigt, mit Link zur Begruendung (DSA Art. 17)
describe('ModerationService – createStrike', () => {
  function make() {
    const strikeRepo = {
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => Object.assign(x, { id: 's1' })),
    };
    const userRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'u1' }),
      save: jest.fn(),
    };
    const reportRepo = { findOne: jest.fn().mockResolvedValue({ id: 'r1' }) };
    const notifications = {
      notifyWarning: jest.fn(),
      notifyBanTemp: jest.fn(),
      notifyBanPermanent: jest.fn(),
    };
    const banList = { ban: jest.fn() };
    const none = {} as any;
    const emitter = { emit: jest.fn() };
    const service = new ModerationService(
      reportRepo as any,
      strikeRepo as any,
      userRepo as any,
      none,
      emitter as any,
      none,
      banList as any,
      notifications as any,
    );
    return { service, notifications, emitter };
  }

  it('Sperre (temp/permanent) meldet user.banned, Verwarnung nicht', async () => {
    const m = make();
    await m.service.createStrike('a', {
      user_id: 'u1',
      type: 'warning',
      reason: 'Beleidigung im Chat',
    } as any);
    expect(m.emitter.emit).not.toHaveBeenCalled();
    await m.service.createStrike('a', {
      user_id: 'u1',
      type: 'permanent',
      reason: 'Wiederholte Drohungen',
    } as any);
    expect(m.emitter.emit).toHaveBeenCalledWith('user.banned', {
      userId: 'u1',
    });
  });

  it('Verwarnung und Sperre benachrichtigen mit Strike-id', async () => {
    const m = make();
    await m.service.createStrike('a', {
      user_id: 'u1',
      type: 'warning',
      reason: 'Beleidigung im Chat',
    } as any);
    expect(m.notifications.notifyWarning).toHaveBeenCalledWith(
      'u1',
      'Beleidigung im Chat',
      's1',
    );
    await m.service.createStrike('a', {
      user_id: 'u1',
      type: 'permanent',
      reason: 'Wiederholte Drohungen',
    } as any);
    expect(m.notifications.notifyBanPermanent).toHaveBeenCalledWith(
      'u1',
      'Wiederholte Drohungen',
      's1',
    );
  });

  it('notify: false (Schutz-Moderation schickt eigene)', async () => {
    const m = make();
    await m.service.createStrike(
      'a',
      { user_id: 'u1', type: 'warning', reason: 'Beleidigung im Chat' } as any,
      { notify: false },
    );
    expect(m.notifications.notifyWarning).not.toHaveBeenCalled();
  });
});
