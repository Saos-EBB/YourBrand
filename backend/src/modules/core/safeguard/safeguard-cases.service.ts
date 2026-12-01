import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { CronLockService } from '../../../common/redis/cron-lock.service';
import { loadTenantConfig } from '../../../common/tenant/tenant-config.loader';
import { ModerationService } from '../moderation/moderation.service';
import { StrikeType } from '../moderation/dto/create-strike.dto';
import { formatContext, type EvalInput } from './safeguard-rubric';
import type { DecideCaseDto } from './dto/decide-case.dto';
import { agreement, toJsonl, type LabelRow } from './safeguard-learning';

// Ab so vielen Entscheidungen und diesem Anteil Fehlalarm/zu breit wird ein Flag zum Entschaerfen vorgeschlagen
const SUGGEST_MIN_CASES = 5;
const SUGGEST_FALSE_RATE = 0.8;

export interface CaseListItem {
    id: string;
    source: 'public' | 'report';
    surface: string;
    status: 'open' | 'decided';
    subjectUserId: string;
    subjectNickname: string | null;
    reportId: string | null;
    hits: { flagId: string; category: string; weight: number }[];
    maxWeight: number;
    aiStatus: string;
    aiScore: number | null;
    aiCategory: string | null;
    modScore: number | null;
    modAction: string | null;
    createdAt: string;
    decidedAt: string | null;
}

const LIST_LIMIT = 100;

// Mod-Queue fuer Admin/Owner. Die Liste zeigt keine Inhalte; den Ausschnitt gibt es
// nur einzeln, und jedes Oeffnen und jede Entscheidung steht im admin_audit_log.
@Injectable()
export class SafeguardCasesService {
    private readonly logger = new Logger(SafeguardCasesService.name);

    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        private readonly moderation: ModerationService,
        private readonly cronLock: CronLockService,
    ) { }

    // Offene: hoechster Score zuerst, Faelle ohne Score (JEV laeuft noch oder aus) oben,
    // dann die aeltesten. Entschiedene: neueste zuerst.
    async list(status: 'open' | 'decided'): Promise<CaseListItem[]> {
        const order = status === 'open'
            ? 'c.ai_score DESC NULLS FIRST, c.max_weight DESC, c.created_at ASC'
            : 'c.decided_at DESC';
        const rows = await this.dataSource.query(
            `SELECT c.id, c.source, c.surface, c.status, c.subject_user_id, p.nickname, c.report_id, c.hits, c.max_weight,
                    c.ai_status, c.ai_score, c.ai_category, c.mod_score, c.mod_action, c.created_at, c.decided_at
               FROM safeguard_cases c LEFT JOIN profiles p ON p.user_id = c.subject_user_id
              WHERE c.status = $1
              ORDER BY ${order}
              LIMIT ${LIST_LIMIT}`,
            [status],
        );
        return rows.map((r: any) => ({
            id: r.id,
            source: r.source,
            surface: r.surface,
            status: r.status,
            subjectUserId: r.subject_user_id,
            subjectNickname: r.nickname ?? null,
            reportId: r.report_id,
            hits: (r.hits ?? []).map((h: any) => ({ flagId: h.flagId, category: h.category, weight: h.weight })),
            maxWeight: r.max_weight,
            aiStatus: r.ai_status,
            aiScore: r.ai_score,
            aiCategory: r.ai_category,
            modScore: r.mod_score,
            modAction: r.mod_action,
            createdAt: new Date(r.created_at).toISOString(),
            decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
        }));
    }

    async openCount(): Promise<{ open: number; urgent: number }> {
        const [r] = await this.dataSource.query(
            `SELECT count(*)::int AS open, count(*) FILTER (WHERE ai_score >= 4 OR (ai_score IS NULL AND max_weight >= 4))::int AS urgent
               FROM safeguard_cases WHERE status = 'open'`,
        );
        return { open: r?.open ?? 0, urgent: r?.urgent ?? 0 };
    }

    async get(adminId: string, id: string) {
        const [r] = await this.dataSource.query(
            `SELECT c.*, p.nickname FROM safeguard_cases c LEFT JOIN profiles p ON p.user_id = c.subject_user_id WHERE c.id = $1`,
            [id],
        );
        if (!r) throw new NotFoundException('Fall nicht gefunden');
        await this.audit(adminId, 'safeguard.case.view', r.subject_user_id, { caseId: id });
        return {
            id: r.id,
            source: r.source,
            surface: r.surface,
            status: r.status,
            subjectUserId: r.subject_user_id,
            subjectNickname: r.nickname ?? null,
            reportId: r.report_id,
            // null = Aufbewahrungsfrist abgelaufen
            snippet: r.snippet,
            hits: r.hits,
            facts: r.facts,
            maxWeight: r.max_weight,
            aiStatus: r.ai_status,
            aiScore: r.ai_score,
            aiCategory: r.ai_category,
            aiModel: r.ai_model,
            modScore: r.mod_score,
            modCategory: r.mod_category,
            modAction: r.mod_action,
            modNote: r.mod_note,
            flagsTooBroad: r.flags_too_broad,
            createdAt: new Date(r.created_at).toISOString(),
            decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
        };
    }

    // Urteil speichern: Fall schliessen, Loeschfrist setzen, Lernbeispiel anlegen.
    // warning bei Meldungen = Strike "warning" im bestehenden System. ban fuehrt das
    // Frontend ueber die Nutzerverwaltung aus (BanModal), hier wird es nur vermerkt.
    async decide(adminId: string, id: string, dto: DecideCaseDto): Promise<{ id: string; status: 'decided' }> {
        const retentionDays = loadTenantConfig().safeguard.retentionDays;
        const c = updatedRows(await this.dataSource.query(
            `UPDATE safeguard_cases
                SET status = 'decided', mod_score = $2, mod_category = $3, mod_action = $4, mod_note = $5,
                    flags_too_broad = $6, mod_id = $7, decided_at = now(), purge_at = now() + make_interval(days => $8)
              WHERE id = $1 AND status = 'open'
              RETURNING id, source, surface, report_id, subject_user_id, snippet, hits, facts, ai_score, ai_category`,
            [id, dto.score, dto.category ?? null, dto.action, dto.note?.trim() || null, dto.flagsTooBroad ?? [], adminId, retentionDays],
        ))[0];
        if (!c) {
            const [exists] = await this.dataSource.query('SELECT status FROM safeguard_cases WHERE id = $1', [id]);
            if (!exists) throw new NotFoundException('Fall nicht gefunden');
            throw new ConflictException('Fall ist schon entschieden');
        }

        if (c.snippet) {
            const input: EvalInput = { source: c.source, surface: c.surface, snippet: c.snippet, hits: c.hits, facts: c.facts ?? {} };
            await this.dataSource.query(
                `INSERT INTO safeguard_labels (case_id, source, surface, context, hits, ai_score, ai_category, mod_score, mod_category)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                [c.id, c.source, c.surface, formatContext(input), JSON.stringify(c.hits), c.ai_score, c.ai_category, dto.score, dto.category ?? null],
            );
        }

        if (dto.action === 'warning' && c.report_id) {
            const reason = dto.note?.trim() && dto.note.trim().length >= 10 ? dto.note.trim() : `Schutz-Moderation: Verwarnung (Stufe ${dto.score})`;
            await this.moderation.createStrike(adminId, { user_id: c.subject_user_id, report_id: c.report_id, type: StrikeType.WARNING, reason });
        }

        await this.audit(adminId, 'safeguard.case.decide', c.subject_user_id, {
            caseId: id, score: dto.score, action: dto.action, aiScore: c.ai_score, flagsTooBroad: dto.flagsTooBroad ?? [],
        });
        return { id, status: 'decided' };
    }

    // Minderjaehrig oder als schutzbeduerftig markiert (bekommt den Schutzhinweis)
    async isProtected(userId: string): Promise<boolean> {
        const [r] = await this.dataSource.query(
            `SELECT u.vulnerable_flag OR COALESCE(p.birthdate > (now() - interval '18 years')::date, false) AS protected
               FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`,
            [userId],
        );
        return !!r?.protected;
    }

    // Wie gut trifft JEV die Mods (letzte 90 Tage), und welche Flags schlagen grundlos an?
    async stats() {
        const pairs: { ai: number | null; mod: number }[] = await this.dataSource.query(
            `SELECT ai_score AS ai, mod_score AS mod FROM safeguard_labels WHERE created_at > now() - interval '90 days'`,
        );
        const flags: { flag_id: string; cases: number; harmless: number; too_broad: number; avg_mod: string | null }[] = await this.dataSource.query(
            `SELECT h->>'flagId' AS flag_id, count(*)::int AS cases,
                    count(*) FILTER (WHERE c.mod_score = 0)::int AS harmless,
                    count(*) FILTER (WHERE (h->>'flagId') = ANY(c.flags_too_broad))::int AS too_broad,
                    round(avg(c.mod_score), 2)::text AS avg_mod
               FROM safeguard_cases c CROSS JOIN LATERAL jsonb_array_elements(c.hits) h
              WHERE c.status = 'decided'
              GROUP BY 1 ORDER BY 3 DESC, 2 DESC`,
        );
        return {
            agreement: agreement(pairs.map((p) => ({ ai: p.ai === null ? null : Number(p.ai), mod: Number(p.mod) }))),
            flags: flags.map((f) => {
                const falseRate = f.cases ? Math.max(f.harmless, f.too_broad) / f.cases : 0;
                return {
                    flagId: f.flag_id,
                    cases: f.cases,
                    harmless: f.harmless,
                    tooBroad: f.too_broad,
                    avgModScore: f.avg_mod === null ? null : Number(f.avg_mod),
                    suggestDisarm: f.cases >= SUGGEST_MIN_CASES && falseRate >= SUGGEST_FALSE_RATE,
                };
            }),
        };
    }

    // Alle Lernbeispiele als JSONL (Prompt im Betriebsformat + richtiger Buchstabe), fuer Fine-Tuning
    async exportLabels(ownerId: string): Promise<string> {
        const rows: LabelRow[] = await this.dataSource.query(
            'SELECT context, ai_score, mod_score, mod_category, created_at FROM safeguard_labels ORDER BY created_at',
        );
        await this.audit(ownerId, 'safeguard.labels.export', null, { count: rows.length });
        return toJsonl(rows);
    }

    // Ausschnitte nach Ablauf der Frist loeschen (Fall und Urteil bleiben fuer die Statistik)
    @Cron('30 3 * * *')
    async purge(): Promise<void> {
        await this.cronLock.runOnce('safeguard:purge', 60 * 60_000, async () => {
            const rows = updatedRows(await this.dataSource.query(
                `UPDATE safeguard_cases SET snippet = NULL WHERE purge_at < now() AND snippet IS NOT NULL RETURNING id`,
            ));
            if (rows.length) this.logger.log(`${rows.length} Ausschnitt(e) nach Ablauf der Frist geloescht`);
        });
    }

    private async audit(actorId: string, action: string, targetUserId: string | null, details: Record<string, unknown>): Promise<void> {
        try {
            await this.dataSource.query(
                'INSERT INTO admin_audit_log (actor_id, action, target_user_id, details) VALUES ($1, $2, $3, $4)',
                [actorId, action, targetUserId, JSON.stringify(details)],
            );
        } catch (err) {
            this.logger.error(`Audit-Log ${action} nicht geschrieben`, err as Error);
        }
    }
}

// TypeORM (postgres) liefert bei UPDATE/DELETE ... RETURNING [rows, affectedCount] statt nur rows
function updatedRows<T = any>(result: unknown): T[] {
    if (Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') return result[0] as T[];
    return (result as T[]) ?? [];
}
