import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { AppEvents } from '../../shared/events/app-events';
import type { PublicContentEvent, ReportCreatedEvent } from '../../shared/events/app-events';
import { ModuleBroker, ModuleUnavailableError } from '../../shared/broker/module-broker';
import { SAFEGUARD_EVAL_QUEUE } from '../../../common/queue/queue.constants';
import { loadTenantConfig } from '../../../common/tenant/tenant-config.loader';
import type { SafeguardConfig } from '../../../common/tenant/tenant.types';
import { SafeguardFlagsService } from './safeguard-flags.service';
import { jevOptionsFromEnv } from './jev-client';
import type { FlagHit } from './safeguard-flags';
import type { SnippetFacts, SnippetLine } from './safeguard-rubric';

// So viele Nachrichten vor und nach der gemeldeten kommen in den Ausschnitt
export const REPORT_CONTEXT_AROUND = 15;

export interface NewCase {
    source: 'public' | 'report';
    surface: string;
    refId: string | null;
    reportId: string | null;
    subjectUserId: string;
    snippet: SnippetLine[];
    hits: FlagHit[];
    facts: SnippetFacts;
}

interface Person { id: string; minor: boolean; vulnerable: boolean }

// Nimmt Meldungen (B) und oeffentliche Inhalte (A) an und legt daraus Faelle an.
// Laeuft im API-Prozess (dort ist der Chat ueber den Broker erreichbar), die
// Einstufung durch JEV macht der Worker (SafeguardEvalProcessor).
@Injectable()
export class SafeguardIntakeService {
    private readonly logger = new Logger(SafeguardIntakeService.name);

    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        @InjectQueue(SAFEGUARD_EVAL_QUEUE) private readonly queue: Queue,
        private readonly flags: SafeguardFlagsService,
        private readonly broker: ModuleBroker,
        private readonly eventEmitter: EventEmitter2,
    ) { }

    protected config(): SafeguardConfig {
        return loadTenantConfig().safeguard;
    }

    @OnEvent(AppEvents.reportCreated, { async: true })
    async onReport(event: ReportCreatedEvent): Promise<void> {
        if (!this.config().reports) return;
        try {
            await this.createCase(await this.caseFromReport(event));
        } catch (err) {
            // Die Meldung selbst ist gespeichert; ein fehlender Fall darf sie nicht kippen
            this.logger.error(`Meldung ${event.reportId}: Fall nicht angelegt`, err as Error);
        }
    }

    async caseFromReport(event: ReportCreatedEvent): Promise<NewCase> {
        const subject = event.reportedUserId;
        let snippet: SnippetLine[] = [];
        let surface = 'profile';
        let otherId = event.reporterId;

        if (event.messageId) {
            try {
                const ctx = await this.broker.messageContext(event.messageId, REPORT_CONTEXT_AROUND);
                if (ctx) {
                    surface = 'chat';
                    otherId = ctx.participants.find((p) => p !== subject) ?? event.reporterId;
                    snippet = ctx.messages.map((m) => ({
                        who: m.senderId === subject ? 'A' : 'B',
                        text: m.text ?? `[${m.type}]`,
                        at: new Date(m.sentAt).toISOString(),
                        ...(m.id === event.messageId ? { marked: true } : {}),
                    }));
                }
            } catch (err) {
                if (!(err instanceof ModuleUnavailableError)) throw err;
            }
        }
        // Ohne Nachricht (oder Chat aus): die oeffentlichen Texte der gemeldeten Person
        if (snippet.length === 0) snippet = await this.publicTexts(subject);

        const hits = this.hitsFor(snippet.filter((l) => l.who !== 'B'), 'reports');
        const people = await this.people([subject, otherId]);
        const reportReason = [event.reason, event.description?.trim()].filter(Boolean).join(': ').slice(0, 300);
        return {
            source: 'report',
            surface,
            refId: event.reportId,
            reportId: event.reportId,
            subjectUserId: subject,
            snippet,
            hits,
            facts: this.facts(people.get(subject), people.get(otherId), reportReason),
        };
    }

    // Freitexte des Profils (Nickname, Bio) als Zeilen der Person. Status und "sucht nach"
    // sind feste Auswahlwerte, kein Freitext.
    private async publicTexts(userId: string): Promise<SnippetLine[]> {
        const [p] = await this.dataSource.query(
            'SELECT nickname, bio FROM profiles WHERE user_id = $1',
            [userId],
        );
        if (!p) return [];
        return [
            ['Nickname', p.nickname],
            ['Bio', p.bio],
        ]
            .filter(([, text]) => typeof text === 'string' && text.trim())
            .map(([label, text]) => ({ who: 'A' as const, text: `${label}: ${text}` }));
    }

    hitsFor(lines: SnippetLine[], part: 'public' | 'reports'): FlagHit[] {
        const byId = new Map<string, FlagHit>();
        for (const line of lines) {
            for (const hit of this.flags.match(line.text, part)) if (!byId.has(hit.flagId)) byId.set(hit.flagId, hit);
        }
        return [...byId.values()];
    }

    private async people(ids: string[]): Promise<Map<string, Person>> {
        const rows: { id: string; vulnerable_flag: boolean; minor: boolean }[] = await this.dataSource.query(
            `SELECT u.id, u.vulnerable_flag,
                    COALESCE(p.birthdate > (now() - interval '18 years')::date, false) AS minor
               FROM users u LEFT JOIN profiles p ON p.user_id = u.id
              WHERE u.id = ANY($1::uuid[])`,
            [[...new Set(ids)]],
        );
        return new Map(rows.map((r) => [r.id, { id: r.id, minor: !!r.minor, vulnerable: !!r.vulnerable_flag }]));
    }

    private facts(subject: Person | undefined, other: Person | undefined, reportReason?: string): SnippetFacts {
        const f: SnippetFacts = {};
        if (subject?.minor) f.subjectMinor = true;
        if (other && other.id !== subject?.id) {
            if (other.minor) f.otherMinor = true;
            if (other.vulnerable) f.otherVulnerable = true;
        }
        if (reportReason) f.reportReason = reportReason;
        return f;
    }

    // Legt den Fall an (oder aktualisiert den offenen Fall desselben Inhalts) und reiht
    // ihn zur Einstufung ein. Ohne JEV bleibt ai_status "skipped", die Mods sehen ihn trotzdem.
    async createCase(c: NewCase): Promise<string> {
        const useJev = this.config().evaluator === 'jev' && jevOptionsFromEnv() !== null;
        const maxWeight = c.hits.reduce((m, h) => Math.max(m, h.weight), 0);
        const [row] = await this.dataSource.query(
            `INSERT INTO safeguard_cases
                (source, surface, ref_id, report_id, subject_user_id, snippet, hits, facts, max_weight, ai_status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             ON CONFLICT (source, surface, ref_id) WHERE status = 'open' AND ref_id IS NOT NULL
             DO UPDATE SET snippet = EXCLUDED.snippet, hits = EXCLUDED.hits, facts = EXCLUDED.facts,
                           max_weight = EXCLUDED.max_weight, ai_status = EXCLUDED.ai_status,
                           ai_score = NULL, ai_category = NULL, ai_model = NULL, ai_at = NULL
             RETURNING id`,
            [c.source, c.surface, c.refId, c.reportId, c.subjectUserId, JSON.stringify(c.snippet),
                JSON.stringify(c.hits), JSON.stringify(c.facts), maxWeight, useJev ? 'pending' : 'skipped'],
        );
        if (useJev) await this.queue.add('evaluate', { caseId: row.id });
        this.eventEmitter.emit('ticket.new', {});
        return row.id;
    }

    // Teil A: oeffentlich sichtbarer Text. Ein Fall nur bei Flag-Treffer, je Feld
    // (profile.bio, profile.nickname, ...); die Teile eines Aushangs bilden einen Fall.
    @OnEvent(AppEvents.publicContent, { async: true })
    async onPublicContent(event: PublicContentEvent): Promise<void> {
        if (!this.config().public) return;
        try {
            for (const c of await this.casesFromPublic(event)) await this.createCase(c);
        } catch (err) {
            this.logger.error(`Oeffentlicher Inhalt ${event.refId}: Fall nicht angelegt`, err as Error);
        }
    }

    async casesFromPublic(event: PublicContentEvent): Promise<NewCase[]> {
        const groups = new Map<string, SnippetLine[]>();
        for (const f of event.fields) {
            const surface = f.surface.startsWith('board.') ? 'board.post' : f.surface;
            const label = PUBLIC_LABELS[f.surface] ?? f.surface;
            groups.set(surface, [...(groups.get(surface) ?? []), { who: 'X', text: `${label}: ${f.text}` }]);
        }
        const found = [...groups.entries()]
            .map(([surface, snippet]) => ({ surface, snippet, hits: this.hitsFor(snippet, 'public') }))
            .filter((g) => g.hits.length > 0);
        if (found.length === 0) return [];
        const subject = (await this.people([event.userId])).get(event.userId);
        return found.map((g) => ({
            source: 'public' as const,
            surface: g.surface,
            refId: event.refId,
            reportId: null,
            subjectUserId: event.userId,
            snippet: g.snippet,
            hits: g.hits,
            facts: this.facts(subject, undefined),
        }));
    }
}

// Beschriftung der Zeilen im Ausschnitt (fuer JEV und Mods)
const PUBLIC_LABELS: Record<string, string> = {
    'profile.nickname': 'Nickname',
    'profile.bio': 'Bio',
    'profile.city': 'Ort',
    'board.title': 'Aushang-Titel',
    'board.body': 'Aushang-Text',
    'board.street': 'Straße',
};
