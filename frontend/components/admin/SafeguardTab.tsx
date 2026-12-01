'use client'

import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, ShieldAlert } from 'lucide-react'
import { downloadApiFile, fetchApi } from '@/lib/api'
import { Spinner } from './shared/Spinner'
import { fmtDate, inputCls } from './shared/utils'
import type { BanInfo } from './shared/types'

// Schutz-Moderation (Modul safeguard): Faelle aus Meldungen und oeffentlichen Inhalten,
// von JEV vorab eingestuft (0-5). Die Liste zeigt keine Inhalte; den Ausschnitt laedt
// erst das Aufklappen (jedes Oeffnen steht im Audit-Log).

interface Hit { flagId: string; category: string; weight: number; match?: string }
interface Line { who: 'A' | 'B' | 'X'; text: string; at?: string; marked?: boolean }

interface CaseItem {
  id: string
  source: 'public' | 'report'
  surface: string
  status: 'open' | 'decided'
  subjectUserId: string
  subjectNickname: string | null
  reportId: string | null
  hits: Hit[]
  maxWeight: number
  aiStatus: 'pending' | 'done' | 'failed' | 'skipped'
  aiScore: number | null
  aiCategory: string | null
  modScore: number | null
  modAction: string | null
  createdAt: string
  decidedAt: string | null
}

interface CaseDetail extends CaseItem {
  snippet: Line[] | null
  facts: { subjectMinor?: boolean; otherMinor?: boolean; otherVulnerable?: boolean; reportReason?: string }
  aiModel: string | null
  modCategory: string | null
  modNote: string | null
  flagsTooBroad: string[]
}

interface Rubric {
  scores: { score: number; description: string }[]
  categories: { category: string; description: string }[]
}

type Action = 'none' | 'warning' | 'ban'

const SURFACES: Record<string, string> = {
  chat: 'Chat', profile: 'Profil', 'profile.bio': 'Bio', 'profile.nickname': 'Nickname',
  'profile.city': 'Ort', 'board.post': 'Aushang',
}
const WHO: Record<Line['who'], string> = { A: 'Gemeldet / Verfasser', B: 'Gegenüber', X: '' }
const ACTIONS: { key: Action; label: string }[] = [
  { key: 'none', label: 'Nichts tun' },
  { key: 'warning', label: 'Verwarnen' },
  { key: 'ban', label: 'Sperren' },
]

function scoreClass(score: number | null): string {
  if (score === null) return 'bg-surface-container-highest text-on-surface-variant'
  if (score >= 4) return 'bg-error-container text-error'
  if (score >= 2) return 'bg-amber-100 text-amber-900'
  return 'bg-surface-container-high text-on-surface'
}

function aiLabel(c: CaseItem): string {
  if (c.aiScore !== null) return String(c.aiScore)
  return { pending: '…', failed: '?', skipped: '–', done: '–' }[c.aiStatus]
}

interface Stats {
  agreement: { labels: number; withAi: number; exact: number | null; withinOne: number | null; meanAbsError: number | null }
  flags: { flagId: string; cases: number; harmless: number; tooBroad: number; avgModScore: number | null; suggestDisarm: boolean }[]
}

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)} %`)

interface Props {
  showToast: (msg: string, ok?: boolean) => void
  onBanOpen: (info: BanInfo) => void
  isOwner?: boolean
}

export function SafeguardTab({ showToast, onBanOpen, isOwner = false }: Props) {
  const [status, setStatus] = useState<'open' | 'decided' | 'stats'>('open')
  const [stats, setStats] = useState<Stats | null>(null)
  const [cases, setCases] = useState<CaseItem[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [openId, setOpenId] = useState<string | null>(null)
  const [rubric, setRubric] = useState<Rubric | null>(null)

  // Laden nur in Callbacks (kein setState direkt im Effekt); reloadKey laedt nach einer Entscheidung neu
  const [reloadKey, setReloadKey] = useState(0)
  useEffect(() => {
    let alive = true
    const fail = (msg: string) => (err: unknown) => { if (alive) showToast(err instanceof Error ? err.message : msg, false) }
    const done = () => { if (alive) setLoading(false) }
    if (status === 'stats') {
      fetchApi<Stats>('/safeguard/stats').then((d) => { if (alive) setStats(d) }).catch(fail('Statistik konnte nicht geladen werden')).finally(done)
    } else {
      fetchApi<CaseItem[]>(`/safeguard/cases?status=${status}`).then((d) => { if (alive) setCases(d) }).catch(fail('Fälle konnten nicht geladen werden')).finally(done)
    }
    return () => { alive = false }
    // showToast wechselt bei jedem Render des Admin-Bereichs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, reloadKey])

  function reload(next = status) {
    setLoading(true)
    if (next !== status) { setCases(null); setStatus(next) } else setReloadKey((k) => k + 1)
  }

  useEffect(() => {
    fetchApi<Rubric>('/safeguard/rubric').then(setRubric).catch(() => {})
  }, [])

  return (
    <section className="space-y-4" aria-labelledby="safeguard-heading">
      <div className="flex flex-wrap items-center gap-3">
        <ShieldAlert className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />
        <h2 id="safeguard-heading" className="text-lg font-semibold text-on-surface">Schutz-Moderation</h2>
        <div className="ml-auto flex gap-2" role="group" aria-label="Filter">
          {(['open', 'decided', 'stats'] as const).map((s) => (
            <button
              key={s}
              onClick={() => { setOpenId(null); reload(s) }}
              aria-pressed={status === s}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold border ${status === s ? 'bg-on-surface text-background border-on-surface' : 'border-outline-variant text-on-surface'}`}
            >
              {{ open: 'Offen', decided: 'Entschieden', stats: 'Treffsicherheit' }[s]}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-on-surface-variant">
        Score = Einstufung durch JEV (0 harmlos … 5 akute Gefahr). „…“ läuft noch, „?“ kein Urteil, „–“ ohne Modell.
        Deine Entscheidung wird ein Lernbeispiel für JEV.
      </p>

      {status === 'stats' && (
        stats ? <StatsView stats={stats} isOwner={isOwner} showToast={showToast} /> : <Spinner />
      )}

      {status !== 'stats' && loading && !cases && <Spinner />}
      {status !== 'stats' && cases && cases.length === 0 && (
        <p className="text-sm text-on-surface-variant py-6 text-center">{status === 'open' ? 'Keine offenen Fälle.' : 'Noch nichts entschieden.'}</p>
      )}

      <ul className="space-y-2">
        {status !== 'stats' && cases?.map((c) => (
          <li key={c.id} className="rounded-2xl border border-outline-variant bg-surface-container-low">
            <button
              onClick={() => setOpenId(openId === c.id ? null : c.id)}
              aria-expanded={openId === c.id}
              className="w-full flex flex-wrap items-center gap-3 p-3 text-left min-h-[44px]"
            >
              {openId === c.id ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
              <span className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-bold ${scoreClass(c.aiScore)}`} title="JEV-Score">
                {aiLabel(c)}
              </span>
              {c.modScore !== null && (
                <span className={`inline-flex h-8 items-center rounded-lg px-2 text-xs font-semibold ${scoreClass(c.modScore)}`}>Mod {c.modScore}</span>
              )}
              <span className="text-sm font-semibold text-on-surface">{c.subjectNickname ?? 'gelöschtes Konto'}</span>
              <span className="text-xs text-on-surface-variant">
                {c.source === 'report' ? 'Meldung' : 'Öffentlich'} · {SURFACES[c.surface] ?? c.surface}
                {c.aiCategory && c.aiCategory !== 'kein' ? ` · ${c.aiCategory}` : ''}
              </span>
              <span className="flex flex-wrap gap-1">
                {c.hits.map((h) => (
                  <span key={h.flagId} className="rounded-full bg-surface-container-high px-2 py-0.5 text-xs text-on-surface-variant">{h.flagId}</span>
                ))}
              </span>
              <span className="ml-auto text-xs text-on-surface-variant">{fmtDate(c.decidedAt ?? c.createdAt)}</span>
            </button>
            {openId === c.id && (
              <CaseView
                id={c.id}
                rubric={rubric}
                showToast={showToast}
                onDecided={(action, detail) => {
                  setOpenId(null)
                  reload()
                  if (action === 'ban') {
                    onBanOpen({ userId: detail.subjectUserId, nickname: detail.subjectNickname ?? '', reportId: detail.reportId ?? undefined })
                  }
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function CaseView({ id, rubric, showToast, onDecided }: {
  id: string
  rubric: Rubric | null
  showToast: Props['showToast']
  onDecided: (action: Action, detail: CaseDetail) => void
}) {
  const [c, setC] = useState<CaseDetail | null>(null)
  const [score, setScore] = useState<number | null>(null)
  const [category, setCategory] = useState('')
  const [action, setAction] = useState<Action>('none')
  const [note, setNote] = useState('')
  const [tooBroad, setTooBroad] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetchApi<CaseDetail>(`/safeguard/cases/${id}`)
      .then((d) => {
        setC(d)
        setScore(d.modScore ?? d.aiScore)
        setCategory(d.modCategory ?? (d.aiCategory && d.aiCategory !== 'kein' ? d.aiCategory : ''))
      })
      .catch((err) => showToast(err instanceof Error ? err.message : 'Fall konnte nicht geladen werden', false))
    // Nur je Fall einmal laden: jedes Laden steht im Audit-Log, showToast wechselt bei jedem Render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (!c) return <div className="p-4"><Spinner /></div>

  async function submit() {
    if (score === null || saving || !c) return
    setSaving(true)
    try {
      await fetchApi(`/safeguard/cases/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ score, category: category || undefined, action, note: note || undefined, flagsTooBroad: tooBroad }),
      })
      showToast(action === 'ban' ? 'Entschieden – jetzt Sperre festlegen' : 'Entschieden')
      onDecided(action, c)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Speichern fehlgeschlagen', false)
    } finally {
      setSaving(false)
    }
  }

  const facts = [
    c.facts.subjectMinor && 'Verfasser/gemeldete Person minderjährig',
    c.facts.otherMinor && 'Gegenüber minderjährig',
    c.facts.otherVulnerable && 'Gegenüber schutzbedürftig markiert',
  ].filter(Boolean) as string[]
  const decided = c.status === 'decided'

  return (
    <div className="border-t border-outline-variant p-4 space-y-4">
      {(facts.length > 0 || c.facts.reportReason) && (
        <div className="text-sm text-on-surface space-y-1">
          {facts.length > 0 && <p><span className="font-semibold">Beteiligte:</span> {facts.join(', ')}</p>}
          {c.facts.reportReason && <p><span className="font-semibold">Meldegrund:</span> {c.facts.reportReason}</p>}
        </div>
      )}

      {c.snippet ? (
        <ol className="space-y-1.5 rounded-xl bg-surface-container p-3 text-sm" aria-label="Ausschnitt">
          {c.snippet.map((l, i) => (
            <li key={i} className={`rounded-lg px-2 py-1 ${l.marked ? 'bg-error-container text-on-surface ring-1 ring-error' : ''}`}>
              {l.who !== 'X' && <span className={`mr-2 text-xs font-bold ${l.who === 'A' ? 'text-error' : 'text-on-surface-variant'}`}>{l.who} <span className="sr-only">{WHO[l.who]}</span></span>}
              <span className="whitespace-pre-wrap break-words">{l.text}</span>
              {l.marked && <span className="ml-2 text-xs font-semibold text-error">gemeldet</span>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-on-surface-variant">Ausschnitt nach Ablauf der Frist gelöscht.</p>
      )}
      <p className="text-xs text-on-surface-variant">A = gemeldete Person bzw. Verfasser, B = Gegenüber. Nur dieser Ausschnitt, nicht der ganze Chat.</p>

      {c.hits.length > 0 && (
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold text-on-surface">Flag-Treffer {decided ? '' : '(zu breit? ankreuzen)'}</legend>
          {c.hits.map((h) => (
            <label key={h.flagId} className="flex items-center gap-2 text-sm text-on-surface min-h-[36px]">
              <input
                type="checkbox"
                disabled={decided}
                checked={decided ? c.flagsTooBroad.includes(h.flagId) : tooBroad.includes(h.flagId)}
                onChange={(e) => setTooBroad((prev) => e.target.checked ? [...prev, h.flagId] : prev.filter((x) => x !== h.flagId))}
                className="h-4 w-4"
              />
              <code className="text-xs">{h.flagId}</code>
              {h.match && <span className="text-on-surface-variant">„{h.match}“</span>}
            </label>
          ))}
        </fieldset>
      )}

      <p className="text-sm text-on-surface-variant">
        JEV: {c.aiScore !== null ? `Stufe ${c.aiScore}${c.aiCategory ? `, ${c.aiCategory}` : ''}` : 'kein Score'}{c.aiModel ? ` (${c.aiModel})` : ''}
      </p>

      {decided ? (
        <p className="text-sm text-on-surface">
          Entschieden: Stufe {c.modScore}, {ACTIONS.find((a) => a.key === c.modAction)?.label ?? c.modAction}
          {c.modNote ? ` – ${c.modNote}` : ''}
        </p>
      ) : (
        <div className="space-y-3">
          <fieldset>
            <legend className="text-sm font-semibold text-on-surface mb-1">Deine Stufe</legend>
            <div className="grid gap-1.5">
              {(rubric?.scores ?? [0, 1, 2, 3, 4, 5].map((s) => ({ score: s, description: '' }))).map((r) => (
                <label key={r.score} className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-sm cursor-pointer min-h-[44px] ${score === r.score ? 'border-on-surface bg-surface-container-high' : 'border-outline-variant'}`}>
                  <input type="radio" name={`score-${id}`} checked={score === r.score} onChange={() => setScore(r.score)} className="mt-1" />
                  <span><span className="font-bold">{r.score}</span> {r.description}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="block text-sm font-semibold text-on-surface">
            Kategorie
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputCls} mt-1`}>
              <option value="">—</option>
              {rubric?.categories.map((k) => <option key={k.category} value={k.category}>{k.category}</option>)}
            </select>
          </label>

          <fieldset>
            <legend className="text-sm font-semibold text-on-surface mb-1">Folge</legend>
            <div className="flex flex-wrap gap-2">
              {ACTIONS.map((a) => (
                <label key={a.key} className={`flex items-center gap-2 rounded-xl border px-3 text-sm min-h-[44px] cursor-pointer ${action === a.key ? 'border-on-surface bg-surface-container-high' : 'border-outline-variant'}`}>
                  <input type="radio" name={`action-${id}`} checked={action === a.key} onChange={() => setAction(a.key)} />
                  {a.label}
                </label>
              ))}
            </div>
            {action === 'warning' && !c.reportId && <p className="mt-1 text-xs text-on-surface-variant">Ohne Meldung wird die Verwarnung nur hier vermerkt.</p>}
            {action === 'ban' && <p className="mt-1 text-xs text-on-surface-variant">Nach dem Speichern öffnet sich die Sperre (Dauer und Grund).</p>}
          </fieldset>

          <label className="block text-sm font-semibold text-on-surface">
            Notiz (optional)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} className={`${inputCls} mt-1`} />
          </label>

          <button
            onClick={submit}
            disabled={score === null || saving}
            className="min-h-[44px] px-5 rounded-xl bg-on-surface text-background text-sm font-semibold disabled:opacity-50"
          >
            {saving ? 'Speichert…' : 'Entscheiden'}
          </button>
        </div>
      )}
    </div>
  )
}

function StatsView({ stats, isOwner, showToast }: { stats: Stats; isOwner: boolean; showToast: Props['showToast'] }) {
  const a = stats.agreement
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ['Genau gleich', pct(a.exact)],
          ['Höchstens 1 daneben', pct(a.withinOne)],
          ['Mittlere Abweichung', a.meanAbsError === null ? '—' : `${a.meanAbsError} Stufen`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-surface-container-low border border-outline-variant p-4">
            <p className="text-2xl font-bold text-on-surface">{value}</p>
            <p className="text-sm text-on-surface-variant">{label}</p>
          </div>
        ))}
      </div>
      <p className="text-sm text-on-surface-variant">
        JEV gegen eure Urteile, letzte 90 Tage: {a.withAi} von {a.labels} Urteilen hatten einen JEV-Score.
        Die Fälle, bei denen JEV am weitesten danebenlag, gehen täglich als Beispiele in den Prompt.
      </p>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-on-surface-variant">
              <th className="py-2 pr-3 font-semibold">Flag</th>
              <th className="py-2 pr-3 font-semibold text-right">Fälle</th>
              <th className="py-2 pr-3 font-semibold text-right">Stufe 0</th>
              <th className="py-2 pr-3 font-semibold text-right">zu breit</th>
              <th className="py-2 pr-3 font-semibold text-right">Ø Stufe</th>
              <th className="py-2 font-semibold"></th>
            </tr>
          </thead>
          <tbody>
            {stats.flags.length === 0 && (
              <tr><td colSpan={6} className="py-4 text-center text-on-surface-variant">Noch keine entschiedenen Fälle mit Flags.</td></tr>
            )}
            {stats.flags.map((f) => (
              <tr key={f.flagId} className="border-t border-outline-variant">
                <td className="py-2 pr-3"><code className="text-xs">{f.flagId}</code></td>
                <td className="py-2 pr-3 text-right tabular-nums">{f.cases}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{f.harmless}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{f.tooBroad}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{f.avgModScore ?? '—'}</td>
                <td className="py-2 text-xs font-semibold text-error">{f.suggestDisarm ? 'entschärfen?' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-on-surface-variant">
        „entschärfen?“: ab 5 Fällen, davon mindestens 80 % harmlos oder als zu breit markiert. Flags ändert ihr in
        backend/src/modules/core/safeguard/flags/*.json oder pro Mandant in tenants/&lt;slug&gt;/safeguard-flags.json.
      </p>

      {isOwner && (
        <button
          onClick={() => downloadApiFile('/safeguard/labels/export', 'safeguard-labels.jsonl').catch((err) =>
            showToast(err instanceof Error ? err.message : 'Export fehlgeschlagen', false))}
          className="min-h-[44px] px-4 rounded-xl border border-outline-variant text-sm font-semibold text-on-surface"
        >
          Lernbeispiele exportieren (JSONL)
        </button>
      )}
    </div>
  )
}
