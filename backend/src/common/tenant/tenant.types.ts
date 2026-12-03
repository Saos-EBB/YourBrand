// Feature-Module, die pro Mandant an- oder abschaltbar sind. Bewusst nur
// Module, die im Code wirklich existieren — alles andere (Auth, Profil,
// Moderation, Admin, DSGVO, Media, Notifications, Support) ist Basis und
// immer an. Das Abschalten selbst (Module gar nicht registrieren) kommt mit
// dem Feature-Gating, hier ist nur die Config-Seite.
export const TENANT_MODULES = [
  'chat',
  'matching',
  'payments',
  'hidden',
  'board',
  'caretaker',
  'orgs',
  'shop',
  'safeguard',
] as const;
export type TenantModule = (typeof TENANT_MODULES)[number];

export const TENANT_TIERS = ['core', 'connect', 'premium'] as const;
export type TenantTier = (typeof TENANT_TIERS)[number];

// Defaults pro Tier, einzelne Module koennen in tenant.json per "modules"
// explizit ueberschrieben werden. board (Schwarzes Brett), caretaker
// (Betreuung), orgs (Organisationen) und shop sind in keinem Tier Default —
// ein Mandant schaltet sie bewusst ein. safeguard (Schutz-Moderation) ebenso.
export const TIER_MODULES: Record<TenantTier, Record<TenantModule, boolean>> = {
  core: {
    chat: true,
    matching: false,
    payments: true,
    hidden: false,
    board: false,
    caretaker: false,
    orgs: false,
    shop: false,
    safeguard: false,
  },
  connect: {
    chat: true,
    matching: false,
    payments: true,
    hidden: false,
    board: false,
    caretaker: false,
    orgs: false,
    shop: false,
    safeguard: false,
  },
  premium: {
    chat: true,
    matching: true,
    payments: true,
    hidden: true,
    board: false,
    caretaker: false,
    orgs: false,
    shop: false,
    safeguard: false,
  },
};

// Layout pro Mandant (theme.layout). Alles optional, ohne Angabe sieht die
// App aus wie der default-Mandant.
export const LAYOUT_NAVS = [
  'sidebar',
  'topbar',
  'line-map',
  'wide-sidebar',
] as const;
export type LayoutNav = (typeof LAYOUT_NAVS)[number];
export const LAYOUT_FONTS = [
  'jakarta',
  'bricolage',
  'archivo',
  'atkinson',
  'bigshoulders',
] as const;
export type LayoutFont = (typeof LAYOUT_FONTS)[number];
export const LAYOUT_RADII = ['xs', 'sm', 'md', 'lg'] as const;
export type LayoutRadius = (typeof LAYOUT_RADII)[number];
// Menuepunkte, die einen eigenen Namen bekommen koennen (layout.labels)
export const NAV_KEYS = [
  'dashboard',
  'notifications',
  'discover',
  'matches',
  'chat',
  'requests',
  'profile',
  'settings',
  'admin',
  'beef',
  'board',
  'care',
  'org',
  'shop',
] as const;
export type NavKey = (typeof NAV_KEYS)[number];

export interface TenantLayout {
  nav: LayoutNav;
  font: LayoutFont;
  radius?: LayoutRadius;
  textScale: number;
  // Assistenz: Vorlesen, fertige Antworten im Chat, Hilfe-Knopf immer sichtbar
  assist: boolean;
  // Name pro Menuepunkt: ein Text fuer alle Sprachen oder pro Sprache
  labels: Partial<
    Record<NavKey, string | Partial<Record<TenantLocale, string>>>
  >;
}

// Muss zu den Sprachen in frontend/lib/i18n/index.ts passen.
export const TENANT_LOCALES = [
  'de',
  'en',
  'fr',
  'es',
  'it',
  'ru',
  'ja',
  'de_easy',
  'leet',
] as const;
export type TenantLocale = (typeof TENANT_LOCALES)[number];

export interface TenantConfig {
  slug: string;
  brand: { name: string; logo?: string; favicon?: string };
  // tokens gelten in beiden Modi, dark/light ueberschreiben pro Modus
  theme: {
    default: 'dark' | 'light';
    tokens: Record<string, string>;
    dark: Record<string, string>;
    light: Record<string, string>;
    layout: TenantLayout;
  };
  locale: { default: TenantLocale; available: TenantLocale[] };
  tier: TenantTier;
  // Aufgeloest: Tier-Defaults + Overrides, immer vollstaendig.
  modules: Record<TenantModule, boolean>;
  // vatId / taxNumber: Pflichtangabe auf Shop-Rechnungen (§ 14 UStG)
  legal: {
    name: string;
    address: string;
    email: string;
    vatId?: string;
    taxNumber?: string;
  };
  // Schutz-Moderation, nur wirksam mit modules.safeguard (aufgeloest, immer vollstaendig)
  safeguard: SafeguardConfig;
  seed?: string;
  seedAgeDays?: number;
}

// Teile von safeguard einzeln schaltbar: public = oeffentliche Inhalte, reports =
// Meldungen, nudge = Schutzhinweis im Browser. evaluator: "jev" stuft Faelle mit dem
// lokalen Klassifizierer ein (braucht SAFEGUARD_LLM_HOST), "none" nur Flags + Mods.
export const SAFEGUARD_EVALUATORS = ['jev', 'none'] as const;
export type SafeguardEvaluator = (typeof SAFEGUARD_EVALUATORS)[number];
export interface SafeguardConfig {
  public: boolean;
  reports: boolean;
  nudge: boolean;
  evaluator: SafeguardEvaluator;
  // Tage nach der Mod-Entscheidung, bis der Ausschnitt eines Falls geloescht wird
  retentionDays: number;
  // Begruendungen an die DSA-Transparenzdatenbank melden (Art. 24 Abs. 5), braucht DSA_TRANSPARENCY_TOKEN
  transparencyDb: boolean;
  // Mitgliedstaaten, in denen die Massnahme gilt (ISO-Codes, EU/EWR)
  territorialScope: string[];
}
export const SAFEGUARD_DEFAULTS: SafeguardConfig = {
  public: true,
  reports: true,
  nudge: false,
  evaluator: 'jev',
  retentionDays: 90,
  transparencyDb: false,
  territorialScope: ['DE'],
};
export const EEA_COUNTRIES = [
  'AT',
  'BE',
  'BG',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GR',
  'HR',
  'HU',
  'IE',
  'IS',
  'IT',
  'LI',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'NO',
  'PL',
  'PT',
  'RO',
  'SE',
  'SI',
  'SK',
] as const;

// Was GET /tenant nach aussen gibt — ohne interne Felder (seed, seedAgeDays).
export type PublicTenantConfig = Omit<TenantConfig, 'seed' | 'seedAgeDays'>;

export const TENANT_CONFIG = 'TENANT_CONFIG';
