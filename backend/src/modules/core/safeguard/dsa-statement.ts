// Begruendungen fuer die DSA-Transparenzdatenbank (Art. 24 Abs. 5 DSA).
// API: https://transparency.dsa.ec.europa.eu/page/api-documentation
// Keine personenbezogenen Daten: kein Name, keine Nutzer-id, kein Inhalt, kein Freitext des Teams
// (der kann Namen enthalten). Nur Massnahme, Kategorie, Grundlage, Daten und Herkunft.

import { CATEGORY_REASON, sanctionReason } from './safeguard-sanctions';

export type DsaStatement = Record<string, unknown> & { puid: string };

export interface DsaContext {
  territorialScope: string[];
  // Link zu den Nutzungsbedingungen (decision_ground_reference_url)
  termsUrl: string | null;
}

// Kategorie der Schutz-Moderation -> Kategorie und Stichwort der Datenbank
const CATEGORY_MAP: Record<string, { category: string; keyword?: string }> = {
  grooming: {
    category: 'STATEMENT_CATEGORY_PROTECTION_OF_MINORS',
    keyword: 'KEYWORD_GROOMING_SEXUAL_ENTICEMENT_MINORS',
  },
  plattformwechsel: { category: 'STATEMENT_CATEGORY_PROTECTION_OF_MINORS' },
  hass: {
    category: 'STATEMENT_CATEGORY_ILLEGAL_OR_HARMFUL_SPEECH',
    keyword: 'KEYWORD_HATE_SPEECH',
  },
  extremismus: {
    category: 'STATEMENT_CATEGORY_ILLEGAL_OR_HARMFUL_SPEECH',
    keyword: 'KEYWORD_INCITEMENT_VIOLENCE_HATRED',
  },
  belaestigung: {
    category: 'STATEMENT_CATEGORY_CYBER_VIOLENCE',
    keyword: 'KEYWORD_CYBER_HARASSMENT',
  },
  drohung: {
    category: 'STATEMENT_CATEGORY_CYBER_VIOLENCE',
    keyword: 'KEYWORD_CYBER_BULLYING_INTIMIDATION',
  },
  sexuell: {
    category: 'STATEMENT_CATEGORY_CYBER_VIOLENCE',
    keyword: 'KEYWORD_CYBER_HARASSMENT',
  },
  sonstiges: { category: 'STATEMENT_CATEGORY_OTHER_VIOLATION_TC' },
};

const SURFACE_DE: Record<string, string> = {
  chat: 'Chat-Nachricht',
  'profile.bio': 'Profiltext',
  'profile.nickname': 'Nickname',
  'profile.city': 'Ortsangabe',
  'board.post': 'Aushang',
};

const DURATION_DAYS: Record<string, number> = { '24h': 1, '7d': 7, '30d': 30 };

const day = (d: Date | string) => new Date(d).toISOString().slice(0, 10);

function addDays(d: Date | string, days: number): Date {
  const x = new Date(d);
  x.setUTCDate(x.getUTCDate() + days);
  return x;
}

const GROUND = 'Nutzungsbedingungen (Community-Regeln)';

function base(ctx: DsaContext, puid: string) {
  return {
    puid,
    decision_ground: 'DECISION_GROUND_INCOMPATIBLE_CONTENT',
    incompatible_content_ground: GROUND,
    territorial_scope: ctx.territorialScope,
    content_language: 'DE',
    ...(ctx.termsUrl ? { decision_ground_reference_url: ctx.termsUrl } : {}),
  };
}

export interface CaseRow {
  id: string;
  source: 'public' | 'report';
  surface: string;
  mod_category: string | null;
  mod_action: string;
  mod_duration: string | null;
  content_removed: boolean;
  created_at: Date | string;
  decided_at: Date | string;
}

// Fall der Schutz-Moderation. null = keine meldepflichtige Einschraenkung (z. B. nur Verwarnung).
export function caseStatement(
  c: CaseRow,
  ctx: DsaContext,
): DsaStatement | null {
  const account =
    c.mod_action === 'ban'
      ? 'DECISION_ACCOUNT_TERMINATED'
      : c.mod_action === 'suspend'
        ? 'DECISION_ACCOUNT_SUSPENDED'
        : null;
  if (!account && !c.content_removed) return null;
  const cat =
    CATEGORY_MAP[
      c.mod_category && CATEGORY_REASON[c.mod_category]
        ? c.mod_category
        : 'sonstiges'
    ] ?? CATEGORY_MAP.sonstiges;
  const what = SURFACE_DE[c.surface] ?? 'Inhalt';
  const measures = [
    c.content_removed ? `${what} entfernt` : null,
    c.mod_action === 'ban'
      ? 'Konto dauerhaft gesperrt'
      : c.mod_action === 'suspend'
        ? `Konto für ${DURATION_DAYS[c.mod_duration ?? ''] ?? '?'} Tage gesperrt`
        : null,
  ]
    .filter(Boolean)
    .join(', ');
  const detection =
    c.source === 'report'
      ? 'Erkannt durch Meldung einer anderen Person'
      : 'Erkannt durch automatische Prüfung öffentlich sichtbarer Inhalte (Wortliste, KI-Vorbewertung)';
  const reason = sanctionReason(c.mod_category);
  return {
    ...base(ctx, `case-${c.id}`),
    ...(c.content_removed
      ? { decision_visibility: ['DECISION_VISIBILITY_CONTENT_REMOVED'] }
      : {}),
    ...(account ? { decision_account: account } : {}),
    ...(c.mod_action === 'suspend' &&
    c.mod_duration &&
    DURATION_DAYS[c.mod_duration]
      ? {
          end_date_account_restriction: day(
            addDays(c.decided_at, DURATION_DAYS[c.mod_duration]),
          ),
        }
      : {}),
    decision_facts: `${measures}. ${reason}. ${detection}; entschieden hat ein Mensch aus dem Moderationsteam.`,
    incompatible_content_explanation: reason,
    content_type: ['CONTENT_TYPE_TEXT'],
    category: cat.category,
    ...(cat.keyword ? { category_specification: [cat.keyword] } : {}),
    content_date: day(c.created_at),
    application_date: day(c.decided_at),
    source_type:
      c.source === 'report' ? 'SOURCE_ARTICLE_16' : 'SOURCE_VOLUNTARY',
    automated_detection: c.source === 'report' ? 'No' : 'Yes',
    automated_decision: 'AUTOMATED_DECISION_NOT_AUTOMATED',
  };
}

export interface StrikeRow {
  id: string;
  type: 'warning' | 'temp' | 'permanent';
  report_id: string | null;
  automatic: boolean;
  created_at: Date | string;
  expires_at: Date | string | null;
}

// Sperre aus Nutzerverwaltung/Meldungs-Queue/automatischer Sperre. Verwarnungen schraenken nichts ein.
// Der Freitext des Teams geht bewusst nicht mit (kann Namen enthalten).
export function strikeStatement(
  s: StrikeRow,
  ctx: DsaContext,
): DsaStatement | null {
  if (s.type === 'warning') return null;
  const permanent = s.type === 'permanent';
  const detection = s.automatic
    ? 'Automatisch verhängt, nachdem mehrere Meldungen eingegangen waren'
    : s.report_id
      ? 'Erkannt durch Meldung einer anderen Person; entschieden hat ein Mensch aus dem Moderationsteam'
      : 'Erkannt und entschieden durch das Moderationsteam';
  return {
    ...base(ctx, `strike-${s.id}`),
    decision_account: permanent
      ? 'DECISION_ACCOUNT_TERMINATED'
      : 'DECISION_ACCOUNT_SUSPENDED',
    ...(!permanent && s.expires_at
      ? { end_date_account_restriction: day(s.expires_at) }
      : {}),
    decision_facts: `Konto ${permanent ? 'dauerhaft gesperrt' : 'befristet gesperrt'} wegen Verstoß gegen die Nutzungsbedingungen. ${detection}.`,
    incompatible_content_explanation:
      'Verstoß gegen die Nutzungsbedingungen; die Begründung im Einzelfall hat die betroffene Person erhalten.',
    content_type: ['CONTENT_TYPE_OTHER'],
    content_type_other: 'Nutzerkonto',
    category: 'STATEMENT_CATEGORY_OTHER_VIOLATION_TC',
    content_date: day(s.created_at),
    application_date: day(s.created_at),
    source_type:
      s.report_id || s.automatic ? 'SOURCE_ARTICLE_16' : 'SOURCE_VOLUNTARY',
    automated_detection: s.automatic ? 'Yes' : 'No',
    automated_decision: s.automatic
      ? 'AUTOMATED_DECISION_FULLY'
      : 'AUTOMATED_DECISION_NOT_AUTOMATED',
  };
}

export interface MediaRow {
  id: string;
  file_type: string;
  uploaded_at: Date | string;
  reviewed_at: Date | string;
}

// Vom Team abgelehntes Bild/Sprachaufnahme (Vorab-Pruefung, nie veroeffentlicht). Grund-Freitext geht nicht mit.
export function mediaStatement(m: MediaRow, ctx: DsaContext): DsaStatement {
  const audio = m.file_type === 'audio';
  return {
    ...base(ctx, `media-${m.id}`),
    decision_visibility: ['DECISION_VISIBILITY_CONTENT_REMOVED'],
    decision_facts:
      `${audio ? 'Sprachaufnahme' : 'Bild'} nach Prüfung vor der Veröffentlichung abgelehnt und nicht veröffentlicht. ` +
      'Jedes hochgeladene Medium wird von einem Menschen aus dem Moderationsteam geprüft.',
    incompatible_content_explanation:
      'Verstoß gegen die Nutzungsbedingungen; die Begründung im Einzelfall hat die betroffene Person erhalten.',
    content_type: [audio ? 'CONTENT_TYPE_AUDIO' : 'CONTENT_TYPE_IMAGE'],
    category: 'STATEMENT_CATEGORY_OTHER_VIOLATION_TC',
    content_date: day(m.uploaded_at),
    application_date: day(m.reviewed_at),
    source_type: 'SOURCE_VOLUNTARY',
    automated_detection: 'No',
    automated_decision: 'AUTOMATED_DECISION_NOT_AUTOMATED',
  };
}
