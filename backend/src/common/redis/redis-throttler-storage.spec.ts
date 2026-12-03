import { RedisThrottlerStorage } from './redis-throttler-storage';

// Ohne echtes Redis: der Client ist eine Attrappe, die das Lua-Ergebnis liefert.
// Das Skript selbst und das Zusammenspiel mit Redis laufen im Docker-Smoke-Test (siehe PR).
describe('RedisThrottlerStorage', () => {
  const fake = (result: unknown) => {
    const call = jest.fn(() => Promise.resolve(result));
    return { call, storage: new RedisThrottlerStorage({ call } as any) };
  };

  it('ruft das Skript mit Hash-Tag-Keys und Parametern auf', async () => {
    const { call, storage } = fake([1, 60000, 0, 0]);
    await storage.increment('1.2.3.4', 60000, 100, 5000, 'default');
    const args = call.mock.calls[0] as unknown[];
    expect(args[0]).toBe('eval');
    expect(String(args[1])).toContain("redis.call('INCR', hitKey)");
    expect(args.slice(2)).toEqual([
      2,
      '{1.2.3.4:default}:hits',
      '{1.2.3.4:default}:blocked',
      'default',
      60000,
      100,
      5000,
    ]);
  });

  it('rechnet ms in Sekunden um (aufgerundet) und mappt isBlocked', async () => {
    const { storage } = fake([101, 59001, 1, 4500]);
    expect(await storage.increment('k', 60000, 100, 5000, 'default')).toEqual({
      totalHits: 101,
      timeToExpire: 60,
      isBlocked: true,
      timeToBlockExpire: 5,
    });
  });

  it('nicht gesperrt: isBlocked false', async () => {
    const { storage } = fake([1, 1000, 0, 0]);
    const r = await storage.increment('k', 1000, 5, 0, 'default');
    expect(r.isBlocked).toBe(false);
    expect(r.timeToBlockExpire).toBe(0);
  });

  it('unerwartete Antwort wirft (FailOpenThrottlerStorage faengt das ab)', async () => {
    await expect(
      fake('OK').storage.increment('k', 1, 1, 0, 'default'),
    ).rejects.toThrow(TypeError);
    await expect(
      fake([1, 'x', 0, 0]).storage.increment('k', 1, 1, 0, 'default'),
    ).rejects.toThrow(TypeError);
  });

  it('Redis-Fehler laufen durch', async () => {
    const storage = new RedisThrottlerStorage({
      call: () => Promise.reject(new Error('down')),
    } as any);
    await expect(storage.increment('k', 1, 1, 0, 'x')).rejects.toThrow('down');
  });
});
