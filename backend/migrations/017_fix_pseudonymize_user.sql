-- 017_fix_pseudonymize_user.sql
-- pseudonymize_user() (001_baseline) schlug immer fehl, der Cron
-- (admin/tasks/pseudonymization.task.ts) loggte nur den Fehler:
--  - email_search_hash = NULL und google_id_hash = NULL verletzen
--    chk_users_login_method -> pseudonymisierte User sind jetzt ausgenommen.
--  - nickname 'Gelöschter Nutzer' verletzt chk_profiles_nickname (Leerzeichen,
--    Umlaut) und bei zwei Usern uq_profiles_nickname -> eindeutiger Platzhalter
--    'deleted_' + 20 Hex-Zeichen aus md5(id) (28 Zeichen, passt ins Muster).
--  - ban_reason = NULL verletzt chk_users_ban_reason bei gebannten Usern ->
--    neutraler Platzhalter statt des Freitexts.
-- Sonst unverändert. Idempotent (DROP ... IF EXISTS, CREATE OR REPLACE).

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS chk_users_login_method;
ALTER TABLE public.users ADD CONSTRAINT chk_users_login_method CHECK (
    email_search_hash IS NOT NULL OR google_id_hash IS NOT NULL OR pseudonymized_at IS NOT NULL
);

CREATE OR REPLACE FUNCTION public.pseudonymize_user(target_user_id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  system_user_id UUID := '00000000-0000-0000-0000-000000000000';
BEGIN
  -- Sicherheitscheck: nur pseudonymisieren wenn deleted_at gesetzt
  IF NOT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = target_user_id
      AND deleted_at IS NOT NULL
      AND pseudonymized_at IS NULL
  ) THEN
    RAISE EXCEPTION 'User % kann nicht pseudonymisiert werden: nicht gelöscht oder bereits pseudonymisiert', target_user_id;
  END IF;

  -- Alle Refresh-Tokens löschen (User kann sich nicht mehr einloggen)
  DELETE FROM public.refresh_tokens WHERE user_id = target_user_id;

  -- User-Felder anonymisieren
  UPDATE public.users SET
    email               = NULL,
    email_search_hash   = NULL,
    google_id_hash      = NULL,
    password_hash       = NULL,
    ban_reason          = CASE WHEN is_banned THEN 'pseudonymized' ELSE NULL END,
    pseudonymized_at    = NOW()
  WHERE id = target_user_id;

  -- Profil anonymisieren
  UPDATE public.profiles SET
    nickname    = 'deleted_' || substr(md5(target_user_id::text), 1, 20),
    bio         = NULL,
    city        = NULL,
    location    = NULL,
    photo_id    = NULL
  WHERE user_id = target_user_id;

  -- Art.9 Daten löschen (DSGVO Pflicht)
  DELETE FROM public.profile_sensitive_data WHERE user_id = target_user_id;

  -- consent_logs: user_id auf System-User setzen (Nachweispflicht bleibt)
  UPDATE public.consent_logs SET user_id = system_user_id WHERE user_id = target_user_id;

  -- payment_logs: user_id auf System-User setzen (§ 147 AO Aufbewahrung bleibt)
  UPDATE public.payment_logs SET user_id = system_user_id WHERE user_id = target_user_id;
END;
$$;
