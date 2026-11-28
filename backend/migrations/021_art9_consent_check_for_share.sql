-- 021_art9_consent_check_for_share.sql
-- Race beim Widerruf der Art.-9-Einwilligung: trigger_check_art9_consent las consent_logs ohne Sperre.
-- Lief der Widerruf (UPDATE consent_logs SET withdrawn_at -> trg_consent_withdrawal loescht
-- profile_sensitive_data) zwischen Pruefung und COMMIT eines INSERT, sah dessen DELETE die neue Zeile
-- nicht: Gesundheitsdaten blieben trotz Widerruf stehen. FOR SHARE OF c laesst den Widerruf warten, bis
-- der INSERT committet ist; sein DELETE erwischt die Zeile dann.
-- FOR SHARE, nicht FOR KEY SHARE: KEY SHARE blockiert ein UPDATE von withdrawn_at nicht.
-- Gefunden im Snippet-Check von StuffToResuse (S-db-6, 2026-11-25), das Muster stammt von hier.
-- Wiederholbar (CREATE OR REPLACE), der Trigger bleibt unveraendert.
CREATE OR REPLACE FUNCTION public.trigger_check_art9_consent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  consent_valid BOOLEAN;
BEGIN
  SELECT (
    c.accepted = true
    AND a.type = 'sensitive_data'
    AND c.withdrawn_at IS NULL
  )
  INTO consent_valid
  FROM consent_logs c
  JOIN agb_versions a ON a.id = c.agb_version_id
  WHERE c.id = NEW.consent_id
    AND c.user_id = NEW.user_id
  FOR SHARE OF c;

  IF consent_valid IS NOT TRUE THEN
    RAISE EXCEPTION 'Art.9 DSGVO: Keine gültige Einwilligung für Gesundheitsdaten vorhanden. consent_id: %', NEW.consent_id;
  END IF;

  RETURN NEW;
END;
$$;
