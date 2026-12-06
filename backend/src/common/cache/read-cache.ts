import { Global, Inject, Injectable, Module } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { redisOr } from '../redis/redis-fail-open';

/**
 * Cache-Regel (aus YourBrand.0.1, E17/E40) – gilt fuer alles, was ueber ReadCache laeuft:
 *
 *  1. Nur fremde Daten (Listen, fremde Profile, Dashboards, Zaehler). Sie duerfen bis zu
 *     MAX_STALE_S Sekunden alt sein. Laengere TTL wirft einen Fehler.
 *  2. Eigene Daten (/me, eigene Einstellungen, eigene Coins …) nie aus dem Cache: der User sieht
 *     eigene Aenderungen sofort ("read-your-writes"). Schreib-Endpoints liefern das frische Objekt zurueck.
 *  3. Ablauf nur per TTL, keine Invalidierungs-Logik. Wer sofortige Aktualitaet braucht, cacht nicht.
 *  4. Schalter READ_CACHE=off umgeht den Cache komplett (Lasttest mit/ohne messen).
 *
 * Technik: Wert als JSON in Redis (alle Instanzen teilen ihn, Mandanten-Prefix kommt vom Client),
 * gleichzeitige Fehlschlaege laden pro Instanz nur einmal, Redis weg = direkt laden (fail-open).
 * Ein Fehler beim Laden wird nicht gecacht. Achtung JSON: Date kommt als String zurueck.
 *
 * Bewusste Ausnahmen mit eigener Logik: Discover-Deck (matching/deck-cache.ts, 5 min, wird beim Swipen
 * verbraucht und bei Profilaenderung verworfen), System-Settings (60 s, beim Schreiben verworfen),
 * User-Status im JwtGuard (jwt-verify.helper.ts, Bann setzt den Schluessel aktiv).
 */
export const MAX_STALE_S = 60;
const KEY_PREFIX = 'rc:';

export function readCacheEnabled(): boolean {
    return (process.env.READ_CACHE ?? 'on').toLowerCase() !== 'off';
}

@Injectable()
export class ReadCache {
    private readonly inflight = new Map<string, Promise<unknown>>();

    constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) { }

    async get<T>(key: string, ttlS: number, load: () => Promise<T>): Promise<T> {
        if (!(ttlS > 0 && ttlS <= MAX_STALE_S)) {
            throw new Error(`ReadCache ${key}: TTL ${ttlS}s ausserhalb der Regel (1–${MAX_STALE_S}s)`);
        }
        if (!readCacheEnabled()) return load();

        const k = KEY_PREFIX + key;
        const hit = await redisOr(() => this.redis.get(k), null);
        if (hit !== null) return JSON.parse(hit) as T;

        const running = this.inflight.get(k) as Promise<T> | undefined;
        if (running) return running;
        const value = load()
            .then(async (v) => {
                await redisOr(() => this.redis.set(k, JSON.stringify(v), 'EX', ttlS), null);
                return v;
            })
            .finally(() => this.inflight.delete(k));
        this.inflight.set(k, value);
        return value;
    }
}

@Global()
@Module({ providers: [ReadCache], exports: [ReadCache] })
export class ReadCacheModule { }
