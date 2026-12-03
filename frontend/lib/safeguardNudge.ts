// Schutzhinweis (safeguard Teil E): eingehende Chat-Nachrichten werden IM BROWSER gegen
// die "nudge"-Flags abgeglichen. Der Server erfaehrt davon nichts, solange die Person
// nicht selbst meldet. Muster bekommen nur Minderjaehrige und als schutzbeduerftig
// Markierte (GET /safeguard/nudge-flags), alle anderen eine leere Liste.
// Normalisierung wie backend/src/modules/core/safeguard/safeguard-normalize.ts.
import { fetchApi } from '@/lib/api'

export interface NudgeFlag {
  id: string
  category: string
  match: 'word' | 'phrase' | 'regex'
  patterns: string[]
}

interface Compiled { id: string; category: string; regexes: RegExp[] }

const INVISIBLE = /[­​-‏⁠-⁤﻿]/g
const HOMOGLYPHS: Record<string, string> = {
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j',
  'ѕ': 's', 'ԁ': 'd', 'һ': 'h', 'к': 'k', 'м': 'm', 'т': 't', 'в': 'b', 'н': 'h',
  'α': 'a', 'ο': 'o', 'ρ': 'p', 'ν': 'v', 'τ': 't', 'ι': 'i', 'κ': 'k', 'ε': 'e',
}
const HOMOGLYPH_RE = new RegExp(`[${Object.keys(HOMOGLYPHS).join('')}]`, 'g')
const LEET: Record<string, string> = {
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '€': 'e', '|': 'l',
}
const LEET_RE = /[0134578@$!€|]/g

export function lowerText(text: string): string {
  return text.normalize('NFKC').replace(INVISIBLE, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function normalizeText(text: string): string {
  let s = lowerText(text)
    .replace(HOMOGLYPH_RE, (c) => HOMOGLYPHS[c] ?? c)
    .replace(LEET_RE, (c) => LEET[c] ?? c)
  s = s.replace(/(?<!\S)\S(?:[.\-_* ]+\S){2,}(?!\S)/g, (m) => m.replace(/[.\-_* ]+/g, ''))
  return s.replace(/(\p{L})\1{2,}/gu, '$1')
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function compile(flags: NudgeFlag[]): Compiled[] {
  const out: Compiled[] = []
  for (const f of flags) {
    try {
      const regexes = f.patterns.map((p) =>
        f.match === 'regex'
          ? new RegExp(p, 'iu')
          : new RegExp(`(?<![\\p{L}\\p{N}])${lowerText(p).split(' ').map(escapeRegex).join('\\s+')}(?![\\p{L}\\p{N}])`, 'iu'),
      )
      out.push({ id: f.id, category: f.category, regexes })
    } catch {
      // ein kaputtes Muster darf den Chat nicht stoeren
    }
  }
  return out
}

// Erster Treffer im Text, sonst null
export function findNudge(text: string | null | undefined, flags: Compiled[]): { id: string; category: string } | null {
  if (!text || flags.length === 0) return null
  const lower = lowerText(text)
  const normalized = normalizeText(text)
  for (const f of flags) {
    if (f.regexes.some((re) => re.test(lower) || re.test(normalized))) return { id: f.id, category: f.category }
  }
  return null
}

// Einmal pro Sitzung laden. Modul aus (404) oder Fehler: keine Muster, kein Hinweis.
let loaded: Promise<Compiled[]> | null = null
export function loadNudgeFlags(): Promise<Compiled[]> {
  loaded ??= fetchApi<{ flags: NudgeFlag[] }>('/safeguard/nudge-flags')
    .then((r) => compile(r.flags ?? []))
    .catch(() => [])
  return loaded
}

export function resetNudgeFlags(): void {
  loaded = null
}

export type { Compiled as CompiledNudgeFlag }
