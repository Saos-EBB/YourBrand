'use client'

import { useEffect, useState } from 'react'
import { onBackendTrouble } from '@/lib/backendTrouble'

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1'
// /health liegt unprefixed auf der Backend-Root (main.ts nimmt es vom
// globalen /api/v1-Prefix aus), also Origin-Teil von API_BASE + /health.
const HEALTH_URL = `${new URL(API_BASE).origin}/health`

// Nur solange das Backend als down gilt: alle 30 s neu pruefen, ob es zurueck ist
const RECHECK_MS = 30_000
const TIMEOUT_MS = 4_000
// Mehrere fehlschlagende Requests auf einmal loesen nur eine Pruefung aus
const MIN_GAP_MS = 5_000

export type BackendHealth = 'checking' | 'healthy' | 'unhealthy'

// Einmal beim Laden pruefen, danach nur bei Anlass: api.ts meldet Netzwerkfehler/5xx-Gateway-Fehler,
// der Browser meldet "online", oder das Backend gilt als down (dann alle 30 s, nur im sichtbaren Tab).
export function useBackendHealth(): BackendHealth {
  const [status, setStatus] = useState<BackendHealth>('checking')

  useEffect(() => {
    let cancelled = false
    let inFlight = false
    let lastCheck = 0
    let recheck: ReturnType<typeof setTimeout> | undefined
    let down = false

    async function check(force = false) {
      if (cancelled || inFlight) return
      if (!force && Date.now() - lastCheck < MIN_GAP_MS) return
      inFlight = true
      lastCheck = Date.now()
      clearTimeout(recheck)
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)
      let healthy = false
      try {
        const res = await fetch(HEALTH_URL, { signal: controller.signal })
        healthy = res.ok
      } catch {
        healthy = false
      } finally {
        clearTimeout(timeout)
        inFlight = false
      }
      if (cancelled) return
      down = !healthy
      setStatus(healthy ? 'healthy' : 'unhealthy')
      if (!healthy && !document.hidden) recheck = setTimeout(() => check(true), RECHECK_MS)
    }

    // Zurueck im Vordergrund: falls der Recheck pausiert war, sofort pruefen
    const onVisible = () => {
      if (!document.hidden && down) void check(true)
    }
    const onOnline = () => { void check(true) }

    void check(true)
    const unsubscribe = onBackendTrouble(() => { void check() })
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      cancelled = true
      clearTimeout(recheck)
      unsubscribe()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [])

  return status
}
