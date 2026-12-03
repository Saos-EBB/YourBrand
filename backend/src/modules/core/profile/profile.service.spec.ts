import { ProfileService } from './profile.service';

// Blockieren raeumt offene Kontaktanfragen in beide Richtungen ab
describe('ProfileService – blockUser', () => {
  it('lehnt offene Anfragen beider Richtungen ab', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const blockRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((x) => x),
      save: jest.fn(),
      manager: { query },
    };
    const none = {} as any;
    const service = new ProfileService(
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      blockRepo as any,
      none,
      none,
      none,
    );

    await service.blockUser('a', 'b');

    expect(blockRepo.save).toHaveBeenCalledWith({
      blocker_id: 'a',
      blocked_id: 'b',
    });
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("UPDATE contact_requests SET status = 'declined'");
    expect(sql).toContain("status = 'pending'");
    expect(sql).toContain(
      '(sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)',
    );
    expect(params).toEqual(['a', 'b']);
  });
});

// Privatsphaere: Standort nur aus cities, Ausschluesse und Alter am Profil
describe('ProfileService – Privatsphaere', () => {
  const qb = (result: unknown) => {
    const b: any = {};
    for (const m of ['innerJoin', 'select', 'where', 'andWhere'])
      b[m] = jest.fn(() => b);
    b.getOne = jest.fn().mockResolvedValue(result);
    return b;
  };
  const build = (
    profile: unknown,
    query: jest.Mock,
    extra: Record<string, unknown> = {},
  ) => {
    const profileRepo = {
      createQueryBuilder: jest.fn(() => qb(profile)),
      manager: { query },
      save: jest.fn(async (p) => p),
      findOne: jest.fn().mockResolvedValue(null),
      ...extra,
    };
    const none = {} as any;
    return new ProfileService(
      profileRepo as any,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      { check: () => false } as any,
      none,
    );
  };
  const target = {
    id: 'p1',
    user_id: 'u1',
    nickname: 'x',
    birthdate: '2000-01-01',
    show_age: true,
    show_bio: true,
    show_city: true,
    show_gender: true,
    show_audio: false,
    photo_id: null,
    audio_id: null,
    status_visible: true,
    last_active_at: null,
  };

  it('ignoriert Client-Koordinaten und nimmt den Mittelpunkt aus cities', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const service = build({ city: 'Alt' }, query);
    await service.updateOwnProfile('me', {
      city: 'Bonn',
      lat: 1.234567,
      lng: 2.345678,
    } as any);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('FROM cities c');
    expect(sql).not.toContain('ST_MakePoint($');
    expect(params).toEqual(['Bonn', 1.234567, 2.345678, 'me']);
  });

  it('404 fuer ausgeschlossene Profile (Sperre, Schutz, Blockierung)', async () => {
    const query = jest.fn().mockResolvedValue([{ hidden: true }]);
    await expect(
      build(target, query).getPublicProfile('x', 'v'),
    ).rejects.toThrow('Profil nicht gefunden');
    expect(query.mock.calls[0][0]).toContain('FROM blocks b');
    expect(query.mock.calls[0][0]).toContain('u.vulnerable_flag');
  });

  it('liefert Alter statt Geburtsdatum, eigenes Profil ohne Ausschlusspruefung', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const p = await build(target, query).getPublicProfile('x', 'u1');
    expect(p).not.toHaveProperty('birthdate');
    expect(typeof p.age).toBe('number');
    expect(query.mock.calls.some(([sql]) => sql.includes('AS hidden'))).toBe(
      false,
    );
  });
});

// P4B-4: Suchfilter schliessen nur Profile ein, die das gefilterte Feld freigeben
describe('ProfileService – Suchfilter und show_*', () => {
  it('koppelt jeden Filter an die passende Freigabe', async () => {
    const conds: string[] = [];
    const b: any = {};
    for (const m of [
      'innerJoin',
      'select',
      'where',
      'orderBy',
      'addOrderBy',
      'limit',
    ])
      b[m] = jest.fn(() => b);
    b.andWhere = jest.fn((c: string) => {
      conds.push(c);
      return b;
    });
    b.getMany = jest.fn().mockResolvedValue([]);
    const profileRepo = {
      createQueryBuilder: jest.fn(() => b),
      manager: { query: jest.fn().mockResolvedValue([]) },
    };
    const none = {} as any;
    const service = new ProfileService(
      profileRepo as any,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
    );

    await service.searchProfiles('me', 'Bonn', ['i1'], 'f', 'm', 20, 30);

    const has = (needle: string, flag: string) =>
      expect(conds.find((c) => c.includes(needle))).toContain(flag);
    has('p.city', 'p.show_city = true');
    has('user_interests', 'p.show_interests = true');
    has('p.gender =', 'p.show_gender = true');
    has('p.looking_for', 'p.show_gender = true');
    has('>= :minAge', 'p.show_age = true');
    has('<= :maxAge', 'p.show_age = true');
  });
});
