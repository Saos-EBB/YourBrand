import { ForbiddenException } from '@nestjs/common';
import { AdminService } from './admin.service';

// Kontoübernahme über Mail-Änderung/Passwort-Reset: Owner nie, Admins nur durch den Owner
describe('AdminService – Mail und Passwort-Reset fremder Konten', () => {
  let userRepo: { findOne: jest.Mock; update: jest.Mock; save: jest.Mock };
  let mailService: {
    sendPasswordResetEmail: jest.Mock;
    sendVerificationEmail: jest.Mock;
  };
  let service: AdminService;
  let dataSource: { query: jest.Mock };

  beforeAll(() => {
    process.env.EMAIL_SALT = 'test-salt';
    process.env.APP_ENCRYPTION_KEY = '0'.repeat(64);
  });

  const target = (role: string) => {
    userRepo.findOne.mockImplementation(({ where }: any) =>
      Promise.resolve(where.id ? { id: 't1', role, email: null } : null),
    );
  };

  beforeEach(() => {
    userRepo = { findOne: jest.fn(), update: jest.fn(), save: jest.fn() };
    mailService = {
      sendPasswordResetEmail: jest.fn(),
      sendVerificationEmail: jest.fn(),
    };
    dataSource = { query: jest.fn() };
    const none = {} as any;
    service = new AdminService(
      userRepo as any,
      none,
      none,
      none,
      none,
      dataSource as any,
      none,
      mailService as any,
      none,
      none,
      none,
      none,
      none,
    );
  });

  it.each(['admin', 'owner'])(
    '%s darf beim Owner keinen Reset auslösen',
    async (requester) => {
      target('owner');
      await expect(
        service.sendPasswordReset('a1', requester, 't1'),
      ).rejects.toThrow(ForbiddenException);
      expect(userRepo.update).not.toHaveBeenCalled();
    },
  );

  it.each(['admin', 'owner'])(
    '%s darf die Mail des Owners nicht ändern',
    async (requester) => {
      target('owner');
      await expect(
        service.updateUserEmail('a1', requester, 't1', { new_email: 'x@y.de' }),
      ).rejects.toThrow(ForbiddenException);
      expect(userRepo.save).not.toHaveBeenCalled();
    },
  );

  it('Admin darf andere Admins nicht übernehmen', async () => {
    target('admin');
    await expect(
      service.sendPasswordReset('a1', 'admin', 't1'),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.updateUserEmail('a1', 'admin', 't1', { new_email: 'x@y.de' }),
    ).rejects.toThrow(ForbiddenException);
    expect(userRepo.update).not.toHaveBeenCalled();
    expect(userRepo.save).not.toHaveBeenCalled();
  });

  it('Owner darf Admins ändern', async () => {
    target('admin');
    await service.sendPasswordReset('a1', 'owner', 't1');
    await service.updateUserEmail('a1', 'owner', 't1', { new_email: 'x@y.de' });
    expect(userRepo.update).toHaveBeenCalled();
    expect(userRepo.save).toHaveBeenCalled();
  });

  it('Admin darf normale Nutzer ändern', async () => {
    target('user');
    await service.sendPasswordReset('a1', 'admin', 't1');
    await service.updateUserEmail('a1', 'admin', 't1', { new_email: 'x@y.de' });
    expect(userRepo.update).toHaveBeenCalled();
    expect(userRepo.save).toHaveBeenCalled();
  });

  it('Export von Owner/Admin-Konten nur wie bei Mail und Reset erlaubt', async () => {
    target('owner');
    await expect(service.exportUserData('a1', 'owner', 't1')).rejects.toThrow(
      ForbiddenException,
    );
    target('admin');
    await expect(service.exportUserData('a1', 'admin', 't1')).rejects.toThrow(
      ForbiddenException,
    );
  });
});

describe('AdminService – E-Mail-Änderung und Audit-Log', () => {
  beforeAll(() => {
    process.env.EMAIL_SALT = 'test-salt';
    process.env.APP_ENCRYPTION_KEY = '0'.repeat(64);
  });

  it('setzt die Bestätigung zurück, schickt einen Link an die neue Adresse und protokolliert', async () => {
    const user: any = {
      id: 't1',
      role: 'user',
      email: null,
      is_verified: true,
      email_verified_at: new Date(),
    };
    const userRepo = {
      findOne: jest.fn(({ where }: any) =>
        Promise.resolve(where.id ? user : null),
      ),
      save: jest.fn(),
    };
    const mailService = { sendVerificationEmail: jest.fn() };
    const dataSource = { query: jest.fn() };
    const none = {} as any;
    const service = new AdminService(
      userRepo as any,
      none,
      none,
      none,
      none,
      dataSource as any,
      none,
      mailService as any,
      none,
      none,
      none,
      none,
      none,
    );

    await service.updateUserEmail('a1', 'admin', 't1', {
      new_email: 'neu@y.de',
    });

    expect(user.is_verified).toBe(false);
    expect(user.email_verified_at).toBeNull();
    expect(user.email_verification_token).toHaveLength(64);
    expect(mailService.sendVerificationEmail).toHaveBeenCalledWith(
      'neu@y.de',
      expect.any(String),
    );
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO admin_audit_log'),
      ['a1', 'email_change', 't1', null],
    );
  });
});

// L-4a: Reset-Mail-Fehler werden geloggt, das Audit nennt das Ergebnis
describe('AdminService – Reset-Mail Ergebnis', () => {
  beforeAll(() => {
    process.env.EMAIL_SALT = 'test-salt';
    process.env.APP_ENCRYPTION_KEY = '0'.repeat(64);
  });
  const make = (sendOk: boolean) => {
    const { encryptField } = require('../../../common/crypto/crypto.helper');
    const userRepo: any = {
      findOne: jest.fn().mockResolvedValue({
        id: 't1',
        role: 'user',
        email: encryptField('a@b.de'),
      }),
      update: jest.fn(),
    };
    const mail: any = {
      sendPasswordResetEmail: jest.fn(
        sendOk
          ? async () => undefined
          : async () => {
              throw new Error('smtp down');
            },
      ),
    };
    const dataSource: any = { query: jest.fn() };
    const none = {} as any;
    const service = new AdminService(
      userRepo,
      none,
      none,
      none,
      none,
      dataSource,
      none,
      mail,
      none,
      none,
      none,
      none,
      none,
    );
    const warn = jest
      .spyOn((service as any).logger, 'warn')
      .mockImplementation(() => undefined);
    return { service, dataSource, warn };
  };
  const action = (ds: { query: jest.Mock }) => ds.query.mock.calls[0][1][1];

  it('Erfolg: Audit password_reset_sent', async () => {
    const { service, dataSource, warn } = make(true);
    await service.sendPasswordReset('a1', 'owner', 't1');
    expect(action(dataSource)).toBe('password_reset_sent');
    expect(warn).not.toHaveBeenCalled();
  });

  it('Fehler: geloggt, Audit password_reset_failed, Antwort nennt es', async () => {
    const { service, dataSource, warn } = make(false);
    const r = await service.sendPasswordReset('a1', 'owner', 't1');
    expect(warn).toHaveBeenCalled();
    expect(action(dataSource)).toBe('password_reset_failed');
    expect(r.message).toMatch(/nicht gesendet/);
  });
});
