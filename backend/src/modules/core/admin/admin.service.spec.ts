import { ForbiddenException } from '@nestjs/common';
import { AdminService } from './admin.service';

// Kontoübernahme über Mail-Änderung/Passwort-Reset: Owner nie, Admins nur durch den Owner
describe('AdminService – Mail und Passwort-Reset fremder Konten', () => {
    let userRepo: { findOne: jest.Mock; update: jest.Mock; save: jest.Mock };
    let mailService: { sendPasswordResetEmail: jest.Mock };
    let service: AdminService;

    beforeAll(() => {
        process.env.EMAIL_SALT = 'test-salt';
        process.env.APP_ENCRYPTION_KEY = '0'.repeat(64);
    });

    const target = (role: string) => {
        userRepo.findOne.mockImplementation(({ where }: any) =>
            Promise.resolve(where.id ? { id: 't1', role, email: null } : null));
    };

    beforeEach(() => {
        userRepo = { findOne: jest.fn(), update: jest.fn(), save: jest.fn() };
        mailService = { sendPasswordResetEmail: jest.fn() };
        const none = {} as any;
        service = new AdminService(
            userRepo as any, none, none, none, none, none, none,
            mailService as any, none, none, none, none, none,
        );
    });

    it.each(['admin', 'owner'])('%s darf beim Owner keinen Reset auslösen', async (requester) => {
        target('owner');
        await expect(service.sendPasswordReset(requester, 't1')).rejects.toThrow(ForbiddenException);
        expect(userRepo.update).not.toHaveBeenCalled();
    });

    it.each(['admin', 'owner'])('%s darf die Mail des Owners nicht ändern', async (requester) => {
        target('owner');
        await expect(service.updateUserEmail(requester, 't1', { new_email: 'x@y.de' })).rejects.toThrow(ForbiddenException);
        expect(userRepo.save).not.toHaveBeenCalled();
    });

    it('Admin darf andere Admins nicht übernehmen', async () => {
        target('admin');
        await expect(service.sendPasswordReset('admin', 't1')).rejects.toThrow(ForbiddenException);
        await expect(service.updateUserEmail('admin', 't1', { new_email: 'x@y.de' })).rejects.toThrow(ForbiddenException);
        expect(userRepo.update).not.toHaveBeenCalled();
        expect(userRepo.save).not.toHaveBeenCalled();
    });

    it('Owner darf Admins ändern', async () => {
        target('admin');
        await service.sendPasswordReset('owner', 't1');
        await service.updateUserEmail('owner', 't1', { new_email: 'x@y.de' });
        expect(userRepo.update).toHaveBeenCalled();
        expect(userRepo.save).toHaveBeenCalled();
    });

    it('Admin darf normale Nutzer ändern', async () => {
        target('user');
        await service.sendPasswordReset('admin', 't1');
        await service.updateUserEmail('admin', 't1', { new_email: 'x@y.de' });
        expect(userRepo.update).toHaveBeenCalled();
        expect(userRepo.save).toHaveBeenCalled();
    });
});
