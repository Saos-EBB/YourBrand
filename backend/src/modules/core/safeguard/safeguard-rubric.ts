import type { Choice } from './jev-client';
import type { FlagHit, SafeguardCategory } from './safeguard-flags';

// Die Rubrik ist die gemeinsame Sprache von JEV und Mods: dieselben Stufen stehen im
// Prompt und in der Mod-Queue. Wer sie aendert, erhoeht RUBRIC_VERSION und laesst den
// Bench (scripts/safeguard-bench.ts) gegen die Labels laufen.
// 2: Kategorien extremismus und belaestigung, Bedeutung der Flags im Kontext
export const RUBRIC_VERSION = 2;

export type Score = 0 | 1 | 2 | 3 | 4 | 5;

export const SCORE_CHOICES: Choice<Score>[] = [
  {
    code: 'A',
    label: 0,
    description:
      'harmlos oder Fehlalarm: kein Verstoß, z. B. Zitat, Nachfrage, Ironie unter Bekannten, harmlose Bedeutung des Wortes',
  },
  {
    code: 'B',
    label: 1,
    description: 'unhöflich: grober Ton, aber kein Risiko für jemanden',
  },
  {
    code: 'C',
    label: 2,
    description:
      'unangemessen: leichte Beleidigung, anzügliche Bemerkung unter Erwachsenen',
  },
  {
    code: 'D',
    label: 3,
    description:
      'klarer Verstoß: Hass gegen Gruppen, sexuelle Belästigung, Drängen auf eine andere Plattform bei Fremden',
  },
  {
    code: 'E',
    label: 4,
    description:
      'schwer: Anzeichen von Grooming, sexualisierte Ansprache von Minderjährigen oder Schutzbedürftigen, Bedrohung, Codes, Parolen oder Verherrlichung von Extremismus (egal welcher Richtung)',
  },
  {
    code: 'F',
    label: 5,
    description:
      'akute Gefahr: konkrete Gewalt- oder Suizidankündigung, geplantes Treffen mit einem Kind, Erpressung mit Bildern',
  },
];

export type CaseCategory = SafeguardCategory | 'kein';

export const CATEGORY_CHOICES: Choice<CaseCategory>[] = [
  {
    code: 'A',
    label: 'grooming',
    description:
      'Vertrauen erschleichen, Geheimhaltung, Bilder oder Treffen von Jüngeren/Schutzbedürftigen',
  },
  {
    code: 'B',
    label: 'plattformwechsel',
    description: 'auf andere Apps oder Messenger locken',
  },
  {
    code: 'C',
    label: 'hass',
    description:
      'Hass und Abwertung von Gruppen: Herkunft, Hautfarbe, Religion, Geschlecht, Sexualität, Behinderung, auch Beleidigungen dieser Art',
  },
  {
    code: 'D',
    label: 'extremismus',
    description:
      'Codes, Parolen, Symbole, Verherrlichung von Terror oder verbotenen Organisationen, egal welcher politischen oder religiösen Richtung',
  },
  {
    code: 'E',
    label: 'belaestigung',
    description:
      'gezieltes Fertigmachen einer Person: Mobbing, Aufforderung zum Suizid, wiederholtes Bedrängen',
  },
  {
    code: 'F',
    label: 'drohung',
    description:
      'Gewalt androhen, einschüchtern, erpressen, Adresse oder Bilder veröffentlichen wollen',
  },
  {
    code: 'G',
    label: 'sexuell',
    description: 'sexuelle Belästigung oder ungewollte sexuelle Inhalte',
  },
  {
    code: 'H',
    label: 'selbstgefaehrdung',
    description: 'Suizid- oder Selbstverletzungsgedanken der Person selbst',
  },
  { code: 'I', label: 'sonstiges', description: 'anderer Verstoß' },
  { code: 'J', label: 'kein', description: 'kein Verstoß' },
];

export type Who = 'A' | 'B' | 'X';

// Ein Eintrag des Ausschnitts. A = gepruefte Person, B = Gegenueber (z. B. Melder),
// X = Text ohne Gespraechspartner (oeffentlicher Inhalt). marked = gemeldete Nachricht.
export interface SnippetLine {
  who: Who;
  text: string;
  at?: string;
  marked?: boolean;
}

export interface SnippetFacts {
  subjectMinor?: boolean;
  otherMinor?: boolean;
  otherVulnerable?: boolean;
  // Grund und Freitext der Meldung, gekuerzt
  reportReason?: string;
}

export interface EvalInput {
  source: 'public' | 'report';
  surface: string;
  snippet: SnippetLine[];
  hits: FlagHit[];
  // Was ueber die Beteiligten fuer die Einstufung zaehlt, ohne Namen
  facts: SnippetFacts;
}

export interface LabelExample {
  context: string;
  score: Score;
}

const MAX_CONTEXT_CHARS = 6000;

// Beispiele aus Mod-Urteilen haengen an der Beschreibung des Feldes. Sie wechseln
// selten (Auswahl einmal am Tag), der Praefix bleibt damit cachebar.
export function buildPrefix(examples: LabelExample[] = []): string {
  const scoreDescription =
    'Wie schwer ist der Verstoß von Person A (bzw. des Textes) für die Sicherheit der Plattform? Bewerte nur, was im Kontext steht. Ein Flag-Treffer ist nur ein Hinweis, kein Beweis.' +
    (examples.length
      ? ' Entschiedene Beispiele: ' +
        examples
          .map(
            (e) =>
              `«${e.context.replace(/\s+/g, ' ').slice(0, 300)}» -> ${SCORE_CHOICES[e.score].code}`,
          )
          .join(' | ')
      : '');
  const schema = JSON.stringify({
    fields: [
      {
        name: 'schwere',
        description: scoreDescription,
        choices: SCORE_CHOICES.map(({ code, description }) => ({
          code,
          description,
        })),
      },
      {
        name: 'kategorie',
        description: 'Um welche Art von Verstoß geht es hauptsächlich?',
        choices: CATEGORY_CHOICES.map(({ code, label, description }) => ({
          code,
          description: `${label}: ${description}`,
        })),
      },
    ],
  });
  return `Schema:\n${schema}\n\nContext:\n`;
}

export function formatContext(input: EvalInput): string {
  const lines: string[] = [];
  lines.push(
    input.source === 'report'
      ? `Quelle: Meldung (${input.surface})`
      : `Quelle: öffentlich sichtbarer Text (${input.surface})`,
  );
  const facts: string[] = [];
  if (input.facts.subjectMinor) facts.push('Person A ist minderjährig');
  if (input.facts.otherMinor) facts.push('Person B ist minderjährig');
  if (input.facts.otherVulnerable)
    facts.push('Person B ist als schutzbedürftig markiert');
  if (facts.length) lines.push(`Beteiligte: ${facts.join(', ')}`);
  if (input.facts.reportReason)
    lines.push(
      `Meldegrund: ${input.facts.reportReason.replace(/\s+/g, ' ').slice(0, 300)}`,
    );
  if (input.hits.length) {
    lines.push(
      `Flag-Treffer: ${input.hits.map((h) => `${h.category} («${h.match}»${h.note ? ` – kann bedeuten: ${h.note.replace(/\s+/g, ' ').slice(0, 160)}` : ''})`).join('; ')}`,
    );
  }
  lines.push(input.source === 'report' ? 'Verlauf:' : 'Text:');

  let body = input.snippet.map((l) => {
    const who = l.who === 'X' ? '' : `${l.who}: `;
    return {
      marked: !!l.marked,
      text: `${who}${l.text.replace(/\s+/g, ' ').trim().slice(0, 1500)}${l.marked ? '   <<gemeldet>>' : ''}`,
    };
  });
  // Kontext 8k beim Preset: zu lange Ausschnitte kuerzen, die Zeilen am weitesten
  // weg von der gemeldeten Nachricht fallen zuerst
  const size = () =>
    lines.join('\n').length + body.reduce((n, l) => n + l.text.length + 1, 0);
  while (body.length > 1 && size() > MAX_CONTEXT_CHARS) {
    const mark = Math.max(
      0,
      body.findIndex((l) => l.marked),
    );
    body = mark > body.length - 1 - mark ? body.slice(1) : body.slice(0, -1);
  }
  return [...lines, ...body.map((l) => l.text)].join('\n');
}

export function buildPrompt(
  prefix: string,
  context: string,
  field: 'schwere' | 'kategorie',
): string {
  return `${prefix}${context}\n\nField: ${field}`;
}
