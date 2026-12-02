import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { CronLockService } from '../../../common/redis/cron-lock.service';
import { loadTenantConfig } from '../../../common/tenant/tenant-config.loader';
import { SYSTEM_USER_ID } from './safeguard-appeals.service';
import { caseStatement, DsaContext, DsaStatement, mediaStatement, strikeStatement } from './dsa-statement';

// Meldet Begruendungen an die DSA-Transparenzdatenbank (Art. 24 Abs. 5 DSA).
// Aus, solange safeguard.transparencyDb nicht an ist oder DSA_TRANSPARENCY_TOKEN fehlt.
// Den Token gibt es erst nach Registrierung und Onboarding durch den Digital Services Coordinator;
// fuer die Testumgebung DSA_TRANSPARENCY_URL auf die Sandbox setzen.

const DEFAULT_URL = 'https://transparency.dsa.ec.europa.eu/api/v1';
// Entscheidungen der letzten 30 Tage nachholen (z. B. nach dem Einschalten)
const LOOKBACK_DAYS = 30;
// Strikes erst nach 10 Minuten: bis dahin haengt die Schutz-Moderation ihren Fall an (dann meldet der Fall)
const STRIKE_SETTLE_MINUTES = 10;
const BATCH = 50;
const MAX_ATTEMPTS = 10;

export interface TransparencyStatus {
    enabled: boolean;
    configured: boolean;
    pending: number;
    sent: number;
    failed: { puid: string; error: string | null; createdAt: string }[];
}

@Injectable()
export class SafeguardTransparencyService {
    private readonly logger = new Logger(SafeguardTransparencyService.name);

    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        private readonly cronLock: CronLockService,
    ) { }

    private enabled(): boolean {
        return loadTenantConfig().safeguard.transparencyDb;
    }

    private context(): DsaContext {
        const app = process.env.APP_URL?.replace(/\/$/, '');
        return { territorialScope: loadTenantConfig().safeguard.territorialScope, termsUrl: app ? `${app}/agb` : null };
    }

    @Cron('*/10 * * * *')
    async tick(): Promise<void> {
        if (!this.enabled() || !process.env.DSA_TRANSPARENCY_TOKEN) return;
        await this.cronLock.runOnce('safeguard:transparency', 9 * 60_000, async () => {
            await this.collect();
            await this.send();
        });
    }

    // Neue meldepflichtige Entscheidungen als Meldung vormerken
    async collect(): Promise<number> {
        const ctx = this.context();
        const cases = await this.dataSource.query(
            `SELECT c.id, c.source, c.surface, c.mod_category, c.mod_action, c.mod_duration, c.content_removed, c.created_at, c.decided_at
               FROM safeguard_cases c
              WHERE c.status = 'decided' AND c.decided_at > now() - make_interval(days => $1)
                AND (c.mod_action IN ('suspend', 'ban') OR c.content_removed)
                AND NOT EXISTS (SELECT 1 FROM dsa_statements d WHERE d.puid = 'case-' || c.id)`,
            [LOOKBACK_DAYS],
        );
        const strikes = await this.dataSource.query(
            `SELECT s.id, s.type::text AS type, s.report_id, s.issued_by = $3::uuid AS automatic, s.created_at, s.expires_at
               FROM strikes s
              WHERE s.type <> 'warning'
                AND s.created_at > now() - make_interval(days => $1)
                AND s.created_at < now() - make_interval(mins => $2)
                AND NOT EXISTS (SELECT 1 FROM safeguard_cases c WHERE c.strike_id = s.id)
                AND NOT EXISTS (SELECT 1 FROM dsa_statements d WHERE d.puid = 'strike-' || s.id)`,
            [LOOKBACK_DAYS, STRIKE_SETTLE_MINUTES, SYSTEM_USER_ID],
        );
        const media = await this.dataSource.query(
            `SELECT m.id, m.file_type::text AS file_type, m.uploaded_at, m.reviewed_at
               FROM media_uploads m
              WHERE m.moderation_status = 'rejected' AND m.reviewed_by IS NOT NULL AND m.review_rejected_reason IS NOT NULL
                AND m.reviewed_at > now() - make_interval(days => $1)
                AND NOT EXISTS (SELECT 1 FROM dsa_statements d WHERE d.puid = 'media-' || m.id)`,
            [LOOKBACK_DAYS],
        );
        const statements: { kind: 'case' | 'strike' | 'media'; ref: string; st: DsaStatement }[] = [];
        for (const c of cases) {
            const st = caseStatement(c, ctx);
            if (st) statements.push({ kind: 'case', ref: c.id, st });
        }
        for (const s of strikes) {
            const st = strikeStatement(s, ctx);
            if (st) statements.push({ kind: 'strike', ref: s.id, st });
        }
        for (const m of media) statements.push({ kind: 'media', ref: m.id, st: mediaStatement(m, ctx) });
        for (const { kind, ref, st } of statements) {
            await this.dataSource.query(
                `INSERT INTO dsa_statements (puid, kind, ref_id, payload) VALUES ($1, $2, $3, $4) ON CONFLICT (puid) DO NOTHING`,
                [st.puid, kind, ref, JSON.stringify(st)],
            );
        }
        return statements.length;
    }

    // Vorgemerkte Meldungen einzeln senden (einfachere Fehlerbehandlung als der Batch-Endpunkt)
    async send(): Promise<{ sent: number; failed: number; retry: number }> {
        const token = process.env.DSA_TRANSPARENCY_TOKEN;
        const url = (process.env.DSA_TRANSPARENCY_URL || DEFAULT_URL).replace(/\/$/, '');
        const result = { sent: 0, failed: 0, retry: 0 };
        if (!token) return result;
        const rows: { puid: string; payload: DsaStatement; attempts: number }[] = await this.dataSource.query(
            `SELECT puid, payload, attempts FROM dsa_statements WHERE status = 'pending' AND next_attempt_at <= now()
              ORDER BY created_at LIMIT $1`,
            [BATCH],
        );
        for (const row of rows) {
            let status = 0;
            let body: any = null;
            try {
                const res = await fetch(`${url}/statement`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
                    body: JSON.stringify(row.payload),
                    signal: AbortSignal.timeout(20_000),
                });
                status = res.status;
                body = await res.json().catch(() => null);
            } catch (err) {
                body = { message: (err as Error).message };
            }

            if (status === 201) {
                await this.mark(row.puid, 'sent', null, body?.uuid ?? null);
                result.sent++;
            } else if (status === 422 && body?.errors?.puid && body?.existing?.uuid) {
                // Schon gemeldet (z. B. Antwort beim letzten Mal verloren)
                await this.mark(row.puid, 'sent', null, body.existing.uuid);
                result.sent++;
            } else if (status === 422 || status === 400) {
                // Inhaltlich abgelehnt: Wiederholen hilft nicht, Owner sieht den Fehler
                const error = JSON.stringify(body?.errors ?? body?.message ?? body).slice(0, 2000);
                this.logger.warn(`Transparenzdatenbank lehnt ${row.puid} ab: ${error}`);
                await this.mark(row.puid, 'failed', error, null);
                result.failed++;
            } else {
                // 401, 429, 5xx, Netzwerk: spaeter erneut, mit wachsendem Abstand
                const attempts = row.attempts + 1;
                const error = `HTTP ${status || '-'}: ${String(body?.message ?? '').slice(0, 500)}`;
                await this.dataSource.query(
                    `UPDATE dsa_statements SET attempts = $2, last_error = $3,
                            status = CASE WHEN $2 >= $4 THEN 'failed' ELSE 'pending' END,
                            next_attempt_at = now() + make_interval(mins => 10 * power(2, LEAST($2, 8))::int)
                      WHERE puid = $1`,
                    [row.puid, attempts, error, MAX_ATTEMPTS],
                );
                result.retry++;
                // Token falsch oder Dienst weg: Rest dieses Laufs sparen
                if (status === 401 || status === 0 || status >= 500) break;
            }
        }
        return result;
    }

    private async mark(puid: string, status: 'sent' | 'failed', error: string | null, uuid: string | null): Promise<void> {
        await this.dataSource.query(
            `UPDATE dsa_statements SET status = $2, last_error = $3, sor_uuid = $4, attempts = attempts + 1,
                    sent_at = CASE WHEN $2 = 'sent' THEN now() END
              WHERE puid = $1`,
            [puid, status, error, uuid],
        );
    }

    async status(): Promise<TransparencyStatus> {
        const [counts] = await this.dataSource.query(
            `SELECT count(*) FILTER (WHERE status = 'pending')::int AS pending, count(*) FILTER (WHERE status = 'sent')::int AS sent
               FROM dsa_statements`,
        );
        const failed = await this.dataSource.query(
            `SELECT puid, last_error, created_at FROM dsa_statements WHERE status = 'failed' ORDER BY created_at DESC LIMIT 50`,
        );
        return {
            enabled: this.enabled(),
            configured: !!process.env.DSA_TRANSPARENCY_TOKEN,
            pending: counts?.pending ?? 0,
            sent: counts?.sent ?? 0,
            failed: failed.map((f: any) => ({ puid: f.puid, error: f.last_error, createdAt: new Date(f.created_at).toISOString() })),
        };
    }

    // Abgelehnte Meldung neu aufbauen und erneut senden (Owner), z. B. nach einer Korrektur der Zuordnung.
    // Loeschen genuegt: der naechste Lauf baut sie neu, solange die Entscheidung im Nachholzeitraum liegt.
    async retry(puid: string): Promise<boolean> {
        const rows = await this.dataSource.query(`DELETE FROM dsa_statements WHERE puid = $1 AND status = 'failed' RETURNING puid`, [puid]);
        const list = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows;
        return !!list?.length;
    }
}
