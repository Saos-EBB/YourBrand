import { NotFoundException } from '@nestjs/common';
import { BeefController } from './beef.controller';

// /beef/dev/quick-fight: nur mit ENABLE_DEV_ROUTES=true und nie in Produktion
describe('BeefController – Dev-Route', () => {
    const svc = { devQuickFight: jest.fn().mockResolvedValue({ ok: true }) };
    const ctrl = new BeefController(svc as any, {} as any);
    const call = () => ctrl.devQuickFight({ user: { sub: 'u' } }, { targetUserId: 't' });
    const saved = { ...process.env };
    afterEach(() => { process.env = { ...saved }; svc.devQuickFight.mockClear(); });

    it.each([
        [undefined, 'development'],
        ['false', 'development'],
        ['true', 'production'],
        [undefined, 'production'],
    ])('ENABLE_DEV_ROUTES=%s NODE_ENV=%s: 404', (flag, env) => {
        if (flag === undefined) delete process.env.ENABLE_DEV_ROUTES; else process.env.ENABLE_DEV_ROUTES = flag;
        process.env.NODE_ENV = env;
        expect(() => call()).toThrow(NotFoundException);
        expect(svc.devQuickFight).not.toHaveBeenCalled();
    });

    it('mit Flag ausserhalb von Produktion erreichbar', async () => {
        process.env.ENABLE_DEV_ROUTES = 'true';
        process.env.NODE_ENV = 'development';
        await call();
        expect(svc.devQuickFight).toHaveBeenCalled();
    });
});
