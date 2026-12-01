import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { CronLockService } from '../../../common/redis/cron-lock.service';
import { loadTenantConfig } from '../../../common/tenant/tenant-config.loader';
import { ModerationService } from '../moderation/moderation.service';
import { StrikeType } from '../moderation/dto/create-strike.dto';
import { AdminService } from '../admin/admin.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ModuleBroker } from '../../shared/broker/module-broker';
import { APPEAL_MONTHS, removedRef, sanctionReason, sanctionReasonRef, suggestSanction, type SanctionHistory } from './safeguard-sanctions';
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

export interface DecideResult {
    id: string;
    status: 'decided';
    removed: boolean;
    // Schritte nach dem Schliessen, die nicht geklappt haben (fuer den Toast im Admin)
    problems: string[];
}


// Mod-Queue fuer Admin/Owner. Die Liste zeigt keine Inhalte; den Ausschnitt gibt es
// nur einzeln, und jedes Oeffnen und jede Entscheidung steht im admin_audit_log.
@Injectable()
export class SafeguardCasesService {
    private readonly logger = new Logger(SafeguardCasesService.name);

    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        private readonly moderation: ModerationService,
        private readonly cronLock: CronLockService,
        private readonly admin: AdminService,
        private readonly notifications: NotificationsService,
        private readonly broker: ModuleBroker,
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

    async openCount(): Promise<{ open: number; urgent: number; appeals: number }> {
        const [r] = await this.dataSource.query(
            `SELECT count(*)::int AS open, count(*) FILTER (WHERE ai_score >= 4 OR (ai_score IS NULL AND max_weight >= 4))::int AS urgent,
                    (SELECT count(*)::int FROM safeguard_appeals WHERE status = 'open') AS appeals
               FROM safeguard_cases WHERE status = 'open'`,
        );
        return { open: r?.open ?? 0, urgent: r?.urgent ?? 0, appeals: r?.appeals ?? 0 };
    }

    async get(adminId: string, id: string) {
        const [r] = await this.dataSource.query(
            `SELECT c.*, p.nickname FROM safeguard_cases c LEFT JOIN profiles p ON p.user_id = c.subject_user_id WHERE c.id = $1`,
            [id],
        );
        if (!r) throw new NotFoundException('Fall nicht gefunden');
        await this.audit(adminId, 'safeguard.case.view', r.subject_user_id, { caseId: id });
        const history = await this.history(r.subject_user_id);
        const removable = (await this.removalTarget(r)) !== null;
        const score = r.ai_score ?? null;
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
            modDuration: r.mod_duration,
            contentRemoved: r.content_removed,
            flagsTooBroad: r.flags_too_broad,
            createdAt: new Date(r.created_at).toISOString(),
            decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
            // Fuer die Stufen-Auswahl: Vorgeschichte, ob der Inhalt entfernbar ist, Vorschlag nach JEV-Score
            history,
            removable,
            suggestion: score === null ? null : suggestSanction(score, r.ai_category, history, removable),
        };
    }

    // Strikes der letzten 12 Monate (Verwarnungen, Sperren), dauerhafte Banns jemals; ist gerade gesperrt?
    async history(userId: string): Promise<SanctionHistory & { banned: boolean }> {
        const [h] = await this.dataSource.query(
            `SELECT count(*) FILTER (WHERE s.type = 'warning' AND s.created_at > now() - interval '12 months')::int AS warnings,
                    count(*) FILTER (WHERE s.type = 'temp' AND s.created_at > now() - interval '12 months')::int AS suspensions,
                    count(*) FILTER (WHERE s.type = 'permanent')::int AS bans,
                    (SELECT is_banned FROM users WHERE id = $1) AS banned
               FROM strikes s WHERE s.user_id = $1`,
            [userId],
        );
        return { warnings: h?.warnings ?? 0, suspensions: h?.suspensions ?? 0, bans: h?.bans ?? 0, banned: !!h?.banned };
    }

    // Was beim Entfernen geloescht wird: bei Meldungen die gemeldete Nachricht, sonst der gespeicherte Text
    async removalTarget(c: { surface: string; ref_id: string | null; report_id: string | null }): Promise<{ surface: string; refId: string } | null> {
        if (c.surface === 'chat') {
            if (!c.report_id || !this.broker.canRemoveContent('chat')) return null;
            const [rep] = await this.dataSource.query('SELECT message_id FROM reports WHERE id = $1', [c.report_id]);
            return rep?.message_id ? { surface: 'chat', refId: rep.message_id } : null;
        }
        if (!c.ref_id || !this.broker.canRemoveContent(c.surface)) return null;
        return { surface: c.surface, refId: c.ref_id };
    }

    // Urteil speichern: Fall schliessen, Loeschfrist setzen, Lernbeispiel anlegen, dann die
    // Massnahme ausfuehren (Stufen siehe safeguard-sanctions.ts). Sperren laufen ueber denselben
    // Weg wie in der Nutzerverwaltung (Benachrichtigung, Mail, Audit). Klappt ein Schritt nach dem
    // Schliessen nicht, steht er in problems, der Fall bleibt entschieden.
    async decide(adminId: string, id: string, dto: DecideCaseDto, adminRole = 'admin'): Promise<DecideResult> {
        if (dto.action === 'suspend' && !dto.duration) throw new BadRequestException('Dauer der Sperre fehlt');
        if (dto.category === 'selbstgefaehrdung' && dto.action !== 'none') {
            throw new BadRequestException('Selbstgefährdung wird nicht bestraft – bitte Hilfe anbieten statt Maßnahme');
        }
        if (dto.action === 'suspend' || dto.action === 'ban') await this.assertCanSuspend(id, adminId, adminRole);

        const retentionDays = loadTenantConfig().safeguard.retentionDays;
        const c = updatedRows(await this.dataSource.query(
            `UPDATE safeguard_cases
                SET status = 'decided', mod_score = $2, mod_category = $3, mod_action = $4, mod_note = $5,
                    flags_too_broad = $6, mod_id = $7, decided_at = now(), purge_at = now() + make_interval(days => $8),
                    mod_duration = $9
              WHERE id = $1 AND status = 'open'
              RETURNING id, source, surface, ref_id, report_id, subject_user_id, snippet, hits, facts, ai_score, ai_category`,
            [id, dto.score, dto.category ?? null, dto.action, dto.note?.trim() || null, dto.flagsTooBroad ?? [], adminId, retentionDays,
                dto.action === 'suspend' ? dto.duration : null],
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

        // reason: Deutsch, verbindlich (Strike, Sperrgrund, Mail). reasonRef: Uebersetzung in der App.
        const reason = sanctionReason(dto.category);
        const reasonRef = sanctionReasonRef(dto.category);
        const problems: string[] = [];
        let removed = false;
        if (dto.removeContent) {
            try {
                const target = await this.removalTarget(c);
                if (!target) {
                    problems.push('Inhalt lässt sich hier nicht entfernen');
                } else {
                    const result = await this.broker.removeContent(target.surface, target.refId);
                    removed = result.removed;
                    if (removed) {
                        await this.dataSource.query('UPDATE safeguard_cases SET content_removed = true, removed_value = $2 WHERE id = $1', [c.id, result.previous ?? null]);
                        await this.notifications.notifyContentRemoved(c.subject_user_id, removedRef(c.surface), reasonRef, c.id);
                    } else {
                        problems.push('Inhalt war schon entfernt');
                    }
                }
            } catch (err) {
                this.logger.error(`Fall ${c.id}: Inhalt nicht entfernt`, err as Error);
                problems.push('Inhalt konnte nicht entfernt werden');
            }
        }

        let strikeId: string | null = null;
        try {
            if (dto.action === 'warning') {
                const strike = await this.moderation.createStrike(adminId, { user_id: c.subject_user_id, report_id: c.report_id, type: StrikeType.WARNING, reason }, { notify: false });
                strikeId = strike?.id ?? null;
                await this.notifications.notifyWarning(c.subject_user_id, reasonRef, c.id);
            } else if (dto.action === 'suspend' || dto.action === 'ban') {
                await this.admin.banUser(adminId, adminRole, c.subject_user_id, {
                    duration: dto.action === 'ban' ? 'permanent' : dto.duration!,
                    reason,
                    ...(c.report_id ? { report_id: c.report_id } : {}),
                }, reasonRef, c.id);
                // banUser gibt den Strike nicht zurueck: der juengste dieses Admins fuer die Person
                const [s] = await this.dataSource.query(
                    `SELECT id FROM strikes WHERE user_id = $1 AND issued_by = $2 AND type <> 'warning' ORDER BY created_at DESC LIMIT 1`,
                    [c.subject_user_id, adminId],
                );
                strikeId = s?.id ?? null;
            }
        } catch (err) {
            this.logger.error(`Fall ${c.id}: Massnahme ${dto.action} fehlgeschlagen`, err as Error);
            problems.push(`Maßnahme fehlgeschlagen: ${(err as Error).message}`);
        }

        // Einschraenkung = Massnahme oder entfernter Inhalt: Begruendung abrufbar, Widerspruch 6 Monate (DSA Art. 17, 20)
        const restricted = dto.action !== 'none' || removed;
        await this.dataSource.query(
            `UPDATE safeguard_cases SET strike_id = $2, appeal_until = CASE WHEN $3 THEN now() + interval '${APPEAL_MONTHS} months' END WHERE id = $1`,
            [c.id, strikeId, restricted],
        );

        // Meldende Person erfaehrt das Ergebnis ihrer Meldung (DSA Art. 16 Abs. 5), ohne Details zur anderen Person
        if (c.report_id) {
            try {
                const [rep] = await this.dataSource.query('SELECT reporter_id FROM reports WHERE id = $1', [c.report_id]);
                if (rep?.reporter_id) await this.notifications.notifyReportReviewed(rep.reporter_id, restricted);
            } catch (err) {
                this.logger.error(`Fall ${c.id}: Meldende Person nicht benachrichtigt`, err as Error);
            }
        }

        await this.audit(adminId, 'safeguard.case.decide', c.subject_user_id, {
            caseId: id, score: dto.score, action: dto.action, duration: dto.duration ?? null, removeContent: !!dto.removeContent,
            removed, aiScore: c.ai_score, flagsTooBroad: dto.flagsTooBroad ?? [],
        });
        return { id, status: 'decided', removed, problems };
    }

    // Vor dem Schliessen pruefen, damit ein Fall nicht entschieden ist, ohne dass die Sperre greift
    private async assertCanSuspend(caseId: string, adminId: string, adminRole: string): Promise<void> {
        const [u] = await this.dataSource.query(
            `SELECT u.id, u.role, u.is_banned FROM safeguard_cases c JOIN users u ON u.id = c.subject_user_id WHERE c.id = $1`,
            [caseId],
        );
        if (!u) return; // unbekannter Fall: 404 kommt beim Schliessen
        if (u.id === adminId) throw new BadRequestException('Du kannst dich nicht selbst sperren');
        if (u.role === 'owner') throw new ForbiddenException('Owner-Konten können nicht gesperrt werden');
        if (u.role === 'admin' && adminRole !== 'owner') throw new ForbiddenException('Admins können keine anderen Admins sperren');
        if (u.is_banned) throw new BadRequestException('Die Person ist bereits gesperrt');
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
            // Ausschnitt nach der Frist weg, ausser ein Widerspruch laeuft noch (dann braucht ihn die Pruefung)
            const rows = updatedRows(await this.dataSource.query(
                `UPDATE safeguard_cases c SET snippet = NULL
                  WHERE c.purge_at < now() AND c.snippet IS NOT NULL
                    AND NOT EXISTS (SELECT 1 FROM safeguard_appeals a WHERE a.case_id = c.id AND a.status = 'open')
              RETURNING c.id`,
            ));
            if (rows.length) this.logger.log(`${rows.length} Ausschnitt(e) nach Ablauf der Frist geloescht`);
            // Entfernter Profiltext: nur fuer die Wiederherstellung, bis die Widerspruchsfrist vorbei ist
            await this.dataSource.query(
                `UPDATE safeguard_cases c SET removed_value = NULL
                  WHERE c.removed_value IS NOT NULL AND (c.appeal_until IS NULL OR c.appeal_until < now())
                    AND NOT EXISTS (SELECT 1 FROM safeguard_appeals a WHERE a.case_id = c.id AND a.status = 'open')`,
            );
            // Widerspruchstexte nach der Frist (die Entscheidung selbst bleibt fuer die Nachweispflicht)
            await this.dataSource.query(`UPDATE safeguard_appeals SET text = NULL WHERE purge_at < now() AND text IS NOT NULL`);
        });
    }

    async audit(actorId: string, action: string, targetUserId: string | null, details: Record<string, unknown>): Promise<void> {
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
export function updatedRows<T = any>(result: unknown): T[] {
    if (Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') return result[0] as T[];
    return (result as T[]) ?? [];
}
