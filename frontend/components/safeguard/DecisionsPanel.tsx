'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Languages, Scale } from 'lucide-react'
import { ApiError, fetchApi } from '@/lib/api'
import { useAuthStore } from '@/lib/store/authStore'
import { translationsFor, useTranslation } from '@/lib/i18n'

// Begruendung (DSA Art. 17) und Widerspruch (Art. 20) fuer die betroffene Person.
// Funktioniert eingeloggt und fuer Gesperrte mit dem Widerspruchs-Schluessel aus dem Login
// (sessionStorage "appealToken"). Verbindlich ist die deutsche Fassung: in anderen Sprachen
// steht der Hinweis darauf, und die deutsche Fassung laesst sich einblenden.

export const APPEAL_TOKEN_KEY = 'appealToken'

interface Decision {
  id: string
  // case: Schutz-Moderation, strike: Sperre/Verwarnung aus der Nutzerverwaltung, media: abgelehntes Bild/Audio
  kind: 'case' | 'strike' | 'media'
  decidedAt: string
  surface: string
  detection: 'report' | 'automatic' | 'staff' | 'premod'
  automatedMeans: boolean
  humanDecision: boolean
  category: string | null
  reasonDe: string
  action: 'none' | 'warning' | 'suspend' | 'ban'
  duration: '24h' | '7d' | '30d' | null
  until: string | null
  contentRemoved: boolean
  ownContent: string[] | null
  appealUntil: string | null
  canAppeal: boolean
  appeal: { status: 'open' | 'upheld' | 'reversed'; createdAt: string; decidedAt: string | null; reply: string | null; restored: boolean | null } | null
}

type Strings = ReturnType<typeof translationsFor>

function appealHeaders(): HeadersInit | undefined {
  if (useAuthStore.getState().accessToken) return undefined
  try {
    const tok = sessionStorage.getItem(APPEAL_TOKEN_KEY)
    return tok ? { Authorization: `Bearer ${tok}` } : undefined
  } catch {
    return undefined
  }
}

const hasAccess = () => typeof window !== 'undefined' && (!!useAuthStore.getState().accessToken || !!appealHeaders())

export function DecisionsPanel({ highlightId }: { highlightId?: string }) {
  const { t, locale } = useTranslation()
  const [showGerman, setShowGerman] = useState(false)
  const s = showGerman ? translationsFor('de') : t
  const [status, setStatus] = useState<'loading' | 'ok' | 'login' | 'unavailable' | 'error'>(() => (hasAccess() ? 'loading' : 'login'))
  const [decisions, setDecisions] = useState<Decision[]>([])

  useEffect(() => {
    if (status !== 'loading') return
    let alive = true
    fetchApi<Decision[]>('/safeguard/decisions', { headers: appealHeaders() })
      .then((d) => { if (alive) { setDecisions(d); setStatus('ok') } })
      .catch((err) => {
        if (!alive) return
        if (err instanceof ApiError && err.status === 404) setStatus('unavailable')
        else if ((err instanceof ApiError && err.status === 401) || (err instanceof Error && err.message === 'Session expired')) setStatus('login')
        else setStatus('error')
      })
    return () => { alive = false }
  }, [status])

  const translated = locale !== 'de'
  const d = s.safeguardDecisions

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-on-surface">{d.title}</h1>

      {translated && (
        <div role="note" className="flex flex-wrap items-center gap-3 rounded-xl border border-outline-variant bg-surface-container-high px-4 py-3 text-sm text-on-surface">
          <Languages className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
          {/* Hinweis immer in der gewaehlten Sprache, auch wenn gerade Deutsch angezeigt wird */}
          <span className="flex-1">{t.safeguardDecisions.translationNotice}</span>
          <button onClick={() => setShowGerman((v) => !v)} aria-pressed={showGerman}
            className="min-h-[44px] rounded-full border border-outline-variant px-4 font-semibold hover:bg-surface-container">
            {showGerman ? t.safeguardDecisions.showTranslation : t.safeguardDecisions.showGerman}
          </button>
        </div>
      )}

      <p className="text-sm text-on-surface-variant">{d.intro}</p>

      {status === 'loading' && <p className="text-sm text-on-surface-variant" aria-busy="true">…</p>}
      {status === 'login' && (
        <div className="space-y-3">
          <p className="text-sm text-on-surface">{d.loginNeeded}</p>
          <Link href="/login" className="inline-flex min-h-[44px] items-center rounded-full bg-primary-fixed-dim px-5 text-sm font-semibold text-on-primary-container">{d.toLogin}</Link>
        </div>
      )}
      {status === 'unavailable' && <p className="text-sm text-on-surface">{d.unavailable}</p>}
      {status === 'error' && <p role="alert" className="text-sm text-error">{d.loadError}</p>}
      {status === 'ok' && decisions.length === 0 && <p className="text-sm text-on-surface">{d.none}</p>}

      {status === 'ok' && decisions.map((x) => (
        <DecisionCard key={x.id} decision={x} s={s} locale={showGerman ? 'de' : locale} highlighted={x.id === highlightId}
          showBinding={translated && !showGerman} onChange={(nd) => setDecisions((prev) => prev.map((p) => (p.id === nd.id ? nd : p)))} />
      ))}
    </div>
  )
}

function fmt(iso: string, locale: string): string {
  const lang = locale === 'de_easy' || locale === 'leet' ? (locale === 'leet' ? 'en' : 'de') : locale
  return new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' })
}

function DecisionCard({ decision: x, s, locale, highlighted, showBinding, onChange }: {
  decision: Decision
  s: Strings
  locale: string
  highlighted: boolean
  showBinding: boolean
  onChange: (d: Decision) => void
}) {
  const d = s.safeguardDecisions
  const r = s.safeguardReasons as Record<string, string>
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const measure = x.kind === 'media' ? (x.surface === 'media.audio' ? d.media_audio : d.media_photo)
    : x.action === 'warning' ? d.action_warning
    : x.action === 'suspend' && !x.duration && x.until ? d.action_suspendUntil.replace('{date}', fmt(x.until, locale))
    : x.action === 'suspend' ? d.action_suspend.replace('{duration}', x.duration ? (d as Record<string, string>)[`duration_${x.duration}`] : '')
    : x.action === 'ban' ? d.action_ban : d.action_none
  // Strikes/Medien: Freitext des Teams, nur auf Deutsch; Faelle: uebersetzte Kategorie
  const reason = x.kind !== 'case' ? x.reasonDe : `${r.prefix}: ${r[x.category ?? 'sonstiges'] ?? r.sonstiges}`
  const detection = x.detection === 'report' ? d.detection_report : x.detection === 'staff' ? d.detection_staff
    : x.detection === 'premod' ? d.detection_premod : d.detection_automatic
  const how = !x.humanDecision ? d.automatedNoHuman : x.automatedMeans ? d.automated : d.humanOnly

  async function submit() {
    if (text.trim().length < 10 || sending) return
    setSending(true)
    setError(null)
    try {
      const nd = await fetchApi<Decision>(`/safeguard/decisions/${x.id}/appeal`, {
        method: 'POST', body: JSON.stringify({ text: text.trim() }), headers: appealHeaders(),
      })
      onChange(nd)
    } catch (err) {
      setError(err instanceof Error ? err.message : d.loadError)
    } finally {
      setSending(false)
    }
  }

  return (
    <article id={x.id} className={`space-y-3 rounded-2xl border bg-surface-container p-4 ${highlighted ? 'border-primary-fixed-dim ring-2 ring-primary-fixed-dim' : 'border-outline-variant'}`}>
      <header className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-base font-semibold text-on-surface">{measure}{x.contentRemoved && x.kind !== 'media' ? ` · ${d.contentRemoved}` : ''}</h2>
        <span className="text-xs text-on-surface-variant">{d.decidedAt.replace('{date}', fmt(x.decidedAt, locale))}</span>
      </header>

      <dl className="space-y-2 text-sm">
        <div>
          <dt className="font-semibold text-on-surface">{d.reason}</dt>
          <dd className="text-on-surface" lang={x.kind !== 'case' ? 'de' : undefined}>{reason}</dd>
          {showBinding && x.kind !== 'case' && <dd className="mt-1 text-xs text-on-surface-variant">{d.reasonOnlyGerman}</dd>}
          {showBinding && x.kind === 'case' && <dd className="mt-1 text-xs text-on-surface-variant"><span lang="de">{d.reasonBinding} (Deutsch): {x.reasonDe}</span></dd>}
        </div>
        <dd className="text-on-surface-variant">{d.ground}</dd>
        <dd className="text-on-surface-variant">{detection} {how}</dd>
        {/* Strikes ohne gemeldete Nachricht haben keinen Inhalt; nur Faelle sagen "geloescht" */}
        {(x.kind === 'case' || (x.ownContent && x.ownContent.length > 0)) && (
          <div>
            <dt className="font-semibold text-on-surface">{d.ownContent}</dt>
            {x.ownContent && x.ownContent.length > 0
              ? x.ownContent.map((c, i) => <dd key={i} className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-surface-container-high px-3 py-2 text-on-surface">{c}</dd>)
              : <dd className="text-on-surface-variant">{d.ownContentGone}</dd>}
          </div>
        )}
      </dl>

      <section className="space-y-2 border-t border-outline-variant pt-3" aria-label={d.appealTitle}>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-on-surface"><Scale className="h-4 w-4" aria-hidden="true" />{d.appealTitle}</h3>
        {x.appeal ? (
          <div className="space-y-1 text-sm">
            <p className="text-on-surface">{d.appealSent.replace('{date}', fmt(x.appeal.createdAt, locale))}</p>
            {x.appeal.status === 'upheld' && <p className="font-semibold text-on-surface">{d.appealUpheld}</p>}
            {x.appeal.status === 'reversed' && <p className="font-semibold text-on-surface">{d.appealReversed}</p>}
            {x.appeal.status === 'reversed' && x.appeal.restored === false && <p className="text-on-surface-variant">{d.restoredNo}</p>}
            {x.appeal.reply && (
              <p className="rounded-lg bg-surface-container-high px-3 py-2 text-on-surface">
                <span className="block text-xs font-semibold text-on-surface-variant">{d.appealReply}</span>
                {/* Antwort des Teams ist auf Deutsch geschrieben */}
                <span lang="de" className="whitespace-pre-wrap">{x.appeal.reply}</span>
              </p>
            )}
          </div>
        ) : x.canAppeal && x.appealUntil ? (
          <div className="space-y-2">
            <p className="text-sm text-on-surface-variant">{d.appealUntil.replace('{date}', fmt(x.appealUntil, locale))}</p>
            <label className="block">
              <span className="sr-only">{d.appealPlaceholder}</span>
              <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={4} placeholder={d.appealPlaceholder}
                className="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface" />
            </label>
            {error && <p role="alert" className="text-sm text-error">{error}</p>}
            <button onClick={submit} disabled={text.trim().length < 10 || sending} aria-busy={sending}
              className="min-h-[44px] rounded-full bg-primary-fixed-dim px-5 text-sm font-semibold text-on-primary-container disabled:opacity-50">
              {sending ? d.appealSending : d.appealSend}
            </button>
          </div>
        ) : (
          <p className="text-sm text-on-surface-variant">{d.appealExpired}</p>
        )}
        <p className="text-xs text-on-surface-variant">{d.otherRemedies}</p>
      </section>
    </article>
  )
}
