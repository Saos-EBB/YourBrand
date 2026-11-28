-- 020_beef_active_pair_unique.sql
-- Hoechstens ein laufender Beef je Paar, egal wer wen herausfordert. BeefService.create prueft das vorher per
-- SELECT, zwei gleichzeitige Anfragen kamen aber beide durch (lesen, dann einfuegen). Der Index macht es atomar;
-- create() uebersetzt den Verstoss (23505, uq_beefs_active_pair) in 409 "Es läuft bereits ein Beef zwischen euch.".
-- Laufend = alle Status ausser closed/chickened (Liste wie chk_beef_status und die Pruefung in create()).
--
-- Bestehende Dubletten: frische Mandanten (Tenant-Init) haben keine, die Demo-Seeds legen je Paar nur einen Beef an.
-- Eine aeltere Datenbank kann welche haben. Dann bricht die Migration nicht ab (sonst bleibt die Initialisierung
-- haengen) und aendert auch keine Beefs (Pots, Einsaetze), sondern legt den Index nicht an und warnt. Nach dem
-- Aufraeumen der gemeldeten Paare die Datei erneut ausfuehren.
DO $$
DECLARE
    dup_pairs int;
BEGIN
    SELECT count(*) INTO dup_pairs FROM (
        SELECT 1 FROM beefs
         WHERE status IN ('pending_approval', 'waiting', 'active', 'game_pending', 'in_game')
         GROUP BY LEAST(initiator_id, target_id), GREATEST(initiator_id, target_id)
        HAVING count(*) > 1
    ) d;
    IF dup_pairs > 0 THEN
        RAISE WARNING '020: % Paar(e) mit mehreren laufenden Beefs, Index uq_beefs_active_pair NICHT angelegt', dup_pairs;
    ELSE
        CREATE UNIQUE INDEX IF NOT EXISTS uq_beefs_active_pair
            ON beefs (LEAST(initiator_id, target_id), GREATEST(initiator_id, target_id))
            WHERE status IN ('pending_approval', 'waiting', 'active', 'game_pending', 'in_game');
    END IF;
END $$;
