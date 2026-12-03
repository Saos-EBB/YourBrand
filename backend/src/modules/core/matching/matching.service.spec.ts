import { MatchingService } from './matching.service';

// Deck: dieselben Ausschluesse und dieselbe Maske wie die Suche
describe('MatchingService – Deck und Privatsphaere', () => {
  let query: jest.Mock;
  let service: MatchingService;

  const row = (over: Record<string, unknown> = {}) => ({
    user_id: 'x',
    nickname: 'X',
    photo_url: null,
    city: 'Bonn',
    age: 30,
    gender: 'f',
    looking_for: 'm',
    bio: 'Hallo',
    distance_km: 4,
    match_score: 3,
    show_bio: true,
    show_city: true,
    show_age: true,
    show_gender: true,
    show_interests: true,
    ...over,
  });

  beforeEach(() => {
    query = jest.fn();
    const redis = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue('OK'),
    };
    service = new MatchingService({ query } as any, redis as any);
  });

  it.each([
    ['mit Standort', [{ location: 'POINT(7 50)', search_radius_km: 50 }]],
    ['ohne Standort', []],
  ])(
    'schliesst Schutz, Vulnerable und Blockierungen aus (%s)',
    async (_n, viewer) => {
      query.mockResolvedValueOnce(viewer).mockResolvedValueOnce([]);
      await service.buildDeck('v');
      const sql: string = query.mock.calls[1][0];
      expect(sql).toContain('u.enhanced_protection = false');
      expect(sql).toContain('u.vulnerable_flag = false');
      expect(sql).toContain('FROM blocks b');
      expect(sql).toContain('p.show_interests');
    },
  );

  it('prueft gecachte Plaetze erneut gegen Blockierungen', async () => {
    const redis = {
      get: jest.fn().mockResolvedValue(JSON.stringify([row()])),
      set: jest.fn(),
    };
    service = new MatchingService({ query } as any, redis as any);
    query.mockResolvedValueOnce([]);
    await service.buildDeck('v');
    expect(query.mock.calls[0][0]).toContain('FROM blocks b');
  });

  it('maskiert verborgene Felder wie die Suche', async () => {
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        row({
          show_bio: false,
          show_city: false,
          show_age: false,
          show_gender: false,
          show_interests: false,
        }),
      ])
      .mockResolvedValueOnce([
        { user_id: 'x', name_de: 'Wandern', name_en: null, is_green: true },
      ]);
    const [c] = await service.buildDeck('v');
    expect(c).toMatchObject({
      bio: null,
      city: null,
      age: null,
      gender: null,
      looking_for: null,
      distance: null,
      interests: [],
    });
  });

  it('zeigt freigegebene Felder', async () => {
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([row()])
      .mockResolvedValueOnce([
        { user_id: 'x', name_de: 'Wandern', name_en: null, is_green: true },
      ]);
    const [c] = await service.buildDeck('v');
    expect(c).toMatchObject({
      bio: 'Hallo',
      city: 'Bonn',
      age: 30,
      gender: 'f',
      looking_for: 'm',
      distance: '<5',
    });
    expect(c.interests).toHaveLength(1);
  });
});
