// Realistischer Nutzer-Mix fuer den Loadtest-Stack: viele User nur mit offenem Tab (Socket + Polling),
// wenige aktive (klicken, chatten). Ein VU = ein User = ein offener Socket.IO-Socket.
// Ziel: wie viele GLEICHZEITIGE User traegt der Stack, nicht wie viele req/s (dafuer endpoint-rate.sh).
// Start und Parameter: siehe README.md in diesem Ordner.

import http from 'k6/http';
import ws from 'k6/ws';
import { check } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

const int = (v, d) => (v === undefined || v === '' ? d : parseInt(v, 10));

const BASE = (__ENV.BASE_URL || 'http://localhost:3100').replace(/\/$/, ''); // Origin ohne /api/v1
const API = `${BASE}/api/v1`;
const WS_BASE = BASE.replace(/^http/, 'ws');
const KEY = __ENV.LOADTEST_KEY || '';

const IDLE_USERS = int(__ENV.IDLE_USERS, 800);
const ACTIVE_USERS = int(__ENV.ACTIVE_USERS, 200);
const RAMP = __ENV.RAMP || '5m';
const HOLD = __ENV.HOLD || '10m';

const TOKEN_POOL = int(__ENV.TOKEN_POOL, 500);      // so viele Seed-User werden eingeloggt; VUs teilen sie
const LOGIN_BATCH = int(__ENV.LOGIN_BATCH, 20);     // parallele Logins im Setup (Login ist der engste Pfad)
const PASSWORD = __ENV.SEED_PASSWORD || 'SeedUser1234!'; // wie generate-users-csv.sh / seed-extra-users.ts

// current = wie frontend/lib/socket.ts heute (Polling-Handshake, dann Upgrade); ws = nur WebSocket (geplanter Fix)
const CLIENT_MODE = __ENV.CLIENT_MODE || 'current';
// Polls wie im Frontend heute; 0 schaltet einen Poll ab (zum Vergleich vor/nach dem Fix)
const HEALTH_POLL_S = int(__ENV.HEALTH_POLL_S, 30);   // frontend/hooks/useBackendHealth.ts
const HEARTBEAT_S = int(__ENV.HEARTBEAT_S, 120);      // frontend/hooks/useHeartbeat.ts
// Wie lange ein Tab offen bleibt, danach neuer Seitenaufruf (Burst + neuer Socket)
const SESSION_MIN_S = int(__ENV.SESSION_MIN_S, 300);
const SESSION_MAX_S = int(__ENV.SESSION_MAX_S, 1200);
// Denkzeit aktiver User zwischen zwei Aktionen
const THINK_MIN_S = int(__ENV.THINK_MIN_S, 3);
const THINK_MAX_S = int(__ENV.THINK_MAX_S, 15);

const sioConnectTime = new Trend('sio_connect_time', true);
const sioConnectFail = new Rate('sio_connect_fail');
const sioConnected = new Counter('sio_connected');
const sioUnexpectedClose = new Counter('sio_unexpected_close');
const sioEventsIn = new Counter('sio_events_in');
const sioEventsOut = new Counter('sio_events_out');

function stages(target) {
    return [
        { duration: RAMP, target },
        { duration: HOLD, target },
        { duration: '1m', target: 0 },
    ];
}

const scenarios = {};
if (IDLE_USERS > 0) {
    scenarios.idle = {
        executor: 'ramping-vus', exec: 'idleUser', startVUs: 0,
        stages: stages(IDLE_USERS), gracefulRampDown: '30s', gracefulStop: '30s',
    };
}
if (ACTIVE_USERS > 0) {
    scenarios.active = {
        executor: 'ramping-vus', exec: 'activeUser', startVUs: 0,
        stages: stages(ACTIVE_USERS), gracefulRampDown: '30s', gracefulStop: '30s',
    };
}

export const options = {
    setupTimeout: '15m',
    scenarios,
    // Grenzen fuer "bestanden"; 503 vom Lastabwurf zaehlt als Fehler
    thresholds: {
        'http_req_failed{kind:api}': ['rate<0.01'],
        'http_req_duration{kind:api}': ['p(95)<500'],
        sio_connect_fail: ['rate<0.01'],
        sio_connect_time: ['p(95)<2000'],
    },
    summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
    // Spart RAM je VU (bei 10k+ VUs entscheidend); wo der Body gebraucht wird: responseType 'text'
    discardResponseBodies: true,
};

// ---------------------------------------------------------------- Setup: Token-Pool

export function setup() {
    if (!KEY && __ENV.ALLOW_NO_KEY !== '1') {
        throw new Error(
            'LOADTEST_KEY fehlt. Ohne Schluessel: Throttling 100 req/min pro IP (alle VUs teilen eine IP) und ' +
            'Tokens laufen nach 15 min ab. Mit ALLOW_NO_KEY=1 trotzdem starten.');
    }
    const tokens = [];
    for (let start = 1; start <= TOKEN_POOL; start += LOGIN_BATCH) {
        const reqs = [];
        for (let i = start; i < start + LOGIN_BATCH && i <= TOKEN_POOL; i++) {
            const email = `seed_user_${String(i).padStart(4, '0')}@seed.local`;
            reqs.push(['POST', `${API}/auth/login`, JSON.stringify({ identifier: email, password: PASSWORD }), {
                headers: { 'Content-Type': 'application/json', 'X-Loadtest-Key': KEY },
                tags: { name: 'setup_login', kind: 'setup' },
                timeout: '30s',
                responseType: 'text',
            }]);
        }
        for (const r of http.batch(reqs)) {
            const t = r.status === 201 || r.status === 200 ? r.json('accessToken') : null;
            if (t) tokens.push(t);
        }
    }
    console.log(`Token-Pool: ${tokens.length}/${TOKEN_POOL} eingeloggt`);
    if (tokens.length < Math.max(1, TOKEN_POOL * 0.9)) {
        throw new Error(`Nur ${tokens.length}/${TOKEN_POOL} Logins ok. Genug User geseedet (SEED_USERS)? Stack oben?`);
    }
    return { tokens };
}

// ---------------------------------------------------------------- Helfer

const rand = (min, max) => min + Math.random() * (max - min);

function headers(token) {
    return { Authorization: `Bearer ${token}`, 'X-Loadtest-Key': KEY };
}

function api(method, path, token, name, body, wantBody = false) {
    const params = { headers: headers(token), tags: { name, kind: 'api' }, timeout: '20s' };
    if (wantBody) params.responseType = 'text';
    if (body !== undefined) {
        params.headers['Content-Type'] = 'application/json';
        return http.request(method, `${API}${path}`, JSON.stringify(body), params);
    }
    return http.request(method, `${API}${path}`, null, params);
}

function health() {
    // /health liegt ungeprefixt auf der Origin, wie im Frontend
    http.get(`${BASE}/health`, { tags: { name: 'health', kind: 'api' }, timeout: '10s' });
}

// Was ein Seitenaufruf heute ausloest (ohne SSR/Next, das ist nicht im Loadtest-Stack)
function pageLoad(token) {
    api('GET', '/profile/me', token, 'profile_me');
    api('GET', '/profile/me', token, 'profile_me'); // KiezBar laedt es ein zweites Mal
    api('GET', '/notifications', token, 'notifications');
    api('GET', '/chat/requests/incoming', token, 'chat_requests_incoming');
    http.get(`${API}/tenant`, { tags: { name: 'tenant', kind: 'api' }, timeout: '10s' });
    health();
}

function list(res) {
    try {
        const b = res.json();
        return Array.isArray(b) ? b : (b && Array.isArray(b.data) ? b.data : []);
    } catch (_) {
        return [];
    }
}

// ---------------------------------------------------------------- Socket.IO (Engine.IO v4) von Hand

// Heutiger Client: erst Polling (Open, Namespace-Connect, Antwort holen), dann Upgrade auf WebSocket
function pollingHandshake(token) {
    const q = `${BASE}/socket.io/?EIO=4&transport=polling`;
    const tags = (name) => ({ tags: { name, kind: 'sio' }, timeout: '20s', responseType: 'text' });
    const open = http.get(`${q}&t=${Date.now()}`, tags('sio_poll_open'));
    if (open.status !== 200 || !open.body || open.body[0] !== '0') return null;
    let sid;
    try { sid = JSON.parse(open.body.substring(1)).sid; } catch (_) { return null; }
    const post = http.post(`${q}&sid=${sid}`, `40${JSON.stringify({ token })}`,
        Object.assign({ headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }, tags('sio_poll_connect')));
    if (post.status !== 200) return null;
    const ack = http.get(`${q}&sid=${sid}&t=${Date.now()}`, tags('sio_poll_ack'));
    if (ack.status !== 200 || !ack.body || ack.body.indexOf('40') === -1) return null;
    return sid;
}

// Haelt einen Socket fuer sessionMs offen und ruft onReady(socket) nach erfolgreichem Namespace-Connect
function socketSession(token, sessionMs, onReady) {
    const t0 = Date.now();
    let sid = null;
    if (CLIENT_MODE === 'current') {
        sid = pollingHandshake(token);
        if (!sid) {
            sioConnectFail.add(1);
            return;
        }
    }
    const url = `${WS_BASE}/socket.io/?EIO=4&transport=websocket${sid ? `&sid=${sid}` : ''}`;
    let ready = false;
    let closingOnPurpose = false;

    const markReady = (socket) => {
        if (ready) return;
        ready = true;
        sioConnectTime.add(Date.now() - t0);
        sioConnectFail.add(0);
        sioConnected.add(1);
        onReady(socket);
    };

    const res = ws.connect(url, { tags: { name: 'sio_ws', kind: 'sio' } }, (socket) => {
        socket.on('open', () => {
            if (sid) socket.send('2probe'); // Upgrade: Probe, Server antwortet 3probe, dann 5
        });
        socket.on('message', (msg) => {
            if (msg === '2') { socket.send('3'); return; }                   // Ping -> Pong
            if (msg === '3probe') { socket.send('5'); markReady(socket); return; }
            if (msg[0] === '0' && !sid) { socket.send(`40${JSON.stringify({ token })}`); return; } // WS-only
            if (msg.startsWith('40')) { markReady(socket); return; }
            if (msg.startsWith('44') || msg.startsWith('41')) {             // Connect abgelehnt / rausgeworfen
                if (!ready) sioConnectFail.add(1);
                closingOnPurpose = true;
                socket.close();
                return;
            }
            if (msg.startsWith('42')) sioEventsIn.add(1);
        });
        socket.on('close', () => {
            if (ready && !closingOnPurpose) sioUnexpectedClose.add(1);
        });
        socket.on('error', () => {});
        socket.setTimeout(() => {
            if (!ready) sioConnectFail.add(1);
            closingOnPurpose = true;
            socket.close();
        }, sessionMs);
    });
    check(res, { 'sio ws 101': (r) => r && r.status === 101 });
    if (!res || res.status !== 101) sioConnectFail.add(1);
}

function emit(socket, event, payload) {
    socket.send(`42${JSON.stringify([event, payload])}`);
    sioEventsOut.add(1);
}

// Hintergrund-Polls eines offenen Tabs, wie heute im Frontend
function backgroundPolls(socket, token) {
    if (HEALTH_POLL_S > 0) socket.setInterval(health, HEALTH_POLL_S * 1000);
    if (HEARTBEAT_S > 0) socket.setInterval(() => api('GET', '/profile/me', token, 'profile_me'), HEARTBEAT_S * 1000);
}

// ---------------------------------------------------------------- Aktionen aktiver User

const ACTIONS = [
    [20, 'deck'], [20, 'conversations'], [20, 'messages'], [10, 'send'], [10, 'typing'],
    [8, 'coin'], [7, 'notifications'], [3, 'search'], [2, 'reload'],
];
const ACTION_TOTAL = ACTIONS.reduce((s, a) => s + a[0], 0);

function pickAction() {
    let r = Math.random() * ACTION_TOTAL;
    for (const [w, a] of ACTIONS) { if ((r -= w) < 0) return a; }
    return ACTIONS[0][1];
}

function act(socket, token, state) {
    const conv = state.convIds.length ? state.convIds[Math.floor(Math.random() * state.convIds.length)] : null;
    switch (pickAction()) {
        case 'deck': api('GET', '/discover/deck', token, 'discover_deck'); break;
        case 'conversations': state.convIds = list(api('GET', '/chat/conversations', token, 'chat_conversations', undefined, true))
            .map((c) => c.id).filter(Boolean); break;
        case 'messages': if (conv) api('GET', `/chat/conversations/${conv}/messages`, token, 'chat_messages'); break;
        case 'send': if (conv) emit(socket, 'send_message', { conversationId: conv, content: 'k6 loadtest' }); break;
        case 'typing': if (conv) emit(socket, 'typing', conv); break;
        case 'coin': api('GET', '/hidden/coin/balance', token, 'coin_balance'); break;
        case 'notifications': api('GET', '/notifications', token, 'notifications'); break;
        case 'search': api('GET', '/profile/search', token, 'profile_search'); break;
        case 'reload': pageLoad(token); break;
    }
}

function scheduleActions(socket, token, state) {
    socket.setTimeout(() => {
        act(socket, token, state);
        scheduleActions(socket, token, state);
    }, rand(THINK_MIN_S, THINK_MAX_S) * 1000);
}

// ---------------------------------------------------------------- Szenarien

function tokenFor(data) {
    return data.tokens[(__VU - 1) % data.tokens.length];
}

export function idleUser(data) {
    const token = tokenFor(data);
    pageLoad(token);
    socketSession(token, rand(SESSION_MIN_S, SESSION_MAX_S) * 1000, (socket) => backgroundPolls(socket, token));
}

export function activeUser(data) {
    const token = tokenFor(data);
    pageLoad(token);
    const state = { convIds: list(api('GET', '/chat/conversations', token, 'chat_conversations', undefined, true)).map((c) => c.id).filter(Boolean) };
    socketSession(token, rand(SESSION_MIN_S, SESSION_MAX_S) * 1000, (socket) => {
        backgroundPolls(socket, token);
        scheduleActions(socket, token, state);
    });
}
