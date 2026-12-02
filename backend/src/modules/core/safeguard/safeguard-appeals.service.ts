import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { loadTenantConfig } from '../../../common/tenant/tenant-config.loader';
import { AdminService } from '../admin/admin.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ModuleBroker } from '../../shared/broker/module-broker';
import { SafeguardCasesService } from './safeguard-cases.service';
import { APPEAL_MONTHS, sanctionReason } from './safeguard-sanctions';
import type { Who } from './safeguard-rubric';

// DSA-Pflichten gegenueber der betroffenen Person:
//   Art. 17  Begruendung jeder Einschraenkung (was, warum, wie erkannt, ob automatisiert, Rechtsbehelfe)
//   Art. 20  internes Beschwerdeverfahren: kostenlos, elektronisch, mindestens 6 Monate, Entscheidung
//            durch Menschen, begruendete Antwort, Aufhebung ohne schuldhaftes Zoegern
// DSGVO: die Person sieht nur ihre eigenen Inhalte aus dem Ausschnitt, nichts vom Gegenueber.
//
// Zwei Arten von Entscheidungen:
//   case    Fall der Schutz-Moderation (safeguard_cases)
//   strike  Sperre oder Verwarnung aus der Nutzerverwaltung bzw. Meldungs-Queue (strikes ohne Fall),
//           auch die automatische Sperre nach mehreren Meldungen (issued_by = System)
//   media   von einem Admin abgelehntes Bild oder Sprachaufnahme (Vorab-Pruefung). Ersetzte Fotos und
//           Verarbeitungsfehler stehen auch auf "rejected", haben aber weder reviewed_by noch Grund.

// Pseudo-Nutzer fuer automatische Strikes (migrations/002_seed_system_user.sql)
export const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000';

export interface Decision {
    id: string;
    kind: 'case' | 'strike' | 'media';
    decidedAt: string;
    surface: string;
    // Wie der Fall entstand: Meldung, automatische Pruefung, oder vom Team selbst
    detection: 'report' | 'automatic' | 'staff' | 'premod';
    // Waren automatisierte Mittel beteiligt? Hat ein Mensch entschieden?
    automatedMeans: boolean;
    humanDecision: boolean;
    category: string | null;
    // Verbindlicher Grund auf Deutsch; bei Strikes der Freitext des Teams
    reasonDe: string;
    action: 'none' | 'warning' | 'suspend' | 'ban';
    duration: '24h' | '7d' | '30d' | null;
    // Ende einer befristeten Sperre aus der Nutzerverwaltung
    until: string | null;
    contentRemoved: boolean;
    // Die eigenen Inhalte, um die es ging (null = nicht (mehr) gespeichert)
    ownContent: string[] | null;
    appealUntil: string | null;
    canAppeal: boolean;
    appeal: { status: 'open' | 'upheld' | 'reversed'; createdAt: string; decidedAt: string | null; reply: string | null; restored: boolean | null } | null;
}

export interface AppealListItem {
    id: string;
    kind: 'case' | 'strike' | 'media';
    caseId: string | null;
    status: 'open' | 'upheld' | 'reversed';
    text: string | null;
    createdAt: string;
    decidedAt: string | null;
    reply: string | null;
    subjectUserId: string;
    subjectNickname: string | null;
    surface: string;
    source: 'public' | 'report' | 'staff' | 'automatic' | 'premod';
    modScore: number | null;
    modCategory: string | null;
    modAction: string | null;
    modDuration: string | null;
    modNote: string | null;
    contentRemoved: boolean;
    // Wer entschieden hat, darf den Widerspruch nicht selbst entscheiden (ausser Owner)
    decidedByMe: boolean;
}

const RESTRICTED = `c.status = 'decided' AND (c.mod_action <> 'none' OR c.content_removed OR c.appeal_until IS NOT NULL)`;
const APPEAL_COLS = `a.status AS a_status, a.created_at AS a_created, a.decided_at AS a_decided, a.decision_note AS a_reply, a.restored AS a_restored`;

// Strikes ohne Fall der Schutz-Moderation; aufgehobene (geloeschte) Strikes aus der Kopie im Widerspruch
const STRIKE_DECISIONS = `
    SELECT s.id, s.type::text AS type, s.reason, s.created_at, s.expires_at, s.report_id, s.issued_by, ${APPEAL_COLS},
           (SELECT m.content FROM reports r JOIN messages m ON m.id = r.message_id
             WHERE r.id = s.report_id AND m.sender_id = s.user_id AND m.purged_at IS NULL) AS own_message
      FROM strikes s LEFT JOIN safeguard_appeals a ON a.strike_ref = s.id
     WHERE s.user_id = $1 AND NOT EXISTS (SELECT 1 FROM safeguard_cases c WHERE c.strike_id = s.id)
    UNION ALL
    SELECT a.strike_ref, a.s_type, a.s_reason, a.s_created_at, a.s_expires_at, a.s_report_id, a.s_issued_by, ${APPEAL_COLS}, NULL
      FROM safeguard_appeals a
     WHERE a.user_id = $1 AND a.strike_ref IS NOT NULL AND NOT EXISTS (SELECT 1 FROM strikes s WHERE s.id = a.strike_ref)`;

// Vom Team abgelehnte Medien. Mit Widerspruch aus der Kopie (s_*), weil eine Aufhebung das Medium
// freigibt und reviewed_at/reviewed_by ueberschreibt; die Entscheidung samt Antwort bleibt sichtbar.
const MEDIA_DECISIONS = `
    SELECT m.id, m.file_type::text AS file_type, COALESCE(a.s_reason, m.review_rejected_reason) AS reason,
           COALESCE(a.s_created_at, m.reviewed_at) AS reviewed_at, COALESCE(a.s_issued_by, m.reviewed_by) AS reviewed_by, ${APPEAL_COLS}
      FROM media_uploads m LEFT JOIN safeguard_appeals a ON a.media_ref = m.id
     WHERE m.uploaded_by = $1
       AND (a.id IS NOT NULL
            OR (m.moderation_status = 'rejected' AND m.reviewed_by IS NOT NULL AND m.review_rejected_reason IS NOT NULL))`;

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
        const [caseRows, strikeRows, mediaRows] = await Promise.all([
            this.dataSource.query(
                `SELECT c.*, ${APPEAL_COLS}
                   FROM safeguard_cases c LEFT JOIN safeguard_appeals a ON a.case_id = c.id
                  WHERE c.subject_user_id = $1 AND ${RESTRICTED}
                  ORDER BY c.decided_at DESC LIMIT 100`,
                [userId],
            ),
            this.dataSource.query(`SELECT * FROM (${STRIKE_DECISIONS}) d ORDER BY created_at DESC LIMIT 100`, [userId]),
            this.dataSource.query(`${MEDIA_DECISIONS} ORDER BY m.reviewed_at DESC LIMIT 100`, [userId]),
        ]);
        return [
            ...caseRows.map((r: any) => this.caseDecision(r)),
            ...strikeRows.map((r: any) => this.strikeDecision(r)),
            ...mediaRows.map((r: any) => this.mediaDecision(r)),
        ]
            .sort((x, y) => y.decidedAt.localeCompare(x.decidedAt));
    }

    async myDecision(userId: string, id: string): Promise<Decision> {
        const [c] = await this.dataSource.query(
            `SELECT c.*, ${APPEAL_COLS}
               FROM safeguard_cases c LEFT JOIN safeguard_appeals a ON a.case_id = c.id
              WHERE c.id = $1 AND c.subject_user_id = $2 AND ${RESTRICTED}`,
            [id, userId],
        );
        if (c) return this.caseDecision(c);
        const [s] = await this.dataSource.query(`SELECT * FROM (${STRIKE_DECISIONS}) d WHERE id = $2`, [userId, id]);
        if (s) return this.strikeDecision(s);
        const [m] = await this.dataSource.query(`${MEDIA_DECISIONS} AND m.id = $2`, [userId, id]);
        if (m) return this.mediaDecision(m);
        // Fremde Entscheidungen: 404 statt 403, damit sich nicht erraten laesst, ob es sie gibt
        throw new NotFoundException('Entscheidung nicht gefunden');
    }

    async appeal(userId: string, id: string, text: string): Promise<Decision> {
        const d = await this.myDecision(userId, id);
        if (d.appeal) throw new ConflictException('Gegen diese Entscheidung hast du schon Widerspruch eingelegt');
        if (!d.canAppeal) throw new BadRequestException('Die Frist für einen Widerspruch ist abgelaufen');
        try {
            if (d.kind === 'case') {
                await this.dataSource.query(
                    `INSERT INTO safeguard_appeals (case_id, user_id, text) VALUES ($1, $2, $3)`,
                    [id, userId, text.trim()],
                );
            } else if (d.kind === 'media') {
                await this.dataSource.query(
                    `INSERT INTO safeguard_appeals (media_ref, user_id, text, s_reason, s_issued_by, s_created_at)
                     SELECT m.id, m.uploaded_by, $3, m.review_rejected_reason, m.reviewed_by, m.reviewed_at
                       FROM media_uploads m WHERE m.id = $1 AND m.uploaded_by = $2`,
                    [id, userId, text.trim()],
                );
            } else {
                // Kopie der Entscheidung, damit sie nach Aufhebung (Strike geloescht) sichtbar bleibt
                const rows = await this.dataSource.query(
                    `INSERT INTO safeguard_appeals (strike_ref, user_id, text, s_type, s_reason, s_issued_by, s_report_id, s_created_at, s_expires_at)
                     SELECT s.id, s.user_id, $3, s.type::text, s.reason, s.issued_by, s.report_id, s.created_at, s.expires_at
                       FROM strikes s WHERE s.id = $1 AND s.user_id = $2
                     RETURNING id`,
                    [id, userId, text.trim()],
                );
                if (!rows.length) throw new NotFoundException('Entscheidung nicht gefunden');
            }
        } catch (err) {
            if ((err as { driverError?: { code?: string } }).driverError?.code === '23505') {
                throw new ConflictException('Gegen diese Entscheidung hast du schon Widerspruch eingelegt');
            }
            throw err;
        }
        // Admin-Zaehler aktualisieren (wie bei neuen Faellen)
        this.eventEmitter.emit('ticket.new', {});
        return this.myDecision(userId, id);
    }

    private appealPart(r: any): Decision['appeal'] {
        return r.a_status
            ? {
                status: r.a_status,
                createdAt: new Date(r.a_created).toISOString(),
                decidedAt: r.a_decided ? new Date(r.a_decided).toISOString() : null,
                reply: r.a_reply,
                restored: r.a_restored,
            }
            : null;
    }

    private caseDecision(r: any): Decision {
        const appealUntil = r.appeal_until ? new Date(r.appeal_until) : null;
        const ownContent = Array.isArray(r.snippet)
            ? (r.snippet as { who: Who; text: string; marked?: boolean }[])
                // Nur eigene Inhalte: bei Meldungen die gemeldete Nachricht, bei oeffentlichen Inhalten der Text
                .filter((l) => (r.source === 'report' ? l.who === 'A' && l.marked : l.who === 'X'))
                .map((l) => l.text)
            : null;
        return {
            id: r.id,
            kind: 'case',
            decidedAt: new Date(r.decided_at).toISOString(),
            surface: r.surface,
            detection: r.source === 'report' ? 'report' : 'automatic',
            // Flag-Liste und KI-Vorbewertung, entschieden hat immer ein Mensch
            automatedMeans: true,
            humanDecision: true,
            category: r.mod_category,
            reasonDe: sanctionReason(r.mod_category),
            action: r.mod_action,
            duration: r.mod_duration,
            until: null,
            contentRemoved: r.content_removed,
            ownContent,
            appealUntil: appealUntil?.toISOString() ?? null,
            canAppeal: !r.a_status && !!appealUntil && appealUntil > new Date(),
            appeal: this.appealPart(r),
        };
    }

    private strikeDecision(r: any): Decision {
        const created = new Date(r.created_at);
        const appealUntil = new Date(created);
        appealUntil.setMonth(appealUntil.getMonth() + APPEAL_MONTHS);
        const automatic = r.issued_by === SYSTEM_USER_ID;
        return {
            id: r.id,
            kind: 'strike',
            decidedAt: created.toISOString(),
            surface: 'account',
            detection: automatic ? 'automatic' : r.report_id ? 'report' : 'staff',
            // Automatische Sperre nach mehreren Meldungen: ohne Mensch; ueber den Widerspruch entscheidet einer
            automatedMeans: automatic,
            humanDecision: !automatic,
            category: null,
            reasonDe: r.reason,
            action: r.type === 'warning' ? 'warning' : r.type === 'permanent' ? 'ban' : 'suspend',
            duration: null,
            until: r.expires_at ? new Date(r.expires_at).toISOString() : null,
            contentRemoved: false,
            ownContent: r.own_message ? [r.own_message] : null,
            appealUntil: appealUntil.toISOString(),
            canAppeal: !r.a_status && appealUntil > new Date(),
            appeal: this.appealPart(r),
        };
    }

    private mediaDecision(r: any): Decision {
        const decided = new Date(r.reviewed_at);
        const appealUntil = new Date(decided);
        appealUntil.setMonth(appealUntil.getMonth() + APPEAL_MONTHS);
        return {
            id: r.id,
            kind: 'media',
            decidedAt: decided.toISOString(),
            surface: r.file_type === 'audio' ? 'media.audio' : 'media.photo',
            // Jedes Bild und jede Sprachaufnahme wird vor der Veroeffentlichung von einem Menschen geprueft
            detection: 'premod',
            automatedMeans: false,
            humanDecision: true,
            category: null,
            reasonDe: r.reason,
            action: 'none',
            duration: null,
            until: null,
            contentRemoved: true,
            ownContent: null,
            appealUntil: appealUntil.toISOString(),
            canAppeal: !r.a_status && appealUntil > new Date(),
            appeal: this.appealPart(r),
        };
    }

    // ---- Admin / Owner ----------------------------------------------------------------

    async list(adminId: string, status: 'open' | 'decided'): Promise<AppealListItem[]> {
        const rows = await this.dataSource.query(
            `SELECT a.*, COALESCE(c.subject_user_id, a.user_id) AS subject_user_id, c.surface, c.source, c.mod_score, c.mod_category,
                    c.mod_action, c.mod_duration, c.mod_note, c.content_removed, COALESCE(c.mod_id, a.s_issued_by, m.reviewed_by) AS decider,
                    m.file_type::text AS m_file_type, COALESCE(a.s_reason, m.review_rejected_reason) AS m_reason, p.nickname
               FROM safeguard_appeals a
          LEFT JOIN safeguard_cases c ON c.id = a.case_id
          LEFT JOIN media_uploads m ON m.id = a.media_ref
          LEFT JOIN profiles p ON p.user_id = COALESCE(c.subject_user_id, a.user_id)
              WHERE ${status === 'open' ? `a.status = 'open'` : `a.status <> 'open'`}
              ORDER BY ${status === 'open' ? 'a.created_at ASC' : 'a.decided_at DESC'}
              LIMIT 100`,
        );
        return rows.map((r: any): AppealListItem => {
            const isCase = !!r.case_id;
            if (r.media_ref) {
                return {
                    id: r.id, kind: 'media', caseId: null, status: r.status, text: r.text,
                    createdAt: new Date(r.created_at).toISOString(),
                    decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
                    reply: r.decision_note, subjectUserId: r.subject_user_id, subjectNickname: r.nickname ?? null,
                    surface: r.m_file_type === 'audio' ? 'media.audio' : 'media.photo', source: 'premod',
                    modScore: null, modCategory: null, modAction: 'none', modDuration: null,
                    // Grund der Ablehnung; nach Aufhebung leer
                    modNote: r.m_reason, contentRemoved: true, decidedByMe: r.decider === adminId,
                };
            }
            return {
                id: r.id,
                kind: isCase ? 'case' : 'strike',
                caseId: r.case_id,
                status: r.status,
                text: r.text,
                createdAt: new Date(r.created_at).toISOString(),
                decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
                reply: r.decision_note,
                subjectUserId: r.subject_user_id,
                subjectNickname: r.nickname ?? null,
                surface: isCase ? r.surface : 'account',
                source: isCase ? r.source
                    : r.s_issued_by === SYSTEM_USER_ID ? 'automatic' : r.s_report_id ? 'report' : 'staff',
                modScore: isCase ? r.mod_score : null,
                modCategory: isCase ? r.mod_category : null,
                modAction: isCase ? r.mod_action : r.s_type === 'warning' ? 'warning' : r.s_type === 'permanent' ? 'ban' : 'suspend',
                modDuration: isCase ? r.mod_duration : null,
                // Bei Strikes der Grund, den die Person bekommen hat
                modNote: isCase ? r.mod_note : r.s_reason,
                contentRemoved: isCase ? r.content_removed : false,
                decidedByMe: r.decider === adminId,
            };
        });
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
            `SELECT a.id, a.status, a.case_id, a.strike_ref, a.media_ref, a.s_type, a.s_issued_by, a.user_id, COALESCE(a.s_issued_by, m.reviewed_by) AS m_reviewed_by,
                    c.subject_user_id, c.mod_id, c.mod_action, c.content_removed, c.removed_value,
                    c.strike_id, c.surface, c.ref_id, c.report_id
               FROM safeguard_appeals a LEFT JOIN safeguard_cases c ON c.id = a.case_id
          LEFT JOIN media_uploads m ON m.id = a.media_ref WHERE a.id = $1`,
            [appealId],
        );
        if (!a) throw new NotFoundException('Widerspruch nicht gefunden');
        if (a.status !== 'open') throw new ConflictException('Widerspruch ist schon entschieden');
        const isCase = !!a.case_id;
        const subject: string = isCase ? a.subject_user_id : a.user_id;
        const isMedia = !!a.media_ref;
        const decider: string | null = isCase ? a.mod_id : isMedia ? a.m_reviewed_by : a.s_issued_by;
        if (decider === adminId && adminRole !== 'owner') {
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
        if (dto.outcome === 'reversed' && isMedia) {
            // Bild/Aufnahme freigeben, ggf. wieder als Profilbild
            restored = false;
            try {
                restored = await this.admin.restoreRejectedMedia(adminId, a.media_ref);
            } catch (err) {
                this.logger.error(`Widerspruch ${appealId}: Medium nicht wiederhergestellt`, err as Error);
            }
            if (!restored) problems.push('Medium ließ sich nicht wiederherstellen (inzwischen gelöscht)');
        } else if (dto.outcome === 'reversed') {
            const action = isCase ? a.mod_action : a.s_type;
            if (action === 'suspend' || action === 'ban' || action === 'temp' || action === 'permanent') {
                await this.liftBan(adminId, appealId, subject, isCase ? a.strike_id : a.strike_ref, problems);
            }
            // Strike zaehlt nicht mehr in die Vorgeschichte
            const strikeId = isCase ? a.strike_id : a.strike_ref;
            if (strikeId) await this.dataSource.query('DELETE FROM strikes WHERE id = $1', [strikeId]);
            if (isCase && a.content_removed) {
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
            if (isCase && dto.score !== undefined) {
                await this.dataSource.query('UPDATE safeguard_cases SET mod_score = $2 WHERE id = $1', [a.case_id, dto.score]);
                await this.dataSource.query('UPDATE safeguard_labels SET mod_score = $2 WHERE case_id = $1', [a.case_id, dto.score]);
            }
        }
        await this.dataSource.query('UPDATE safeguard_appeals SET restored = $2 WHERE id = $1', [appealId, restored]);

        const relatedId: string = isCase ? a.case_id : isMedia ? a.media_ref : a.strike_ref;
        await this.notifications.notifyAppealDecided(subject, dto.outcome === 'reversed', relatedId);
        await this.cases.audit(adminId, 'safeguard.appeal.decide', subject, {
            appealId, caseId: a.case_id, strikeId: a.strike_ref, mediaId: a.media_ref, outcome: dto.outcome, score: dto.score ?? null, restored,
        });
        return { id: appealId, status: dto.outcome, restored, problems };
    }

    // Sperre nur aufheben, wenn genau diese Entscheidung die aktuelle Sperre ist. Hat jemand die Person
    // seitdem aus anderem Grund erneut gesperrt, bleibt diese Sperre stehen.
    private async liftBan(adminId: string, appealId: string, userId: string, strikeId: string | null, problems: string[]): Promise<void> {
        try {
            const [u] = await this.dataSource.query('SELECT is_banned FROM users WHERE id = $1', [userId]);
            if (!u?.is_banned) return;
            const [latest] = await this.dataSource.query(
                `SELECT id FROM strikes WHERE user_id = $1 AND type <> 'warning' AND ban_lifted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
                [userId],
            );
            if (strikeId && latest && latest.id !== strikeId) {
                problems.push('Sperre nicht aufgehoben: die Person ist inzwischen aus einem anderen Grund gesperrt');
                return;
            }
            await this.admin.unbanUser(adminId, userId);
        } catch (err) {
            this.logger.error(`Widerspruch ${appealId}: Sperre nicht aufgehoben`, err as Error);
            problems.push(`Sperre nicht aufgehoben: ${(err as Error).message}`);
        }
    }
}
