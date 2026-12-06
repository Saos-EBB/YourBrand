import { decryptField } from '../crypto/crypto.helper';
import { MailOutboxSender } from './mail-outbox.sender';
import { MailService, OutboxMail } from './mail.service';

process.env.APP_ENCRYPTION_KEY = 'a'.repeat(64);
process.env.RESEND_API_KEY = 're_test';

describe('Mail-Outbox', () => {
    let rows: { id: string; payload: Buffer; attempts: number }[];
    let query: jest.Mock;
    let fetchMock: jest.Mock;

    beforeEach(() => {
        rows = [];
        query = jest.fn(async (sql: string, params: unknown[]) => {
            if (sql.startsWith('INSERT')) rows.push({ id: String(rows.length + 1), payload: params[0] as Buffer, attempts: 0 });
            if (sql.trim().startsWith('UPDATE email_outbox o')) return rows.map((r) => ({ ...r, attempts: r.attempts + 1 }));
            return [];
        });
        fetchMock = jest.fn(async () => ({ ok: true, status: 200, text: async () => '' }));
        global.fetch = fetchMock as unknown as typeof fetch;
    });

    it('speichert Empfaenger, Inhalt und Anhang nur verschluesselt', async () => {
        const mail = new MailService({ query } as never);
        await mail.sendGdprExportEmail('a@b.de', Buffer.from('PDF'));

        expect(fetchMock).not.toHaveBeenCalled();
        expect(rows[0].payload.includes(Buffer.from('a@b.de'))).toBe(false);
        const stored = JSON.parse(decryptField(rows[0].payload)!) as OutboxMail;
        expect(stored.to).toBe('a@b.de');
        expect(Buffer.from(stored.attachments![0].content, 'base64').toString()).toBe('PDF');
    });

    it('verschickt per Resend-REST und loescht die Zeile', async () => {
        await new MailService({ query } as never).sendVerificationEmail('a@b.de', 'tok');
        const sent = await new MailOutboxSender({ query } as never).sendDue();

        expect(sent).toBe(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://api.resend.com/emails');
        expect(JSON.parse(init.body).to).toBe('a@b.de');
        expect(query).toHaveBeenCalledWith('DELETE FROM email_outbox WHERE id = $1', ['1']);
    });

    it('behaelt die Zeile bei Fehler und merkt sich den Grund', async () => {
        fetchMock.mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'boom' });
        await new MailService({ query } as never).sendAutoSuspendEmail('a@b.de');
        const sent = await new MailOutboxSender({ query } as never).sendDue();

        expect(sent).toBe(0);
        expect(query).not.toHaveBeenCalledWith('DELETE FROM email_outbox WHERE id = $1', expect.anything());
        expect(query).toHaveBeenCalledWith('UPDATE email_outbox SET last_error = $2 WHERE id = $1', ['1', 'Resend 500: boom']);
    });
});
