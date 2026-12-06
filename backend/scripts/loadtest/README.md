# Loadtest

Three independent modes (see each script's header comment for usage/env vars), all runnable directly or via the dashboard:

- **Mode 1 — login capacity:** `login-capacity.sh`. Stepped-ramp test
  against only `POST /auth/login`, to find how many logins/sec the backend
  (bcrypt) sustains. Has its own summary table and is also start/stop-able
  and browsable from the dashboard's "Mode 1" tab.
- **Mode 2 — prefetch + endpoint load:** `generate-users-csv.sh` ->
  `prefetch-tokens.sh` (logs a small token-pool of users in once, writes
  `tokens.csv`) -> `loadtest.sh` (flat random-action loop over all known
  endpoints from `actions.sh`, `NUM_USERS` concurrent workers reusing that
  pool round-robin, no login in the loop). `run-loadtest.sh` orchestrates
  all of this end to end, sizing the token pool at `NUM_USERS/10` and
  gating on enough fake users actually being seeded — this is the
  dashboard's "Mode 2" tab.
- **Mode 3 — endpoint rate:** `endpoint-rate.sh`. Same stepped rate ramp
  as Mode 1, but against a chosen subset of `actions.sh`'s endpoints
  (`ENDPOINTS=discover_deck,media_upload ...`, unset = all) instead of one
  fixed endpoint — for isolating exactly which endpoint becomes the
  bottleneck and at what req/s, independent of user count. Own small
  self-sufficient token pool (`TOKEN_POOL_SIZE`, default 500). Dashboard's
  "Mode 3" tab.

`actions.sh` holds the shared endpoint actions (discover, chat, coin,
media upload, contact requests, admin) that Mode 2 and Mode 3 both fire —
sourced, not duplicated, so they can't drift apart.

All modes go to `http://localhost:3100`, the nginx load balancer
(`nginx-lb.conf`) in front of the fast and heavy backend instances. The
backend lifts throttling, issues long-lived tokens and allows the coin test
purchase only for requests whose `X-Loadtest-Key` header matches
`LOADTEST_KEY` (set in the external load generator). These scripts don't
send that header, so against this stack they run with normal limits.

Run Mode 1 first to find a safe login rate, then pass it to Mode 2's
prefetch step, e.g. `BATCH_SIZE=30 BATCH_PAUSE=1 ./run-loadtest.sh 1000 300`.

## Dashboard

A live view onto all three modes' output — plain Node, no dependencies, no
build step. It does not run the loadtest logic itself; for Mode 2/Mode 3
it tails the run's log directory's `*.csv` rows while the script runs
(same aggregator either way — grouped by path, 2xx/4xx/5xx categorized),
for Mode 1 it parses `login-capacity.sh`'s stdout table live (Mode 3
reuses that same table-row parser on top of its own log tailing) — and
can start/stop any of the three scripts for you.

A **History** tab merges every past run across all three modes into one
timestamp-sorted list (health dot, params, key numbers, mini health bar);
clicking a row loads that run's full detail into its mode's view.

**Start:**

```bash
cd dashboard
npm start
```

**Open:** http://127.0.0.1:4300 (binds to localhost only).

Requirements for the parts you actually use:
- Live docker stats (CPU/Mem for `XXX_backend_load` / `XXX_db_load`) need
  those containers running and the `docker` CLI on `PATH`; if not, that
  panel just stays empty.
- The Start button (Mode 2) runs `run-loadtest.sh <numUsers> <durationSec>`,
  so the loadtest backend stack needs to be up first (same requirement as
  running `run-loadtest.sh` directly — see its own health-check step).
- Modes 2 and 3 need enough fake users seeded in the loadtest DB
  (`SEED_USERS=<n>` on the `XXX_backend_load` container — see the root
  `backend/README.md`'s Load Testing section). Mode 2 checks this up
  front and stops with the exact fix command if there aren't enough;
  Mode 3's smaller fixed pool rarely runs into it.

## k6 — realistischer Nutzer-Mix (gleichzeitige User statt req/s)

`k6/realistic-mix.js`, gestartet mit `k6/run.sh`. Lokales k6, sonst das Docker-Image `grafana/k6`. Ein virtueller
User (VU) ist ein eingeloggter User mit offenem Tab:

- **Seitenaufruf:** `/profile/me` 2×, `/notifications`, `/chat/requests/incoming`, `/tenant`, `/health`.
- **Danach:** ein WebSocket (`/ws`), der eine zufällige Session-Länge offen bleibt (Default 5–20 min). Dann folgen ein
  neuer Seitenaufruf und ein neuer Socket.
- **Polling des offenen Tabs, wie im Frontend:** `/health` alle 30 s, `/profile/me` alle 2 min.
- **Aktive User zusätzlich, alle 3–15 s eine Aktion:**
  - Deck,
  - Konversationen und Nachrichten,
  - `send_message`/`typing` über den Socket,
  - Coins, Notifications, Suche, Reload.

Der WebSocket spricht das Protokoll von `backend/src/common/realtime/realtime.hub.ts` (JSON-Frames `{ e, d }`, erster
Frame `auth` mit Token, Server antwortet `ready`), wie `frontend/lib/socket.ts`. Die Metriken heißen weiter `sio_*`,
damit sie mit alten Läufen vergleichbar bleiben. Läufe vor dem Umbau (socket.io, `CLIENT_MODE`) sind mit
`git log` vor `5fccadd` reproduzierbar.

```bash
cd backend/scripts/loadtest/k6
LOADTEST_KEY=<wie im Stack> ./run.sh                                     # Smoke: 800 idle + 200 aktiv
LOADTEST_KEY=... IDLE_USERS=4000 ACTIVE_USERS=1000 RAMP=10m HOLD=15m ./run.sh
LOADTEST_KEY=... HEALTH_POLL_S=0 HEARTBEAT_S=0 ./run.sh                # ohne Hintergrund-Polls
LOADTEST_KEY=... BASE_URL=http://<laptop-ip>:3100 ./run.sh               # von einem zweiten Rechner
```

Wichtige Parameter (Env): `IDLE_USERS`, `ACTIVE_USERS`, `RAMP`, `HOLD`, `TOKEN_POOL` (Default 500 eingeloggte Seed-User,
die sich die VUs teilen, braucht `SEED_USERS` ≥ `TOKEN_POOL`), `HEALTH_POLL_S`, `HEARTBEAT_S`,
`SESSION_MIN_S`/`SESSION_MAX_S`, `THINK_MIN_S`/`THINK_MAX_S`.

Ergebnis in `k6/k6-logs/<ts>/`: `summary.json`, `report.html`, `stdout.log`, `params.txt`. Live-Dashboard unter
http://localhost:5665. **Bestanden** heißt:

- API-Fehler unter 1 % und p95 unter 500 ms,
- Socket-Connect-Fehler unter 1 % und p95 unter 2 s.

`sio_connected` minus `sio_unexpected_close` zeigt, wie viele Sockets gehalten wurden.

**Beim Auswerten beachten:**

- **Schlüssel:** Ohne `LOADTEST_KEY` bricht das Setup ab. Mit Schlüssel gilt kein Throttling, und die Tokens laufen
  12 h. Die Kosten des Nest-Throttlers sind also nicht in der Messung enthalten.
- **Eine Backend-Instanz für alle Sockets:** nginx verteilt Sockets per `hash $remote_addr`, und ein Generator hat nur
  eine IP. Alle Sockets landen deshalb auf **einer** Backend-Instanz, solange nginx so konfiguriert ist. Das ist der
  heutige Worst Case (genauso bei CGNAT).
- **Generator:** Ab ~5k VUs den Generator auf einen zweiten Rechner legen, sonst nimmt k6 der App Kerne weg. Auf dem
  Generator `ulimit -n` hochsetzen und `net.ipv4.ip_local_port_range="1024 65535"` setzen. Grob 1–5 MB RAM pro VU.
- **Chat:** Haben die Seed-User keine Konversationen, entfallen Nachrichten und `send_message`. Vorher einmal
  `run-loadtest.sh` laufen lassen, das erzeugt Kontaktanfragen und Annahmen.
- **Frontend:** Next.js/SSR ist nicht im Loadtest-Stack, Seitenaufrufe treffen nur die API.
