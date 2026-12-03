import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { SafeguardCasesService } from './safeguard-cases.service';
import { ModuleBroker } from '../../shared/broker/module-broker';
import * as loader from '../../../common/tenant/tenant-config.loader';

describe('SafeguardCasesService', () => {
  const decided = {
    id: 'c1',
    source: 'report',
    surface: 'chat',
    ref_id: 'r1',
    report_id: 'r1',
    subject_user_id: 'u1',
    snippet: [{ who: 'A', text: 'sag das niemandem', marked: true }],
    hits: [
      {
        flagId: 'grooming.geheimhaltung',
        category: 'grooming',
        weight: 4,
        match: 'niemandem',
      },
    ],
    facts: { otherMinor: true },
    ai_score: 4,
    ai_category: 'grooming',
  };

  // Antworten je nach SQL statt nach Reihenfolge der Aufrufe
  function make(
    opts: {
      claimed?: object | null;
      status?: string;
      subject?: object;
      history?: object;
    } = {},
  ) {
    const claimed = opts.claimed === undefined ? decided : opts.claimed;
    const query = jest.fn(async (sql: string) => {
      if (sql.includes("SET status = 'decided'"))
        return [claimed ? [claimed] : [], claimed ? 1 : 0];
      if (sql.startsWith('SELECT status FROM safeguard_cases'))
        return opts.status ? [{ status: opts.status }] : [];
      if (sql.includes('JOIN users u ON u.id = c.subject_user_id'))
        return [opts.subject ?? { id: 'u1', role: 'user', is_banned: false }];
      if (sql.includes('SELECT message_id FROM reports'))
        return [{ message_id: 'm1' }];
      if (sql.includes('SELECT reporter_id FROM reports'))
        return [{ reporter_id: 'rep1' }];
      if (sql.includes('SELECT id FROM strikes')) return [{ id: 'strike-ban' }];
      if (sql.includes('FROM strikes s'))
        return [
          opts.history ?? {
            warnings: 0,
            suspensions: 0,
            bans: 0,
            banned: false,
          },
        ];
      return [];
    });
    const moderation = {
      createStrike: jest.fn().mockResolvedValue({ id: 'strike-w' }),
    };
    const admin = { banUser: jest.fn() };
    const notifications = {
      notifyWarning: jest.fn(),
      notifyContentRemoved: jest.fn(),
      notifyReportReviewed: jest.fn(),
    };
    const broker = new ModuleBroker();
    const remover = jest.fn().mockResolvedValue({ removed: true });
    broker.provideContentRemoval('chat', remover);
    const service = new SafeguardCasesService(
      { query } as any,
      moderation as any,
      { runOnce: jest.fn() } as any,
      admin as any,
      notifications as any,
      broker,
    );
    jest
      .spyOn(loader, 'loadTenantConfig')
      .mockReturnValue({ safeguard: { retentionDays: 30 } } as any);
    const sql = (needle: string) =>
      query.mock.calls.find(([s]) => s.includes(needle)) as unknown as
        [string, unknown[]] | undefined;
    return { service, query, moderation, admin, notifications, remover, sql };
  }

  it('Urteil: Fall schliessen mit Frist, Lernbeispiel aus dem Kontext, Audit', async () => {
    const { service, moderation, admin, sql, notifications } = make();
    const r = await service.decide('admin1', 'c1', {
      score: 5,
      category: 'grooming',
      action: 'none',
      flagsTooBroad: [],
    });
    expect(r).toEqual({
      id: 'c1',
      status: 'decided',
      removed: false,
      problems: [],
    });

    expect(sql("SET status = 'decided'")![1]).toEqual([
      'c1',
      5,
      'grooming',
      'none',
      null,
      [],
      'admin1',
      30,
      null,
    ]);
    const label = sql('INSERT INTO safeguard_labels')![1];
    expect(label[3]).toContain('A: sag das niemandem   <<gemeldet>>');
    expect(label[3]).toContain('Person B ist minderjährig');
    expect(label.slice(5)).toEqual([4, 'grooming', 5, 'grooming']);
    expect(sql('admin_audit_log')).toBeDefined();
    expect(moderation.createStrike).not.toHaveBeenCalled();
    expect(admin.banUser).not.toHaveBeenCalled();
    // keine Einschraenkung: keine Widerspruchsfrist; Meldende Person: kein Verstoss festgestellt
    expect(sql('SET strike_id')![1]).toEqual(['c1', null, false]);
    expect(notifications.notifyReportReviewed).toHaveBeenCalledWith(
      'rep1',
      false,
    );
  });

  it('Verwarnung: Strike "warning" mit Grund, auch ohne Meldung, und Benachrichtigung', async () => {
    const withReport = make();
    await withReport.service.decide('a', 'c1', {
      score: 3,
      category: 'hass',
      action: 'warning',
    });
    expect(withReport.moderation.createStrike).toHaveBeenCalledWith(
      'a',
      {
        user_id: 'u1',
        report_id: 'r1',
        type: 'warning',
        reason:
          'Verstoß gegen die Community-Regeln: Hass oder Abwertung von Gruppen',
      },
      { notify: false },
    );
    // In der App uebersetzt: Verweis statt deutschem Text; Fall-id fuer den Link zur Begruendung
    expect(withReport.notifications.notifyWarning).toHaveBeenCalledWith(
      'u1',
      'i18n:safeguardReasons.hass',
      'c1',
    );
    // Strike gemerkt (Widerspruch kann ihn loeschen), Frist 6 Monate, Meldende Person informiert
    expect(withReport.sql('SET strike_id')![1]).toEqual([
      'c1',
      'strike-w',
      true,
    ]);
    expect(withReport.notifications.notifyReportReviewed).toHaveBeenCalledWith(
      'rep1',
      true,
    );

    const publicCase = make({
      claimed: {
        ...decided,
        source: 'public',
        surface: 'profile.bio',
        report_id: null,
      },
    });
    await publicCase.service.decide('a', 'c1', { score: 3, action: 'warning' });
    expect(publicCase.moderation.createStrike).toHaveBeenCalledWith(
      'a',
      expect.objectContaining({ report_id: null, type: 'warning' }),
      { notify: false },
    );
  });

  it('Sperre und Bann laufen ueber die Nutzerverwaltung (Benachrichtigung, Mail, Audit dort)', async () => {
    const s = make();
    await s.service.decide(
      'a',
      'c1',
      { score: 4, category: 'drohung', action: 'suspend', duration: '7d' },
      'admin',
    );
    // Sperrgrund und Mail auf Deutsch (verbindlich), Benachrichtigung uebersetzbar
    expect(s.admin.banUser).toHaveBeenCalledWith(
      'a',
      'admin',
      'u1',
      {
        duration: '7d',
        reason:
          'Verstoß gegen die Community-Regeln: Drohung oder Einschüchterung',
        report_id: 'r1',
      },
      'i18n:safeguardReasons.drohung',
      'c1',
    );
    expect(s.sql('SET strike_id')![1]).toEqual(['c1', 'strike-ban', true]);
    expect(s.sql("SET status = 'decided'")![1][8]).toBe('7d');

    const b = make({ claimed: { ...decided, report_id: null } });
    await b.service.decide(
      'a',
      'c1',
      { score: 5, category: 'grooming', action: 'ban' },
      'owner',
    );
    expect(b.admin.banUser).toHaveBeenCalledWith(
      'a',
      'owner',
      'u1',
      expect.objectContaining({ duration: 'permanent' }),
      'i18n:safeguardReasons.grooming',
      'c1',
    );
    expect(b.admin.banUser.mock.calls[0][3]).not.toHaveProperty('report_id');
  });

  it('Sperre wird vor dem Schliessen geprueft: schon gesperrt, Owner, Admin durch Admin', async () => {
    const banned = make({
      subject: { id: 'u1', role: 'user', is_banned: true },
    });
    await expect(
      banned.service.decide('a', 'c1', {
        score: 4,
        action: 'suspend',
        duration: '24h',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(banned.sql("SET status = 'decided'")).toBeUndefined();

    const owner = make({
      subject: { id: 'u1', role: 'owner', is_banned: false },
    });
    await expect(
      owner.service.decide('a', 'c1', { score: 5, action: 'ban' }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const otherAdmin = make({
      subject: { id: 'u1', role: 'admin', is_banned: false },
    });
    await expect(
      otherAdmin.service.decide(
        'a',
        'c1',
        { score: 5, action: 'ban' },
        'admin',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      make({
        subject: { id: 'u1', role: 'admin', is_banned: false },
      }).service.decide('a', 'c1', { score: 5, action: 'ban' }, 'owner'),
    ).resolves.toBeDefined();
  });

  it('Selbstgefaehrdung wird nicht bestraft', async () => {
    const { service } = make();
    await expect(
      service.decide('a', 'c1', {
        score: 5,
        category: 'selbstgefaehrdung',
        action: 'warning',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.decide('a', 'c1', {
        score: 5,
        category: 'selbstgefaehrdung',
        action: 'none',
      }),
    ).resolves.toBeDefined();
  });

  it('Inhalt entfernen: gemeldete Nachricht ueber den Broker, Person wird benachrichtigt', async () => {
    const s = make();
    const r = await s.service.decide('a', 'c1', {
      score: 3,
      category: 'hass',
      action: 'warning',
      removeContent: true,
    });
    expect(s.remover).toHaveBeenCalledWith('m1');
    expect(r.removed).toBe(true);
    expect(s.sql('SET content_removed = true')).toBeDefined();
    expect(s.notifications.notifyContentRemoved).toHaveBeenCalledWith(
      'u1',
      'i18n:safeguardReasons.what_chat',
      'i18n:safeguardReasons.hass',
      'c1',
    );

    // Aushang, aber Modul board aus: Fall trotzdem entschieden, Hinweis fuer den Mod
    const board = make({
      claimed: {
        ...decided,
        source: 'public',
        surface: 'board.post',
        ref_id: 'p1',
        report_id: null,
      },
    });
    const rb = await board.service.decide('a', 'c1', {
      score: 3,
      action: 'none',
      removeContent: true,
    });
    expect(rb).toMatchObject({
      status: 'decided',
      removed: false,
      problems: ['Inhalt lässt sich hier nicht entfernen'],
    });
  });

  it('fehlgeschlagene Massnahme nach dem Schliessen steht in problems', async () => {
    const s = make();
    s.admin.banUser.mockRejectedValue(new Error('Mail kaputt'));
    const r = await s.service.decide('a', 'c1', {
      score: 4,
      action: 'suspend',
      duration: '24h',
    });
    expect(r.problems).toEqual(['Maßnahme fehlgeschlagen: Mail kaputt']);
  });

  it('abgelaufener Ausschnitt: kein Lernbeispiel', async () => {
    const { service, sql } = make({ claimed: { ...decided, snippet: null } });
    await service.decide('a', 'c1', { score: 0, action: 'none' });
    expect(sql('safeguard_labels')).toBeUndefined();
  });

  it('schon entschieden -> 409, unbekannt -> 404', async () => {
    await expect(
      make({ claimed: null, status: 'decided' }).service.decide('a', 'c1', {
        score: 1,
        action: 'none',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      make({ claimed: null }).service.decide('a', 'c1', {
        score: 1,
        action: 'none',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('Oeffnen eines Falls: Audit-Log, Vorgeschichte und Vorschlag', async () => {
    const { service, query } = make({
      history: { warnings: 1, suspensions: 0, bans: 0, banned: false },
    });
    query.mockImplementationOnce(async () => [
      {
        ...decided,
        status: 'open',
        nickname: 'x',
        created_at: new Date(),
        decided_at: null,
      },
    ]);
    const c = await service.get('admin1', 'c1');
    expect(c.snippet).toEqual(decided.snippet);
    expect((query.mock.calls[1] as unknown[])[1]).toEqual([
      'admin1',
      'safeguard.case.view',
      'u1',
      JSON.stringify({ caseId: 'c1' }),
    ]);
    expect(c.history).toEqual({
      warnings: 1,
      suspensions: 0,
      bans: 0,
      banned: false,
    });
    expect(c.removable).toBe(true);
    // Score 4 startet bei 7 Tagen, eine Verwarnung vorher -> 30 Tage
    expect(c.suggestion).toEqual({
      action: 'suspend',
      duration: '30d',
      removeContent: true,
    });
  });
});
