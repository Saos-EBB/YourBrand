import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { IncomingMessage, Server as HttpServer } from 'http';
import type { Duplex } from 'stream';
import Redis from 'ioredis';
import { WebSocket, WebSocketServer } from 'ws';
import { getCorsOrigins } from '../config/cors-origins.helper';
import { tenantInfra } from '../tenant/tenant-infra.helper';

/**
 * Eigene WebSocket-Schicht statt socket.io (Idee aus YourBrand.0.1, E78): Paket `ws`, Raeume im Speicher,
 * Redis Pub/Sub zwischen den Instanzen. Die Gateways sehen eine kleine, socket.io-aehnliche API
 * (server.to(room).emit, client.join, server.in(room).disconnectSockets …), darum blieben sie fast gleich.
 *
 * Protokoll (JSON-Textframes): { "e": event, "d": data }.
 *   Pfade: /ws (Namespace '/'), /ws/hidden-beef (Namespace '/hidden-beef').
 *   Erster Frame vom Client: { e: 'auth', d: { token } } – Token nie in der URL (landet sonst in Proxy-Logs).
 *   Server antwortet nach erfolgreicher Anmeldung mit { e: 'ready' }, erst dann sind die Raeume gesetzt.
 */

const MAX_PAYLOAD = 16 * 1024; // groesste erlaubte Chat-Nachricht sind 10.000 Zeichen
const AUTH_TIMEOUT_MS = 5_000;
const PING_INTERVAL_MS = 25_000;

export interface RealtimeSocket {
    readonly id: string;
    readonly handshake: { auth: { token?: unknown }; headers: IncomingMessage['headers'] };
    data: Record<string, any>;
    join(room: string): void;
    leave(room: string): void;
    emit(event: string, data?: unknown): void;
    /** an alle im Raum ausser diesem Socket (auch auf anderen Instanzen) */
    to(room: string): { emit(event: string, data?: unknown): void };
    disconnect(close?: boolean): void;
}

export interface RealtimeServer {
    to(room: string): { emit(event: string, data?: unknown): void };
    in(room: string): {
        disconnectSockets(close?: boolean): void;
        socketsLeave(leaveRoom: string): void;
        /** je User eigene Daten (z. B. Mastermind ohne gegnerische Zeilen); fallback fuer alle anderen */
        emitPerUser(event: string, byUser: Record<string, unknown>, fallback: unknown): void;
    };
    /** nur die Sockets dieser Instanz */
    localSockets(): Iterable<RealtimeSocket>;
}

export interface NamespaceHandlers {
    onConnection(socket: RealtimeSocket): Promise<void> | void;
    events: Record<string, (socket: RealtimeSocket, data: any) => unknown>;
}

type Op =
    | { op: 'emit'; room: string; event: string; data: unknown; except?: string }
    | { op: 'emitPerUser'; room: string; event: string; byUser: Record<string, unknown>; fallback: unknown }
    | { op: 'disconnect'; room: string }
    | { op: 'leave'; room: string; leaveRoom: string };

interface Envelope { src: string; ns: string; msg: Op }

class Conn implements RealtimeSocket {
    readonly id = randomUUID();
    data: Record<string, any> = {};
    rooms = new Set<string>();
    handshake: RealtimeSocket['handshake'];
    alive = true;

    constructor(readonly ws: WebSocket, private readonly ns: Namespace, headers: IncomingMessage['headers']) {
        this.handshake = { auth: {}, headers };
    }

    join(room: string) { this.ns.addToRoom(this, room); }
    leave(room: string) { this.ns.removeFromRoom(this, room); }
    emit(event: string, data?: unknown) { this.send(JSON.stringify({ e: event, d: data })); }
    send(frame: string) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(frame); }
    to(room: string) { return { emit: (event: string, data?: unknown) => this.ns.publish({ op: 'emit', room, event, data, except: this.id }) }; }
    disconnect() { this.ws.close(1000); }
}

class Namespace implements RealtimeServer {
    readonly conns = new Set<Conn>();
    private readonly rooms = new Map<string, Set<Conn>>();

    constructor(readonly name: string, readonly handlers: NamespaceHandlers, private readonly hub: RealtimeHub) { }

    addToRoom(c: Conn, room: string) {
        c.rooms.add(room);
        let set = this.rooms.get(room);
        if (!set) this.rooms.set(room, (set = new Set()));
        set.add(c);
    }

    removeFromRoom(c: Conn, room: string) {
        c.rooms.delete(room);
        const set = this.rooms.get(room);
        if (set && set.delete(c) && set.size === 0) this.rooms.delete(room);
    }

    drop(c: Conn) {
        this.conns.delete(c);
        for (const room of [...c.rooms]) this.removeFromRoom(c, room);
    }

    publish(msg: Op) { this.hub.publish(this.name, msg); }

    /** wendet eine Operation auf die Sockets dieser Instanz an */
    apply(msg: Op) {
        const members = this.rooms.get(msg.room);
        if (!members) return;
        switch (msg.op) {
            case 'emit': {
                const frame = JSON.stringify({ e: msg.event, d: msg.data });
                for (const c of members) if (c.id !== msg.except) c.send(frame);
                break;
            }
            case 'emitPerUser':
                for (const c of members) {
                    const uid = c.data.userId as string | undefined;
                    const d = uid && uid in msg.byUser ? msg.byUser[uid] : msg.fallback;
                    c.send(JSON.stringify({ e: msg.event, d }));
                }
                break;
            case 'disconnect':
                for (const c of [...members]) c.disconnect();
                break;
            case 'leave':
                for (const c of [...members]) this.removeFromRoom(c, msg.leaveRoom);
                break;
        }
    }

    to(room: string) { return { emit: (event: string, data?: unknown) => this.publish({ op: 'emit', room, event, data }) }; }

    in(room: string) {
        return {
            disconnectSockets: () => this.publish({ op: 'disconnect', room }),
            socketsLeave: (leaveRoom: string) => this.publish({ op: 'leave', room, leaveRoom }),
            emitPerUser: (event: string, byUser: Record<string, unknown>, fallback: unknown) =>
                this.publish({ op: 'emitPerUser', room, event, byUser, fallback }),
        };
    }

    localSockets(): Iterable<RealtimeSocket> { return this.conns; }
}

@Injectable()
export class RealtimeHub implements OnModuleDestroy {
    private readonly logger = new Logger('Realtime');
    private readonly instanceId = randomUUID();
    private readonly namespaces = new Map<string, Namespace>();
    private readonly wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });
    private readonly channel = `${tenantInfra().redisPrefix}realtime`;
    private pub?: Redis;
    private sub?: Redis;
    private pingTimer?: ReturnType<typeof setInterval>;

    /** Gateways melden sich in onModuleInit an; Pfad = /ws bzw. /ws<name> */
    namespace(name: string, handlers: NamespaceHandlers): RealtimeServer {
        const ns = new Namespace(name, handlers, this);
        this.namespaces.set(name, ns);
        return ns;
    }

    /** aus main.ts, vor app.listen(); makeRedis nur fuer Tests */
    attach(server: HttpServer, makeRedis: () => Redis = () => new Redis({
        host: process.env.REDIS_HOST ?? 'localhost',
        port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
    })): void {
        // Zwei Verbindungen: eine im Subscribe-Modus kann nichts anderes mehr
        this.pub = makeRedis();
        this.sub = makeRedis();
        void this.sub.subscribe(this.channel);
        this.sub.on('message', (_ch, raw) => {
            try {
                const env = JSON.parse(raw) as Envelope;
                if (env.src !== this.instanceId) this.namespaces.get(env.ns)?.apply(env.msg);
            } catch (err) {
                this.logger.warn(`Ungueltige Realtime-Nachricht: ${(err as Error).message}`);
            }
        });

        const origins = getCorsOrigins('http://localhost:3001');
        server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
            const path = (req.url ?? '').split('?')[0];
            if (!path.startsWith('/ws')) return; // nicht unseres
            const ns = this.namespaces.get(path === '/ws' ? '/' : path.slice(3));
            // Browser schicken immer Origin: fremde Seiten abweisen (Cross-Site WebSocket Hijacking)
            const origin = req.headers.origin;
            if (!ns || (origin && !origins.includes(origin))) {
                socket.write(`HTTP/1.1 ${ns ? 403 : 404} ${ns ? 'Forbidden' : 'Not Found'}\r\n\r\n`);
                socket.destroy();
                return;
            }
            this.wss.handleUpgrade(req, socket, head, (ws) => this.accept(ns, ws, req));
        });

        // Tote Verbindungen erkennen (socket.io machte das selbst)
        this.pingTimer = setInterval(() => {
            for (const ns of this.namespaces.values()) {
                for (const c of ns.conns) {
                    if (!c.alive) { c.ws.terminate(); continue; }
                    c.alive = false;
                    c.ws.ping();
                }
            }
        }, PING_INTERVAL_MS);
        this.pingTimer.unref();
    }

    publish(ns: string, msg: Op): void {
        this.namespaces.get(ns)?.apply(msg);
        if (this.pub) {
            this.pub.publish(this.channel, JSON.stringify({ src: this.instanceId, ns, msg } satisfies Envelope))
                .catch((err) => this.logger.warn(`Redis publish fehlgeschlagen: ${(err as Error).message}`));
        }
    }

    private accept(ns: Namespace, ws: WebSocket, req: IncomingMessage): void {
        const conn = new Conn(ws, ns, req.headers);
        let ready = false;
        // Events, die waehrend der Anmeldung ankommen, warten auf deren Ende
        let connected: Promise<void> | null = null;
        const authTimer = setTimeout(() => ws.close(4001, 'auth timeout'), AUTH_TIMEOUT_MS);

        ws.on('pong', () => { conn.alive = true; });
        ws.on('close', () => { clearTimeout(authTimer); ns.drop(conn); });
        ws.on('error', () => ws.terminate());
        ws.on('message', (raw, isBinary) => {
            if (isBinary) return;
            let frame: { e?: unknown; d?: unknown };
            try { frame = JSON.parse(raw.toString()); } catch { return; }
            if (typeof frame?.e !== 'string') return;

            if (!connected) {
                if (frame.e !== 'auth') { ws.close(4001, 'auth required'); return; }
                clearTimeout(authTimer);
                const token = (frame.d as { token?: unknown } | undefined)?.token;
                conn.handshake = { auth: { token }, headers: req.headers };
                ns.conns.add(conn);
                connected = Promise.resolve(ns.handlers.onConnection(conn)).then(() => {
                    if (ws.readyState !== WebSocket.OPEN) return;
                    ready = true;
                    conn.emit('ready');
                }, (err) => {
                    this.logger.warn(`Verbindung abgelehnt: ${(err as Error).message}`);
                    ws.close(4000);
                });
                return;
            }

            const handler = ns.handlers.events[frame.e];
            if (!handler) return;
            void connected.then(() => {
                if (!ready) return;
                return Promise.resolve(handler(conn, frame.d)).catch((err) =>
                    this.logger.warn(`Event ${String(frame.e)} fehlgeschlagen: ${(err as Error).message}`));
            });
        });
    }

    onModuleDestroy(): void {
        clearInterval(this.pingTimer);
        for (const ns of this.namespaces.values()) for (const c of ns.conns) c.ws.terminate();
        this.wss.close();
        this.pub?.disconnect();
        this.sub?.disconnect();
    }
}

@Global()
@Module({ providers: [RealtimeHub], exports: [RealtimeHub] })
export class RealtimeModule { }
