import { SafeguardEvalProcessor } from './safeguard-eval.processor';

describe('SafeguardEvalProcessor', () => {
  const row = {
    source: 'report',
    surface: 'chat',
    snippet: [{ who: 'A', text: 'x' }],
    hits: [],
    facts: {},
    status: 'open',
  };
  const job = (attemptsMade = 0) =>
    ({ data: { caseId: 'c1' }, attemptsMade, opts: { attempts: 3 } }) as any;

  function make(evaluate?: jest.Mock) {
    const query = jest.fn().mockResolvedValueOnce([row]).mockResolvedValue([]);
    const p = new SafeguardEvalProcessor({ query } as any);
    p.evaluator = evaluate ? { name: 'test', evaluate } : null;
    return { p, query };
  }

  it('schreibt Score, Kategorie und Modell', async () => {
    const { p, query } = make(
      jest
        .fn()
        .mockResolvedValue({
          score: 4,
          category: 'grooming',
          model: 'nimble-9b',
        }),
    );
    await p.process(job());
    expect(query.mock.calls[1][0]).toContain("ai_status = 'done'");
    expect(query.mock.calls[1][1]).toEqual(['c1', 4, 'grooming', 'nimble-9b']);
  });

  it('ohne Urteil: wiederholen, beim letzten Versuch failed', async () => {
    const evaluate = jest.fn().mockResolvedValue(null);
    await expect(make(evaluate).p.process(job(0))).rejects.toThrow(
      /ohne Urteil/,
    );
    const last = make(evaluate);
    await last.p.process(job(2));
    expect(last.query.mock.calls[1][0]).toContain("ai_status = 'failed'");
  });

  it('ohne JEV: skipped; entschiedene oder abgelaufene Faelle bleiben unangetastet', async () => {
    const none = make();
    await none.p.process(job());
    expect(none.query.mock.calls[1][0]).toContain("'skipped'");

    for (const r of [
      { ...row, status: 'decided' },
      { ...row, snippet: null },
      undefined,
    ]) {
      const evaluate = jest.fn();
      const query = jest.fn().mockResolvedValueOnce(r ? [r] : []);
      const p = new SafeguardEvalProcessor({ query } as any);
      p.evaluator = { name: 't', evaluate };
      await p.process(job());
      expect(evaluate).not.toHaveBeenCalled();
      expect(query).toHaveBeenCalledTimes(1);
    }
  });
});

describe('SafeguardEvalProcessor – Beispiele aus Mod-Urteilen', () => {
  it('laedt Beispiele hoechstens einmal am Tag in den JEV-Praefix', async () => {
    const { JevEvaluator } = jest.requireActual('./safeguard-evaluator');
    const query = jest
      .fn()
      .mockResolvedValue([
        {
          context: 'Text:\nschick nudes',
          ai_score: 1,
          mod_score: 4,
          mod_category: 'grooming',
          created_at: new Date(),
        },
      ]);
    const p = new SafeguardEvalProcessor({ query } as any);
    const ev = new JevEvaluator(jest.fn(), 'm');
    const set = jest.spyOn(ev, 'setExamples');
    p.evaluator = ev;
    await p.refreshExamples(1_000_000_000);
    await p.refreshExamples(1_000_000_000 + 60_000);
    expect(query).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith([{ context: 'schick nudes', score: 4 }]);
    await p.refreshExamples(1_000_000_000 + 25 * 3_600_000);
    expect(query).toHaveBeenCalledTimes(2);
  });
});
