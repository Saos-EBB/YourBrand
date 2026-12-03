import { io, Socket } from 'socket.io-client'
import { useAuthStore } from './store/authStore'

let socket: Socket | null = null

// Callback statt festem Objekt: jeder (Re-)Connect liest das aktuelle Access-Token aus dem Store,
// sonst schickt ein Reconnect nach dem Token-Refresh das abgelaufene Token und der Server lehnt ab.
const currentAuth = (cb: (data: object) => void) => cb({ token: useAuthStore.getState().accessToken })

// Nur WebSocket: spart den Polling-Handshake (3-4 HTTP-Requests je Connect) und braucht keine Sticky
// Sessions im Load Balancer. Preis: kein Fallback fuer Netze, die WebSockets blocken.
// Reconnect mit Backoff und Zufall, damit nach einem Deploy nicht alle Clients gleichzeitig zurueckkommen.
const SOCKET_OPTIONS = {
  transports: ['websocket'],
  reconnectionDelay: 2_000,
  reconnectionDelayMax: 30_000,
  randomizationFactor: 0.5,
}

export function connect(): Socket {
  if (socket?.connected) return socket
  if (socket) {
    socket.disconnect()
    socket = null
  }
  socket = io(process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:3000', {
    ...SOCKET_OPTIONS,
    auth: currentAuth,
  })
  return socket
}

export function reconnect(): Socket {
  if (socket) {
    socket.disconnect()
    socket = null
  }
  return connect()
}

export function disconnect(): void {
  if (socket) {
    socket.disconnect()
    socket = null
  }
}

export function getSocket(): Socket | null {
  return socket
}

let hiddenBeefSocket: import('socket.io-client').Socket | null = null

export function connectHiddenBeef(): import('socket.io-client').Socket {
  if (hiddenBeefSocket?.connected) return hiddenBeefSocket
  if (hiddenBeefSocket) { hiddenBeefSocket.disconnect(); hiddenBeefSocket = null }
  hiddenBeefSocket = io(`${process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:3000'}/hidden-beef`, {
    ...SOCKET_OPTIONS,
    auth: currentAuth,
  })
  return hiddenBeefSocket
}

export function disconnectHiddenBeef(): void {
  if (hiddenBeefSocket) { hiddenBeefSocket.disconnect(); hiddenBeefSocket = null }
}
