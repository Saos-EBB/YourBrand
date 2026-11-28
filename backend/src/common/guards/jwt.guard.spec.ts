import { ForbiddenException } from '@nestjs/common';
import { JwtGuard } from './jwt.guard';
import { RolesGuard } from './roles.guard';

// P4A-6: die Rolle kommt aus Cache/DB, nicht aus dem (bis zu 15 min gueltigen) Token
describe('JwtGuard – Rolle nicht aus dem Token', () => {
    const run = async (redisValues: (string | null)[] | 'down', dbRows: any[]) => {
        const redis: any = {
            mget: jest.fn(async () => { if (redisValues === 'down') throw new Error('down'); return redisValues; }),
            set: jest.fn(async () => 'OK'),
        };
        const dataSource: any = { query: jest.fn(async () => dbRows) };
        const jwt: any = { verify: () => ({ sub: 'u1', role: 'admin' }) };
        const guard = new JwtGuard(jwt, dataSource, redis, { touch: async () => {} } as any);
        const req: any = { headers: { authorization: 'Bearer x' } };
        await guard.canActivate({ switchToHttp: () => ({ getRequest: () => req }) } as any);
        return req.user;
    };
    const rolesCtx = (user: any) => ({
        getHandler: () => null, getClass: () => null,
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as any;
    const rolesGuard = new RolesGuard({ getAllAndOverride: () => ['admin'] } as any);

    beforeEach(() => jest.resetModules());

    it('degradierter Admin mit altem Token: Rolle aus Cache, 403 auf Admin-Route', async () => {
        const user = await run(['1', null, 'user'], []);
        expect(user.role).toBe('user');
        expect(() => rolesGuard.canActivate(rolesCtx(user))).toThrow(ForbiddenException);
    });

    it('ohne Cache-Eintrag: Rolle aus der DB', async () => {
        const user = await run([null, null, null], [{ role: 'user' }]);
        expect(user.role).toBe('user');
    });

    it('aktueller Admin bleibt Admin', async () => {
        const user = await run(['1', null, 'admin'], []);
        expect(rolesGuard.canActivate(rolesCtx(user))).toBe(true);
    });

    it('Redis down: Rolle aus der DB', async () => {
        const user = await run('down', [{ role: 'user' }]);
        expect(user.role).toBe('user');
    });

    it('Redis down: gebannter User wird ueber die DB abgewiesen', async () => {
        await expect(run('down', [{ role: 'user', banned: true }])).rejects.toThrow(ForbiddenException);
    });
});
