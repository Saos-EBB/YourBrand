import * as fs from 'fs';
import * as path from 'path';
import { lowerText, normalizeText } from './safeguard-normalize';

// Flag-Liste fuer safeguard. Grundliste: flags/*.json (eine Datei je Kategorie,
// jede Datei ein Array von Flags). Ein Mandant ergaenzt oder schaltet ab ueber
// tenants/<slug>/safeguard-flags.json: { "add": [ ... ], "disable": ["id", ...] }.
//
// Jedes Flag traegt Beispiele (examples.hit / examples.miss). Der Loader prueft
// sie beim Start: ein Flag, das seine eigenen Beispiele nicht trifft oder
// Harmloses trifft, laesst den Start abbrechen, mit allen Fehlern auf einmal.

export const SAFEGUARD_CATEGORIES = [
  'grooming',
  'plattformwechsel',
  'hass',
  'extremismus',
  'belaestigung',
  'drohung',
  'sexuell',
  'selbstgefaehrdung',
  'sonstiges',
] as const;
export type SafeguardCategory = (typeof SAFEGUARD_CATEGORIES)[number];

// public = oeffentliche Inhalte (A), reports = Meldungen (B), nudge = Schutzhinweis im Browser (E)
export const SAFEGUARD_PARTS = ['public', 'reports', 'nudge'] as const;
export type SafeguardPart = (typeof SAFEGUARD_PARTS)[number];

// word/phrase: ganze Woerter, Leerzeichen im Muster passen auf beliebig viel Leerraum.
// regex: JavaScript-RegExp, Flags i + u, gegen kleingeschriebenen Text.
export const MATCH_KINDS = ['word', 'phrase', 'regex'] as const;
export type MatchKind = (typeof MATCH_KINDS)[number];

export interface FlagDefinition {
  id: string;
  category: SafeguardCategory;
  lang: string[];
  match: MatchKind;
  patterns: string[];
  weight: number;
  parts: SafeguardPart[];
  note: string;
  examples: { hit: string[]; miss: string[] };
}

export interface CompiledFlag extends FlagDefinition {
  regexes: RegExp[];
}

export interface FlagHit {
  flagId: string;
  category: SafeguardCategory;
  weight: number;
  // Die getroffene Stelle (aus der kleingeschriebenen bzw. normalisierten Fassung)
  match: string;
  // Was das Muster bedeuten kann (aus "note"), damit JEV Codes einordnen kann, die es nicht kennt
  note?: string;
}

export interface TenantFlagFile {
  add?: unknown[];
  disable?: unknown[];
}

const ID = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const MAX_PATTERN = 300;

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string');

export function validateFlag(raw: unknown, source: string): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return [`${source}: Flag muss ein Objekt sein`];
  const f = raw as Record<string, unknown>;
  const at = `${source} ${typeof f.id === 'string' ? f.id : '(ohne id)'}`;
  const errors: string[] = [];
  const allowed = new Set([
    'id',
    'category',
    'lang',
    'match',
    'patterns',
    'weight',
    'parts',
    'note',
    'examples',
  ]);
  for (const key of Object.keys(f))
    if (!allowed.has(key))
      errors.push(`${at}: unbekannter Schluessel "${key}"`);

  if (typeof f.id !== 'string' || !ID.test(f.id))
    errors.push(`${at}: id muss wie "kategorie.name" aussehen (a-z, 0-9, -)`);
  if (!(SAFEGUARD_CATEGORIES as readonly unknown[]).includes(f.category)) {
    errors.push(
      `${at}: category muss eins von ${SAFEGUARD_CATEGORIES.join(', ')} sein`,
    );
  }
  if (!isStringArray(f.lang) || f.lang.length === 0)
    errors.push(`${at}: lang muss eine Liste wie ["de"] sein`);
  if (!(MATCH_KINDS as readonly unknown[]).includes(f.match))
    errors.push(`${at}: match muss word, phrase oder regex sein`);
  if (!isStringArray(f.patterns) || f.patterns.length === 0) {
    errors.push(`${at}: patterns muss mindestens ein Muster haben`);
  } else {
    for (const p of f.patterns) {
      if (p.trim().length === 0 || p.length > MAX_PATTERN)
        errors.push(`${at}: Muster muss 1-${MAX_PATTERN} Zeichen haben`);
      if (f.match === 'regex') {
        try {
          new RegExp(p, 'iu');
        } catch (err) {
          errors.push(
            `${at}: Regex "${p}" ungueltig: ${(err as Error).message}`,
          );
        }
      }
    }
  }
  if (
    typeof f.weight !== 'number' ||
    !Number.isInteger(f.weight) ||
    f.weight < 1 ||
    f.weight > 5
  ) {
    errors.push(`${at}: weight muss eine ganze Zahl 1-5 sein`);
  }
  if (
    !isStringArray(f.parts) ||
    f.parts.length === 0 ||
    !f.parts.every((p) => (SAFEGUARD_PARTS as readonly string[]).includes(p))
  ) {
    errors.push(`${at}: parts muss aus ${SAFEGUARD_PARTS.join(', ')} bestehen`);
  }
  if (typeof f.note !== 'string' || f.note.trim().length === 0)
    errors.push(`${at}: note fehlt (wofuer steht das Flag?)`);
  const ex = f.examples as Record<string, unknown> | undefined;
  if (
    !ex ||
    !isStringArray(ex.hit) ||
    ex.hit.length === 0 ||
    !isStringArray(ex.miss)
  ) {
    errors.push(
      `${at}: examples braucht hit (mind. ein Satz) und miss (Liste, darf leer sein)`,
    );
  }
  return errors;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Ganzes Wort: kein Buchstabe und keine Ziffer direkt davor oder danach
function wordRegex(pattern: string): RegExp {
  const body = lowerText(pattern).split(' ').map(escapeRegex).join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'iu');
}

export function compileFlag(def: FlagDefinition): CompiledFlag {
  const regexes = def.patterns.map((p) =>
    def.match === 'regex' ? new RegExp(p, 'iu') : wordRegex(p),
  );
  return { ...def, regexes };
}

// Erste Stelle, an der das Flag trifft, sonst null
export function matchFlag(
  flag: CompiledFlag,
  lower: string,
  normalized: string,
): string | null {
  for (const re of flag.regexes) {
    const m = re.exec(lower) ?? re.exec(normalized);
    if (m) return m[0];
  }
  return null;
}

// Alle Flags, die im Text treffen (je Flag ein Treffer). part filtert auf Flags fuer diesen Teil.
export function matchFlags(
  text: string,
  flags: CompiledFlag[],
  part?: SafeguardPart,
): FlagHit[] {
  if (!text) return [];
  const lower = lowerText(text);
  const normalized = normalizeText(text);
  const hits: FlagHit[] = [];
  for (const flag of flags) {
    if (part && !flag.parts.includes(part)) continue;
    const match = matchFlag(flag, lower, normalized);
    if (match !== null)
      hits.push({
        flagId: flag.id,
        category: flag.category,
        weight: flag.weight,
        match,
        note: flag.note,
      });
  }
  return hits;
}

export function checkExamples(flag: CompiledFlag): string[] {
  const errors: string[] = [];
  const hits = (s: string) =>
    matchFlag(flag, lowerText(s), normalizeText(s)) !== null;
  for (const s of flag.examples.hit)
    if (!hits(s)) errors.push(`${flag.id}: trifft sein Beispiel nicht: "${s}"`);
  for (const s of flag.examples.miss)
    if (hits(s)) errors.push(`${flag.id}: trifft Harmloses: "${s}"`);
  return errors;
}

export function baseFlagDir(): string {
  return path.join(__dirname, 'flags');
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(
      `safeguard: ${file} ist kein gueltiges JSON: ${(err as Error).message}`,
      { cause: err },
    );
  }
}

// Grundliste + Mandanten-Datei laden, pruefen, kompilieren. Wirft mit allen Fehlern auf einmal.
export function loadFlags(
  opts: { baseDir?: string; tenantFile?: string | null } = {},
): CompiledFlag[] {
  const baseDir = opts.baseDir ?? baseFlagDir();
  const errors: string[] = [];
  const defs: FlagDefinition[] = [];

  const files = fs.existsSync(baseDir)
    ? fs
        .readdirSync(baseDir)
        .filter((f) => f.endsWith('.json'))
        .sort()
    : [];
  if (files.length === 0)
    errors.push(`safeguard: keine Flag-Dateien in ${baseDir}`);
  const collect = (list: unknown, source: string) => {
    if (!Array.isArray(list)) {
      errors.push(`${source}: erwartet eine Liste von Flags`);
      return;
    }
    for (const raw of list) {
      const e = validateFlag(raw, source);
      if (e.length) errors.push(...e);
      else defs.push(raw as FlagDefinition);
    }
  };
  for (const file of files)
    collect(readJson(path.join(baseDir, file)), `flags/${file}`);

  let disable: string[] = [];
  if (opts.tenantFile && fs.existsSync(opts.tenantFile)) {
    const tenant = readJson(opts.tenantFile) as TenantFlagFile;
    const source = path.basename(opts.tenantFile);
    if (!tenant || typeof tenant !== 'object' || Array.isArray(tenant)) {
      errors.push(`${source}: erwartet { "add": [...], "disable": [...] }`);
    } else {
      for (const key of Object.keys(tenant)) {
        if (key !== 'add' && key !== 'disable')
          errors.push(`${source}: unbekannter Schluessel "${key}"`);
      }
      if (tenant.add !== undefined) collect(tenant.add, source);
      if (tenant.disable !== undefined) {
        if (!isStringArray(tenant.disable))
          errors.push(`${source}: disable muss eine Liste von ids sein`);
        else disable = tenant.disable;
      }
    }
  }

  const seen = new Set<string>();
  for (const d of defs) {
    if (seen.has(d.id)) errors.push(`safeguard: id "${d.id}" doppelt`);
    seen.add(d.id);
  }
  for (const id of disable)
    if (!seen.has(id))
      errors.push(`safeguard: disable nennt unbekannte id "${id}"`);

  const compiled = defs.filter((d) => !disable.includes(d.id)).map(compileFlag);
  for (const flag of compiled) errors.push(...checkExamples(flag));

  if (errors.length)
    throw new Error(
      `safeguard: Flag-Liste ungueltig:\n  - ${errors.join('\n  - ')}`,
    );
  return compiled;
}
