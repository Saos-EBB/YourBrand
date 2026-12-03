import {
  caseStatement,
  mediaStatement,
  strikeStatement,
} from './dsa-statement';

const ctx = {
  territorialScope: ['DE', 'AT'],
  termsUrl: 'https://example.org/agb',
};
const PUID = /^[A-Za-z0-9_-]{1,500}$/;

describe('Begruendungen fuer die DSA-Transparenzdatenbank', () => {
  const c = {
    id: '11111111-2222-3333-4444-555555555555',
    source: 'public' as const,
    surface: 'profile.bio',
    mod_category: 'hass',
    mod_action: 'suspend',
    mod_duration: '7d',
    content_removed: true,
    created_at: '2026-11-28T10:00:00Z',
    decided_at: '2026-11-30T23:30:00Z',
  };

  it('Fall: Sperre und Entfernung, Pflichtfelder, Kategorie, Enddatum', () => {
    const s = caseStatement(c, ctx)!;
    expect(s.puid).toMatch(PUID);
    expect(s).toMatchObject({
      decision_visibility: ['DECISION_VISIBILITY_CONTENT_REMOVED'],
      decision_account: 'DECISION_ACCOUNT_SUSPENDED',
      end_date_account_restriction: '2026-12-07',
      decision_ground: 'DECISION_GROUND_INCOMPATIBLE_CONTENT',
      category: 'STATEMENT_CATEGORY_ILLEGAL_OR_HARMFUL_SPEECH',
      category_specification: ['KEYWORD_HATE_SPEECH'],
      content_type: ['CONTENT_TYPE_TEXT'],
      content_date: '2026-11-28',
      application_date: '2026-11-30',
      source_type: 'SOURCE_VOLUNTARY',
      automated_detection: 'Yes',
      automated_decision: 'AUTOMATED_DECISION_NOT_AUTOMATED',
      territorial_scope: ['DE', 'AT'],
      decision_ground_reference_url: 'https://example.org/agb',
    });
    expect((s.decision_facts as string).length).toBeLessThanOrEqual(5000);
    expect(
      (s.incompatible_content_explanation as string).length,
    ).toBeLessThanOrEqual(2000);
  });

  it('Meldung: Art. 16, Bann: dauerhaft ohne Enddatum; nur Verwarnung: nichts zu melden', () => {
    const ban = caseStatement(
      {
        ...c,
        source: 'report',
        mod_action: 'ban',
        mod_duration: null,
        content_removed: false,
      },
      ctx,
    )!;
    expect(ban).toMatchObject({
      decision_account: 'DECISION_ACCOUNT_TERMINATED',
      source_type: 'SOURCE_ARTICLE_16',
      automated_detection: 'No',
    });
    expect(ban).not.toHaveProperty('end_date_account_restriction');
    expect(ban).not.toHaveProperty('decision_visibility');
    expect(
      caseStatement(
        { ...c, mod_action: 'warning', content_removed: false },
        ctx,
      ),
    ).toBeNull();
  });

  it('Strike: keine Personendaten, automatische Sperre als vollautomatisch, Verwarnung nicht', () => {
    const s = strikeStatement(
      {
        id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        type: 'temp',
        report_id: null,
        automatic: false,
        created_at: '2026-12-01T08:00:00Z',
        expires_at: '2026-12-08T08:00:00Z',
      },
      ctx,
    )!;
    expect(s).toMatchObject({
      puid: 'strike-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      decision_account: 'DECISION_ACCOUNT_SUSPENDED',
      end_date_account_restriction: '2026-12-08',
      content_type: ['CONTENT_TYPE_OTHER'],
      content_type_other: 'Nutzerkonto',
      category: 'STATEMENT_CATEGORY_OTHER_VIOLATION_TC',
      source_type: 'SOURCE_VOLUNTARY',
    });
    const auto = strikeStatement(
      {
        id: 'x1',
        type: 'permanent',
        report_id: null,
        automatic: true,
        created_at: '2026-12-01',
        expires_at: null,
      },
      ctx,
    )!;
    expect(auto).toMatchObject({
      automated_detection: 'Yes',
      automated_decision: 'AUTOMATED_DECISION_FULLY',
      source_type: 'SOURCE_ARTICLE_16',
    });
    expect(
      strikeStatement(
        {
          id: 'x2',
          type: 'warning',
          report_id: null,
          automatic: false,
          created_at: '2026-12-01',
          expires_at: null,
        },
        ctx,
      ),
    ).toBeNull();
  });

  it('abgelehntes Medium: nicht veroeffentlicht, Bild/Audio, Mensch', () => {
    const s = mediaStatement(
      {
        id: 'm1',
        file_type: 'audio',
        uploaded_at: '2026-12-01T10:00:00Z',
        reviewed_at: '2026-12-02T09:00:00Z',
      },
      ctx,
    );
    expect(s).toMatchObject({
      puid: 'media-m1',
      decision_visibility: ['DECISION_VISIBILITY_CONTENT_REMOVED'],
      content_type: ['CONTENT_TYPE_AUDIO'],
      content_date: '2026-12-01',
      application_date: '2026-12-02',
      automated_decision: 'AUTOMATED_DECISION_NOT_AUTOMATED',
    });
    expect(
      mediaStatement(
        {
          id: 'm2',
          file_type: 'image',
          uploaded_at: '2026-12-01',
          reviewed_at: '2026-12-01',
        },
        ctx,
      ).content_type,
    ).toEqual(['CONTENT_TYPE_IMAGE']);
  });
});
