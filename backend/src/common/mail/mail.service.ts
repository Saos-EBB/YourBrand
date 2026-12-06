import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { encryptField } from '../crypto/crypto.helper';

export interface OutboxMail {
    to: string;
    subject: string;
    html: string;
    // content = Base64
    attachments?: { filename: string; content: string; contentType: string }[];
}

interface MailInput {
    to: string;
    subject: string;
    html: string;
    attachments?: { filename: string; content: Buffer; contentType: string }[];
}

/**
 * Mails gehen nicht mehr direkt raus, sondern in die Warteschlange email_outbox (Migration 023);
 * MailOutboxSender verschickt sie. Damit haengt kein Request am Mail-Anbieter, und die Antwortzeit
 * verraet nicht, ob eine Mail ausgeloest wurde. Ein Fehler hier heisst: Eintrag nicht gespeichert (DB).
 */
@Injectable()
export class MailService {
    constructor(@InjectDataSource() private readonly dataSource: DataSource) { }

    private async enqueue(mail: MailInput): Promise<void> {
        const payload: OutboxMail = {
            to: mail.to,
            subject: mail.subject,
            html: mail.html,
            attachments: mail.attachments?.map((a) => ({
                filename: a.filename,
                content: a.content.toString('base64'),
                contentType: a.contentType,
            })),
        };
        await this.dataSource.query('INSERT INTO email_outbox (payload) VALUES ($1)', [encryptField(JSON.stringify(payload))]);
    }

    async sendVerificationEmail(to: string, token: string) {
        const link = `${process.env.APP_URL}/auth/verify?token=${token}`;

        await this.enqueue({
            // TODO: if managed account, use contact_email_encrypted from managed_accounts instead
            to,
            subject: 'Email bestätigen – Paarship',
            html: `
        <h2>Willkommen bei Paarship!</h2>
        <p>Bitte bestätige deine Email-Adresse:</p>
        <a href="${link}">Email bestätigen</a>
        <p>Der Link ist 24 Stunden gültig.</p>
      `,
        });
    }

    // Registrierung mit bereits bekannter Adresse: Hinweis statt 409, damit nicht erkennbar ist, ob ein Konto existiert
    async sendAccountExistsEmail(to: string) {
        await this.enqueue({
            to,
            subject: `Registrierung – Paarship`,
            html: `
        <h2>Du hast dich schon bei Paarship registriert</h2>
        <p>Für diese E-Mail-Adresse gibt es bereits ein Konto. Du kannst dich einfach anmelden, bei vergessenem Passwort nutzt du „Passwort vergessen“.</p>
        <p>Warst du das nicht, kannst du diese Mail ignorieren.</p>
      `,
        });
    }

    async sendPasswordResetEmail(to: string, token: string) {
        const link = `${process.env.APP_URL}/reset-password?token=${token}`;

        await this.enqueue({
            // TODO: if managed account, use contact_email_encrypted from managed_accounts instead
            to,
            subject: 'Passwort zurücksetzen – Paarship',
            html: `
        <h2>Passwort zurücksetzen</h2>
        <p>Klick auf den Link um dein Passwort zurückzusetzen:</p>
        <a href="${link}">Passwort zurücksetzen</a>
        <p>Der Link ist 1 Stunde gültig.</p>
      `,
        });
    }

    async sendBanEmail(to: string, reason: string, expiresAt: Date | null) {
        const durationText = expiresAt
            ? `bis ${expiresAt.toLocaleDateString('de-DE')}`
            : 'dauerhaft';

        await this.enqueue({
            to,
            subject: 'Dein Account wurde gesperrt',
            html: `
        <h2>Dein Account wurde gesperrt</h2>
        <p><strong>Grund:</strong> ${reason}</p>
        <p><strong>Dauer:</strong> ${durationText}</p>
      `,
        });
    }

    // PDF as an attachment, not a link: the export contains real PII
    // (decrypted email, Art.-9 sensitive data) and the object storage bucket
    // profile photos use is public-read — a link there would be a data leak.
    async sendGdprExportEmail(to: string, pdfBuffer: Buffer) {
        await this.enqueue({
            to,
            subject: 'Dein Datenexport ist fertig – Paarship',
            html: `
        <h2>Dein Datenexport ist fertig</h2>
        <p>Im Anhang findest du alle personenbezogenen Daten, die wir zu deinem Konto gespeichert haben (Art. 15 DSGVO).</p>
      `,
            attachments: [{
                filename: 'paarship-daten-export.pdf',
                content: pdfBuffer,
                contentType: 'application/pdf',
            }],
        });
    }

    async sendAutoSuspendEmail(to: string) {
        await this.enqueue({
            to,
            subject: 'Dein Account wurde vorübergehend gesperrt',
            html: `
        <h2>Dein Account wurde vorübergehend gesperrt</h2>
        <p>Dein Profil wurde aufgrund mehrerer Meldungen automatisch gesperrt. Ein Admin wird den Fall prüfen.</p>
      `,
        });
    }

    // Shop-Alarm an Admins: nur Bestell-/Fallnummer und Link, keine Kaeuferdaten
    async sendShopAlertEmail(to: string, subject: string, text: string, link: string) {
        await this.enqueue({
            to,
            subject,
            html: `
        <h2>${subject}</h2>
        <p>${text}</p>
        <a href="${link}">Zur Shop-Konsole</a>
      `,
        });
    }

    // Rechnung als Anhang (nicht als Link: der Bucket ist public-read)
    async sendShopInvoiceEmail(to: string, subject: string, text: string, filename: string, pdf: Buffer) {
        await this.enqueue({
            to,
            subject,
            html: `<p>${text}</p>`,
            attachments: [{ filename, content: pdf, contentType: 'application/pdf' }],
        });
    }

    // § 312i BGB: Eingang bestaetigen — ausdruecklich noch keine Annahme
    async sendShopOrderReceivedEmail(to: string, orderNo: string, total: string, link: string) {
        await this.enqueue({
            to,
            subject: `Bestellung #${orderNo} eingegangen`,
            html: `
        <h2>Danke, deine Bestellung ist eingegangen</h2>
        <p>Bestellung #${orderNo} über ${total}. Der Betrag ist auf deiner Karte nur reserviert.</p>
        <p>Das ist eine Eingangsbestätigung, noch keine Annahme. Sobald wir deine Bestellung annehmen, wird abgebucht und du bekommst die Rechnung.</p>
        <a href="${link}">Bestellung ansehen</a>
      `,
        });
    }

    async sendShopOrderDeclinedEmail(to: string, orderNo: string, reason: 'rejected' | 'expired', link: string) {
        const text = reason === 'rejected'
            ? 'Wir können deine Bestellung leider nicht annehmen.'
            : 'Wir konnten deine Bestellung leider nicht rechtzeitig bestätigen.';
        await this.enqueue({
            to,
            subject: `Bestellung #${orderNo} nicht angenommen`,
            html: `
        <h2>${text}</h2>
        <p>Die Reservierung auf deiner Karte ist aufgehoben, es wurde nichts abgebucht.</p>
        <a href="${link}">Bestellung ansehen</a>
      `,
        });
    }
}
