import { JwtService } from '@nestjs/jwt';

// Widerspruchs-Schluessel fuer gesperrte Personen (DSA Art. 20: Beschwerde muss auch nach
// einer Sperre moeglich sein). Gesperrte bekommen beim Login mit richtigem Passwort keinen
// Zugang, aber diesen Schluessel. Eigenes Secret: JwtGuard, OptionalJwtGuard, Sockets usw.
// lehnen ihn automatisch ab, nur JwtAllowBannedGuard nimmt ihn an.
export const APPEAL_TOKEN_TTL = '1h';

// Buffer statt KeyObject (das nimmt @nestjs/jwt nur in der Modul-Konfiguration); selten genutzt
function appealKey(): Buffer {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET fehlt');
  return Buffer.from(`${secret}:appeal`);
}

export function signAppealToken(jwt: JwtService, userId: string): string {
  return jwt.sign(
    { sub: userId, scope: 'appeal' },
    { secret: appealKey(), expiresIn: APPEAL_TOKEN_TTL },
  );
}

export function verifyAppealToken(
  jwt: JwtService,
  token: string,
): { sub: string } | null {
  try {
    const p = jwt.verify<{ sub: string; scope?: string }>(token, {
      secret: appealKey(),
    });
    return p.scope === 'appeal' && typeof p.sub === 'string'
      ? { sub: p.sub }
      : null;
  } catch {
    return null;
  }
}
