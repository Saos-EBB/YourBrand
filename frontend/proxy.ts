import { NextResponse, type NextRequest } from 'next/server'

// Content-Security-Policy mit Nonce pro Request (Next.js-Doku "Content Security Policy").
// Next haengt die Nonce aus dem Request-Header an seine eigenen Skripte, das Theme-Skript
// im Root-Layout bekommt sie ueber x-nonce. Caddy setzt seine CSP nur, wenn hier keine kommt.

// API und WebSocket koennen auf einem anderen Origin liegen (lokal :3000), dann erlauben
function origins(...urls: string[]): string[] {
  return urls.flatMap((url) => {
    try {
      const { origin } = new URL(url)
      return [origin, origin.replace(/^http/, 'ws')] // https -> wss, http -> ws
    } catch {
      return [] // relativ = eigener Origin
    }
  })
}

const connect = [
  "'self'",
  ...origins(
    process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1',
    process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:3000',
    process.env.NEXT_PUBLIC_CONTACT_FORM_ENDPOINT ?? '', // Kontaktformular der Offline-Seite
  ),
  // Stripe Embedded Checkout (Shop, Coins)
  'https://api.stripe.com', 'https://checkout.stripe.com',
]
// YourBrand: Medien kommen vom Backend (S3_PUBLIC_URL_BASE = BACKEND_URL/api/v1/media/file), lokal also
// http://localhost:3000. Ohne die API-Origin blockiert img-src/media-src alle Profilbilder in der Demo.
const apiOrigin = (() => {
  try {
    return [new URL(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1').origin]
  } catch {
    return [] // relativ = eigener Origin
  }
})()
const mediaSrc = ["'self'", 'blob:', ...apiOrigin].join(' ')

const stripeFrames = 'https://js.stripe.com https://*.js.stripe.com https://checkout.stripe.com https://hooks.stripe.com'

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  // Dev: React braucht eval fuer Fehler-Stacks
  const dev = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''
  const csp = [
    "default-src 'self'",
    // strict-dynamic: von Next nachgeladene Chunks und Stripe.js gelten als vertrauenswuerdig
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://js.stripe.com${dev}`,
    // Tailwind, style-Attribute, Mandanten-Farben im <style>
    "style-src 'self' 'unsafe-inline'",
    // Produktbilder duerfen beliebige https-URLs sein (ProductEditor), Medien als blob:
    `img-src ${mediaSrc} data: https:`,
    `media-src ${mediaSrc}`,
    "font-src 'self'",
    `connect-src ${[...new Set(connect)].join(' ')}`,
    `frame-src ${stripeFrames}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', csp)
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set('Content-Security-Policy', csp)
  return response
}

export const config = {
  matcher: [
    {
      // Seiten ja; API, Medien und statische Dateien nein (die gehen nicht durch das HTML)
      source: '/((?!api|uploads|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
}
