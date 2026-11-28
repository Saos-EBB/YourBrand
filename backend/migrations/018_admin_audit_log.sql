-- 018_admin_audit_log.sql
-- Protokoll der Admin-Eingriffe (AdminService.audit): Mail-Änderung,
-- Passwort-Reset gesendet, Rollenwechsel, Sperren/Entsperren,
-- Schutz-Flag, Datenexport, Systemeinstellungen. Bewusst ohne FK auf users,
-- damit Einträge das Löschen/Pseudonymisieren von Konten überleben.
-- Kein Lese-Endpunkt; Auswertung per SQL. Idempotent (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS public.admin_audit_log (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    actor_id uuid,
    action text NOT NULL,
    target_user_id uuid,
    details jsonb,
    created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created_at ON public.admin_audit_log (created_at);
