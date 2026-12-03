import {
  buildPrefix,
  buildPrompt,
  CATEGORY_CHOICES,
  LabelExample,
  Score,
  SCORE_CHOICES,
} from './safeguard-rubric';

// Lernen aus Mod-Urteilen ohne Fine-Tuning (Nimble 9B laesst sich auf dem Laptop nicht
// sinnvoll nachtrainieren):
//   1. Beispiele im Praefix: die Faelle, bei denen JEV am weitesten danebenlag, je
//      Kategorie, einmal am Tag neu gewaehlt (Praefix bleibt dazwischen im Cache)
//   2. Statistik: Uebereinstimmung JEV <-> Mod, Fehlalarme je Flag
//   3. Export als JSONL fuer spaeteres Fine-Tuning auf einer gemieteten GPU

export interface LabelRow {
  context: string;
  ai_score: number | null;
  mod_score: number;
  mod_category: string | null;
  created_at: Date | string;
}

export const MAX_EXAMPLES = 8;
const PER_CATEGORY = 2;

// Die eine Zeile, auf die es ankommt: die gemeldete, sonst der erste Text
export function excerpt(context: string): string {
  const lines = context.split('\n');
  const marked = lines.find((l) => l.includes('<<gemeldet>>'));
  if (marked) return marked.replace(/\s*<<gemeldet>>\s*$/, '');
  const start = lines.findIndex((l) => l === 'Text:' || l === 'Verlauf:');
  return (start >= 0 ? lines.slice(start + 1) : lines).join(' ').trim();
}

// Groesste Abweichung zuerst (ohne JEV-Score zaehlt wie 3 daneben), bei Gleichstand das Neuere.
// Je Kategorie hoechstens PER_CATEGORY, damit nicht eine Art von Fall den Praefix fuellt.
export function selectExamples(
  rows: LabelRow[],
  max = MAX_EXAMPLES,
): LabelExample[] {
  const gap = (r: LabelRow) =>
    r.ai_score === null ? 3 : Math.abs(r.ai_score - r.mod_score);
  const sorted = [...rows].sort(
    (a, b) =>
      gap(b) - gap(a) ||
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  const perCategory = new Map<string, number>();
  const seen = new Set<string>();
  const out: LabelExample[] = [];
  for (const r of sorted) {
    if (out.length >= max) break;
    const cat = r.mod_category ?? 'kein';
    const text = excerpt(r.context).slice(0, 300);
    if (!text || seen.has(text) || (perCategory.get(cat) ?? 0) >= PER_CATEGORY)
      continue;
    perCategory.set(cat, (perCategory.get(cat) ?? 0) + 1);
    seen.add(text);
    out.push({ context: text, score: r.mod_score as Score });
  }
  return out;
}

export interface Agreement {
  labels: number;
  withAi: number;
  exact: number | null;
  withinOne: number | null;
  meanAbsError: number | null;
}

export function agreement(
  pairs: { ai: number | null; mod: number }[],
): Agreement {
  const withAi = pairs.filter(
    (p): p is { ai: number; mod: number } => p.ai !== null,
  );
  if (withAi.length === 0)
    return {
      labels: pairs.length,
      withAi: 0,
      exact: null,
      withinOne: null,
      meanAbsError: null,
    };
  const diffs = withAi.map((p) => Math.abs(p.ai - p.mod));
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return {
    labels: pairs.length,
    withAi: withAi.length,
    exact: round(diffs.filter((d) => d === 0).length / diffs.length),
    withinOne: round(diffs.filter((d) => d <= 1).length / diffs.length),
    meanAbsError: round(diffs.reduce((a, b) => a + b, 0) / diffs.length),
  };
}

// Eine Zeile JSONL je Label und Feld, im selben Prompt-Format wie im Betrieb (ohne Beispiele)
export function toJsonl(rows: LabelRow[]): string {
  const prefix = buildPrefix();
  const lines: string[] = [];
  for (const r of rows) {
    lines.push(
      JSON.stringify({
        prompt: buildPrompt(prefix, r.context, 'schwere'),
        completion: SCORE_CHOICES[r.mod_score].code,
      }),
    );
    const cat = CATEGORY_CHOICES.find((c) => c.label === r.mod_category);
    if (cat)
      lines.push(
        JSON.stringify({
          prompt: buildPrompt(prefix, r.context, 'kategorie'),
          completion: cat.code,
        }),
      );
  }
  return lines.join('\n') + (lines.length ? '\n' : '');
}
