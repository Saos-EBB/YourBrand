import { signAppealToken } from '../../../common/auth/appeal-token';
import { Injectable, Logger, ConflictException, UnauthorizedException, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, MoreThan } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'crypto';
import { hashPassword, comparePassword, needsRehash, BCRYPT_ROUNDS } from '../../../common/bcrypt/bcrypt-pool.helper';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ConsentItemDto } from './dto/consent.dto';
import { User, UserRole } from './entities/user.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { Profile } from '../profile/entities/profile.entity';
import { AgbVersion } from '../profile/entities/agb-version.entity';
import { ConsentLog } from '../profile/entities/consent-log.entity';
import { MailService } from '../../../common/mail/mail.service';
import { encryptField, decryptField } from '../../../common/crypto/crypto.helper';
import { loadtestTokenTtlSeconds } from '../../../common/loadtest/loadtest-key';

// Fester bcrypt-Hash (Kosten wie BCRYPT_ROUNDS) fuer unbekannte Logins: gleiche Laufzeit wie bei falschem
// Passwort, sonst verraet die Antwortzeit, ob es das Konto gibt.
// Antwort von register(): identisch für neue und bestehende Adresse
const REGISTER_RESPONSE = { message: 'Wenn die Adresse gültig ist, haben wir dir eine E-Mail geschickt.' };
const DUMMY_HASH = '$2b$10$1abNKu4gkSso8IwjNmh2/O/tmPODs8NI8P/v8BFQHuCyny9pcm58u';

@Injectable()
export class AuthService {
    private readonly logger = new Logger(AuthService.name);

    constructor(
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        @InjectRepository(RefreshToken)
        private readonly refreshTokenRepository: Repository<RefreshToken>,
        @InjectRepository(Profile)
        private readonly profileRepository: Repository<Profile>,
        @InjectRepository(AgbVersion)
        private readonly agbVersionRepository: Repository<AgbVersion>,
        @InjectRepository(ConsentLog)
        private readonly consentLogRepository: Repository<ConsentLog>,
        private readonly jwtService: JwtService,
        private readonly mailService: MailService,
        private readonly eventEmitter: EventEmitter2,
    ) { }

    private generateNickname(email: string): string {
        const local = email.split('@')[0];
        const stripped = local.replace(/[^a-zA-Z0-9]/g, '');
        const truncated = stripped.slice(0, 20);
        const digits = Math.floor(1000 + Math.random() * 9000).toString();
        return (truncated + digits).toLowerCase();
    }

    private hashEmail(email: string): string {
        if (!process.env.EMAIL_SALT) throw new Error('EMAIL_SALT env var is not set');
        const salt = process.env.EMAIL_SALT;
        return crypto
            .createHash('sha256')
            .update(email.toLowerCase().trim() + salt)
            .digest('hex');
    }

    private hashToken(token: string): string {
        return crypto.createHash('sha256').update(token).digest('hex');
    }

    private generateRefreshToken(): string {
        return crypto.randomBytes(64).toString('hex');
    }

    private async generatePublicId(): Promise<string> {
        const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        for (let attempt = 0; attempt < 100; attempt++) {
            const id = Array.from({ length: 4 }, () => charset[Math.floor(Math.random() * 36)]).join('');
            const existing = await this.userRepository.findOne({ where: { public_id: id } });
            if (!existing) return id;
        }
        throw new Error('Could not generate unique public_id');
    }

    async register(dto: RegisterDto) {
        const emailHash = this.hashEmail(dto.email);

        // Gleiche Antwort und ähnliche Dauer für neue und bestehende Adresse (keine Konto-Enumeration)
        const passwordHash = await hashPassword(dto.password, BCRYPT_ROUNDS);
        const exists = await this.userRepository.findOne({
            where: { email_search_hash: emailHash },
        });
        if (exists) {
            await this.mailService.sendAccountExistsEmail(dto.email).catch((err) =>
                this.logger.warn(`Hinweismail (Adresse existiert) fehlgeschlagen: ${(err as Error).message}`));
            return REGISTER_RESPONSE;
        }

        const user = this.userRepository.create({
            email_search_hash: emailHash,
            password_hash: passwordHash,
            email: encryptField(dto.email),
            public_id: await this.generatePublicId(),
        });

        await this.userRepository.save(user);

        if (['development', 'dev', 'local'].includes(process.env.NODE_ENV ?? '')) {
            user.is_verified = true;
            user.email_verified_at = new Date();
            await this.userRepository.save(user);
        }

        const profile = this.profileRepository.create({
            user_id: user.id,
            nickname: this.generateNickname(dto.email),
            birthdate: '1990-01-01',
            is_published: false,
            onboarding_completed: false,
            updated_at: new Date(),
        });
        await this.profileRepository.save(profile);

        // Mailfehler dürfen nicht anders antworten als beim bestehenden Konto
        await this.sendVerificationEmail(user.id).catch((err) =>
            this.logger.warn(`Bestätigungsmail fehlgeschlagen: ${(err as Error).message}`));
        return REGISTER_RESPONSE;
    }

    // loadtest: Request kam mit passendem Loadtest-Schluessel → langlebiges Access-Token.
    async login(dto: LoginDto, loadtest = false) {
        let user: User | null;

        if (dto.identifier.includes('@')) {
            const emailHash = this.hashEmail(dto.identifier);
            user = await this.userRepository.findOne({
                where: { email_search_hash: emailHash },
            });
        } else {
            // Exakt, nur ohne Gross/Klein: ILike las % und _ als Platzhalter
            const profile = await this.profileRepository
                .createQueryBuilder('p')
                .where('LOWER(p.nickname) = LOWER(:nickname)', { nickname: dto.identifier })
                .getOne();
            user = profile
                ? await this.userRepository.findOne({ where: { id: profile.user_id } })
                : null;
        }

        if (!user) {
            await comparePassword(dto.password, DUMMY_HASH);
            throw new UnauthorizedException('Ungültige Zugangsdaten');
        }

        // Vergleich vor der Loesch-Pruefung, damit auch dieser Pfad gleich lange dauert
        const passwordValid = await comparePassword(dto.password, user.password_hash ?? '');

        if (user.deleted_at) {
            const daysSinceDeletion = (Date.now() - user.deleted_at.getTime()) / (1000 * 60 * 60 * 24);
            if (daysSinceDeletion > 30) {
                throw new UnauthorizedException('Ungültige Zugangsdaten');
            }
        }

        if (!passwordValid) throw new UnauthorizedException('Ungültige Zugangsdaten');

        // Gespeichert wird unten mit user.last_login.
        if (needsRehash(user.password_hash ?? '')) {
            user.password_hash = await hashPassword(dto.password, BCRYPT_ROUNDS);
        }

        if (user.deleted_at) {
            user.deleted_at = null;
        }

        // Sole source of truth for lifting an expired temp ban — there is no
        // scheduled job for this, only this login-time check and the manual
        // admin.service.ts:unbanUser() path (migrations/004 dropped the old
        // DB trigger that duplicated this rule and mislabeled manual unbans).
        if (user.is_banned) {
            if (user.ban_expires_at && user.ban_expires_at < new Date()) {
                user.is_banned = false;
                user.ban_reason = null;
                user.ban_expires_at = null;
                await this.userRepository.save(user);
            } else {
                const suffix = user.ban_expires_at ? ` bis ${user.ban_expires_at.toISOString()}` : '';
                // Passwort war richtig: Schluessel fuer Begruendung und Widerspruch (DSA Art. 17/20), kein Login
                throw new ForbiddenException({
                    message: `Ihr Account ist gesperrt${suffix}`,
                    appealToken: signAppealToken(this.jwtService, user.id),
                });
            }
        }

        // Erst nach richtigem Passwort: neuer Link geht raus (es gibt keine eigene Route zum erneuten Senden,
        // und der alte Link ist nach 24 h abgelaufen). Owner aus /setup, Admins und Seeds sind bestaetigt angelegt.
        if (!user.is_verified) {
            await this.sendVerificationEmail(user.id).catch(() => {});
            throw new ForbiddenException('E-Mail-Adresse noch nicht bestätigt. Wir haben dir einen neuen Bestätigungslink geschickt.');
        }

        const payload = { sub: user.id, role: user.role };
        const accessToken = this.jwtService.sign(payload, { expiresIn: loadtest ? loadtestTokenTtlSeconds() : '15m' });

        const rawRefreshToken = this.generateRefreshToken();
        const tokenHash = this.hashToken(rawRefreshToken);

        const refreshToken = this.refreshTokenRepository.create({
            user_id: user.id,
            token_hash: tokenHash,
            expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        });

        user.last_login = new Date();
        await this.userRepository.save(user);

        await this.profileRepository.update({ user_id: user.id }, { last_active_at: new Date() });

        await this.refreshTokenRepository.save(refreshToken);

        const currentVersions = await this.agbVersionRepository.find({ where: { is_current: true } });
        const acceptedLogs = await this.consentLogRepository.find({
            where: { user_id: user.id, accepted: true },
        });
        const acceptedVersionIds = new Set(acceptedLogs.map((l) => l.agb_version_id));
        const needsConsent = currentVersions.some((v) => !acceptedVersionIds.has(v.id));

        return { accessToken, rawRefreshToken, needsConsent };
    }

    async refresh(rawToken: string) {
        const tokenHash = this.hashToken(rawToken);

        // Entwerten und Pruefen in einem Statement: zwei gleichzeitige Refreshes mit demselben Token
        // bekommen nicht beide ein neues. query() liefert bei UPDATE [rows, rowCount].
        const [rows] = await this.refreshTokenRepository.query(
            `UPDATE refresh_tokens SET is_revoked = true
             WHERE token_hash = $1 AND is_revoked = false AND expires_at > NOW()
             RETURNING user_id`,
            [tokenHash],
        );
        const userId: string | undefined = rows[0]?.user_id;

        if (!userId) {
            // Schon entwertetes Token kommt wieder: vermutlich gestohlen → alle Sitzungen des Users beenden
            const old = await this.refreshTokenRepository.findOne({ where: { token_hash: tokenHash } });
            if (old?.is_revoked) await this.revokeAllRefreshTokens(old.user_id);
            throw new UnauthorizedException('Ungültiger Token');
        }

        const user = await this.userRepository.findOne({ where: { id: userId, deleted_at: IsNull() } });
        if (!user) throw new UnauthorizedException('User nicht gefunden');
        // Gesperrt: kein neues Access-Token (vorher pruefte nur der Login, ein eingeloggter User blieb per Refresh drin).
        // Einen abgelaufenen Zeit-Bann hebt weiter nur der Login auf.
        if (user.is_banned && (!user.ban_expires_at || user.ban_expires_at > new Date())) {
            throw new ForbiddenException('Ihr Account ist gesperrt');
        }

        const newRawToken = this.generateRefreshToken();
        const newTokenHash = this.hashToken(newRawToken);
        const newRefreshToken = this.refreshTokenRepository.create({
            user_id: user.id,
            token_hash: newTokenHash,
            expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        });
        await this.refreshTokenRepository.save(newRefreshToken);

        const payload = { sub: user.id, role: user.role };
        const accessToken = this.jwtService.sign(payload, { expiresIn: '15m' });

        return { accessToken, rawRefreshToken: newRawToken };
    }

    private async revokeAllRefreshTokens(userId: string): Promise<void> {
        await this.refreshTokenRepository.update({ user_id: userId, is_revoked: false }, { is_revoked: true });
    }

    async logout(rawToken: string) {
        const tokenHash = this.hashToken(rawToken);

        await this.refreshTokenRepository.update(
            { token_hash: tokenHash },
            { is_revoked: true },
        );

        return { message: 'Erfolgreich ausgeloggt' };
    }

    async sendVerificationEmail(userId: string) {
        const user = await this.userRepository.findOne({ where: { id: userId } });
        if (!user?.email) throw new NotFoundException('User nicht gefunden');
        const email = decryptField(user.email as Buffer)!;

        const token = crypto.randomBytes(32).toString('hex');
        const tokenHash = this.hashToken(token);

        await this.userRepository.update(userId, {
            email_verification_token: tokenHash,
            email_verification_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });

        await this.mailService.sendVerificationEmail(email, token);
        return { message: 'Verifizierungs-Email gesendet' };
    }

    async verifyEmail(token: string) {
        const tokenHash = this.hashToken(token);

        const user = await this.userRepository.findOne({
            where: {
                email_verification_token: tokenHash,
                email_verification_expires_at: MoreThan(new Date()),
                email_verified_at: IsNull(),
            },
        });

        if (!user) throw new NotFoundException('Token ungültig oder abgelaufen');

        user.email_verified_at = new Date();
        user.email_verification_token = null;
        user.email_verification_expires_at = null;
        user.is_verified = true;
        await this.userRepository.save(user);

        return { message: 'Email erfolgreich bestätigt' };
    }

    async forgotPassword(email: string) {
        const emailHash = this.hashEmail(email);
        const user = await this.userRepository.findOne({
            where: { email_search_hash: emailHash, deleted_at: IsNull() },
        });

        if (!user) return { message: 'Falls die Email existiert, wurde eine Mail gesendet' };

        const token = crypto.randomBytes(32).toString('hex');
        const tokenHash = this.hashToken(token);

        await this.userRepository.update(user.id, {
            password_reset_token: tokenHash,
            password_reset_expires_at: new Date(Date.now() + 60 * 60 * 1000),
        });

        const contactEmail = decryptField(user.email as Buffer)!;
        try {
            await this.mailService.sendPasswordResetEmail(contactEmail, token);
        } catch (err) {
            // Nur ins Log, die Antwort bleibt gleich (keine Konten-Enumeration)
            this.logger.warn(`Passwort-Reset-Mail an ${user.id} fehlgeschlagen: ${(err as Error).message}`);
        }
        return { message: 'Falls die Email existiert, wurde eine Mail gesendet' };
    }

    async resetPassword(token: string, newPassword: string) {
        const tokenHash = this.hashToken(token);

        const user = await this.userRepository.findOne({
            where: {
                password_reset_token: tokenHash,
                password_reset_expires_at: MoreThan(new Date()),
            },
        });

        if (!user) throw new NotFoundException('Token ungültig oder abgelaufen');

        user.password_hash = await hashPassword(newPassword, BCRYPT_ROUNDS);
        user.password_reset_token = null;
        user.password_reset_expires_at = null;
        await this.userRepository.save(user);
        await this.revokeAllRefreshTokens(user.id);

        return { message: 'Passwort erfolgreich geändert' };
    }

    async getAgbVersions(): Promise<AgbVersion[]> {
        return this.agbVersionRepository.find({ where: { is_current: true } });
    }

    async deleteAccount(userId: string, currentPassword?: string): Promise<{ message: string }> {
        const user = await this.userRepository.findOne({ where: { id: userId } });
        if (!user) throw new NotFoundException('User nicht gefunden');
        if (user.deleted_at) throw new BadRequestException('Account bereits gelöscht');
        // Geloeschter Owner zaehlt weiter fuer setupComplete und blockiert per one_owner-Index einen neuen
        if (user.role === UserRole.OWNER) throw new ForbiddenException('Owner-Konto kann nicht gelöscht werden');
        // Ein gestohlenes Access-Token allein reicht nicht; nur Konten ohne Passwort (Google) ohne Pruefung
        if (user.password_hash && !(await comparePassword(currentPassword ?? '', user.password_hash))) {
            throw new UnauthorizedException('Passwort ist falsch');
        }
        user.deleted_at = new Date();
        await this.revokeAllRefreshTokens(userId);
        await this.userRepository.save(user);
        this.eventEmitter.emit('user.deleted', { userId });
        return { message: 'Account erfolgreich gelöscht' };
    }

    async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<{ message: string }> {
        const user = await this.userRepository.findOne({ where: { id: userId } });
        if (!user) throw new NotFoundException('User nicht gefunden');

        const valid = await comparePassword(currentPassword, user.password_hash ?? '');
        if (!valid) throw new UnauthorizedException('Aktuelles Passwort ist falsch');

        const same = await comparePassword(newPassword, user.password_hash ?? '');
        if (same) throw new BadRequestException('Neues Passwort muss sich vom aktuellen unterscheiden');

        user.password_hash = await hashPassword(newPassword, BCRYPT_ROUNDS);
        await this.userRepository.save(user);
        await this.revokeAllRefreshTokens(userId);

        return { message: 'Passwort erfolgreich geändert' };
    }

    async changeEmail(userId: string, currentPassword: string, newEmail: string): Promise<{ message: string }> {
        const user = await this.userRepository.findOne({ where: { id: userId } });
        if (!user) throw new NotFoundException('User nicht gefunden');

        const valid = await comparePassword(currentPassword, user.password_hash ?? '');
        if (!valid) throw new UnauthorizedException('Passwort ist falsch');

        const newEmailHash = this.hashEmail(newEmail);
        const taken = await this.userRepository.findOne({ where: { email_search_hash: newEmailHash } });
        if (taken && taken.id !== userId) throw new ConflictException('Email bereits vergeben');

        // Neue Adresse gilt erst nach Bestaetigung; bis dahin kein Login, alle Sitzungen enden
        user.email = encryptField(newEmail);
        user.email_search_hash = newEmailHash;
        user.is_verified = false;
        user.email_verified_at = null;
        await this.userRepository.save(user);
        await this.revokeAllRefreshTokens(userId);
        await this.sendVerificationEmail(userId);

        return { message: 'Email geändert. Bitte bestätige die neue Adresse über den Link in der Mail.' };
    }

    async createConsents(
        userId: string,
        consents: ConsentItemDto[],
        ip: string,
    ): Promise<{ success: true }> {
        const ipHash = crypto.createHash('sha256').update(ip).digest('hex');
        const now = new Date();

        const entries = consents.map((c) =>
            this.consentLogRepository.create({
                user_id: userId,
                agb_version_id: c.agb_version_id,
                accepted: c.accepted,
                accepted_at: now,
                ip_hash: ipHash,
                withdrawn_at: null,
                withdraw_reason: null,
            }),
        );

        await this.consentLogRepository.upsert(entries, {
            conflictPaths: ['user_id', 'agb_version_id'],
            skipUpdateIfNoValuesChanged: false,
        });

        return { success: true };
    }
}