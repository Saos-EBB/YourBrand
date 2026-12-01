import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { loadTenantConfig } from '../../../common/tenant/tenant-config.loader';
import { AdminService } from '../admin/admin.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ModuleBroker } from '../../shared/broker/module-broker';
import { SafeguardCasesService } from './safeguard-cases.service';
import { sanctionReason } from './safeguard-sanctions';
import type { Who } from './safeguard-rubric';

// DSA-Pflichten gegenueber der betroffenen Person:
//   Art. 17  Begruendung jeder Einschraenkung (was, warum, wie erkannt, ob automatisiert, Rechtsbehelfe)
//   Art. 20  internes Beschwerdeverfahren: kostenlos, elektronisch, mindestens 6 Monate, Entscheidung
//            durch Menschen, begruendete Antwort, Aufhebung ohne schuldhaftes Zoegern
// DSGVO: die Person sieht nur ihre eigenen Inhalte aus dem Ausschnitt, nichts vom Gegenueber.

export interface Decision {
    id: string;
    decidedAt: string;
    surface: string;
    // Wie der Fall entstand: Meldung einer Person oder automatische Pruefung oeffentlicher Inhalte
    detection: 'report' | 'automatic';
    // Flag-Liste und KI-Vorbewertung waren beteiligt; entschieden hat immer ein Mensch
    automatedMeans: true;
    humanDecision: true;
    category: string | null;
    // Verbindlicher Grund auf Deutsch; die App zeigt zusaetzlich die Uebersetzung
    reasonDe: string;
    action: 'none' | 'warning' | 'suspend' | 'ban';
    duration: '24h' | '7d' | '30d' | null;
    contentRemoved: boolean;
    // Die eigenen Inhalte, um die es ging (null = nach der Frist geloescht)
    ownContent: string[] | null;
    appealUntil: string | null;
    canAppeal: boolean;
    appeal: { status: 'open' | 'upheld' | 'reversed'; createdAt: string; decidedAt: string | null; reply: string | null; restored: boolean | null } | null;
}

export interface AppealListItem {
    id: string;
    caseId: string;
    status: 'open' | 'upheld' | 'reversed';
    text: string | null;
    createdAt: string;
    decidedAt: string | null;
    reply: string | null;
    subjectUserId: string;
    subjectNickname: string | null;
    surface: string;
    source: 'public' | 'report';
    modScore: number | null;
    modCategory: string | null;
    modAction: string | null;
    modDuration: string | null;
    modNote: string | null;
    contentRemoved: boolean;
    // Wer den Fall entschieden hat, darf den Widerspruch nicht selbst entscheiden (ausser Owner)
    decidedByMe: boolean;
}

const RESTRICTED = `c.status = 'decided' AND (c.mod_action <> 'none' OR c.content_removed OR c.appeal_until IS NOT NULL)`;

@Injectable()
export class SafeguardAppealsService {
    private readonly logger = new Logger(SafeguardAppealsService.name);

    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        private readonly cases: SafeguardCasesService,
        private readonly admin: AdminService,
        private readonly notifications: NotificationsService,
        private readonly broker: ModuleBroker,
        private readonly eventEmitter: EventEmitter2,
    ) { }

    // ---- betroffene Person ------------------------------------------------------------

    async myDecisions(userId: string): Promise<Decision[]> {
        const rows = await this.dataSource.query(
            `SELECT c.*, a.status AS a_status, a.created_at AS a_created, a.decided_at AS a_decided, a.decision_note AS a_reply, a.restored AS a_restored
               FROM safeguard_cases c LEFT JOIN safeguard_appeals a ON a.case_id = c.id
              WHERE c.subject_user_id = $1 AND ${RESTRICTED}
              ORDER BY c.decided_at DESC LIMIT 100`,
            [userId],
        );
        return rows.map((r: any) => this.toDecision(r));
    }

    async myDecision(userId: string, caseId: string): Promise<Decision> {
        const [r] = await this.dataSource.query(
            `SELECT c.*, a.status AS a_status, a.created_at AS a_created, a.decided_at AS a_decided, a.decision_note AS a_reply, a.restored AS a_restored
               FROM safeguard_cases c LEFT JOIN safeguard_appeals a ON a.case_id = c.id
              WHERE c.id = $1 AND c.subject_user_id = $2 AND ${RESTRICTED}`,
            [caseId, userId],
        );
        // Fremde Faelle: 404 statt 403, damit sich nicht erraten laesst, ob es sie gibt
        if (!r) throw new NotFoundException('Entscheidung nicht gefunden');
        return this.toDecision(r);
    }

    async appeal(userId: string, caseId: string, text: string): Promise<Decision> {
        const d = await this.myDecision(userId, caseId);
        if (d.appeal) throw new ConflictException('Gegen diese Entscheidung hast du schon Widerspruch eingelegt');
        if (!d.canAppeal) throw new BadRequestException('Die Frist für einen Widerspruch ist abgelaufen');
        try {
            await this.dataSource.query(
                `INSERT INTO safeguard_appeals (case_id, user_id, text) VALUES ($1, $2, $3)`,
                [caseId, userId, text.trim()],
            );
        } catch (err) {
            if ((err as { driverError?: { code?: string } }).driverError?.code === '23505') {
                throw new ConflictException('Gegen diese Entscheidung hast du schon Widerspruch eingelegt');
            }
            throw err;
        }
        // Admin-Zaehler aktualisieren (wie bei neuen Faellen)
        this.eventEmitter.emit('ticket.new', {});
        return this.myDecision(userId, caseId);
    }

    private toDecision(r: any): Decision {
        const appealUntil = r.appeal_until ? new Date(r.appeal_until) : null;
        const ownContent = Array.isArray(r.snippet)
            ? (r.snippet as { who: Who; text: string; marked?: boolean }[])
                // Nur eigene Inhalte: bei Meldungen die gemeldete Nachricht, bei oeffentlichen Inhalten der Text
                .filter((l) => (r.source === 'report' ? l.who === 'A' && l.marked : l.who === 'X'))
                .map((l) => l.text)
            : null;
        return {
            id: r.id,
            decidedAt: new Date(r.decided_at).toISOString(),
            surface: r.surface,
            detection: r.source === 'report' ? 'report' : 'automatic',
            automatedMeans: true,
            humanDecision: true,
            category: r.mod_category,
            reasonDe: sanctionReason(r.mod_category),
            action: r.mod_action,
            duration: r.mod_duration,
            contentRemoved: r.content_removed,
            ownContent,
            appealUntil: appealUntil?.toISOString() ?? null,
            canAppeal: !r.a_status && !!appealUntil && appealUntil > new Date(),
            appeal: r.a_status
                ? {
                    status: r.a_status,
                    createdAt: new Date(r.a_created).toISOString(),
                    decidedAt: r.a_decided ? new Date(r.a_decided).toISOString() : null,
                    reply: r.a_reply,
                    restored: r.a_restored,
                }
                : null,
        };
    }

    // ---- Admin / Owner ----------------------------------------------------------------

    async list(adminId: string, status: 'open' | 'decided'): Promise<AppealListItem[]> {
        const rows = await this.dataSource.query(
            `SELECT a.*, c.subject_user_id, c.surface, c.source, c.mod_score, c.mod_category, c.mod_action, c.mod_duration,
                    c.mod_note, c.content_removed, c.mod_id, p.nickname
               FROM safeguard_appeals a
               JOIN safeguard_cases c ON c.id = a.case_id
          LEFT JOIN profiles p ON p.user_id = c.subject_user_id
              WHERE ${status === 'open' ? `a.status = 'open'` : `a.status <> 'open'`}
              ORDER BY ${status === 'open' ? 'a.created_at ASC' : 'a.decided_at DESC'}
              LIMIT 100`,
        );
        return rows.map((r: any) => ({
            id: r.id,
            caseId: r.case_id,
            status: r.status,
            text: r.text,
            createdAt: new Date(r.created_at).toISOString(),
            decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
            reply: r.decision_note,
            subjectUserId: r.subject_user_id,
            subjectNickname: r.nickname ?? null,
            surface: r.surface,
            source: r.source,
            modScore: r.mod_score,
            modCategory: r.mod_category,
            modAction: r.mod_action,
            modDuration: r.mod_duration,
            modNote: r.mod_note,
            contentRemoved: r.content_removed,
            decidedByMe: r.mod_id === adminId,
        }));
    }

    // Widerspruch entscheiden. reversed: Sperre aufheben, Strike loeschen, Inhalt wiederherstellen,
    // optional neue Stufe fuer das Lernbeispiel. reply geht an die Person (DSA Art. 20 Abs. 5).
    async decide(
        adminId: string,
        adminRole: string,
        appealId: string,
        dto: { outcome: 'upheld' | 'reversed'; reply: string; score?: number },
    ): Promise<{ id: string; status: 'upheld' | 'reversed'; restored: boolean | null; problems: string[] }> {
        const [a] = await this.dataSource.query(
            `SELECT a.id, a.status, a.case_id, c.subject_user_id, c.mod_id, c.mod_action, c.content_removed, c.removed_value,
                    c.strike_id, c.surface, c.ref_id, c.report_id
               FROM safeguard_appeals a JOIN safeguard_cases c ON c.id = a.case_id WHERE a.id = $1`,
            [appealId],
        );
        if (!a) throw new NotFoundException('Widerspruch nicht gefunden');
        if (a.status !== 'open') throw new ConflictException('Widerspruch ist schon entschieden');
        if (a.mod_id === adminId && adminRole !== 'owner') {
            throw new ForbiddenException('Den Widerspruch muss jemand anderes prüfen als die Person, die entschieden hat');
        }

        // Zuerst den Widerspruch beanspruchen (parallel klickende Admins)
        const retentionDays = loadTenantConfig().safeguard.retentionDays;
        const claimed = await this.dataSource.query(
            `UPDATE safeguard_appeals SET status = $2, decided_by = $3, decision_note = $4, decided_at = now(),
                    purge_at = now() + make_interval(days => $5)
              WHERE id = $1 AND status = 'open' RETURNING id`,
            [appealId, dto.outcome, adminId, dto.reply.trim(), retentionDays],
        );
        const rows = Array.isArray(claimed) && Array.isArray(claimed[0]) ? claimed[0] : claimed;
        if (!rows?.length) throw new ConflictException('Widerspruch ist schon entschieden');

        const problems: string[] = [];
        let restored: boolean | null = null;
        if (dto.outcome === 'reversed') {
            if (a.mod_action === 'suspend' || a.mod_action === 'ban') {
                try {
                    const [u] = await this.dataSource.query('SELECT is_banned FROM users WHERE id = $1', [a.subject_user_id]);
                    if (u?.is_banned) await this.admin.unbanUser(adminId, a.subject_user_id);
                } catch (err) {
                    this.logger.error(`Widerspruch ${appealId}: Sperre nicht aufgehoben`, err as Error);
                    problems.push(`Sperre nicht aufgehoben: ${(err as Error).message}`);
                }
            }
            // Strike zaehlt nicht mehr in die Vorgeschichte
            if (a.strike_id) await this.dataSource.query('DELETE FROM strikes WHERE id = $1', [a.strike_id]);
            if (a.content_removed) {
                restored = false;
                try {
                    const target = await this.cases.removalTarget(a);
                    if (target) restored = await this.broker.restoreContent(target.surface, target.refId, a.removed_value);
                } catch (err) {
                    this.logger.error(`Widerspruch ${appealId}: Inhalt nicht wiederhergestellt`, err as Error);
                }
                if (!restored) problems.push('Inhalt ließ sich nicht wiederherstellen (endgültig gelöscht oder Nickname vergeben)');
                await this.dataSource.query(
                    `UPDATE safeguard_cases SET content_removed = NOT $2, removed_value = CASE WHEN $2 THEN NULL ELSE removed_value END WHERE id = $1`,
                    [a.case_id, restored],
                );
            }
            // Korrigierte Stufe: der Fall und das Lernbeispiel bekommen sie (JEV lernt aus Fehlurteilen)
            if (dto.score !== undefined) {
                await this.dataSource.query('UPDATE safeguard_cases SET mod_score = $2 WHERE id = $1', [a.case_id, dto.score]);
                await this.dataSource.query('UPDATE safeguard_labels SET mod_score = $2 WHERE case_id = $1', [a.case_id, dto.score]);
            }
        }
        await this.dataSource.query('UPDATE safeguard_appeals SET restored = $2 WHERE id = $1', [appealId, restored]);

        await this.notifications.notifyAppealDecided(a.subject_user_id, dto.outcome === 'reversed', a.case_id);
        await this.cases.audit(adminId, 'safeguard.appeal.decide', a.subject_user_id, {
            appealId, caseId: a.case_id, outcome: dto.outcome, score: dto.score ?? null, restored,
        });
        return { id: appealId, status: dto.outcome, restored, problems };
    }
}
