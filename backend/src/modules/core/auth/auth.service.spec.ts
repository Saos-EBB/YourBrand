import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

jest.mock('../../../common/bcrypt/bcrypt-pool.helper', () => ({
    comparePassword: jest.fn().mockResolvedValue(true),
    hashPassword: jest.fn(),
    needsRehash: () => false,
    BCRYPT_ROUNDS: 10,
}));
jest.mock('../../../common/crypto/crypto.helper', () => ({ decryptField: () => 'a@b.de', encryptField: (x: string) => x }));

describe('AuthService – Refresh-Rotation und Bestätigung', () => {
    let tokens: { query: jest.Mock; findOne: jest.Mock; update: jest.Mock; create: jest.Mock; save: jest.Mock };
    let users: { findOne: jest.Mock; update: jest.Mock; save: jest.Mock };
    let mail: { sendVerificationEmail: jest.Mock };
    let service: AuthService;

    beforeAll(() => { process.env.EMAIL_SALT = 'test-salt'; });

    beforeEach(() => {
        tokens = { query: jest.fn(), findOne: jest.fn(), update: jest.fn(), create: jest.fn((x) => x), save: jest.fn() };
        users = { findOne: jest.fn(), update: jest.fn(), save: jest.fn() };
        mail = { sendVerificationEmail: jest.fn() };
        service = new AuthService(
            users as any, tokens as any, { update: jest.fn() } as any, { find: jest.fn().mockResolvedValue([]) } as any,
            { find: jest.fn().mockResolvedValue([]) } as any, { sign: () => 'jwt' } as any, mail as any, { emit: jest.fn() } as any,
        );
    });

    it('rotiert ein gültiges Token', async () => {
        tokens.query.mockResolvedValue([[{ user_id: 'u1' }], 1]);
        users.findOne.mockResolvedValue({ id: 'u1', role: 'user', is_banned: false });
        const res = await service.refresh('raw');
        expect(res.accessToken).toBe('jwt');
        expect(tokens.save).toHaveBeenCalled();
    });

    it('Wiederverwendung eines entwerteten Tokens beendet alle Sitzungen', async () => {
        tokens.query.mockResolvedValue([[], 0]);
        tokens.findOne.mockResolvedValue({ user_id: 'u1', is_revoked: true });
        await expect(service.refresh('raw')).rejects.toThrow(UnauthorizedException);
        expect(tokens.update).toHaveBeenCalledWith({ user_id: 'u1', is_revoked: false }, { is_revoked: true });
    });

    it('unbekanntes oder abgelaufenes Token: 401 ohne Massen-Widerruf', async () => {
        tokens.query.mockResolvedValue([[], 0]);
        tokens.findOne.mockResolvedValue({ user_id: 'u1', is_revoked: false });
        await expect(service.refresh('raw')).rejects.toThrow(UnauthorizedException);
        expect(tokens.update).not.toHaveBeenCalled();
    });

    it('Login ohne bestätigte Mail: 403 und neuer Link', async () => {
        users.findOne.mockResolvedValue({ id: 'u1', email: 'x', password_hash: 'h', is_verified: false, is_banned: false, deleted_at: null });
        await expect(service.login({ identifier: 'a@b.de', password: 'pw' } as any)).rejects.toThrow(ForbiddenException);
        expect(mail.sendVerificationEmail).toHaveBeenCalledWith('a@b.de', expect.any(String));
        expect(tokens.save).not.toHaveBeenCalled();
    });
});
