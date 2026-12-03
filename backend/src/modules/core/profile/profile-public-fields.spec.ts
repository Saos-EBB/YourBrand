import { PUBLIC_PROFILE_FIELDS } from './profile.types';
import { ProfileService } from './profile.service';

// Teil A von safeguard: jedes oeffentliche Freitext-Feld muss beim Speichern gemeldet werden
describe('ProfileService – oeffentliche Freitexte', () => {
  const freitext = Object.entries(PUBLIC_PROFILE_FIELDS)
    .filter(([, k]) => k === 'freitext')
    .map(([f]) => f)
    .sort();

  function make(profile: Record<string, unknown>) {
    const none = {} as any;
    const profileRepo = {
      save: jest.fn(async (p) => p),
      findOne: jest.fn().mockResolvedValue(null),
      manager: { query: jest.fn() },
    };
    const emitter = { emit: jest.fn() };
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
      { check: () => false } as any,
      none,
      undefined,
      emitter as any,
    );
    jest
      .spyOn(service, 'getOwnProfile')
      .mockResolvedValue({
        id: 'p1',
        nickname: 'alt',
        bio: 'alt',
        city: 'Wien',
        nickname_changed_at: null,
        ...profile,
      } as any);
    return { service, emitter };
  }

  it('meldet genau die geaenderten Freitext-Felder', async () => {
    expect(freitext).toEqual(['bio', 'city', 'nickname']);
    const { service, emitter } = make({});
    await service.updateOwnProfile('u1', {
      nickname: 'neu_name',
      bio: 'neue bio',
      city: 'Wien',
    } as any);
    const calls = emitter.emit.mock.calls.filter(
      ([name]) => name === 'content.public.saved',
    );
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toEqual({
      userId: 'u1',
      refId: 'p1',
      fields: [
        { surface: 'profile.nickname', text: 'neu_name' },
        { surface: 'profile.bio', text: 'neue bio' },
      ],
    });
  });

  it('ohne Aenderung an Freitexten kein Event', async () => {
    const { service, emitter } = make({});
    await service.updateOwnProfile('u1', { show_bio: false } as any);
    expect(
      emitter.emit.mock.calls.filter(
        ([name]) => name === 'content.public.saved',
      ),
    ).toHaveLength(0);
  });
});
