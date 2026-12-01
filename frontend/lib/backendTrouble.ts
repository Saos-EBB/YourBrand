// Signal "Backend antwortet nicht": api.ts meldet Netzwerkfehler und 502/503/504, useBackendHealth
// prueft dann /health. So pollt kein gesunder Tab mehr dauerhaft (vorher alle 30 s pro Tab).
type Listener = () => void

const listeners = new Set<Listener>()

export function reportBackendTrouble(): void {
  listeners.forEach((l) => l())
}

export function onBackendTrouble(listener: Listener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
