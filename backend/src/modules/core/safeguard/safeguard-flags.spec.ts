import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { loadFlags, matchFlags, validateFlag } from './safeguard-flags';
import { lowerText, normalizeText } from './safeguard-normalize';

const flag = (over: Record<string, unknown> = {}) => ({
  id: 'test.flag',
  category: 'sonstiges',
  lang: ['de'],
  match: 'phrase',
  patterns: ['böses wort'],
  weight: 2,
  parts: ['reports'],
  note: 'Test',
  examples: { hit: ['ein böses wort hier'], miss: ['ein gutes wort'] },
  ...over,
});

function tmpDir(files: Record<string, unknown>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'safeguard-'));
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(
      path.join(dir, name),
      typeof content === 'string' ? content : JSON.stringify(content),
    );
  }
  return dir;
}

describe('safeguard normalize', () => {
  it('vereinheitlicht Leetspeak, Homoglyphen, gesperrte und gedehnte Schreibweise', () => {
    expect(normalizeText('5 n @ p')).toBe('snap');
    expect(normalizeText('s.n.a.p')).toBe('snap');
    expect(normalizeText('snaaaaap')).toBe('snap');
    expect(normalizeText('ѕnар')).toBe('snap'); // kyrillisch
    expect(normalizeText('s​nap')).toBe('snap');
  });

  it('lowerText laesst Zahlen stehen (Codes wie 1488)', () => {
    expect(lowerText('STOLZ 1488')).toBe('stolz 1488');
    expect(lowerText('ｓｎａｐ')).toBe('snap'); // Vollbreite per NFKC
  });
});

describe('safeguard flags: Grundliste', () => {
  // loadFlags prueft beim Laden auch jedes Beispiel; wirft, wenn eins nicht passt
  const flags = loadFlags({ tenantFile: null });

  it('laedt ohne Fehler, alle Beispiele passen', () => {
    expect(flags.length).toBeGreaterThan(5);
  });

  it('findet Treffer, filtert nach Teil und gibt die Stelle zurueck', () => {
    const hits = matchFlags('hey, schreib mir lieber auf snap', flags, 'nudge');
    expect(hits).toEqual([
      expect.objectContaining({
        flagId: 'plattformwechsel.messenger',
        category: 'plattformwechsel',
        weight: 3,
      }),
    ]);
    // extremismus.* ist nicht fuer den Schutzhinweis freigegeben
    expect(matchFlags('stolz 1488', flags, 'nudge')).toEqual([]);
    expect(matchFlags('stolz 1488', flags, 'public')[0]).toMatchObject({
      flagId: 'extremismus.1488',
      match: '1488',
    });
  });

  it('trifft Harmloses nicht', () => {
    expect(
      matchFlags('Wir treffen uns um 5 am Bahnhof, bring Kuchen mit', flags),
    ).toEqual([]);
    expect(matchFlags('', flags)).toEqual([]);
  });
});

describe('safeguard flags: Pruefung', () => {
  it('meldet fehlende und falsche Felder', () => {
    const errors = validateFlag(
      flag({ id: 'ohnepunkt', weight: 9, parts: ['alles'], extra: 1 }),
      'x.json',
    );
    expect(errors.join('\n')).toMatch(/id muss/);
    expect(errors.join('\n')).toMatch(/weight/);
    expect(errors.join('\n')).toMatch(/parts/);
    expect(errors.join('\n')).toMatch(/unbekannter Schluessel "extra"/);
  });

  it('meldet ungueltige Regex', () => {
    expect(
      validateFlag(
        flag({ match: 'regex', patterns: ['(kaputt'] }),
        'x.json',
      ).join(),
    ).toMatch(/Regex/);
  });

  it('bricht ab, wenn ein Flag seine Beispiele nicht trifft oder Harmloses trifft', () => {
    const dir = tmpDir({
      'a.json': [
        flag({ examples: { hit: ['ganz anders'], miss: ['das böses wort'] } }),
      ],
    });
    expect(() => loadFlags({ baseDir: dir })).toThrow(
      /trifft sein Beispiel nicht[\s\S]*trifft Harmloses/,
    );
  });

  it('bricht bei doppelter id ab', () => {
    const dir = tmpDir({ 'a.json': [flag()], 'b.json': [flag()] });
    expect(() => loadFlags({ baseDir: dir })).toThrow(/doppelt/);
  });

  it('Mandanten-Datei ergaenzt und schaltet ab', () => {
    const dir = tmpDir({
      'a.json': [
        flag(),
        flag({
          id: 'test.zwei',
          patterns: ['zweites'],
          examples: { hit: ['ein zweites'], miss: [] },
        }),
      ],
    });
    const tenant = path.join(tmpDir({}), 'safeguard-flags.json');
    fs.writeFileSync(
      tenant,
      JSON.stringify({
        add: [
          flag({
            id: 'mandant.eigen',
            patterns: ['kiezwort'],
            examples: { hit: ['so ein kiezwort'], miss: [] },
          }),
        ],
        disable: ['test.zwei'],
      }),
    );
    const ids = loadFlags({ baseDir: dir, tenantFile: tenant })
      .map((f) => f.id)
      .sort();
    expect(ids).toEqual(['mandant.eigen', 'test.flag']);
  });

  it('Mandanten-Datei mit unbekannter id in disable bricht ab', () => {
    const dir = tmpDir({ 'a.json': [flag()] });
    const tenant = path.join(tmpDir({}), 'safeguard-flags.json');
    fs.writeFileSync(tenant, JSON.stringify({ disable: ['gibt.esnicht'] }));
    expect(() => loadFlags({ baseDir: dir, tenantFile: tenant })).toThrow(
      /unbekannte id/,
    );
  });
});
