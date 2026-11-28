import { DataSource } from 'typeorm';
import Redis from 'ioredis';
import { Request } from 'express';
import { redisOr } from '../redis/redis-fail-open';
import { bannedKey } from '../redis/ban-list.service';

const USER_EXISTS_TTL_SECONDS = 15 * 60;

export function extractToken(request: Request): string | null {
    const auth = request.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return null;
    return auth.split(' ')[1];
}

export const roleKey = (userId: string) => `user:role:${userId}`;

export type UserState = { status: 'ok' | 'missing' | 'banned'; role: string | null };

/**
 * Cached against Redis with a 15 min TTL instead of a SELECT EXISTS on every
 * authenticated request — this sits on the hot path of ~27 files. Accepted
 * tradeoff: a deleted user can stay "valid" for up to 15 minutes. Banned users
 * are caught immediately via the ban list (BanListService), read in the same
 * round trip.
 *
 * Die Rolle kommt aus demselben Cache (bzw. der DB), nie aus dem Token (P4A-6):
 * ein entzogenes Admin-Recht wirkt sofort, weil setUserRole den Eintrag loescht.
 */
export async function userStateCached(
    userId: string,
    redis: Redis,
    dataSource: DataSource,
): Promise<UserState> {
    const cacheKey = `user:exists:${userId}`;
    // Redis ist hier nur Cache: faellt es aus, entscheidet die DB-Abfrage (fail-open, ohne Sperrliste).
    const [cached, banned, role] = await redisOr(
        () => redis.mget(cacheKey, bannedKey(userId), roleKey(userId)),
        [null, null, null] as (string | null)[],
    );
    if (banned !== null) return { status: 'banned', role: null };
    if (cached === '0') return { status: 'missing', role: null };
    if (cached === '1' && role) return { status: 'ok', role };

    const rows = await dataSource.query(
        'SELECT role, (is_banned AND (ban_expires_at IS NULL OR ban_expires_at > NOW())) AS banned FROM users WHERE id = $1 AND deleted_at IS NULL',
        [userId],
    );
    const exists = rows.length > 0;
    // Redis weg (Sperrliste nicht lesbar): der Bann kommt aus der DB (P4A-7)
    if (exists && rows[0].banned === true) return { status: 'banned', role: null };
    const dbRole: string | null = exists ? String(rows[0].role) : null;
    await redisOr(async () => {
        await redis.set(cacheKey, exists ? '1' : '0', 'EX', USER_EXISTS_TTL_SECONDS);
        if (dbRole) await redis.set(roleKey(userId), dbRole, 'EX', USER_EXISTS_TTL_SECONDS);
    }, null);
    return exists ? { status: 'ok', role: dbRole } : { status: 'missing', role: null };
}

export async function userStatusCached(
    userId: string,
    redis: Redis,
    dataSource: DataSource,
): Promise<'ok' | 'missing' | 'banned'> {
    return (await userStateCached(userId, redis, dataSource)).status;
}
