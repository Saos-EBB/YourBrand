import { Inject, Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { CronLockService } from '../redis/cron-lock.service';

const DIRTY_SET_KEY = 'last_active:dirty';
const TS_KEY_PREFIX = 'last_active:ts:';
const FLUSHING_KEY = 'last_active:flushing';
// Pro User und Instanz hoechstens ein touch() je Intervall: flush() schreibt ohnehin nur einmal pro Minute in die DB,
// haeufigere Redis-Schreibvorgaenge aendern das Ergebnis nicht (vorher 2 Redis-Befehle bei jedem Request).
const TOUCH_INTERVAL_MS = 60_000;
const TOUCH_MEMORY_MAX = 50_000;

/**
 * Batches profiles.last_active_at writes. The JWT guards call touch() on
 * every authenticated request — a Redis write instead of a Postgres UPDATE
 * per request, which used to run unbatched on the hot path of ~27 files.
 * flush() bulk-applies the pending values once a minute.
 */
@Injectable()
export class LastActiveService {
    constructor(
        @Inject(REDIS_CLIENT) private readonly redis: Redis,
        @InjectDataSource() private readonly dataSource: DataSource,
        private readonly cronLock: CronLockService,
    ) { }

    // Insertion-Order der Map = LRU: bei jedem Schreiben ans Ende, bei Ueberlauf faellt der aelteste raus
    // (vorher clear(): ab 50k aktiven Usern schrieb danach fast jeder Request wieder nach Redis)
    private readonly lastTouch = new Map<string, number>();

    private due(userId: string, now: number): boolean {
        const last = this.lastTouch.get(userId);
        if (last !== undefined && now - last < TOUCH_INTERVAL_MS) return false;
        this.lastTouch.delete(userId);
        if (this.lastTouch.size >= TOUCH_MEMORY_MAX) {
            const oldest = this.lastTouch.keys().next().value;
            if (oldest !== undefined) this.lastTouch.delete(oldest);
        }
        this.lastTouch.set(userId, now);
        return true;
    }

    async touch(userId: string): Promise<void> {
        await this.touchMany([userId]);
    }

    // Mehrere User in einem Redis-Roundtrip; der Chat-Socket meldet so alle verbundenen User auf einmal
    async touchMany(userIds: Iterable<string>): Promise<void> {
        const now = Date.now();
        const pipeline = this.redis.pipeline();
        let count = 0;
        for (const id of userIds) {
            if (!this.due(id, now)) continue;
            pipeline.set(`${TS_KEY_PREFIX}${id}`, now.toString());
            pipeline.sadd(DIRTY_SET_KEY, id);
            count++;
        }
        if (count > 0) await pipeline.exec();
    }

    @Cron(CronExpression.EVERY_MINUTE)
    async flush(): Promise<void> {
        await this.cronLock.runOnce('last-active:flush', 50_000, async () => {
            // Dirty-Set atomar wegbenennen: ein touch() waehrend des Flushs landet im neuen Set statt
            // von einem spaeteren srem mitgeloescht zu werden (vorher ging so ein Zeitstempel verloren).
            // Bleibt FLUSHING_KEY nach einem Absturz stehen, wird es beim naechsten Lauf zuerst geschrieben.
            if (!(await this.redis.exists(FLUSHING_KEY))) {
                try {
                    await this.redis.rename(DIRTY_SET_KEY, FLUSHING_KEY);
                } catch {
                    return; // kein Dirty-Set: nichts zu tun
                }
            }
            const userIds = await this.redis.smembers(FLUSHING_KEY);
            if (userIds.length === 0) {
                await this.redis.del(FLUSHING_KEY);
                return;
            }

            const timestamps = await this.redis.mget(userIds.map((id) => `${TS_KEY_PREFIX}${id}`));

            const ids: string[] = [];
            const dates: Date[] = [];
            userIds.forEach((id, i) => {
                const ts = timestamps[i];
                if (ts) {
                    ids.push(id);
                    dates.push(new Date(parseInt(ts, 10)));
                }
            });
            if (ids.length === 0) {
                await this.redis.del(FLUSHING_KEY);
                return;
            }

            await this.dataSource.query(
                `UPDATE profiles p SET last_active_at = v.ts
                 FROM (SELECT unnest($1::uuid[]) AS user_id, unnest($2::timestamptz[]) AS ts) v
                 WHERE p.user_id = v.user_id`,
                [ids, dates],
            );

            await this.redis.del(FLUSHING_KEY);
        });
    }
}
