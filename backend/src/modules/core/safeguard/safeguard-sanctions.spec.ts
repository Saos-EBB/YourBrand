import { sanctionReason, suggestSanction } from './safeguard-sanctions';

describe('Stufen-Vorschlag', () => {
  const clean = { warnings: 0, suspensions: 0, bans: 0 };

  it('Erstverstoss: Score bestimmt die Startstufe', () => {
    expect(suggestSanction(0, 'hass', clean, true)).toEqual({
      action: 'none',
      removeContent: false,
    });
    expect(suggestSanction(1, 'hass', clean, true)).toEqual({
      action: 'none',
      removeContent: false,
    });
    expect(suggestSanction(2, 'hass', clean, true)).toEqual({
      action: 'warning',
      removeContent: true,
    });
    expect(suggestSanction(3, 'hass', clean, true)).toEqual({
      action: 'warning',
      removeContent: true,
    });
    expect(suggestSanction(4, 'drohung', clean, true)).toEqual({
      action: 'suspend',
      duration: '7d',
      removeContent: true,
    });
    expect(suggestSanction(5, 'grooming', clean, false)).toEqual({
      action: 'ban',
      removeContent: false,
    });
  });

  it('jeder fruehere Verstoss eine Stufe hoeher, Bann zaehlt doppelt, Ende ist der Bann', () => {
    expect(
      suggestSanction(3, 'hass', { ...clean, warnings: 1 }, true),
    ).toMatchObject({ action: 'suspend', duration: '24h' });
    expect(
      suggestSanction(
        3,
        'hass',
        { ...clean, warnings: 1, suspensions: 1 },
        true,
      ),
    ).toMatchObject({ action: 'suspend', duration: '7d' });
    expect(
      suggestSanction(3, 'hass', { ...clean, bans: 1 }, true),
    ).toMatchObject({ action: 'suspend', duration: '7d' });
    expect(
      suggestSanction(4, 'hass', { ...clean, warnings: 5 }, true),
    ).toMatchObject({ action: 'ban' });
  });

  it('Selbstgefaehrdung und "kein Verstoss": nie eine Massnahme', () => {
    expect(
      suggestSanction(5, 'selbstgefaehrdung', { ...clean, warnings: 3 }, true),
    ).toEqual({ action: 'none', removeContent: false });
    expect(suggestSanction(4, 'kein', clean, true)).toEqual({
      action: 'none',
      removeContent: false,
    });
  });

  it('Grund fuer die betroffene Person ohne Score und Notiz', () => {
    expect(sanctionReason('extremismus')).toBe(
      'Verstoß gegen die Community-Regeln: extremistische Codes, Parolen oder Verherrlichung von Gewalt',
    );
    expect(sanctionReason(undefined)).toBe(
      'Verstoß gegen die Community-Regeln: sonstiger Regelverstoß',
    );
  });
});
