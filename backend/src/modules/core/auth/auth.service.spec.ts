import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { comparePassword } from '../../../common/bcrypt/bcrypt-pool.helper';

jest.mock('../../../common/bcrypt/bcrypt-pool.helper', () => ({
  comparePassword: jest.fn().mockResolvedValue(true),
  hashPassword: jest.fn(),
  needsRehash: () => false,
  BCRYPT_ROUNDS: 10,
}));
jest.mock('../../../common/crypto/crypto.helper', () => ({
  decryptField: () => 'a@b.de',
  encryptField: (x: string) => x,
}));

describe('AuthService – Refresh-Rotation und Bestätigung', () => {
  let tokens: {
    query: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let users: { findOne: jest.Mock; update: jest.Mock; save: jest.Mock };
  let mail: {
    sendVerificationEmail: jest.Mock;
    sendAccountExistsEmail: jest.Mock;
  };
  let service: AuthService;

  beforeAll(() => {
    process.env.EMAIL_SALT = 'test-salt';
  });

  beforeEach(() => {
    tokens = {
      query: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn(),
    };
    users = { findOne: jest.fn(), update: jest.fn(), save: jest.fn() };
    mail = {
      sendVerificationEmail: jest.fn(),
      sendAccountExistsEmail: jest.fn().mockResolvedValue(undefined),
    };
    service = new AuthService(
      users as any,
      tokens as any,
      { update: jest.fn() } as any,
      { find: jest.fn().mockResolvedValue([]) } as any,
      { find: jest.fn().mockResolvedValue([]) } as any,
      { sign: () => 'jwt' } as any,
      mail as any,
      { emit: jest.fn() } as any,
    );
  });

  it('Register mit bestehender Adresse: gleiche Antwort, Hinweismail, kein neues Konto', async () => {
    users.findOne.mockResolvedValue({ id: 'u1' });
    const res = await service.register({
      email: 'a@b.de',
      password: 'pw',
    } as any);
    expect(res).toEqual({ message: expect.any(String) });
    expect(mail.sendAccountExistsEmail).toHaveBeenCalledWith('a@b.de');
    expect(users.save).not.toHaveBeenCalled();
  });

  it('rotiert ein gültiges Token', async () => {
    tokens.query.mockResolvedValue([[{ user_id: 'u1' }], 1]);
    users.findOne.mockResolvedValue({
      id: 'u1',
      role: 'user',
      is_banned: false,
    });
    const res = await service.refresh('raw');
    expect(res.accessToken).toBe('jwt');
    expect(tokens.save).toHaveBeenCalled();
  });

  it('Wiederverwendung eines entwerteten Tokens beendet alle Sitzungen', async () => {
    tokens.query.mockResolvedValue([[], 0]);
    tokens.findOne.mockResolvedValue({ user_id: 'u1', is_revoked: true });
    await expect(service.refresh('raw')).rejects.toThrow(UnauthorizedException);
    expect(tokens.update).toHaveBeenCalledWith(
      { user_id: 'u1', is_revoked: false },
      { is_revoked: true },
    );
  });

  it('unbekanntes oder abgelaufenes Token: 401 ohne Massen-Widerruf', async () => {
    tokens.query.mockResolvedValue([[], 0]);
    tokens.findOne.mockResolvedValue({ user_id: 'u1', is_revoked: false });
    await expect(service.refresh('raw')).rejects.toThrow(UnauthorizedException);
    expect(tokens.update).not.toHaveBeenCalled();
  });

  it('Login ohne bestätigte Mail: 403 und neuer Link', async () => {
    users.findOne.mockResolvedValue({
      id: 'u1',
      email: 'x',
      password_hash: 'h',
      is_verified: false,
      is_banned: false,
      deleted_at: null,
    });
    await expect(
      service.login({ identifier: 'a@b.de', password: 'pw' } as any),
    ).rejects.toThrow(ForbiddenException);
    expect(mail.sendVerificationEmail).toHaveBeenCalledWith(
      'a@b.de',
      expect.any(String),
    );
    expect(tokens.save).not.toHaveBeenCalled();
  });

  it('Login gesperrt mit richtigem Passwort: 403 mit Widerspruchs-Schluessel, keine Sitzung', async () => {
    process.env.JWT_SECRET = 'x'.repeat(40);
    const sign = jest.fn(() => 'appeal-tok');
    const s2 = new AuthService(
      users as any,
      tokens as any,
      { update: jest.fn() } as any,
      { find: jest.fn().mockResolvedValue([]) } as any,
      { find: jest.fn().mockResolvedValue([]) } as any,
      { sign } as any,
      mail as any,
      { emit: jest.fn() } as any,
    );
    users.findOne.mockResolvedValue({
      id: 'u1',
      email: 'x',
      password_hash: 'h',
      is_verified: true,
      is_banned: true,
      ban_expires_at: null,
      deleted_at: null,
    });
    const err = await s2
      .login({ identifier: 'a@b.de', password: 'pw' } as any)
      .catch((e) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    expect(err.getResponse()).toMatchObject({ appealToken: 'appeal-tok' });
    expect(sign).toHaveBeenCalledWith(
      { sub: 'u1', scope: 'appeal' },
      expect.objectContaining({ expiresIn: '1h' }),
    );
    expect(tokens.save).not.toHaveBeenCalled();
  });

  it('Konto löschen: falsches Passwort → 401, nichts gelöscht', async () => {
    users.findOne.mockResolvedValue({
      id: 'u1',
      role: 'user',
      password_hash: 'h',
      deleted_at: null,
    });
    (comparePassword as jest.Mock).mockResolvedValueOnce(false);
    await expect(service.deleteAccount('u1', 'falsch')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(users.save).not.toHaveBeenCalled();
  });

  it('Konto löschen: Owner → 403', async () => {
    users.findOne.mockResolvedValue({
      id: 'u1',
      role: 'owner',
      password_hash: 'h',
      deleted_at: null,
    });
    await expect(service.deleteAccount('u1', 'pw')).rejects.toThrow(
      ForbiddenException,
    );
    expect(users.save).not.toHaveBeenCalled();
  });

  it('Konto löschen: richtiges Passwort → gelöscht', async () => {
    users.findOne.mockResolvedValue({
      id: 'u1',
      role: 'user',
      password_hash: 'h',
      deleted_at: null,
    });
    tokens.update.mockResolvedValue(undefined);
    await service.deleteAccount('u1', 'pw');
    expect(users.save).toHaveBeenCalledWith(
      expect.objectContaining({ deleted_at: expect.any(Date) }),
    );
  });
});
