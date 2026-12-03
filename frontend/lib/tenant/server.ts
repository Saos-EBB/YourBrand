import { cache } from 'react'
import { DEFAULT_LAYOUT, FALLBACK_TENANT, type TenantConfig } from './types'

const backendInternalUrl = process.env.BACKEND_INTERNAL_URL ?? 'http://localhost:3000'

// Die Mandanten-Konfiguration aendert sich praktisch nie, wurde aber bei JEDEM Seitenaufruf vom Backend
// geholt. Jetzt 60 s im Prozess gemerkt (unabhaengig vom Next-Caching-Modell); gleichzeitige Aufrufe
// teilen sich einen Fetch. Fehler werden nur 5 s gemerkt, damit ein kurzer Backend-Ausfall nicht haengen bleibt.
const TTL_MS = 60_000
const ERROR_TTL_MS = 5_000
let cached: { value: TenantConfig; expires: number } | null = null
let inFlight: Promise<TenantConfig> | null = null

// Nur aus Server-Komponenten aufrufen (BACKEND_INTERNAL_URL ist server-seitig).
// Einmal pro Request (React cache), serverseitig — so stimmen Titel, lang,
// Theme und Farben schon im ersten HTML, ohne Flackern nach dem Laden.
export const getTenant = cache(async (): Promise<TenantConfig> => {
  if (cached && cached.expires > Date.now()) return cached.value
  if (!inFlight) {
    inFlight = loadTenant()
      .then(({ value, ok }) => {
        cached = { value, expires: Date.now() + (ok ? TTL_MS : ERROR_TTL_MS) }
        return value
      })
      .finally(() => { inFlight = null })
  }
  return inFlight
})

async function loadTenant(): Promise<{ value: TenantConfig; ok: boolean }> {
  try {
    const res = await fetch(`${backendInternalUrl}/api/v1/tenant`, { cache: 'no-store' })
    if (!res.ok) return { value: FALLBACK_TENANT, ok: false }
    const config = (await res.json()) as TenantConfig
    // Aelteres Backend ohne dark/light/layout: mit Defaults auffuellen
    const value: TenantConfig = {
      ...config,
      theme: {
        ...config.theme,
        dark: config.theme.dark ?? {},
        light: config.theme.light ?? {},
        layout: { ...DEFAULT_LAYOUT, ...config.theme.layout, labels: config.theme.layout?.labels ?? {} },
      },
      modules: { ...FALLBACK_TENANT.modules, ...config.modules },
    }
    return { value, ok: true }
  } catch {
    return { value: FALLBACK_TENANT, ok: false }
  }
}
