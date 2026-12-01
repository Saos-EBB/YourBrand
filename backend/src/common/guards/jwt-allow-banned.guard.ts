import { ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Request } from 'express';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { extractToken, userStateCached } from './jwt-verify.helper';
import { verifyAppealToken } from '../auth/appeal-token';

// Wie JwtGuard, laesst aber gesperrte Personen durch: mit normalem Token (Sperre waehrend
// der Sitzung) oder mit dem Widerspruchs-Schluessel aus dem Login. Nur fuer Routen, die
// Gesperrte brauchen (Begruendung einer Entscheidung, Widerspruch). req.user.banned sagt,
// ob gerade gesperrt; role ist dann null.
@Injectable()
export class JwtAllowBannedGuard {
    constructor(
        private readonly jwtService: JwtService,
        @InjectDataSource() private readonly dataSource: DataSource,
        @Inject(REDIS_CLIENT) private readonly redis: Redis,
    ) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest<Request>();
        const token = extractToken(request);
        if (!token) throw new UnauthorizedException('Kein Token vorhanden');

        let sub: string | null = null;
        let appealOnly = false;
        try {
            sub = this.jwtService.verify<{ sub: string }>(token).sub;
        } catch {
            sub = verifyAppealToken(this.jwtService, token)?.sub ?? null;
            appealOnly = true;
        }
        if (!sub) throw new UnauthorizedException('Token ungültig oder abgelaufen');

        const { status, role } = await userStateCached(sub, this.redis, this.dataSource);
        if (status === 'missing') throw new UnauthorizedException('User nicht gefunden');
        request['user'] = { sub, role, banned: status === 'banned', appealOnly };
        return true;
    }
}
