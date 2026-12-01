// Abgestufte Massnahmen statt sofortigem Bann. Der Mod entscheidet, das Modul schlaegt
// eine Stufe vor: Startstufe nach Schwere, je frueherem Verstoss (12 Monate) eine Stufe hoeher.
//
//   Stufe 0  Verwarnung          (Strike "warning", Benachrichtigung mit Grund)
//   Stufe 1  Sperre 24 Stunden
//   Stufe 2  Sperre 7 Tage
//   Stufe 3  Sperre 30 Tage
//   Stufe 4  dauerhafter Bann
//
// Unabhaengig davon: Inhalt entfernen (Nachricht, Profiltext, Aushang).
// Selbstgefaehrdung wird nie bestraft: dort geht es um Hilfe.

export const SANCTION_ACTIONS = ['none', 'warning', 'suspend', 'ban'] as const;
export type SanctionAction = (typeof SANCTION_ACTIONS)[number];

export const SUSPEND_DURATIONS = ['24h', '7d', '30d'] as const;
export type SuspendDuration = (typeof SUSPEND_DURATIONS)[number];

export interface Sanction {
    action: SanctionAction;
    duration?: SuspendDuration;
    removeContent: boolean;
}

export interface SanctionHistory {
    // Strikes der letzten 12 Monate
    warnings: number;
    suspensions: number;
    // jemals dauerhaft gesperrt (und wieder entsperrt)
    bans: number;
}

const LADDER: Omit<Sanction, 'removeContent'>[] = [
    { action: 'warning' },
    { action: 'suspend', duration: '24h' },
    { action: 'suspend', duration: '7d' },
    { action: 'suspend', duration: '30d' },
    { action: 'ban' },
];

// Startstufe je Score; null = keine Massnahme
const START_STEP: Record<number, number | null> = { 0: null, 1: null, 2: 0, 3: 0, 4: 2, 5: 4 };

export function suggestSanction(score: number, category: string | null | undefined, history: SanctionHistory, removable: boolean): Sanction {
    if (category === 'selbstgefaehrdung' || category === 'kein') return { action: 'none', removeContent: false };
    const start = START_STEP[score] ?? null;
    if (start === null) return { action: 'none', removeContent: false };
    const prior = history.warnings + history.suspensions + history.bans * 2;
    const step = Math.min(LADDER.length - 1, start + prior);
    return { ...LADDER[step], removeContent: removable && score >= 2 };
}

// Was die betroffene Person als Grund liest (ohne Mod-Notiz, ohne Score)
export const CATEGORY_REASON: Record<string, string> = {
    grooming: 'unangemessene Annäherung an Jüngere oder Schutzbedürftige',
    plattformwechsel: 'Drängen auf andere Apps',
    hass: 'Hass oder Abwertung von Gruppen',
    extremismus: 'extremistische Codes, Parolen oder Verherrlichung von Gewalt',
    belaestigung: 'Belästigung oder Mobbing einer Person',
    drohung: 'Drohung oder Einschüchterung',
    sexuell: 'sexuelle Belästigung',
    sonstiges: 'sonstiger Regelverstoß',
};

export function sanctionReason(category: string | null | undefined): string {
    return `Verstoß gegen die Community-Regeln: ${CATEGORY_REASON[category ?? ''] ?? CATEGORY_REASON.sonstiges}`;
}
