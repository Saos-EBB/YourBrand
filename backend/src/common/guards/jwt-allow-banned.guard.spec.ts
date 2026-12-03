import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JwtAllowBannedGuard } from './jwt-allow-banned.guard';
import { JwtGuard } from './jwt.guard';
import { signAppealToken, verifyAppealToken } from '../auth/appeal-token';

describe('Widerspruchs-Schluessel und JwtAllowBannedGuard', () => {
  const secret = 'x'.repeat(40);
  process.env.JWT_SECRET = secret;
  const jwt = new JwtService({ secret });

  function ctx(token: string | null) {
    const req: any = {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    };
    return {
      req,
      context: { switchToHttp: () => ({ getRequest: () => req }) } as any,
    };
  }
  // Redis ohne Eintraege, DB-Antwort steuerbar
  const redis = (banned: boolean) =>
    ({
      mget: jest.fn().mockResolvedValue([null, banned ? '1' : null, null]),
      set: jest.fn(),
    }) as any;
  const db = {
    query: jest.fn().mockResolvedValue([{ role: 'user', banned: false }]),
  } as any;

  it('Schluessel gilt nur fuer sich: normales Verify lehnt ihn ab', () => {
    const t = signAppealToken(jwt, 'u1');
    expect(verifyAppealToken(jwt, t)).toEqual({ sub: 'u1' });
    expect(() => jwt.verify(t)).toThrow();
    // und ein normales Token ist kein Widerspruchs-Schluessel
    expect(verifyAppealToken(jwt, jwt.sign({ sub: 'u1' }))).toBeNull();
  });

  it('JwtGuard laesst den Schluessel nicht durch', async () => {
    const guard = new JwtGuard(jwt, db, redis(false), {
      touch: async () => {},
    } as any);
    await expect(
      guard.canActivate(ctx(signAppealToken(jwt, 'u1')).context),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('gesperrt mit Schluessel oder normalem Token: durch, als gesperrt markiert', async () => {
    const guard = new JwtAllowBannedGuard(jwt, db, redis(true));
    const a = ctx(signAppealToken(jwt, 'u1'));
    await expect(guard.canActivate(a.context)).resolves.toBe(true);
    expect(a.req.user).toEqual({
      sub: 'u1',
      role: null,
      banned: true,
      appealOnly: true,
    });

    const b = ctx(jwt.sign({ sub: 'u1' }));
    await guard.canActivate(b.context);
    expect(b.req.user).toMatchObject({
      sub: 'u1',
      banned: true,
      appealOnly: false,
    });
  });

  it('ohne oder mit falschem Token: 401', async () => {
    const guard = new JwtAllowBannedGuard(jwt, db, redis(false));
    await expect(guard.canActivate(ctx(null).context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      guard.canActivate(ctx('kaputt').context),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
