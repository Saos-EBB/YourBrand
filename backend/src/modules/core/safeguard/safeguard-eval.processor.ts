import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SAFEGUARD_EVAL_QUEUE } from '../../../common/queue/queue.constants';
import { httpAsk, jevOptionsFromEnv } from './jev-client';
import { JevEvaluator, SafeguardEvaluator } from './safeguard-evaluator';
import type { EvalInput } from './safeguard-rubric';
import { selectExamples, type LabelRow } from './safeguard-learning';

// Beispiele aus Mod-Urteilen einmal am Tag neu waehlen (Praefix bleibt dazwischen gleich, also im Cache)
const EXAMPLES_REFRESH_MS = 24 * 60 * 60_000;

interface EvaluateJob { caseId: string }

// Nur im WorkerModule registriert (und nur mit Modul safeguard). Ein Fall nach dem
// anderen: JEV rechnet auf CPU/iGPU mehrere Sekunden, parallele Aufrufe wuerden sich
// nur gegenseitig ausbremsen und den Praefix-Cache verdraengen.
@Processor(SAFEGUARD_EVAL_QUEUE, { concurrency: 1 })
export class SafeguardEvalProcessor extends WorkerHost {
    private readonly logger = new Logger(SafeguardEvalProcessor.name);
    // Ohne SAFEGUARD_LLM_HOST null: Faelle bleiben ohne Score (Tests setzen einen eigenen)
    evaluator: SafeguardEvaluator | null;
    private examplesAt = 0;

    constructor(@InjectDataSource() private readonly dataSource: DataSource) {
        super();
        const opts = jevOptionsFromEnv();
        this.evaluator = opts ? new JevEvaluator(httpAsk(opts), opts.model) : null;
    }

    async process(job: Job<EvaluateJob>): Promise<void> {
        const { caseId } = job.data;
        const [row] = await this.dataSource.query(
            `SELECT source, surface, snippet, hits, facts, status FROM safeguard_cases WHERE id = $1`,
            [caseId],
        );
        // Geloescht, schon entschieden oder Ausschnitt abgelaufen: nichts zu tun
        if (!row || row.status !== 'open' || !row.snippet) return;

        if (!this.evaluator) {
            await this.dataSource.query(`UPDATE safeguard_cases SET ai_status = 'skipped' WHERE id = $1`, [caseId]);
            return;
        }

        await this.refreshExamples();
        const input: EvalInput = { source: row.source, surface: row.surface, snippet: row.snippet, hits: row.hits, facts: row.facts ?? {} };
        const result = await this.evaluator.evaluate(input);
        if (!result) {
            // BullMQ wiederholt (DEFAULT_JOB_OPTIONS: 3 Versuche mit Backoff); beim letzten bleibt der Fall ohne Score
            const attempts = job.opts?.attempts ?? 1;
            if (job.attemptsMade + 1 < attempts) throw new Error(`JEV ohne Urteil fuer Fall ${caseId}`);
            this.logger.warn(`Fall ${caseId}: JEV ohne Urteil, geht ohne Score an die Mods`);
            await this.dataSource.query(`UPDATE safeguard_cases SET ai_status = 'failed', ai_at = now() WHERE id = $1`, [caseId]);
            return;
        }
        await this.dataSource.query(
            `UPDATE safeguard_cases SET ai_status = 'done', ai_score = $2, ai_category = $3, ai_model = $4, ai_at = now()
              WHERE id = $1 AND status = 'open'`,
            [caseId, result.score, result.category, result.model],
        );
    }

    async refreshExamples(now = Date.now()): Promise<void> {
        if (!(this.evaluator instanceof JevEvaluator) || now - this.examplesAt < EXAMPLES_REFRESH_MS) return;
        this.examplesAt = now;
        try {
            const rows: LabelRow[] = await this.dataSource.query(
                `SELECT context, ai_score, mod_score, mod_category, created_at FROM safeguard_labels
                  ORDER BY created_at DESC LIMIT 500`,
            );
            this.evaluator.setExamples(selectExamples(rows));
        } catch (err) {
            this.logger.warn(`Beispiele nicht geladen: ${(err as Error).message}`);
        }
    }
}
