import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ChatService } from './chat.service';

jest.mock('../../../common/tenant/tenant-config.loader', () => ({
  isModuleEnabled: () => false,
}));

// Blockierung, Loeschung und Trennung gelten serverseitig, nicht nur in der UI
describe('ChatService – Zugriff und Kontaktanfragen', () => {
  let conversationRepo: { findOne: jest.Mock };
  let blockRepo: { count: jest.Mock; findOne: jest.Mock };
  let messageRepo: {
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let userRepo: { findOne: jest.Mock };
  let contactRepo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    manager: { query: jest.Mock };
  };
  let service: ChatService;
  let profane = false;

  const conv = (over: Record<string, unknown> = {}) => ({
    id: 'c1',
    user_a_id: 'a',
    user_b_id: 'b',
    deleted_at_a: null,
    deleted_at_b: null,
    purged_at: null,
    ...over,
  });

  beforeEach(() => {
    profane = false;
    conversationRepo = { findOne: jest.fn().mockResolvedValue(conv()) };
    blockRepo = { count: jest.fn().mockResolvedValue(0), findOne: jest.fn() };
    const qb: any = {
      addSelect: () => qb,
      where: () => qb,
      andWhere: () => qb,
      orderBy: () => qb,
      addOrderBy: () => qb,
      limit: () => qb,
      getRawAndEntities: jest.fn().mockResolvedValue({ entities: [], raw: [] }),
    };
    messageRepo = {
      create: jest.fn((x) => x),
      save: jest.fn((x) => x),
      update: jest.fn(),
      createQueryBuilder: jest.fn(() => qb),
    };
    userRepo = { findOne: jest.fn() };
    contactRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((x) => x),
      save: jest.fn((x) => ({ id: 'r1', ...x })),
      manager: { query: jest.fn().mockResolvedValue([]) },
    };
    const none = {} as any;
    service = new ChatService(
      userRepo as any,
      contactRepo as any,
      conversationRepo as any,
      none,
      messageRepo as any,
      none,
      blockRepo as any,
      { check: () => profane } as any,
      { notifyNewMessage: jest.fn().mockResolvedValue(undefined) } as any,
      none,
      { emit: jest.fn() } as any,
    );
  });

  it('erlaubt Teilnehmer ohne Blockierung', async () => {
    await expect(service.assertCanChat('a', 'c1')).resolves.toMatchObject({
      id: 'c1',
    });
  });

  it('sperrt bei Blockierung in irgendeine Richtung', async () => {
    blockRepo.count.mockResolvedValue(1);
    await expect(service.assertCanChat('a', 'c1')).rejects.toThrow(
      ForbiddenException,
    );
    expect(blockRepo.count).toHaveBeenCalledWith({
      where: [
        { blocker_id: 'a', blocked_id: 'b' },
        { blocker_id: 'b', blocked_id: 'a' },
      ],
    });
  });

  it('sperrt eigene geloeschte Seite und getrennte Unterhaltung', async () => {
    conversationRepo.findOne.mockResolvedValue(
      conv({ deleted_at_a: new Date() }),
    );
    await expect(service.assertCanChat('a', 'c1')).rejects.toThrow(
      NotFoundException,
    );
    conversationRepo.findOne.mockResolvedValue(conv({ purged_at: new Date() }));
    await expect(service.assertCanChat('b', 'c1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('sendMessage und getMessages laufen durch dieselbe Pruefung', async () => {
    blockRepo.count.mockResolvedValue(1);
    await expect(
      service.sendMessage('a', 'c1', { content: 'hi' } as any),
    ).rejects.toThrow(ForbiddenException);
    expect(messageRepo.save).not.toHaveBeenCalled();
    await expect(service.getMessages('a', 'c1')).rejects.toThrow(
      ForbiddenException,
    );
    expect(messageRepo.update).not.toHaveBeenCalled();
  });

  describe('sendContactRequest', () => {
    const receiver = (over: Record<string, unknown> = {}) =>
      userRepo.findOne.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where.id === 'b'
            ? {
                id: 'b',
                role: 'user',
                enhanced_protection: false,
                vulnerable_flag: false,
                ...over,
              }
            : { id: 'a', role: 'user' },
        ),
      );

    it.each([['enhanced_protection'], ['vulnerable_flag']])(
      'lehnt ab bei %s',
      async (flag) => {
        receiver({ [flag]: true });
        await expect(
          service.sendContactRequest('a', { receiver_id: 'b' } as any),
        ).rejects.toThrow(ForbiddenException);
        expect(contactRepo.save).not.toHaveBeenCalled();
      },
    );

    it('lehnt ab bei Blockierung', async () => {
      receiver();
      blockRepo.count.mockResolvedValue(1);
      await expect(
        service.sendContactRequest('a', { receiver_id: 'b' } as any),
      ).rejects.toThrow(ForbiddenException);
      expect(contactRepo.save).not.toHaveBeenCalled();
    });

    it('lehnt ab in der Sperrfrist nach einer Absage', async () => {
      receiver();
      contactRepo.manager.query.mockResolvedValue([{ '?column?': 1 }]);
      await expect(
        service.sendContactRequest('a', { receiver_id: 'b' } as any),
      ).rejects.toThrow(ConflictException);
      expect(contactRepo.manager.query.mock.calls[0][0]).toContain(
        "status = 'declined'",
      );
      expect(contactRepo.save).not.toHaveBeenCalled();
    });

    it('lehnt anstoessige message_preview ab', async () => {
      receiver();
      profane = true;
      await expect(
        service.sendContactRequest('a', {
          receiver_id: 'b',
          message_preview: 'x',
        } as any),
      ).rejects.toThrow(BadRequestException);
      expect(contactRepo.save).not.toHaveBeenCalled();
    });

    it('speichert sonst', async () => {
      receiver();
      await expect(
        service.sendContactRequest('a', { receiver_id: 'b' } as any),
      ).resolves.toMatchObject({ id: 'r1' });
    });
  });

  it('declineRequest setzt responded_at (Start der Sperrfrist)', async () => {
    contactRepo.findOne.mockResolvedValue({
      id: 'r1',
      receiver_id: 'b',
      status: 'pending',
    });
    await service.declineRequest('b', 'r1');
    expect(contactRepo.manager.query.mock.calls[0][0]).toContain(
      'responded_at = now()',
    );
  });
});
