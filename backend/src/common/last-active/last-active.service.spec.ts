import { LastActiveService } from './last-active.service';

// Redis-Pipeline-Attrappe: zaehlt set/sadd, exec fuehrt nichts aus
function pipelineRedis() {
    const calls = { set: [] as string[], sadd: [] as string[], exec: 0 };
    const redis = {
        pipeline: () => {
            const p: any = {
                set: (k: string) => { calls.set.push(k); return p; },
                sadd: (_k: string, id: string) => { calls.sadd.push(id); return p; },
                exec: async () => { calls.exec++; return []; },
            };
            return p;
        },
    };
    return { redis, calls };
}

describe('LastActiveService.touch', () => {
    afterEach(() => jest.useRealTimers());

    it('schreibt pro User hoechstens einmal pro Minute nach Redis', async () => {
        jest.useFakeTimers({ now: 1_000_000 });
        const { redis, calls } = pipelineRedis();
        const service = new LastActiveService(redis as any, {} as any, {} as any);

        await service.touch('u1');
        await service.touch('u1');
        await service.touch('u2');
        expect(calls.set).toHaveLength(2);

        jest.setSystemTime(1_000_000 + 60_000);
        await service.touch('u1');
        expect(calls.set).toHaveLength(3);
        expect(calls.sadd).toHaveLength(3);
    });

    it('touchMany schreibt alle faelligen User in einem Roundtrip', async () => {
        const { redis, calls } = pipelineRedis();
        const service = new LastActiveService(redis as any, {} as any, {} as any);
        await service.touch('u1');
        await service.touchMany(['u1', 'u2', 'u3']);
        expect(calls.sadd).toEqual(['u1', 'u2', 'u3']);
        expect(calls.exec).toBe(2);
        await service.touchMany(['u1', 'u2']);
        expect(calls.exec).toBe(2); // nichts faellig, kein Roundtrip
    });

    it('verdraengt bei vollem Speicher nur den aeltesten Eintrag', async () => {
        const { redis, calls } = pipelineRedis();
        const service = new LastActiveService(redis as any, {} as any, {} as any);
        const ids = Array.from({ length: 50_000 }, (_, i) => `u${i}`);
        await service.touchMany(ids);
        await service.touch('neu');          // verdraengt u0
        const before = calls.set.length;
        await service.touch('u1');           // noch im Speicher: kein Schreiben
        expect(calls.set.length).toBe(before);
        await service.touch('u0');           // verdraengt: wird wieder geschrieben
        expect(calls.set.length).toBe(before + 1);
    });
});

describe('LastActiveService.flush', () => {
    const cronLock = { runOnce: async (_k: string, _t: number, fn: () => Promise<void>) => fn() };

    it('benennt das Dirty-Set um und schreibt die Zeitstempel in einem UPDATE', async () => {
        const redis = {
            exists: jest.fn(async () => 0),
            rename: jest.fn(async () => 'OK'),
            smembers: jest.fn(async () => ['a', 'b']),
            mget: jest.fn(async () => ['1000', null]),
            del: jest.fn(async () => 1),
        };
        const query = jest.fn(async () => []);
        const service = new LastActiveService(redis as any, { query } as any, cronLock as any);
        await service.flush();
        expect(redis.rename).toHaveBeenCalledWith('last_active:dirty', 'last_active:flushing');
        expect(query).toHaveBeenCalledWith(expect.stringContaining('UPDATE profiles'), [['a'], [new Date(1000)]]);
        expect(redis.del).toHaveBeenCalledWith('last_active:flushing');
    });

    it('ohne Dirty-Set: nichts zu tun', async () => {
        const redis = {
            exists: jest.fn(async () => 0),
            rename: jest.fn(async () => { throw new Error('ERR no such key'); }),
            smembers: jest.fn(),
        };
        const service = new LastActiveService(redis as any, {} as any, cronLock as any);
        await service.flush();
        expect(redis.smembers).not.toHaveBeenCalled();
    });

    it('holt einen liegengebliebenen Flush zuerst nach', async () => {
        const redis = {
            exists: jest.fn(async () => 1),
            rename: jest.fn(),
            smembers: jest.fn(async () => ['a']),
            mget: jest.fn(async () => ['2000']),
            del: jest.fn(async () => 1),
        };
        const query = jest.fn(async () => []);
        const service = new LastActiveService(redis as any, { query } as any, cronLock as any);
        await service.flush();
        expect(redis.rename).not.toHaveBeenCalled();
        expect(query).toHaveBeenCalled();
    });
});
