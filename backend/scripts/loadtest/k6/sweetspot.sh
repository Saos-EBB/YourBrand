#!/usr/bin/env bash
#
# Sucht mit kurzen Stufen die hoechste Zahl gleichzeitiger User, die der Stack noch "bestanden" traegt
# (Schwellen in realistic-mix.js). Erst grobe Stufen (LEVELS) bis zur ersten durchgefallenen, dann BISECT-mal
# halbieren. Keine stundenlangen Laeufe: je Stufe Ramp (mind. 2 min, ~80 neue User/s) + HOLD + 1 min Abbau.
#
# Usage:
#   ./sweetspot.sh <label> [profil]      profil: heute | neu | neu-polls   (Default neu)
#     heute     = Client wie auf main: Polling-Handshake, /health alle 30 s, Heartbeat alle 2 min
#     neu       = Client nach den Fixes: nur WebSocket, kein Health-Poll, kein Heartbeat
#     neu-polls = nur WebSocket, Polls wie heute (trennt den Effekt der Polls von dem der Server-Fixes)
#   Env: LEVELS="2000 5000 10000 15000 20000"  ACTIVE_PCT=20  HOLD=3m  BISECT=2  K6_CPUS=3
#        RESTART_AFTER_S=<s>  startet <s> Sekunden nach Stufenbeginn eine Backend-Replika neu (Reconnect-Test)
#
# Ergebnisse: k6-logs/sweetspot-<label>-<ts>/ mit results.tsv (eine Zeile je Stufe), je Stufe summary.json,
# stdout.log, docker-stats.csv, host.csv (Last, CPU-Takt, Temperatur, freie Platte).
#
set -uo pipefail

LABEL="${1:?Label fehlt, z. B. ./sweetspot.sh branch neu}"
PROFILE="${2:-neu}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$DIR/../../../.." && pwd)"
OUT="${DIR}/k6-logs/sweetspot-${LABEL}-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$OUT"

LEVELS="${LEVELS:-2000 5000 10000 15000 20000}"
ACTIVE_PCT="${ACTIVE_PCT:-20}"
HOLD="${HOLD:-3m}"
BISECT="${BISECT:-2}"
K6_CPUS="${K6_CPUS:-3}"
MIN_FREE_GB="${MIN_FREE_GB:-15}"
MAX_TEMP_C="${MAX_TEMP_C:-95}"

LOADTEST_KEY="${LOADTEST_KEY:-$(awk -F= '/^LOADTEST_KEY=/{print $2}' "$REPO/.env")}"
[ -n "$LOADTEST_KEY" ] || { echo "LOADTEST_KEY fehlt (weder Env noch .env)"; exit 1; }

case "$PROFILE" in
  heute)     PROFILE_ENV=(-e CLIENT_MODE=current -e HEALTH_POLL_S=30 -e HEARTBEAT_S=120) ;;
  neu)       PROFILE_ENV=(-e CLIENT_MODE=ws -e HEALTH_POLL_S=0 -e HEARTBEAT_S=0) ;;
  neu-polls) PROFILE_ENV=(-e CLIENT_MODE=ws -e HEALTH_POLL_S=30 -e HEARTBEAT_S=120) ;;
  *) echo "Unbekanntes Profil: $PROFILE"; exit 1 ;;
esac

TEMP_FILE="$(grep -l k10temp /sys/class/hwmon/*/name 2>/dev/null | head -1 | xargs -r dirname)/temp1_input"

free_gb() { df -BG --output=avail / | tail -1 | tr -dc '0-9'; }
temp_c() { [ -r "$TEMP_FILE" ] && echo $(( $(cat "$TEMP_FILE") / 1000 )) || echo 0; }
mhz_avg() { awk '/^cpu MHz/{s+=$4;n++} END{if(n) printf "%d", s/n}' /proc/cpuinfo; }

# Laeuft waehrend einer Stufe im Hintergrund, alle 10 s
monitor() {
  local dir="$1"
  echo "ts,load1,mhz_avg,temp_c,free_gb" > "$dir/host.csv"
  echo "ts,name,cpu_pct,mem" > "$dir/docker-stats.csv"
  while true; do
    local ts; ts=$(date +%s)
    echo "$ts,$(cut -d' ' -f1 /proc/loadavg),$(mhz_avg),$(temp_c),$(free_gb)" >> "$dir/host.csv"
    docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}}' 2>/dev/null \
      | grep -E 'XXX_|load|k6_sweetspot' | sed "s/^/$ts,/" >> "$dir/docker-stats.csv"
    sleep 10
  done
}

# Eine Stufe: <users> -> setzt STEP_PASS (0/1) und schreibt eine Zeile in results.tsv
run_step() {
  local users="$1"
  local active=$(( users * ACTIVE_PCT / 100 ))
  local idle=$(( users - active ))
  local ramp_s=$(( users / 80 )); [ "$ramp_s" -lt 120 ] && ramp_s=120
  local sdir="$OUT/step-${users}"
  mkdir -p "$sdir"

  local free; free=$(free_gb)
  if [ "$free" -lt "$MIN_FREE_GB" ]; then echo "ABBRUCH: nur ${free} GB frei"; exit 2; fi

  echo "== Stufe ${users} User (${idle} idle / ${active} aktiv), Ramp ${ramp_s}s, Hold ${HOLD}, Profil ${PROFILE}"
  monitor "$sdir" & local mon=$!

  docker run --rm -i --name k6_sweetspot --network host --cpus "$K6_CPUS" \
    --ulimit nofile=1048576:1048576 -u "$(id -u):$(id -g)" \
    -e LOADTEST_KEY="$LOADTEST_KEY" -e BASE_URL="${BASE_URL:-http://localhost:3100}" \
    -e IDLE_USERS="$idle" -e ACTIVE_USERS="$active" -e RAMP="${ramp_s}s" -e HOLD="$HOLD" \
    "${PROFILE_ENV[@]}" \
    -v "${DIR}:/scripts:ro" -v "${sdir}:/out" -w /out \
    grafana/k6:latest run --quiet --summary-export summary.json /scripts/realistic-mix.js > "$sdir/stdout.log" 2>&1 &
  local k6pid=$!

  if [ -n "${RESTART_AFTER_S:-}" ]; then
    ( sleep "$RESTART_AFTER_S"
      local victim; victim=$(docker ps --format '{{.Names}}' | grep -m1 'XXX_backend_load_replica')
      echo "$(date +%s) restart ${victim}" >> "$sdir/events.log"
      docker restart "$victim" >/dev/null
      echo "$(date +%s) restarted ${victim}" >> "$sdir/events.log" ) &
  fi

  # Sicherheitsabbruch bei Hitze waehrend der Stufe
  while kill -0 "$k6pid" 2>/dev/null; do
    if [ "$(temp_c)" -ge "$MAX_TEMP_C" ]; then
      echo "ABBRUCH: CPU $(temp_c) °C"; docker stop k6_sweetspot >/dev/null 2>&1
    fi
    sleep 5
  done
  wait "$k6pid"; local rc=$?
  kill "$mon" 2>/dev/null; wait "$mon" 2>/dev/null

  # rc 0 = alle Schwellen gehalten, 99 = Schwelle gerissen, sonst Fehler im Lauf
  STEP_PASS=0; [ "$rc" -eq 0 ] && STEP_PASS=1
  local s="$sdir/summary.json"
  local m='.metrics'
  local reqs p95 fail sio_p95 sio_fail sio_conn sio_lost
  reqs=$(jq -r "$m[\"http_reqs\"].rate // 0 | floor" "$s" 2>/dev/null || echo -)
  p95=$(jq -r "$m[\"http_req_duration{kind:api}\"][\"p(95)\"] // 0 | floor" "$s" 2>/dev/null || echo -)
  fail=$(jq -r "$m[\"http_req_failed{kind:api}\"].value // 0 | .*10000 | floor / 100" "$s" 2>/dev/null || echo -)
  sio_p95=$(jq -r "$m.sio_connect_time[\"p(95)\"] // 0 | floor" "$s" 2>/dev/null || echo -)
  sio_fail=$(jq -r "$m.sio_connect_fail.value // 0 | .*10000 | floor / 100" "$s" 2>/dev/null || echo -)
  sio_conn=$(jq -r "$m.sio_connected.count // 0" "$s" 2>/dev/null || echo -)
  sio_lost=$(jq -r "$m.sio_unexpected_close.count // 0" "$s" 2>/dev/null || echo -)
  local peak_temp max_load min_mhz
  peak_temp=$(awk -F, 'NR>1 && $4>m{m=$4} END{print m+0}' "$sdir/host.csv")
  max_load=$(awk -F, 'NR>1 && $2>m{m=$2} END{print m+0}' "$sdir/host.csv")
  min_mhz=$(awk -F, 'NR>1 && (m==""||$3<m){m=$3} END{print m+0}' "$sdir/host.csv")
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' \
    "$users" "$STEP_PASS" "$rc" "$reqs" "$p95" "$fail" "$sio_p95" "$sio_fail" "$sio_conn" "$sio_lost" \
    "$peak_temp" "$max_load" "$min_mhz" "$PROFILE" >> "$OUT/results.tsv"
  echo "   -> $([ $STEP_PASS = 1 ] && echo BESTANDEN || echo DURCHGEFALLEN) (rc ${rc}) req/s ${reqs}, p95 ${p95} ms, Fehler ${fail} %, Socket-p95 ${sio_p95} ms, Socket-Fehler ${sio_fail} %, Sockets ${sio_conn}, Temp max ${peak_temp} °C"
  sleep 30
}

printf 'users\tpass\trc\treq_s\tapi_p95_ms\tapi_fail_pct\tsio_p95_ms\tsio_fail_pct\tsio_connected\tsio_lost\ttemp_max_c\tload_max\tmhz_min\tprofile\n' > "$OUT/results.tsv"
{
  echo "label=$LABEL profile=$PROFILE levels=$LEVELS active_pct=$ACTIVE_PCT hold=$HOLD bisect=$BISECT k6_cpus=$K6_CPUS"
  echo "git=$(git -C "$REPO" rev-parse --short HEAD) branch=$(git -C "$REPO" rev-parse --abbrev-ref HEAD)"
  docker ps --format '{{.Names}} {{.Image}}' | grep -E 'XXX_|load' | sort
} > "$OUT/params.txt"

last_pass=0; first_fail=0
for lvl in $LEVELS; do
  run_step "$lvl"
  if [ "$STEP_PASS" = 1 ]; then last_pass=$lvl; else first_fail=$lvl; break; fi
done

if [ "$first_fail" -gt 0 ]; then
  for _ in $(seq 1 "$BISECT"); do
    mid=$(( (last_pass + first_fail) / 2 / 500 * 500 ))
    { [ "$mid" -le "$last_pass" ] || [ "$mid" -ge "$first_fail" ]; } && break
    run_step "$mid"
    if [ "$STEP_PASS" = 1 ]; then last_pass=$mid; else first_fail=$mid; fi
  done
fi

echo "sweetspot=${last_pass} first_fail=${first_fail}" | tee -a "$OUT/params.txt"
echo "Ergebnisse: $OUT"
