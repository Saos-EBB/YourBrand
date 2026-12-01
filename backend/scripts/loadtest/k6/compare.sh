#!/usr/bin/env bash
#
# Vorher/Nachher-Vergleich in einem Rutsch (unbeaufsichtigt, ~2-2,5 h). Jede Messung ist kurz (Stufen von wenigen
# Minuten), die Dauer kommt nur aus der Zahl der Stufen.
#
#   1. Vorher:  Stack aus BEFORE_DIR (Git-Worktree auf dem Stand vor den Perf-Fixes), Client-Profil "heute"
#   2. Nachher: Stack aus diesem Repo, Profil "neu" (optional zusaetzlich "neu-polls", WITH_NEU_POLLS=1)
#   3. Dauer:   15 min bei 80 % des Nachher-Sweetspots (Speicher, Erwaermung, Heruntertakten)
#   4. Reconnect: 5.000 User, nach 3 min wird eine Backend-Replika neu gestartet
#
# Usage: BEFORE_DIR=/pfad/zum/worktree ./compare.sh
# Ergebnis-Ordner: k6-logs/compare-<ts>/ mit Links auf die einzelnen sweetspot-Laeufe und phases.log
#
set -uo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$DIR/../../../.." && pwd)"
BEFORE_DIR="${BEFORE_DIR:?BEFORE_DIR fehlt (Worktree mit dem Vorher-Stand)}"
OUT="${DIR}/k6-logs/compare-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$OUT"
LOG="$OUT/phases.log"
SEED_USERS="${SEED_USERS:-10000}"

SERVICES=(XXX_db_load XXX_redis_load minio-load minio-load-init XXX_backend_load XXX_backend_load_replica
          XXX_backend_load_heavy XXX_backend_load_auth XXX_lb_load XXX_worker_load)

log() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

# Stack aus <dir> hochziehen (gleicher Compose-Projektname, Volumes bleiben), warten bis der LB antwortet
stack_up() {
  local dir="$1"
  log "Stack aus ${dir} ($(git -C "$dir" rev-parse --short HEAD)) wird hochgezogen"
  ( cd "$dir" && SEED_USERS="$SEED_USERS" docker compose -f docker-compose.yml -f docker-compose.loadtest.yml \
      up -d --build --force-recreate "${SERVICES[@]}" ) >> "$LOG" 2>&1
  local waited=0
  until curl -sf -o /dev/null http://localhost:3100/ready; do
    sleep 10; waited=$((waited + 10))
    [ "$waited" -ge 1500 ] && { log "FEHLER: Stack nach 25 min nicht bereit"; exit 1; }
  done
  # Seeds laufen beim Start neu: Konversationen fuer den k6-Token-Pool (500 Seed-User, je 6) wieder anlegen
  docker exec -i XXX_db_load sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >> "$LOG" 2>&1 <<'SQL'
WITH pool AS (
  SELECT user_id, row_number() OVER (ORDER BY nickname) AS n
  FROM profiles WHERE nickname ~ '^seed_user_' ORDER BY nickname LIMIT 500
), pairs AS (
  SELECT a.user_id AS x, b.user_id AS y
  FROM pool a CROSS JOIN generate_series(1, 3) AS g(d)
  JOIN pool b ON b.n = ((a.n - 1 + g.d) % 500) + 1
)
INSERT INTO conversations (user_a_id, user_b_id)
SELECT DISTINCT LEAST(x, y), GREATEST(x, y) FROM pairs
ON CONFLICT (user_a_id, user_b_id) DO NOTHING;
SQL
  log "Stack bereit nach ${waited}s, $(docker ps --format '{{.Names}}' | grep -c XXX_backend_load_replica) Replikas"
  sleep 30
}

sweet() {
  local label="$1" profile="$2"; shift 2
  log "Sweetspot ${label} (${profile}) $*"
  env "$@" "$DIR/sweetspot.sh" "$label" "$profile" 2>&1 | tee -a "$LOG"
  local run; run=$(ls -dt "$DIR"/k6-logs/sweetspot-"${label}"-* | head -1)
  ln -sfn "$run" "$OUT/$label"
  LAST_SWEET=$(sed -n 's/^sweetspot=\([0-9]*\).*/\1/p' "$run/params.txt")
}

systemd-inhibit --what=sleep:idle --who=k6-compare --why="Lasttest" sleep infinity &
INHIBIT=$!
trap 'kill $INHIBIT 2>/dev/null' EXIT

log "Start. Vorher: ${BEFORE_DIR}  Nachher: ${REPO}"

stack_up "$BEFORE_DIR"
sweet vorher heute LEVELS="${LEVELS_BEFORE:-2000 4000 6000 8000 10000}" BISECT=1

stack_up "$REPO"
sweet nachher neu LEVELS="${LEVELS_AFTER:-5000 10000 15000 20000 25000}" BISECT=1
AFTER_SWEET="$LAST_SWEET"
if [ "${WITH_NEU_POLLS:-0}" = 1 ]; then
  sweet nachher-polls neu-polls LEVELS="${LEVELS_AFTER:-5000 10000 15000 20000 25000}" BISECT=1
fi

if [ "${AFTER_SWEET:-0}" -gt 0 ]; then
  soak=$(( AFTER_SWEET * 8 / 10 / 500 * 500 ))
  sweet dauer neu LEVELS="$soak" BISECT=0 HOLD=15m
fi

sweet reconnect neu LEVELS="${RECONNECT_USERS:-5000}" BISECT=0 HOLD=5m RESTART_AFTER_S=180

log "Fertig. Ergebnisse: ${OUT}"
