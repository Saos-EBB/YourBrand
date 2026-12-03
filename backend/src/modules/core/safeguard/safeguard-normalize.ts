// Text vor dem Flag-Abgleich angleichen. Abgeglichen wird gegen ZWEI Fassungen:
//   lowerText:     nur klein, Unicode-vereinheitlicht, unsichtbare Zeichen raus
//                  (Zahlen-Codes wie "1488" bleiben erhalten)
//   normalizeText: zusaetzlich Leetspeak, Homoglyphen, gesperrte Schreibweise
//                  und gedehnte Buchstaben ("5 n @ p", "snaaaap" -> "snap")

// Null-Breite-Zeichen und Soft-Hyphen, mit denen Woerter unsichtbar zerteilt werden
// eslint-disable-next-line no-irregular-whitespace -- die Zeichen sind hier der Zweck
const INVISIBLE = /[­​-‏⁠-⁤﻿]/g;

// Kyrillische und griechische Buchstaben, die wie lateinische aussehen
const HOMOGLYPHS: Record<string, string> = {
  а: 'a',
  е: 'e',
  о: 'o',
  р: 'p',
  с: 'c',
  у: 'y',
  х: 'x',
  і: 'i',
  ј: 'j',
  ѕ: 's',
  ԁ: 'd',
  һ: 'h',
  к: 'k',
  м: 'm',
  т: 't',
  в: 'b',
  н: 'h',
  α: 'a',
  ο: 'o',
  ρ: 'p',
  ν: 'v',
  τ: 't',
  ι: 'i',
  κ: 'k',
  ε: 'e',
};
const HOMOGLYPH_RE = new RegExp(`[${Object.keys(HOMOGLYPHS).join('')}]`, 'g');

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  $: 's',
  '!': 'i',
  '€': 'e',
  '|': 'l',
};
const LEET_RE = /[0134578@$!€|]/g;

export function lowerText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(INVISIBLE, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeText(text: string): string {
  let s = lowerText(text)
    .replace(HOMOGLYPH_RE, (c) => HOMOGLYPHS[c] ?? c)
    .replace(LEET_RE, (c) => LEET[c] ?? c);
  // Einzelzeichen mit Trennern dazwischen zusammenziehen: "s n a p", "s.n.a.p", "s-n-a-p"
  s = s.replace(/(?<!\S)\S(?:[.\-_* ]+\S){2,}(?!\S)/g, (m) =>
    m.replace(/[.\-_* ]+/g, ''),
  );
  // Gedehnte Buchstaben: drei und mehr gleiche werden einer
  s = s.replace(/(\p{L})\1{2,}/gu, '$1');
  return s;
}
