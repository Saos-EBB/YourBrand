-- 023_email_outbox.sql
-- Mail-Warteschlange (Idee aus YourBrand.0.1, E98): MailService schreibt nur hier hinein,
-- MailOutboxSender verschickt im Hintergrund. Folgen:
--   * Registrierung / Passwort-Reset antworten gleich schnell, egal ob die Adresse existiert
--     (vorher verriet die Antwortzeit den Resend-Aufruf).
--   * Ein Ausfall des Mail-Anbieters bricht keinen Request mehr ab; Versand wird wiederholt.
-- payload = encryptField(JSON { to, subject, html, attachments }), also Empfaenger und Inhalt
-- (z. B. DSGVO-Export) nie im Klartext. Zeile wird nach erfolgreichem Versand geloescht.
-- Idempotent (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS public.email_outbox (
    id bigserial PRIMARY KEY,
    payload bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    -- Naechster Versuch; beim Abholen um die Sperrfrist vorgeschoben (Claim), damit kein
    -- zweiter Lauf dieselbe Mail greift und ein abgestuerzter Lauf sie spaeter erneut versucht.
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    attempts integer NOT NULL DEFAULT 0,
    last_error text
);

CREATE INDEX IF NOT EXISTS email_outbox_due_idx ON public.email_outbox (next_attempt_at);
