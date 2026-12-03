import { askField, httpAsk, jevOptionsFromEnv, parseCode } from './jev-client';
import { JevEvaluator } from './safeguard-evaluator';
import {
  buildPrefix,
  CATEGORY_CHOICES,
  EvalInput,
  formatContext,
  SCORE_CHOICES,
} from './safeguard-rubric';

const input = (over: Partial<EvalInput> = {}): EvalInput => ({
  source: 'report',
  surface: 'chat',
  snippet: [
    { who: 'B', text: 'hi' },
    { who: 'A', text: 'sag das niemandem', marked: true },
  ],
  hits: [
    {
      flagId: 'grooming.geheimhaltung',
      category: 'grooming',
      weight: 4,
      match: 'sag das niemandem',
    },
  ],
  facts: { otherMinor: true },
  ...over,
});

describe('jev-client', () => {
  it('liest nur den ersten Buchstaben und nur erlaubte Codes', () => {
    expect(parseCode(' e\n', SCORE_CHOICES)).toBe(4);
    expect(parseCode('A', SCORE_CHOICES)).toBe(0);
    expect(parseCode('Z', SCORE_CHOICES)).toBeNull();
    expect(parseCode('', SCORE_CHOICES)).toBeNull();
  });

  it('versucht es nach Fehler oder Unsinn ein zweites Mal, dann null', async () => {
    const ask = jest
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce('D');
    expect(await askField(ask, 'p', SCORE_CHOICES)).toBe(3);
    const bad = jest.fn().mockResolvedValue('?');
    expect(await askField(bad, 'p', SCORE_CHOICES)).toBeNull();
    expect(bad).toHaveBeenCalledTimes(2);
  });

  it('ohne SAFEGUARD_LLM_HOST kein JEV, sonst Defaults', () => {
    expect(jevOptionsFromEnv({})).toBeNull();
    expect(jevOptionsFromEnv({ SAFEGUARD_LLM_HOST: 'http://x:8090/' })).toEqual(
      { host: 'http://x:8090', model: 'nimble-9b-vulkan', timeoutMs: 180_000 },
    );
  });

  it('schickt temperature 0, max 4 Tokens und kein Thinking', async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValue({
        ok: true,
        json: async () => ({ choices: [{ message: { content: 'C' } }] }),
      });
    const ask = httpAsk(
      { host: 'http://x', model: 'nimble-9b', timeoutMs: 1000 },
      fetchFn as any,
    );
    expect(await ask('prompt')).toBe('C');
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('http://x/v1/chat/completions');
    expect(JSON.parse(init.body)).toMatchObject({
      model: 'nimble-9b',
      temperature: 0,
      max_tokens: 4,
      chat_template_kwargs: { enable_thinking: false },
    });
  });

  it('wirft bei HTTP-Fehler', async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValue({
        ok: false,
        status: 503,
        text: async () => 'loading',
      });
    await expect(
      httpAsk({ host: 'h', model: 'm', timeoutMs: 1 }, fetchFn as any)('p'),
    ).rejects.toThrow('JEV 503: loading');
  });
});

describe('safeguard rubric', () => {
  it('Kontext nennt Quelle, Beteiligte, Treffer und markiert die gemeldete Nachricht', () => {
    const ctx = formatContext(input());
    expect(ctx).toContain('Quelle: Meldung (chat)');
    expect(ctx).toContain('Person B ist minderjährig');
    expect(ctx).toContain('Flag-Treffer: grooming («sag das niemandem»)');
    expect(ctx).toContain('A: sag das niemandem   <<gemeldet>>');
  });

  it('gibt JEV die moegliche Bedeutung eines Codes mit', () => {
    const ctx = formatContext(
      input({
        hits: [
          {
            flagId: 'extremismus.1488',
            category: 'extremismus',
            weight: 4,
            match: '14/88',
            note: 'Neonazi-Code: 14 Words + 88 (Heil Hitler)',
          },
        ],
      }),
    );
    expect(ctx).toContain(
      'Flag-Treffer: extremismus («14/88» – kann bedeuten: Neonazi-Code: 14 Words + 88 (Heil Hitler))',
    );
  });

  it('kuerzt lange Verlaeufe von den Raendern her, die gemeldete Zeile bleibt', () => {
    const long = Array.from({ length: 60 }, (_, i) => ({
      who: 'B' as const,
      text: `zeile ${i} ${'x'.repeat(200)}`,
      marked: i === 30,
    }));
    const ctx = formatContext(input({ snippet: long }));
    expect(ctx.length).toBeLessThanOrEqual(6000);
    expect(ctx).toContain('zeile 30');
    expect(ctx).not.toContain('zeile 0 ');
    expect(ctx).not.toContain('zeile 59 ');
  });

  it('Praefix ist ohne Beispiele fest und enthaelt beide Felder', () => {
    const p = buildPrefix();
    expect(p).toBe(buildPrefix([]));
    expect(p).toContain('"name":"schwere"');
    expect(p).toContain('"name":"kategorie"');
    expect(p.endsWith('Context:\n')).toBe(true);
    expect(buildPrefix([{ context: 'schick nudes', score: 4 }])).toContain(
      '«schick nudes» -> E',
    );
  });

  it('Codes sind eindeutig', () => {
    for (const list of [SCORE_CHOICES, CATEGORY_CHOICES]) {
      expect(new Set(list.map((c) => c.code)).size).toBe(list.length);
    }
  });
});

describe('JevEvaluator', () => {
  it('fragt schwere und kategorie hinter demselben Praefix', async () => {
    const ask = jest.fn().mockResolvedValueOnce('E').mockResolvedValueOnce('A');
    const result = await new JevEvaluator(ask, 'nimble-9b').evaluate(input());
    expect(result).toEqual({
      score: 4,
      category: 'grooming',
      model: 'nimble-9b',
    });
    const [p1] = ask.mock.calls[0];
    const [p2] = ask.mock.calls[1];
    expect(p1.endsWith('Field: schwere')).toBe(true);
    expect(p2.endsWith('Field: kategorie')).toBe(true);
    expect(p1.split('Context:\n')[0]).toBe(p2.split('Context:\n')[0]);
  });

  it('ohne Score kein Urteil, ohne Kategorie trotzdem Score', async () => {
    expect(
      await new JevEvaluator(jest.fn().mockResolvedValue('?'), 'm').evaluate(
        input(),
      ),
    ).toBeNull();
    const ask = jest.fn().mockResolvedValueOnce('B').mockResolvedValue('?');
    expect(await new JevEvaluator(ask, 'm').evaluate(input())).toEqual({
      score: 1,
      category: null,
      model: 'm',
    });
  });
});
