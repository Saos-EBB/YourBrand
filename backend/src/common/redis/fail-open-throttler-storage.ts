import { Logger } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import { redisOr } from './redis-fail-open';

const PASS: ThrottlerStorageRecord = {
  totalHits: 0,
  timeToExpire: 0,
  isBlocked: false,
  timeToBlockExpire: 0,
};

// Throttler-Zaehler in Redis, aber ohne Redis kein Totalausfall: scheitert der Zaehler, geht der Request durch.
// Ein fehlendes Rate-Limit fuer ein paar Sekunden ist billiger als eine API, die fuer jeden Request haengt.
// Ausnahme (P4A-7): strenge Limits (Login, Passwort-Reset: <= STRICT_LIMIT Treffer pro <= 60 s) fallen auf einen
// In-Memory-Zaehler pro Prozess zurueck, damit ein Redis-Ausfall Brute-Force nicht freischaltet.
const STRICT_LIMIT = 5;
const STRICT_MAX_TTL_MS = 60_000;
export class FailOpenThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger('Throttler');
  private lastWarn = 0;
  private readonly local = new Map<
    string,
    { hits: number; expiresAt: number }
  >();

  constructor(private readonly inner: ThrottlerStorage) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const record = await redisOr(
      () => this.inner.increment(key, ttl, limit, blockDuration, throttlerName),
      null,
    );
    if (record) return record;
    if (Date.now() - this.lastWarn > 10_000) {
      this.lastWarn = Date.now();
      this.logger.warn(
        'Rate-Limit-Speicher nicht erreichbar, Requests laufen ohne Limit',
      );
    }
    if (limit <= STRICT_LIMIT && ttl <= STRICT_MAX_TTL_MS)
      return this.incrementLocal(key, throttlerName, ttl, limit);
    return PASS;
  }

  private incrementLocal(
    key: string,
    name: string,
    ttl: number,
    limit: number,
  ): ThrottlerStorageRecord {
    const now = Date.now();
    if (this.local.size > 10_000) {
      for (const [k, v] of this.local)
        if (v.expiresAt <= now) this.local.delete(k);
    }
    const id = `${name}:${key}`;
    let entry = this.local.get(id);
    if (!entry || entry.expiresAt <= now) {
      entry = { hits: 0, expiresAt: now + ttl };
      this.local.set(id, entry);
    }
    entry.hits += 1;
    const timeToExpire = Math.ceil((entry.expiresAt - now) / 1000);
    const isBlocked = entry.hits > limit;
    return {
      totalHits: entry.hits,
      timeToExpire,
      isBlocked,
      timeToBlockExpire: isBlocked ? timeToExpire : 0,
    };
  }
}
