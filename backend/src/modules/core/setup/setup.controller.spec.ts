import { ForbiddenException } from '@nestjs/common';
import { SetupController } from './setup.controller';

// POST /setup: nur mit SETUP_TOKEN, Zähler je req.ip (nicht rohes X-Forwarded-For)
describe('SetupController.createOwner', () => {
    const dto = { email: 'o@x.de', password: 'geheim123456', nickname: 'owner' } as any;
    const req = (ip = '10.0.0.1') => ({ ip, headers: { 'x-forwarded-for': '6.6.6.6' } });
    let redis: { incr: jest.Mock };
    let setupService: { createOwner: jest.Mock };
    let ctrl: SetupController;

    beforeEach(() => {
        process.env.SETUP_TOKEN = 'a'.repeat(64);
        redis = { incr: jest.fn().mockResolvedValue(1) };
        setupService = { createOwner: jest.fn().mockResolvedValue({ message: 'ok' }) };
        ctrl = new SetupController(setupService as any, redis as any);
    });
    afterAll(() => { delete process.env.SETUP_TOKEN; });

    it('legt mit richtigem Token an', async () => {
        await expect(ctrl.createOwner(dto, req(), 'a'.repeat(64))).resolves.toEqual({ message: 'ok' });
    });

    it.each([
        ['fehlt', undefined],
        ['falsch', 'b'.repeat(64)],
        ['andere Länge', 'a'],
    ])('403, wenn der Token %s', async (_, token) => {
        await expect(ctrl.createOwner(dto, req(), token)).rejects.toThrow(ForbiddenException);
        expect(setupService.createOwner).not.toHaveBeenCalled();
    });

    it('403, wenn SETUP_TOKEN in der Umgebung fehlt', async () => {
        delete process.env.SETUP_TOKEN;
        await expect(ctrl.createOwner(dto, req(), '')).rejects.toThrow(ForbiddenException);
        expect(setupService.createOwner).not.toHaveBeenCalled();
    });

    it('zählt Versuche je req.ip, X-Forwarded-For wird ignoriert', async () => {
        await ctrl.createOwner(dto, req('10.0.0.1'), 'a'.repeat(64));
        expect(redis.incr).toHaveBeenCalledWith('setup:attempts:10.0.0.1');
    });

    it('sperrt nach zu vielen Versuchen', async () => {
        redis.incr.mockResolvedValue(6);
        await expect(ctrl.createOwner(dto, req(), 'a'.repeat(64))).rejects.toThrow(ForbiddenException);
        expect(setupService.createOwner).not.toHaveBeenCalled();
    });
});
