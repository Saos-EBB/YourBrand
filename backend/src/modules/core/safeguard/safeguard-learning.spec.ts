import {
  agreement,
  excerpt,
  selectExamples,
  toJsonl,
  type LabelRow,
} from './safeguard-learning';

const row = (
  context: string,
  ai: number | null,
  mod: number,
  cat: string | null = 'grooming',
  days = 0,
): LabelRow => ({
  context,
  ai_score: ai,
  mod_score: mod,
  mod_category: cat,
  created_at: new Date(Date.now() - days * 86_400_000),
});

describe('safeguard learning', () => {
  it('excerpt nimmt die gemeldete Zeile, sonst den Text', () => {
    expect(
      excerpt(
        'Quelle: Meldung (chat)\nVerlauf:\nB: hi\nA: sag das niemandem   <<gemeldet>>',
      ),
    ).toBe('A: sag das niemandem');
    expect(
      excerpt('Quelle: öffentlich\nFlag-Treffer: x\nText:\nBio: 1488'),
    ).toBe('Bio: 1488');
  });

  it('waehlt die groessten Abweichungen, je Kategorie hoechstens zwei, ohne Dubletten', () => {
    const rows = [
      row('Text:\na', 0, 0),
      row('Text:\nb', 0, 5),
      row('Text:\nc', 1, 4),
      row('Text:\nd', 2, 5, 'grooming', 1),
      row('Text:\ne', null, 2, 'hass', 2),
      row('Text:\nb', 0, 5),
    ];
    const ex = selectExamples(rows);
    expect(ex.map((e) => e.context)).toEqual(['b', 'c', 'e']);
    expect(ex[0].score).toBe(5);
  });

  it('Uebereinstimmung: exakt, hoechstens 1 daneben, mittlerer Fehler; ohne JEV nicht gezaehlt', () => {
    expect(
      agreement([
        { ai: 4, mod: 4 },
        { ai: 3, mod: 4 },
        { ai: 0, mod: 4 },
        { ai: null, mod: 1 },
      ]),
    ).toEqual({
      labels: 4,
      withAi: 3,
      exact: 0.333,
      withinOne: 0.667,
      meanAbsError: 1.667,
    });
    expect(agreement([]).exact).toBeNull();
  });

  it('JSONL: je Label ein Score- und (mit Kategorie) ein Kategorie-Beispiel im Betriebsformat', () => {
    const lines = toJsonl([
      row('Text:\nx', 1, 4, 'hass'),
      row('Text:\ny', 1, 0, null),
    ])
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    expect(lines.map((l) => l.completion)).toEqual(['E', 'C', 'A']);
    expect(lines[0].prompt).toMatch(
      /^Schema:\n[\s\S]*Context:\nText:\nx\n\nField: schwere$/,
    );
    expect(lines[1].prompt.endsWith('Field: kategorie')).toBe(true);
  });
});
