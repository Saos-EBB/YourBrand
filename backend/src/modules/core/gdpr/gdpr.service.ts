import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { GDPR_EXPORT_QUEUE } from '../../../common/queue/queue.constants';
import { REDIS_CLIENT } from '../../../common/redis/redis.constants';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
// Sperre nach dem Einreihen: last_gdpr_export_at setzt erst der fertige Job, ohne Marker
// liesse sich der Export bis dahin beliebig oft anstossen.
const REQUESTED_TTL_S = 24 * 60 * 60;

@Injectable()
export class GdprService {
    constructor(
        @InjectDataSource()
        private readonly dataSource: DataSource,
        @InjectQueue(GDPR_EXPORT_QUEUE)
        private readonly gdprExportQueue: Queue,
        @Inject(REDIS_CLIENT)
        private readonly redis: Redis,
    ) {}

    // The 15-query fetch + pdfkit build (~300 lines) moved to
    // gdpr-export.processor.ts (worker only) — it used to run inline on the
    // request and block the event loop. The rate-limit check stays here
    // since it's cheap and should reject fast; last_gdpr_export_at itself is
    // only updated by the processor once the export actually succeeds, so a
    // failed job doesn't burn the user's 30-day window.
    async requestExport(userId: string): Promise<void> {
        const [rateRow] = await this.dataSource.query<{ last_gdpr_export_at: Date | null }[]>(
            'SELECT last_gdpr_export_at FROM users WHERE id = $1',
            [userId],
        );
        if (rateRow?.last_gdpr_export_at) {
            const elapsed = Date.now() - new Date(rateRow.last_gdpr_export_at).getTime();
            if (elapsed < THIRTY_DAYS_MS) {
                const nextDate = new Date(new Date(rateRow.last_gdpr_export_at).getTime() + THIRTY_DAYS_MS);
                throw new ForbiddenException(
                    `Datenexport erst wieder möglich ab ${nextDate.toLocaleDateString('de-DE')}.`,
                );
            }
        }

        const marked = await this.redis.set(`gdpr-export:requested:${userId}`, '1', 'EX', REQUESTED_TTL_S, 'NX');
        if (!marked) {
            throw new ForbiddenException('Datenexport wurde bereits angefordert. Bitte prüfe dein Postfach.');
        }

        await this.gdprExportQueue.add('generate-export', { userId });
    }
}
