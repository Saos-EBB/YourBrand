import { ModuleUnavailableError } from '../../shared/broker/module-broker';
import { SafeguardIntakeService } from './safeguard-intake.service';
import type { SafeguardConfig } from '../../../common/tenant/tenant.types';

const SUBJECT = '11111111-1111-1111-1111-111111111111';
const REPORTER = '22222222-2222-2222-2222-222222222222';

const flagsStub = {
  match: (text: string) =>
    /niemandem/.test(text)
      ? [
          {
            flagId: 'grooming.geheimhaltung',
            category: 'grooming',
            weight: 4,
            match: 'niemandem',
          },
        ]
      : [],
};

function make(config: Partial<SafeguardConfig> = {}) {
  const query = jest.fn();
  const queue = { add: jest.fn() };
  const broker = { messageContext: jest.fn() };
  const emitter = { emit: jest.fn() };
  const service = new SafeguardIntakeService(
    { query } as any,
    queue as any,
    flagsStub as any,
    broker as any,
    emitter as any,
  );
  jest
    .spyOn(service as any, 'config')
    .mockReturnValue({
      public: true,
      reports: true,
      nudge: false,
      evaluator: 'jev',
      retentionDays: 90,
      ...config,
    });
  return { service, query, queue, broker, emitter };
}

const report = (over = {}) => ({
  reportId: 'r1',
  reporterId: REPORTER,
  reportedUserId: SUBJECT,
  messageId: 'm2',
  reason: 'sexual',
  description: 'will bilder',
  ...over,
});

describe('SafeguardIntakeService – Meldungen', () => {
  const OLD = process.env.SAFEGUARD_LLM_HOST;
  beforeEach(() => {
    process.env.SAFEGUARD_LLM_HOST = 'http://jev';
  });
  afterAll(() => {
    process.env.SAFEGUARD_LLM_HOST = OLD;
  });

  it('baut den Ausschnitt aus dem Chat: A = gemeldete Person, gemeldete Nachricht markiert, Treffer nur aus A', async () => {
    const { service, query, broker } = make();
    broker.messageContext.mockResolvedValue({
      conversationId: 'c',
      participants: [SUBJECT, REPORTER],
      messages: [
        {
          id: 'm1',
          senderId: REPORTER,
          text: 'sag es niemandem',
          type: 'text',
          sentAt: new Date('2026-12-01T10:00:00Z'),
        },
        {
          id: 'm2',
          senderId: SUBJECT,
          text: 'sag das niemandem',
          type: 'text',
          sentAt: new Date('2026-12-01T10:01:00Z'),
        },
        {
          id: 'm3',
          senderId: SUBJECT,
          text: null,
          type: 'image',
          sentAt: new Date('2026-12-01T10:02:00Z'),
        },
      ],
    });
    query.mockResolvedValueOnce([
      { id: SUBJECT, vulnerable_flag: false, minor: false },
      { id: REPORTER, vulnerable_flag: true, minor: true },
    ]);
    const c = await service.caseFromReport(report());
    expect(broker.messageContext).toHaveBeenCalledWith('m2', 15);
    expect(c.surface).toBe('chat');
    expect(c.snippet.map((l) => [l.who, l.text, !!l.marked])).toEqual([
      ['B', 'sag es niemandem', false],
      ['A', 'sag das niemandem', true],
      ['A', '[image]', false],
    ]);
    expect(c.hits).toHaveLength(1);
    expect(c.facts).toEqual({
      otherMinor: true,
      otherVulnerable: true,
      reportReason: 'sexual: will bilder',
    });
  });

  it('ohne Nachricht oder ohne Chat-Modul: oeffentliche Texte der Person', async () => {
    const { service, query, broker } = make();
    broker.messageContext.mockRejectedValue(
      new ModuleUnavailableError('messageContext'),
    );
    query
      .mockResolvedValueOnce([{ nickname: 'xy_88', bio: 'sag das niemandem' }])
      .mockResolvedValueOnce([]);
    const c = await service.caseFromReport(report());
    expect(c.surface).toBe('profile');
    expect(c.snippet).toEqual([
      { who: 'A', text: 'Nickname: xy_88' },
      { who: 'A', text: 'Bio: sag das niemandem' },
    ]);
    expect(c.hits).toHaveLength(1);
  });

  it('legt den Fall an und reiht ihn bei JEV ein', async () => {
    const { service, query, queue, emitter } = make();
    query.mockResolvedValueOnce([{ id: 'case1' }]);
    await service.createCase({
      source: 'report',
      surface: 'chat',
      refId: 'r1',
      reportId: 'r1',
      subjectUserId: SUBJECT,
      snippet: [{ who: 'A', text: 'x' }],
      hits: [{ flagId: 'a.b', category: 'hass', weight: 4, match: 'x' }],
      facts: {},
    });
    const params = query.mock.calls[0][1];
    expect(params[8]).toBe(4); // max_weight
    expect(params[9]).toBe('pending');
    expect(queue.add).toHaveBeenCalledWith('evaluate', { caseId: 'case1' });
    expect(emitter.emit).toHaveBeenCalledWith('ticket.new', {});
  });

  it('evaluator none oder ohne SAFEGUARD_LLM_HOST: Fall ohne Einreihen', async () => {
    for (const [config, host] of [
      [{ evaluator: 'none' as const }, 'http://jev'],
      [{}, ''],
    ] as const) {
      process.env.SAFEGUARD_LLM_HOST = host;
      const { service, query, queue } = make(config);
      query.mockResolvedValueOnce([{ id: 'c' }]);
      await service.createCase({
        source: 'report',
        surface: 'chat',
        refId: 'r',
        reportId: 'r',
        subjectUserId: SUBJECT,
        snippet: [],
        hits: [],
        facts: {},
      });
      expect(query.mock.calls[0][1][9]).toBe('skipped');
      expect(queue.add).not.toHaveBeenCalled();
    }
  });

  it('Teil "reports" aus: Meldungen werden ignoriert, Fehler kippen nichts', async () => {
    const off = make({ reports: false });
    await off.service.onReport(report());
    expect(off.query).not.toHaveBeenCalled();

    const on = make();
    on.broker.messageContext.mockRejectedValue(new Error('db weg'));
    await expect(on.service.onReport(report())).resolves.toBeUndefined();
  });
});

describe('SafeguardIntakeService – oeffentliche Inhalte', () => {
  const event = (fields: { surface: string; text: string }[]) => ({
    userId: SUBJECT,
    refId: 'p1',
    fields,
  });

  it('Fall nur bei Treffer, je Profilfeld einer, Aushang-Teile zusammen', async () => {
    const { service, query } = make();
    query.mockResolvedValue([
      { id: SUBJECT, vulnerable_flag: false, minor: true },
    ]);
    const cases = await service.casesFromPublic(
      event([
        { surface: 'profile.nickname', text: 'harmlos' },
        { surface: 'profile.bio', text: 'sag das niemandem' },
        { surface: 'board.title', text: 'Suche Nachhilfe' },
        { surface: 'board.body', text: 'aber sag es niemandem' },
      ]),
    );
    expect(cases.map((c) => [c.surface, c.snippet.map((l) => l.text)])).toEqual(
      [
        ['profile.bio', ['Bio: sag das niemandem']],
        [
          'board.post',
          [
            'Aushang-Titel: Suche Nachhilfe',
            'Aushang-Text: aber sag es niemandem',
          ],
        ],
      ],
    );
    expect(cases[0]).toMatchObject({
      source: 'public',
      refId: 'p1',
      reportId: null,
      facts: { subjectMinor: true },
    });
  });

  it('ohne Treffer keine Abfrage, kein Fall; Teil "public" aus: nichts', async () => {
    const { service, query } = make();
    expect(
      await service.casesFromPublic(
        event([{ surface: 'profile.bio', text: 'Ich mag Katzen' }]),
      ),
    ).toEqual([]);
    expect(query).not.toHaveBeenCalled();

    const off = make({ public: false });
    await off.service.onPublicContent(
      event([{ surface: 'profile.bio', text: 'sag das niemandem' }]),
    );
    expect(off.query).not.toHaveBeenCalled();
  });
});
