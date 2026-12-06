import { useAuthStore } from './store/authStore'

// Eigener WebSocket-Client statt socket.io-client (Idee aus YourBrand.0.1, E78). Gegenstueck:
// backend/src/common/realtime/realtime.hub.ts. Protokoll: JSON-Frames { e: event, d: data }.
// Erster Frame ist { e: 'auth', d: { token } } – nicht in der URL, die landet in Proxy-Logs.
// Jeder (Re-)Connect liest das aktuelle Access-Token aus dem Store, sonst schickt ein Reconnect nach dem
// Token-Refresh das abgelaufene Token. Reconnect mit Backoff und Zufall (2 s … 30 s, ±50 %), damit nach
// einem Deploy nicht alle Clients gleichzeitig zurueckkommen. emit() vor 'ready' wird gepuffert.

// any wie bei socket.io: Aufrufer typisieren ihre Payload selbst ((data: Foo) => …)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (data: any) => void

const RECONNECT_MIN_MS = 2_000
const RECONNECT_MAX_MS = 30_000
const RANDOMIZATION = 0.5

function wsUrl(path: string): string {
  const base = new URL(process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:3000', window.location.href)
  base.protocol = base.protocol === 'https:' ? 'wss:' : base.protocol === 'http:' ? 'ws:' : base.protocol
  base.pathname = path
  return base.toString()
}

export class RealtimeSocket {
  connected = false
  private ws: WebSocket | null = null
  private closedByUser = false
  private attempt = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private readonly handlers = new Map<string, Set<Handler>>()
  private readonly outbox: string[] = []

  constructor(private readonly path: string) {
    this.open()
  }

  on(event: string, fn: Handler): this {
    let set = this.handlers.get(event)
    if (!set) this.handlers.set(event, (set = new Set()))
    set.add(fn)
    return this
  }

  // ohne fn: alle Handler des Events (wie socket.io)
  off(event: string, fn?: Handler): this {
    if (fn) this.handlers.get(event)?.delete(fn)
    else this.handlers.delete(event)
    return this
  }

  emit(event: string, data?: unknown): this {
    const frame = JSON.stringify({ e: event, d: data })
    if (this.connected && this.ws?.readyState === WebSocket.OPEN) this.ws.send(frame)
    else this.outbox.push(frame)
    return this
  }

  disconnect(): void {
    this.closedByUser = true
    if (this.timer) clearTimeout(this.timer)
    this.outbox.length = 0
    this.ws?.close(1000)
    this.ws = null
    if (this.connected) {
      this.connected = false
      this.fire('disconnect', 'io client disconnect')
    }
  }

  get closed(): boolean {
    return this.closedByUser
  }

  private fire(event: string, data?: unknown) {
    this.handlers.get(event)?.forEach((fn) => {
      try { fn(data) } catch (err) { console.error(`[socket] handler ${event}:`, err) }
    })
  }

  private open() {
    if (this.closedByUser) return
    const ws = new WebSocket(wsUrl(this.path))
    this.ws = ws
    ws.onopen = () => ws.send(JSON.stringify({ e: 'auth', d: { token: useAuthStore.getState().accessToken } }))
    ws.onmessage = (msg) => {
      let frame: { e?: string; d?: unknown }
      try { frame = JSON.parse(String(msg.data)) } catch { return }
      if (typeof frame.e !== 'string') return
      if (frame.e === 'ready') {
        this.connected = true
        this.attempt = 0
        for (const f of this.outbox.splice(0)) ws.send(f)
        this.fire('connect')
        return
      }
      this.fire(frame.e, frame.d)
    }
    ws.onclose = (ev) => {
      if (this.ws !== ws) return
      const was = this.connected
      this.connected = false
      this.ws = null
      // 1000/4000 = Server trennt absichtlich (Bann, Loeschen, Rolle, Token ungueltig): wie socket.io
      // ("io server disconnect") kein automatischer Reconnect, reconnect() macht das nach Token-Refresh.
      const byServer = ev.code === 1000 || ev.code === 4000
      if (was) this.fire('disconnect', byServer ? 'io server disconnect' : 'transport close')
      else this.fire('connect_error', new Error('connection failed'))
      if (byServer) this.closedByUser = true
      else this.scheduleReconnect()
    }
  }

  private scheduleReconnect() {
    if (this.closedByUser) return
    const base = Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * 2 ** this.attempt++)
    const jitter = base * RANDOMIZATION * (Math.random() * 2 - 1)
    this.timer = setTimeout(() => this.open(), Math.max(0, base + jitter))
  }
}

export type Socket = RealtimeSocket

let socket: RealtimeSocket | null = null

// Bestehender Socket wird auch waehrend des Verbindens wiederverwendet (vorher: neuer Socket, die Listener
// von useSocketBus gingen verloren)
export function connect(): RealtimeSocket {
  if (socket && !socket.closed) return socket
  socket = new RealtimeSocket('/ws')
  return socket
}

export function reconnect(): RealtimeSocket {
  socket?.disconnect()
  socket = null
  return connect()
}

export function disconnect(): void {
  socket?.disconnect()
  socket = null
}

export function getSocket(): RealtimeSocket | null {
  return socket
}

let hiddenBeefSocket: RealtimeSocket | null = null

export function connectHiddenBeef(): RealtimeSocket {
  if (hiddenBeefSocket && !hiddenBeefSocket.closed) return hiddenBeefSocket
  hiddenBeefSocket = new RealtimeSocket('/ws/hidden-beef')
  return hiddenBeefSocket
}

export function disconnectHiddenBeef(): void {
  hiddenBeefSocket?.disconnect()
  hiddenBeefSocket = null
}
