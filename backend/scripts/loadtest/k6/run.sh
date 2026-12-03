#!/usr/bin/env bash
#
# Startet realistic-mix.js mit lokalem k6 oder, falls nicht installiert, ueber das Docker-Image grafana/k6.
# Ergebnisse unter k6-logs/<zeitstempel>/: summary.json, report.html (k6-Web-Dashboard-Export), stdout.log.
# Live-Dashboard waehrend des Laufs: http://localhost:5665
#
# Usage (Parameter als Env, alle optional ausser LOADTEST_KEY):
#   LOADTEST_KEY=... ./run.sh                                   # Smoke: 800 idle + 200 aktiv
#   LOADTEST_KEY=... IDLE_USERS=4000 ACTIVE_USERS=1000 ./run.sh
#   LOADTEST_KEY=... BASE_URL=http://192.168.1.20:3100 ./run.sh  # von einem zweiten Rechner
#
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TS="$(date +%Y%m%d-%H%M%S)"
OUT="${DIR}/k6-logs/${TS}"
mkdir -p "$OUT"

# Alle Parameter, die realistic-mix.js liest
VARS=(BASE_URL LOADTEST_KEY IDLE_USERS ACTIVE_USERS RAMP HOLD TOKEN_POOL LOGIN_BATCH SEED_PASSWORD CLIENT_MODE
      HEALTH_POLL_S HEARTBEAT_S SESSION_MIN_S SESSION_MAX_S THINK_MIN_S THINK_MAX_S ALLOW_NO_KEY)

{
  echo "Start: ${TS}"
  for v in "${VARS[@]}"; do
    [ "$v" = LOADTEST_KEY ] && continue
    [ -n "${!v:-}" ] && echo "  ${v}=${!v}"
  done
} | tee "${OUT}/params.txt"

export K6_WEB_DASHBOARD=true
export K6_WEB_DASHBOARD_EXPORT="report.html"

if command -v k6 >/dev/null 2>&1; then
  ulimit -n 1048576 2>/dev/null || ulimit -n "$(ulimit -Hn)"
  cd "$OUT"
  k6 run --summary-export summary.json "${DIR}/realistic-mix.js" 2>&1 | tee stdout.log
else
  ENV_ARGS=()
  for v in "${VARS[@]}"; do [ -n "${!v:-}" ] && ENV_ARGS+=(-e "${v}=${!v}"); done
  # --network host: localhost:3100 ist dann der nginx-LB des Loadtest-Stacks
  docker run --rm -i --network host --ulimit nofile=1048576:1048576 \
    -u "$(id -u):$(id -g)" \
    -e K6_WEB_DASHBOARD -e K6_WEB_DASHBOARD_EXPORT "${ENV_ARGS[@]}" \
    -v "${DIR}:/scripts:ro" -v "${OUT}:/out" -w /out \
    grafana/k6:latest run --summary-export summary.json /scripts/realistic-mix.js 2>&1 | tee "${OUT}/stdout.log"
fi

echo "Ergebnisse: ${OUT}"
