import { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import type { Cluster, Redis } from 'ioredis';

// Redis-Speicher fuer den @nestjs/throttler. Ersetzt @nest-lab/throttler-storage-redis (MIT, v1.2.0), dessen
// Peer-Range nur bis NestJS 11 reicht. Das Paket war ein einziges Lua-Skript (Credits an wyattjoh,
// https://github.com/wyattjoh/rate-limit-redis); Skript, Key-Schema ({key:name}:hits / :blocked) und Rueckgabewerte
// sind unveraendert uebernommen, damit Zaehler bei einem Rolling-Deploy alter und neuer Instanzen zusammenpassen.
// Der Client ist der geteilte REDIS_CLIENT, Verbindungsaufbau und -abbau gehoeren dem RedisModule.
const SCRIPT = `
local hitKey = KEYS[1]
local blockKey = KEYS[2]
local throttlerName = ARGV[1]
local ttl = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local blockDuration = tonumber(ARGV[4])

local totalHits = redis.call('INCR', hitKey)
local timeToExpire = redis.call('PTTL', hitKey)

if timeToExpire <= 0 then
  redis.call('PEXPIRE', hitKey, ttl)
  timeToExpire = ttl
end

local isBlocked = redis.call('GET', blockKey)
local timeToBlockExpire = 0

if isBlocked then
  timeToBlockExpire = redis.call('PTTL', blockKey)
elseif totalHits > limit then
  redis.call('SET', blockKey, 1, 'PX', blockDuration)
  isBlocked = '1'
  timeToBlockExpire = blockDuration
end

if isBlocked and timeToBlockExpire <= 0 then
  redis.call('DEL', blockKey)
  redis.call('SET', hitKey, 1, 'PX', ttl)
  totalHits = 1
  timeToExpire = ttl
  isBlocked = false
end

return { totalHits, timeToExpire, isBlocked and 1 or 0, timeToBlockExpire }
`.trim();

export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redis: Redis | Cluster) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    // Hash-Tag in {}: beide Keys landen im Cluster im selben Slot
    const hitKey = `{${key}:${throttlerName}}:hits`;
    const blockKey = `{${key}:${throttlerName}}:blocked`;
    const result: unknown = await this.redis.call(
      'eval',
      SCRIPT,
      2,
      hitKey,
      blockKey,
      throttlerName,
      ttl,
      limit,
      blockDuration,
    );
    if (!Array.isArray(result) || result.length < 4)
      throw new TypeError(
        `Unerwartete Antwort vom Rate-Limit-Skript: ${String(result)}`,
      );
    const [totalHits, timeToExpire, isBlocked, timeToBlockExpire] =
      result as unknown[];
    if (
      typeof totalHits !== 'number' ||
      typeof timeToExpire !== 'number' ||
      typeof isBlocked !== 'number' ||
      typeof timeToBlockExpire !== 'number'
    )
      throw new TypeError('Rate-Limit-Skript lieferte keine Zahlen');
    return {
      totalHits,
      timeToExpire: Math.ceil(timeToExpire / 1000),
      isBlocked: isBlocked === 1,
      timeToBlockExpire: Math.ceil(timeToBlockExpire / 1000),
    };
  }
}
