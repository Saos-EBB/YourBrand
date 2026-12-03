import { FailOpenThrottlerStorage } from './fail-open-throttler-storage';

// P4A-7: Auth-Throttle bleibt bei Redis-Ausfall wirksam, uebrige Routen laufen fail-open
// Reihenfolge: redisOr ueberspringt Redis 5 s nach einem Fehler (Modulzustand), Redis-Test steht daher zuerst
describe('FailOpenThrottlerStorage', () => {
  const down = new FailOpenThrottlerStorage({
    increment: async () => {
      throw new Error('down');
    },
  } as any);

  it('mit Redis zaehlt Redis', async () => {
    const rec = {
      totalHits: 1,
      timeToExpire: 5,
      isBlocked: false,
      timeToBlockExpire: 0,
    };
    const ok = new FailOpenThrottlerStorage({
      increment: async () => rec,
    } as any);
    expect(await ok.increment('x', 60_000, 5, 0, 'default')).toBe(rec);
  });

  it('strenges Limit (Login 5/min): nach dem Limit blockiert, auch ohne Redis', async () => {
    let r: any;
    for (let i = 0; i < 6; i++)
      r = await down.increment('k-login', 60_000, 5, 0, 'default');
    expect(r.isBlocked).toBe(true);
    expect(r.totalHits).toBe(6);
  });

  it('Zaehler sind pro Schluessel getrennt', async () => {
    for (let i = 0; i < 6; i++)
      await down.increment('a', 60_000, 3, 0, 'default');
    const other = await down.increment('b', 60_000, 3, 0, 'default');
    expect(other.isBlocked).toBe(false);
  });

  it('globales Limit (100/min): fail-open', async () => {
    for (let i = 0; i < 200; i++) {
      expect(
        (await down.increment('g', 60_000, 100, 0, 'default')).isBlocked,
      ).toBe(false);
    }
  });
});
