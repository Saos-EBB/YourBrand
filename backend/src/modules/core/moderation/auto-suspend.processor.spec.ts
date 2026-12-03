import { AutoSuspendProcessor } from './auto-suspend.processor';
import { StrikeType } from './dto/create-strike.dto';

// Auto-Suspend: nur auf Zeit, nie Owner/Admin
describe('AutoSuspendProcessor', () => {
  let userRepo: { findOne: jest.Mock; save: jest.Mock };
  let strikeRepo: { findOne: jest.Mock; create: jest.Mock; save: jest.Mock };
  let banList: { ban: jest.Mock };
  let notifications: {
    notifyBanTemp: jest.Mock;
    notifyBanPermanent: jest.Mock;
  };
  let processor: AutoSuspendProcessor;
  let query: jest.Mock;
  const job = { data: { reportedUserId: 'u1', reportId: 'r1' } } as any;

  beforeEach(() => {
    query = jest.fn().mockResolvedValue([{ count: '10' }]);
    userRepo = { findOne: jest.fn(), save: jest.fn() };
    strikeRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((x) => x),
      save: jest.fn(),
    };
    banList = { ban: jest.fn() };
    notifications = { notifyBanTemp: jest.fn(), notifyBanPermanent: jest.fn() };
    processor = new AutoSuspendProcessor(
      strikeRepo as any,
      userRepo as any,
      { query } as any,
      notifications as any,
      { sendAutoSuspendEmail: jest.fn() } as any,
      { emit: jest.fn() } as any,
      { getNumber: jest.fn().mockResolvedValue(10) } as any,
      banList as any,
    );
  });

  it.each(['owner', 'admin'])('sperrt %s nie automatisch', async (role) => {
    userRepo.findOne.mockResolvedValue({
      id: 'u1',
      role,
      is_banned: false,
      email: null,
    });
    await processor.process(job);
    expect(userRepo.save).not.toHaveBeenCalled();
    expect(banList.ban).not.toHaveBeenCalled();
    expect(strikeRepo.save).not.toHaveBeenCalled();
  });

  it('sperrt normale Nutzer nur auf Zeit', async () => {
    const user = {
      id: 'u1',
      role: 'user',
      is_banned: false,
      ban_expires_at: null as Date | null,
      email: null,
    };
    userRepo.findOne.mockResolvedValue(user);
    await processor.process(job);
    expect(user.is_banned).toBe(true);
    expect(user.ban_expires_at).toBeInstanceOf(Date);
    expect(user.ban_expires_at!.getTime()).toBeGreaterThan(Date.now());
    expect(banList.ban).toHaveBeenCalledWith('u1', user.ban_expires_at);
    expect(strikeRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: StrikeType.TEMP,
        expires_at: user.ban_expires_at,
      }),
    );
    expect(notifications.notifyBanTemp).toHaveBeenCalled();
    expect(notifications.notifyBanPermanent).not.toHaveBeenCalled();
  });

  it('zaehlt nur bestaetigte Melder-Konten ab Mindestalter (Sockenpuppen-Schutz)', async () => {
    userRepo.findOne.mockResolvedValue({
      id: 'u1',
      role: 'user',
      is_banned: false,
      email: null,
    });
    await processor.process(job);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toMatch(/ru\.is_verified = true/);
    expect(sql).toMatch(
      /ru\.created_at <= NOW\(\) - make_interval\(days => \$2::int\)/,
    );
    expect(params).toEqual(['u1', 10]);
  });

  it('sperrt nicht, wenn zu wenige qualifizierte Melder zaehlen', async () => {
    query.mockResolvedValue([{ count: '9' }]);
    await processor.process(job);
    expect(userRepo.findOne).not.toHaveBeenCalled();
    expect(banList.ban).not.toHaveBeenCalled();
  });
});
