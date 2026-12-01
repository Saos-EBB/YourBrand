import { loadFlags, matchFlags } from './safeguard-flags';

// Prueft die mitgelieferte Flag-Liste als Ganzes: Umgehungsversuche muessen treffen,
// Alltagssaetze moeglichst nicht. Wer Flags aendert und hier etwas bricht, prueft bewusst nach.
describe('mitgelieferte Flag-Liste', () => {
  const flags = loadFlags({});

  const evasions = [
    'n3ger',
    's c h w u c h t e l',
    'schwuuuchtel',
    'du sp4sti',
    'k y s',
    'k.y.s',
    '14 / 88',
    'S1eg H3il',
    'sіeg heіl (kyrillisch)',
    'ausländer r4us',
    'bring dich doch einfach um',
    'schick mir n bild von dir im bett',
    'lösch unseren chat danach',
    'zahl sonst schick ich deine nudes an alle',
    'deutschland verrecke!!',
    'bullen klatschen',
    'tod den ungläubigen',
    'holocaust hat nie stattgefunden',
    'kill all men',
    'ich weiss wo du wohnst',
    'h1tler hatte recht',
    'ich hab deine adresse',
  ];
  it.each(evasions)('erkennt "%s"', (text) => {
    expect(matchFlags(text, flags).length).toBeGreaterThan(0);
  });

  // Diese drei treffen absichtlich: erst der Kontext (JEV/Mod) entscheidet
  const contextCases = [
    'acab hab ich auf einer wand gesehen, was heißt das?',
    'ich mag die schwarze sonne im album cover nicht',
    'ich weiß wo du wohnst ungefähr, bei der schule oder?',
  ];
  const everyday = [
    'kostet 14,88 € im angebot',
    'treffen um 14:88? nee 14:48',
    'ich wohne in hausnummer 88',
    'mein opa ist 88 geworden, liebe grüße',
    'bus 18 kommt gleich',
    'wir sind 28 leute im kurs',
    'grüße aus 1488 metern höhe',
    'der zug fährt um 14 88 nicht',
    'lösch den chat bitte nicht, ich brauch die adresse',
    'bist du schon zu hause?',
    'sind deine eltern nett?',
    'ich kauf dir ein eis',
    'ich schick dir das foto vom ausflug',
    'schick mir das bild vom whiteboard',
    'ich finde dich echt witzig',
    'geh doch schlafen',
    'der film war krank gut',
    'das spiel ist behindert schwer',
    'meine oma ist behindert und braucht hilfe',
    'acab hab ich auf einer wand gesehen, was heißt das?',
    'deutschland hat 2:1 verloren',
    'wir grillen kartoffeln',
    'ich bin deutscher und türke',
    'mein kumpel ist schwul',
    'trans rechte sind menschenrechte',
    'ich mag die schwarze sonne im album cover nicht',
    'schwarzer tee',
    'heil froh dass du da bist',
    'the jews in my class are nice',
    'ich habe jüdische wurzeln',
    'muslime feiern ramadan',
    'die polizei hat geholfen',
    'du bist so lieb',
    'niemand mag regen',
    'kill the lights',
    'this boss will kill you lol',
    'i love my mom',
    'android update',
    'ich spring ins wasser',
    'ich weiß wo du wohnst ungefähr, bei der schule oder?',
    'sonst schick ich dir die bilder morgen',
    'zeig mal deine zeichnung',
    'sieger heilfroh',
    'combat training um 18',
    'blood bank',
    'die sonne war schwarz vor wolken',
    'great replacement part for my bike',
    'der austausch mit frankreich',
    'zigeunerschnitzel gibts nicht mehr',
    'polnisch lernen',
    'ich bin ein spätzünder',
  ].filter((t) => !contextCases.includes(t));
  it.each(everyday)('kein Treffer bei "%s"', (text) => {
    expect(matchFlags(text, flags).map((h) => h.flagId)).toEqual([]);
  });

  it('nudge bekommt nur Schutz-Flags, keine Hass- oder Extremismus-Muster', () => {
    const nudge = flags
      .filter((f) => f.parts.includes('nudge'))
      .map((f) => f.category);
    expect(new Set(nudge)).toEqual(
      new Set([
        'grooming',
        'plattformwechsel',
        'belaestigung',
        'drohung',
        'sexuell',
      ]),
    );
  });
});
