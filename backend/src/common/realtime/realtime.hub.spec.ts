import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { EventEmitter } from 'events';
import { WebSocket } from 'ws';
import { RealtimeHub, RealtimeServer, RealtimeSocket } from './realtime.hub';

process.env.CORS_ORIGIN = 'http://app.test';

// Ein Redis-Kanal im Speicher, den zwei Hubs (= zwei Backend-Instanzen) teilen
const bus = new EventEmitter();
const fakeRedis = () => {
    const self = new EventEmitter() as any;
    self.subscribe = async (ch: string) => { bus.on(ch, (msg: string) => self.emit('message', ch, msg)); };
    self.publish = async (ch: string, msg: string) => { bus.emit(ch, msg); return 1; };
    self.disconnect = () => undefined;
    return self;
};

interface Instance { hub: RealtimeHub; http: Server; server: RealtimeServer; port: number; sockets: RealtimeSocket[] }

async function instance(): Promise<Instance> {
    const hub = new RealtimeHub();
    const sockets: RealtimeSocket[] = [];
    const server = hub.namespace('/', {
        onConnection: async (c) => {
            if (c.handshake.auth.token !== 'ok') { c.disconnect(); return; }
            c.data.userId = String(c.handshake.headers['x-user']);
            c.join(`user:${c.data.userId}`);
            sockets.push(c);
        },
        events: {
            join: (c, room: string) => c.join(room),
            say: (c, d: { room: string; text: string }) => c.to(d.room).emit('said', d.text),
        },
    });
    const http = createServer();
    hub.attach(http, fakeRedis);
    await new Promise<void>((r) => http.listen(0, r));
    return { hub, http, server, port: (http.address() as AddressInfo).port, sockets };
}

type Client = WebSocket & { frames: { e: string; d: unknown }[]; next(e: string): Promise<unknown> };

function client(port: number, user: string, token = 'ok', path = '/ws', origin?: string): Promise<Client> {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers: { 'x-user': user, ...(origin ? { origin } : {}) } }) as Client;
        ws.frames = [];
        const waiters: [string, (d: unknown) => void][] = [];
        ws.next = (e) => new Promise((r) => {
            const i = ws.frames.findIndex((f) => f.e === e);
            if (i >= 0) r(ws.frames.splice(i, 1)[0].d); else waiters.push([e, r]);
        });
        ws.on('message', (raw) => {
            const f = JSON.parse(raw.toString());
            const w = waiters.findIndex(([e]) => e === f.e);
            if (w >= 0) waiters.splice(w, 1)[0][1](f.d); else ws.frames.push(f);
        });
        ws.on('open', () => {
            ws.send(JSON.stringify({ e: 'auth', d: { token } }));
            ws.next('ready').then(() => resolve(ws));
        });
        ws.on('close', (code) => reject(new Error(`closed ${code}`)));
        ws.on('unexpected-response', (_req, res) => reject(new Error(`http ${res.statusCode}`)));
    });
}

const tick = () => new Promise((r) => setTimeout(r, 30));

describe('RealtimeHub', () => {
    let a: Instance;
    let b: Instance;
    const open: WebSocket[] = [];
    const connect = async (...args: Parameters<typeof client>) => { const c = await client(...args); open.push(c); return c; };

    beforeEach(async () => { a = await instance(); b = await instance(); });
    afterEach(async () => {
        open.splice(0).forEach((c) => c.terminate());
        for (const i of [a, b]) { i.hub.onModuleDestroy(); await new Promise((r) => i.http.close(r)); }
    });

    it('Raum-Events erreichen Clients auf beiden Instanzen', async () => {
        const c1 = await connect(a.port, 'u1');
        const c2 = await connect(b.port, 'u2');
        a.server.to('user:u2').emit('hello', { x: 1 });
        expect(await c2.next('hello')).toEqual({ x: 1 });
        b.server.to('user:u1').emit('hello', 2);
        expect(await c1.next('hello')).toBe(2);
    });

    it('client.to(room) erreicht alle ausser dem Absender', async () => {
        const c1 = await connect(a.port, 'u1');
        const c2 = await connect(b.port, 'u2');
        c1.send(JSON.stringify({ e: 'join', d: 'conv' }));
        c2.send(JSON.stringify({ e: 'join', d: 'conv' }));
        await tick();
        c1.send(JSON.stringify({ e: 'say', d: { room: 'conv', text: 'hi' } }));
        expect(await c2.next('said')).toBe('hi');
        await tick();
        expect(c1.frames.find((f) => f.e === 'said')).toBeUndefined();
    });

    it('emitPerUser schickt jedem User seine Sicht', async () => {
        const c1 = await connect(a.port, 'u1');
        const c2 = await connect(b.port, 'u2');
        const c3 = await connect(b.port, 'u3');
        for (const c of [c1, c2, c3]) c.send(JSON.stringify({ e: 'join', d: 'beef' }));
        await tick();
        a.server.in('beef').emitPerUser('board', { u1: 'eins', u2: 'zwei' }, 'zuschauer');
        expect(await c1.next('board')).toBe('eins');
        expect(await c2.next('board')).toBe('zwei');
        expect(await c3.next('board')).toBe('zuschauer');
    });

    it('disconnectSockets und socketsLeave wirken instanzuebergreifend', async () => {
        const c2 = await connect(b.port, 'u2');
        c2.send(JSON.stringify({ e: 'join', d: 'conv' }));
        await tick();
        a.server.in('user:u2').socketsLeave('conv');
        await tick();
        a.server.to('conv').emit('x', 1);
        await tick();
        expect(c2.frames.find((f) => f.e === 'x')).toBeUndefined();

        const closed = new Promise((r) => c2.on('close', r));
        a.server.in('user:u2').disconnectSockets(true);
        await closed;
    });

    it('lehnt falsches Token, fremde Origin und unbekannten Pfad ab', async () => {
        await expect(client(a.port, 'u1', 'falsch')).rejects.toThrow('closed');
        await expect(client(a.port, 'u1', 'ok', '/ws', 'http://evil.test')).rejects.toThrow('http 403');
        await expect(client(a.port, 'u1', 'ok', '/ws/gibtsnicht')).rejects.toThrow('http 404');
        const ok = await connect(a.port, 'u1', 'ok', '/ws', 'http://app.test');
        expect(ok.readyState).toBe(WebSocket.OPEN);
    });

    it('ignoriert Events vor der Anmeldung nicht still, sondern trennt', async () => {
        const ws = new WebSocket(`ws://127.0.0.1:${a.port}/ws`);
        open.push(ws);
        await new Promise((r) => ws.on('open', r));
        ws.send(JSON.stringify({ e: 'say', d: { room: 'x', text: 'y' } }));
        const code = await new Promise((r) => ws.on('close', r));
        expect(code).toBe(4001);
    });
});
