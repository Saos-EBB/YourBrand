import { BadRequestException } from '@nestjs/common';
import { BeefService } from './beef.service';
import { BeefStatus } from './entities/beef.entity';

// P4B-8: chat_passage nur Beteiligte/Admin bis zur Freigabe; Auszug muss aus der eigenen Konversation stammen
describe('BeefService – chat_passage', () => {
  const row = (status: string) => ({
    id: 'b1',
    initiator_id: 'i',
    target_id: 't',
    status,
    chat_passage: '[x]: geheim',
  });
  const makeGet = (raw: any, role = 'user') => {
    const qb: any = {};
    for (const m of ['leftJoin', 'where', 'select']) qb[m] = jest.fn(() => qb);
    qb.getRawOne = jest.fn().mockResolvedValue({ ...raw });
    const beefRepo: any = { createQueryBuilder: () => qb };
    const voteRepo: any = { find: jest.fn().mockResolvedValue([]) };
    const userRepo: any = {
      findOne: jest.fn().mockResolvedValue({ id: 'v', role }),
    };
    const none: any = {};
    return new BeefService(
      beefRepo,
      voteRepo,
      none,
      userRepo,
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
  };

  it('Fremde sehen den Auszug vor der Freigabe nicht', async () => {
    const r = await makeGet(row(BeefStatus.PENDING_APPROVAL)).getById(
      'b1',
      'fremd',
    );
    expect(r.chat_passage).toBeNull();
  });

  it.each(['i', 't'])('Beteiligte (%s) sehen ihn', async (uid) => {
    const r = await makeGet(row(BeefStatus.PENDING_APPROVAL)).getById(
      'b1',
      uid,
    );
    expect(r.chat_passage).toBe('[x]: geheim');
  });

  it('Admins sehen ihn', async () => {
    const r = await makeGet(row(BeefStatus.PENDING_APPROVAL), 'admin').getById(
      'b1',
      'v',
    );
    expect(r.chat_passage).toBe('[x]: geheim');
  });

  it('nach der Freigabe sehen ihn alle', async () => {
    const r = await makeGet(row(BeefStatus.ACTIVE)).getById('b1', 'fremd');
    expect(r.chat_passage).toBe('[x]: geheim');
  });

  describe('create', () => {
    const make = (messages: string[]) => {
      const userRepo: any = {
        findOne: jest.fn().mockResolvedValue({ id: 't', exile_until: null }),
        update: jest.fn(),
      };
      const qb: any = { where: () => qb, getOne: async () => null };
      const beefRepo: any = {
        createQueryBuilder: () => qb,
        create: jest.fn((x) => x),
      };
      const dataSource: any = {
        query: jest
          .fn()
          .mockResolvedValue(messages.map((content) => ({ content }))),
        transaction: jest.fn(async (fn: any) =>
          fn({ save: async (b: any) => ({ id: 'n', ...b }) }),
        ),
      };
      const registry: any = { has: () => true };
      const settings: any = { getNumber: async () => 50 };
      const coin: any = { spendCoins: jest.fn() };
      const none: any = {};
      return new BeefService(
        beefRepo,
        none,
        none,
        userRepo,
        none,
        coin,
        none,
        none,
        dataSource,
        none,
        none,
        registry,
        settings,
      );
    };
    const dto = (chat_passage: string) =>
      ({ target_id: 't', tldr: 'x', chat_passage }) as any;

    it('lehnt erfundenen Auszug ab', async () => {
      await expect(
        make(['hallo']).create('i', dto('[A]: ich war nie hier')),
      ).rejects.toThrow(BadRequestException);
    });

    it('lehnt Auszug ab, wenn es keine gemeinsame Konversation gibt', async () => {
      await expect(make([]).create('i', dto('[A]: hallo'))).rejects.toThrow(
        BadRequestException,
      );
    });

    it('nimmt echten Auszug an', async () => {
      const b = await make(['hallo du', 'alles gut?']).create(
        'i',
        dto('[A]: hallo du\n[B]: alles gut?'),
      );
      expect(b.chat_passage).toBe('[A]: hallo du\n[B]: alles gut?');
    });
  });
});
