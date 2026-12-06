import { ReadCache } from './read-cache';

describe('ReadCache', () => {
    let store: Map<string, string>;
    let redis: { get: jest.Mock; set: jest.Mock };

    beforeEach(() => {
        delete process.env.READ_CACHE;
        store = new Map();
        redis = {
            get: jest.fn(async (k: string) => store.get(k) ?? null),
            set: jest.fn(async (k: string, v: string) => { store.set(k, v); return 'OK'; }),
        };
    });

    it('laedt einmal, danach aus Redis; gleichzeitige Aufrufe teilen sich einen Ladevorgang', async () => {
        const cache = new ReadCache(redis as never);
        const load = jest.fn(async () => ({ n: 1 }));
        const [a, b] = await Promise.all([cache.get('x', 30, load), cache.get('x', 30, load)]);
        const c = await cache.get('x', 30, load);
        expect([a, b, c]).toEqual([{ n: 1 }, { n: 1 }, { n: 1 }]);
        expect(load).toHaveBeenCalledTimes(1);
        expect(redis.set).toHaveBeenCalledWith('rc:x', '{"n":1}', 'EX', 30);
    });

    it('TTL ueber 60 s verstoesst gegen die Regel', async () => {
        await expect(new ReadCache(redis as never).get('x', 300, async () => 1)).rejects.toThrow('ausserhalb der Regel');
    });

    it('READ_CACHE=off umgeht den Cache', async () => {
        process.env.READ_CACHE = 'off';
        const load = jest.fn(async () => 1);
        const cache = new ReadCache(redis as never);
        await cache.get('x', 30, load);
        await cache.get('x', 30, load);
        expect(load).toHaveBeenCalledTimes(2);
        expect(redis.get).not.toHaveBeenCalled();
    });

    it('cacht keine Fehler', async () => {
        const cache = new ReadCache(redis as never);
        await expect(cache.get('x', 30, async () => { throw new Error('db'); })).rejects.toThrow('db');
        expect(await cache.get('x', 30, async () => 2)).toBe(2);
    });
});
