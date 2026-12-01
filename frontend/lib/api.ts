import { useAuthStore } from './store/authStore'
import { reportBackendTrouble } from './backendTrouble'

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1'

export function normalise<T>(res: T[] | { data: T[] }): T[] {
  return Array.isArray(res) ? res : (res as { data: T[] }).data ?? []
}

// Ensures only one token refresh runs at a time — concurrent 401 handlers
// reuse the same promise instead of each calling POST /auth/refresh separately.
// Without this, a single-use refresh token gets consumed by the first caller
// and the rest see a failed refresh, triggering logout() and a redirect loop.
let refreshPromise: Promise<boolean> | null = null

async function tryRefresh(): Promise<boolean> {
  if (refreshPromise) return refreshPromise
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      })
      if (!res.ok) return false
      const data = await res.json() as { accessToken: string }
      useAuthStore.getState().setAccessToken(data.accessToken)
      return true
    } catch {
      return false
    } finally {
      refreshPromise = null
    }
  })()
  return refreshPromise
}

// Nach dem Neuladen ist das Access-Token weg (nur im Speicher): einmal ueber das Refresh-Cookie holen.
// false = nicht angemeldet.
export async function ensureSession(): Promise<boolean> {
  return useAuthStore.getState().accessToken ? true : tryRefresh()
}

// Fehler mit Status und Antwort-Body (z. B. appealToken beim gesperrten Login)
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body: Record<string, unknown>) {
    super(message)
  }
}

interface FetchApiOptions extends RequestInit {
  rawBody?: boolean
}

function buildHeaders(token: string | null, init?: HeadersInit, rawBody?: boolean): Headers {
  const headers = new Headers(init)
  if (!rawBody) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  return headers
}

// fetch, das Netzwerkfehler und Gateway-Fehler an useBackendHealth meldet (statt Dauer-Poll auf /health)
async function fetchReporting(url: string, init: RequestInit): Promise<Response> {
  try {
    const res = await fetch(url, init)
    if (res.status === 502 || res.status === 503 || res.status === 504) reportBackendTrouble()
    return res
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) reportBackendTrouble()
    throw err
  }
}

// Gemeinsamer Weg fuer JSON und Dateien: Token, einmal Refresh bei 401, Fehlertext aus dem Body
async function request(path: string, options: FetchApiOptions = {}): Promise<Response> {
  const { rawBody, ...fetchOptions } = options
  const { accessToken } = useAuthStore.getState()
  const skipContentType = rawBody || fetchOptions.body instanceof FormData
  const headers = buildHeaders(accessToken, fetchOptions.headers, skipContentType)

  let res = await fetchReporting(`${BASE_URL}${path}`, {
    ...fetchOptions,
    credentials: 'include',
    headers,
  })

  if (res.status === 401) {
    const refreshed = await tryRefresh()
    if (!refreshed) {
      useAuthStore.getState().logout()
      throw new Error('Session expired')
    }
    const newToken = useAuthStore.getState().accessToken
    const retryHeaders = buildHeaders(newToken, fetchOptions.headers, skipContentType)
    res = await fetchReporting(`${BASE_URL}${path}`, {
      ...fetchOptions,
      credentials: 'include',
      headers: retryHeaders,
    })
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { message?: string } & Record<string, unknown>
    throw new ApiError(typeof body.message === 'string' ? body.message : 'Request failed', res.status, body)
  }
  return res
}

export async function fetchApi<T>(
  path: string,
  options: FetchApiOptions = {}
): Promise<T> {
  const res = await request(path, options)
  if (res.status === 204 || res.headers.get('content-length') === '0') return undefined as T
  return res.json() as Promise<T>
}

// Medium mit Login laden (pending/abgelehnt liefert /media/file nur Besitzer und Admins) und als Blob-URL zurueckgeben.
// file_url ist absolut oder ein Pfad unter /api/v1; der Aufrufer gibt die URL mit URL.revokeObjectURL frei.
export async function fetchMediaObjectUrl(fileUrl: string): Promise<string> {
  const path = new URL(fileUrl, window.location.href).pathname.replace(/^.*?\/api\/v1(?=\/)/, '')
  const blob = await (await request(path, { rawBody: true })).blob()
  return URL.createObjectURL(blob)
}

// Datei mit Login laden und als Download speichern (z. B. Rechnungs-PDF)
export async function downloadApiFile(path: string, filename: string): Promise<void> {
  const blob = await (await request(path)).blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
