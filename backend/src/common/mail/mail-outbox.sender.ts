import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { decryptField } from '../crypto/crypto.helper';
import { OutboxMail } from './mail.service';

const BATCH = 50;
// Nach so vielen Fehlversuchen bleibt die Zeile liegen (last_error zeigt warum) und wird nicht mehr versucht
export const MAX_ATTEMPTS = 10;
const RESEND_URL = 'https://api.resend.com/emails';
const FROM = 'onboarding@resend.dev';

/**
 * Verschickt die Mails aus email_outbox (023). Laeuft alle 10 s in jeder Instanz; die Zeilen werden per
 * UPDATE … FOR UPDATE SKIP LOCKED abgeholt und dabei um die Backoff-Frist vorgeschoben, darum greifen
 * zwei Instanzen nie dieselbe Mail und eine Mail aus einem abgestuerzten Lauf kommt spaeter wieder dran.
 * Resend direkt per fetch (REST), kein SDK.
 */
@Injectable()
export class MailOutboxSender {
    private readonly logger = new Logger(MailOutboxSender.name);
    private running = false;

    constructor(@InjectDataSource() private readonly dataSource: DataSource) { }

    @Cron('*/10 * * * * *')
    async tick(): Promise<void> {
        if (this.running) return;
        this.running = true;
        try {
            await this.sendDue();
        } catch (err) {
            this.logger.error(`Outbox-Lauf fehlgeschlagen: ${(err as Error).message}`);
        } finally {
            this.running = false;
        }
    }

    async sendDue(): Promise<number> {
        // Backoff 1, 2, 4 … min, max. 1 h
        const rows: { id: string; payload: Buffer; attempts: number }[] = await this.dataSource.query(
            `UPDATE email_outbox o
                SET attempts = o.attempts + 1,
                    next_attempt_at = now() + least(interval '1 hour', interval '1 minute' * power(2, o.attempts))
              WHERE o.id IN (SELECT id FROM email_outbox
                              WHERE next_attempt_at <= now() AND attempts < $1
                              ORDER BY next_attempt_at
                              LIMIT $2
                              FOR UPDATE SKIP LOCKED)
          RETURNING o.id, o.payload, o.attempts`,
            [MAX_ATTEMPTS, BATCH],
        );
        let sent = 0;
        for (const row of rows) {
            try {
                const mail = JSON.parse(decryptField(row.payload) ?? 'null') as OutboxMail | null;
                if (!mail) throw new Error('payload nicht lesbar');
                await this.deliver(mail);
                await this.dataSource.query('DELETE FROM email_outbox WHERE id = $1', [row.id]);
                sent++;
            } catch (err) {
                const msg = (err as Error).message.slice(0, 500);
                await this.dataSource.query('UPDATE email_outbox SET last_error = $2 WHERE id = $1', [row.id, msg]);
                const final = row.attempts >= MAX_ATTEMPTS ? ' – letzter Versuch, bleibt liegen' : '';
                this.logger.warn(`Mail ${row.id} Versuch ${row.attempts} fehlgeschlagen: ${msg}${final}`);
            }
        }
        return sent;
    }

    private async deliver(mail: OutboxMail): Promise<void> {
        const key = process.env.RESEND_API_KEY;
        if (!key) throw new Error('RESEND_API_KEY nicht gesetzt');
        const res = await fetch(RESEND_URL, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from: FROM,
                to: mail.to,
                subject: mail.subject,
                html: mail.html,
                attachments: mail.attachments?.map((a) => ({
                    filename: a.filename,
                    content: a.content,
                    content_type: a.contentType,
                })),
            }),
            signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
}
