-- 022_safeguard.sql
-- Schutz-Moderation (Modul safeguard): Faelle aus oeffentlichen Inhalten (A) und
-- Meldungen (B), eingestuft von JEV (Score 0-5), entschieden von Admin/Owner.
-- Idempotent (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS public.safeguard_cases (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    -- public = oeffentlicher Inhalt mit Flag-Treffer, report = Meldung
    source text NOT NULL CHECK (source IN ('public', 'report')),
    -- Wo der Text steht: profile.bio, profile.nickname, board.post, chat ...
    surface text NOT NULL,
    -- Bezug auf den Inhalt (Profil-, Post- oder Nachrichten-ID), fuer Dubletten
    ref_id uuid,
    report_id uuid REFERENCES public.reports(id) ON DELETE SET NULL,
    -- Wessen Inhalt geprueft wird (bei Meldungen: die gemeldete Person)
    subject_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    -- Ausschnitt: [{ who: 'A'|'B'|'X', text, at, marked }], Namen bereits ersetzt.
    -- NULL, sobald die Aufbewahrungsfrist abgelaufen ist.
    snippet jsonb,
    hits jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- Was fuer die Einstufung zaehlt, ohne Namen: { subjectMinor, otherMinor, otherVulnerable, reportReason }
    facts jsonb NOT NULL DEFAULT '{}'::jsonb,
    max_weight smallint NOT NULL DEFAULT 0,
    -- Einstufung durch JEV
    ai_status text NOT NULL DEFAULT 'pending' CHECK (ai_status IN ('pending', 'done', 'failed', 'skipped')),
    ai_score smallint CHECK (ai_score BETWEEN 0 AND 5),
    ai_category text,
    ai_model text,
    ai_at timestamptz,
    -- Entscheidung durch Admin/Owner
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'decided')),
    mod_score smallint CHECK (mod_score BETWEEN 0 AND 5),
    mod_category text,
    -- none = nichts, warning = Verwarnung (Strike-Eintrag bei Meldungen), ban = Sperre (ueber die Nutzerverwaltung)
    -- Stufen: Verwarnung, Sperre (mod_duration 24h/7d/30d), dauerhafter Bann
    mod_action text CHECK (mod_action IN ('none', 'warning', 'suspend', 'ban')),
    mod_duration text CHECK (mod_duration IN ('24h', '7d', '30d')),
    content_removed boolean NOT NULL DEFAULT false,
    -- Entfernter Profiltext (sonst verloren), fuer die Wiederherstellung nach Widerspruch;
    -- wird mit dem Ausschnitt geloescht
    removed_value text,
    -- Strike dieser Entscheidung (Verwarnung/Sperre), wird bei aufgehobener Entscheidung geloescht
    strike_id uuid REFERENCES public.strikes(id) ON DELETE SET NULL,
    -- Widerspruch moeglich bis (DSA Art. 20: mindestens 6 Monate)
    appeal_until timestamptz,
    mod_note text,
    mod_id uuid,
    -- Flag-ids, die der Mod als zu breit markiert hat
    flags_too_broad text[] NOT NULL DEFAULT '{}',
    decided_at timestamptz,
    purge_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Mod-Queue: offene Faelle nach Score, dann Alter
CREATE INDEX IF NOT EXISTS idx_safeguard_cases_queue ON public.safeguard_cases (status, ai_score DESC NULLS FIRST, created_at);
CREATE INDEX IF NOT EXISTS idx_safeguard_cases_subject ON public.safeguard_cases (subject_user_id);
CREATE INDEX IF NOT EXISTS idx_safeguard_cases_purge ON public.safeguard_cases (purge_at) WHERE purge_at IS NOT NULL AND snippet IS NOT NULL;
-- Ein offener Fall je Inhalt und Quelle (erneutes Speichern eines Profils legt keinen zweiten an)
CREATE UNIQUE INDEX IF NOT EXISTS uq_safeguard_cases_open_ref ON public.safeguard_cases (source, surface, ref_id) WHERE status = 'open' AND ref_id IS NOT NULL;

-- Lernbeispiele aus Mod-Urteilen: pseudonymisierter Ausschnitt als Text, ohne
-- Personenbezug per FK, damit sie das Loeschen des Falls ueberleben.
CREATE TABLE IF NOT EXISTS public.safeguard_labels (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    case_id uuid REFERENCES public.safeguard_cases(id) ON DELETE SET NULL,
    source text NOT NULL,
    surface text NOT NULL,
    context text NOT NULL,
    hits jsonb NOT NULL DEFAULT '[]'::jsonb,
    ai_score smallint,
    ai_category text,
    mod_score smallint NOT NULL CHECK (mod_score BETWEEN 0 AND 5),
    mod_category text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_safeguard_labels_created ON public.safeguard_labels (created_at);

-- Widersprueche gegen Entscheidungen (DSA Art. 20). Einer pro Fall. Entscheidet ein Mensch,
-- nicht derjenige, der den Fall entschieden hat (ausser Owner). text wird nach der Frist geloescht.
-- Gegen genau eins: einen Fall der Schutz-Moderation (case_id), eine Sperre/Verwarnung aus
-- der Nutzerverwaltung (strike_ref) oder ein abgelehntes Bild/eine Sprachaufnahme (media_ref). Bei Strikes eine Kopie der Entscheidung (s_*), weil ein
-- aufgehobener Strike geloescht wird, die Begruendung aber sichtbar bleiben muss.
CREATE TABLE IF NOT EXISTS public.safeguard_appeals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id uuid REFERENCES public.safeguard_cases(id) ON DELETE CASCADE,
    strike_ref uuid,
    media_ref uuid REFERENCES public.media_uploads(id) ON DELETE CASCADE,
    s_type text CHECK (s_type IS NULL OR s_type IN ('warning', 'temp', 'permanent')),
    s_reason text,
    s_issued_by uuid,
    s_report_id uuid,
    s_created_at timestamptz,
    s_expires_at timestamptz,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    text text CHECK (text IS NULL OR char_length(text) BETWEEN 1 AND 2000),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'reversed')),
    decided_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    decision_note text,
    restored boolean,
    created_at timestamptz NOT NULL DEFAULT now(),
    decided_at timestamptz,
    purge_at timestamptz,
    CONSTRAINT uq_safeguard_appeals_case UNIQUE (case_id),
    CONSTRAINT uq_safeguard_appeals_strike UNIQUE (strike_ref),
    CONSTRAINT uq_safeguard_appeals_media UNIQUE (media_ref),
    CONSTRAINT chk_safeguard_appeals_target CHECK (num_nonnulls(case_id, strike_ref, media_ref) = 1),
    CONSTRAINT chk_safeguard_appeals_snapshot CHECK (strike_ref IS NULL OR (s_type IS NOT NULL AND s_reason IS NOT NULL AND s_created_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_safeguard_appeals_open ON public.safeguard_appeals (created_at) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_safeguard_appeals_user ON public.safeguard_appeals (user_id);

-- Meldungen an die DSA-Transparenzdatenbank (Art. 24 Abs. 5), nur wenn safeguard.transparencyDb an ist.
-- payload enthaelt keine personenbezogenen Daten; puid ist "case-<id>", "strike-<id>" bzw. "media-<id>".
-- failed = von der Datenbank abgelehnt (Validierung), wird nicht wiederholt; pending mit Backoff.
CREATE TABLE IF NOT EXISTS public.dsa_statements (
    puid text PRIMARY KEY CHECK (puid ~ '^[A-Za-z0-9_-]+$' AND char_length(puid) <= 500),
    kind text NOT NULL CHECK (kind IN ('case', 'strike', 'media')),
    ref_id uuid NOT NULL,
    payload jsonb NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
    attempts integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    last_error text,
    sor_uuid text,
    created_at timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_dsa_statements_pending ON public.dsa_statements (next_attempt_at) WHERE status = 'pending';
