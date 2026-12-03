# Bakes the full current schema into /docker-entrypoint-initdb.d/ so a fresh
# volume auto-provisions on first boot. Postgres runs everything in that
# directory in filename order, once, only on an empty data directory — a
# populated volume (anything short of `docker compose down -v`) is left
# untouched.
#
# migrations/001_baseline.sql is a `pg_dump --schema-only` snapshot of a
# fully-migrated dev database — the schema source of truth (see
# migrations/001_baseline.sql header). Regenerate it with
# `pg_dump -U $DB_USER -d $DB_NAME --schema-only --no-owner --no-privileges`
# whenever the schema changes.
#
# 002+ are the numbered post-baseline migrations from migrations/ — baked in
# here too so a fresh volume doesn't also need a manual `migration:run`-style
# step to catch up. All idempotent (ON CONFLICT DO NOTHING / IF NOT EXISTS /
# DROP ... IF EXISTS), safe to run again if a new migration re-baselines this
# list later. Copied in ascending order on purpose — that's also the order
# Postgres executes them in.
FROM postgis/postgis:16-3.4@sha256:44126d872ac91993766c341e369c539e8196614321765d36a6f1bab0419a5fa5

COPY migrations/001_baseline.sql                          /docker-entrypoint-initdb.d/000_schema.sql
COPY migrations/002_seed_system_user.sql                  /docker-entrypoint-initdb.d/002_seed_system_user.sql
COPY migrations/003_track_b_missing_indexes.sql           /docker-entrypoint-initdb.d/003_track_b_missing_indexes.sql
COPY migrations/004_drop_redundant_ban_expiry_trigger.sql /docker-entrypoint-initdb.d/004_drop_redundant_ban_expiry_trigger.sql
COPY migrations/005_drop_duplicate_beef_status_check.sql  /docker-entrypoint-initdb.d/005_drop_duplicate_beef_status_check.sql
COPY migrations/006_board_and_care.sql                     /docker-entrypoint-initdb.d/006_board_and_care.sql
COPY migrations/007_shop.sql                               /docker-entrypoint-initdb.d/007_shop.sql
COPY migrations/008_premium_codes.sql                      /docker-entrypoint-initdb.d/008_premium_codes.sql
COPY migrations/009_payment_provider_stripe.sql            /docker-entrypoint-initdb.d/009_payment_provider_stripe.sql
COPY migrations/010_beef_games_unique_beef.sql             /docker-entrypoint-initdb.d/010_beef_games_unique_beef.sql
COPY migrations/011_user_interests_drop_duplicate_unique.sql  /docker-entrypoint-initdb.d/011_user_interests_drop_duplicate_unique.sql
COPY migrations/012_media_uploads_file_url_index.sql      /docker-entrypoint-initdb.d/012_media_uploads_file_url_index.sql
COPY migrations/013_media_uploads_pending_queue_index.sql   /docker-entrypoint-initdb.d/013_media_uploads_pending_queue_index.sql
COPY migrations/014_fk_missing_indexes.sql                  /docker-entrypoint-initdb.d/014_fk_missing_indexes.sql
COPY migrations/015_notifications_feed_index.sql            /docker-entrypoint-initdb.d/015_notifications_feed_index.sql
COPY migrations/016_coin_tx_bet_win_and_beef_refund.sql    /docker-entrypoint-initdb.d/016_coin_tx_bet_win_and_beef_refund.sql
COPY migrations/017_fix_pseudonymize_user.sql               /docker-entrypoint-initdb.d/017_fix_pseudonymize_user.sql
COPY migrations/018_admin_audit_log.sql                   /docker-entrypoint-initdb.d/018_admin_audit_log.sql
COPY migrations/019_payment_idempotency_and_coin_clawback.sql  /docker-entrypoint-initdb.d/019_payment_idempotency_and_coin_clawback.sql
COPY migrations/020_beef_active_pair_unique.sql            /docker-entrypoint-initdb.d/020_beef_active_pair_unique.sql
COPY migrations/021_art9_consent_check_for_share.sql      /docker-entrypoint-initdb.d/021_art9_consent_check_for_share.sql
COPY migrations/022_safeguard.sql                         /docker-entrypoint-initdb.d/022_safeguard.sql
