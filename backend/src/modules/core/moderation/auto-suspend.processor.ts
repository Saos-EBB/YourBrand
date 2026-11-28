import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Strike } from './entities/strike.entity';
import { User, UserRole } from '../auth/entities/user.entity';
import { StrikeType } from './dto/create-strike.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { MailService } from '../../../common/mail/mail.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { decryptEmail } from '../../../common/crypto/crypto.helper';
import { AUTO_SUSPEND_QUEUE } from '../../../common/queue/queue.constants';
import { BanListService } from '../../../common/redis/ban-list.service';

const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000';
// Automatisch nur auf Zeit sperren: Meldungen lassen sich mit Zweitkonten
// sammeln, die endgueltige Entscheidung trifft ein Mensch (Admin-Bereich).
const AUTO_SUSPEND_HOURS = 72;
// Nur Meldungen von bestaetigten Konten ab diesem Alter zaehlen (P4B-3); ueberschreibbar ueber die
// Systemeinstellung auto_suspend_min_reporter_age_days (wie auto_suspend_threshold).
const MIN_REPORTER_AGE_DAYS = 7;

interface CheckAutoSuspendJob {
    reportedUserId: string;
    reportId: string;
}

// Registered as a provider ONLY in WorkerModule — never in ModerationModule.
// Every step below is guarded so a BullMQ retry (which re-runs process()
// from scratch) can't double-ban, double-strike, or silently skip the
// strike/notify/mail steps just because the ban already landed on a prior
// attempt — the old inline version's `if (user.is_banned) return` would
// have done exactly that on retry.
@Processor(AUTO_SUSPEND_QUEUE)
export class AutoSuspendProcessor extends WorkerHost {
    private readonly logger = new Logger(AutoSuspendProcessor.name);

    constructor(
        @InjectRepository(Strike)
        private readonly strikeRepository: Repository<Strike>,
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        @InjectDataSource()
        private readonly dataSource: DataSource,
        private readonly notificationsService: NotificationsService,
        private readonly mailService: MailService,
        private readonly eventEmitter: EventEmitter2,
        private readonly systemSettingsService: SystemSettingsService,
        private readonly banList: BanListService,
    ) {
        super();
    }

    async process(job: Job<CheckAutoSuspendJob>): Promise<void> {
        const { reportedUserId, reportId } = job.data;

        const threshold = await this.systemSettingsService.getNumber('auto_suspend_threshold', 10);

        const minAgeDays = await this.systemSettingsService.getNumber('auto_suspend_min_reporter_age_days', MIN_REPORTER_AGE_DAYS);

        const result = await this.dataSource.query<[{ count: string }]>(
            `SELECT COUNT(DISTINCT r.reporter_id) AS count
             FROM reports r
             JOIN users ru ON ru.id = r.reporter_id
             WHERE r.reported_user_id = $1
               AND r.status = 'open'
               AND r.deleted_at IS NULL
               AND ru.deleted_at IS NULL
               AND ru.is_verified = true
               AND ru.created_at <= NOW() - make_interval(days => $2::int)`,
            [reportedUserId, minAgeDays],
        );

        if (parseInt(result[0]?.count ?? '0', 10) < threshold) return;

        const user = await this.userRepository.findOne({ where: { id: reportedUserId } });
        if (!user) return;
        // Owner und Admins nie automatisch sperren (sonst sperren zehn
        // Zweitkonten den einzigen Owner aus); die Meldungen bleiben offen
        // in der Moderation.
        if (user.role === UserRole.OWNER || user.role === UserRole.ADMIN) {
            this.logger.warn(`Auto-Suspend fuer ${reportedUserId} uebersprungen (Rolle ${user.role}), bleibt fuer die Moderation`);
            return;
        }

        // Bei Retry: dieselbe Sperre wiederverwenden statt die Frist zu verlaengern
        let strike = await this.strikeRepository.findOne({
            where: { report_id: reportId, issued_by: SYSTEM_USER_ID, type: StrikeType.TEMP },
        });
        const expiresAt = strike?.expires_at ?? new Date(Date.now() + AUTO_SUSPEND_HOURS * 3600 * 1000);

        if (!user.is_banned) {
            user.is_banned      = true;
            user.ban_reason     = `Automatische Sperre: ${threshold} unabhängige Meldungen eingegangen.`;
            user.ban_expires_at = expiresAt;
            await this.userRepository.save(user);
            await this.banList.ban(reportedUserId, expiresAt);
            this.eventEmitter.emit('user.banned', { userId: reportedUserId });
        }

        // Scoped to this report + SYSTEM_USER_ID so a retry doesn't skip the
        // strike just because an unrelated admin-issued strike already
        // exists for the same report.
        if (!strike) {
            strike = this.strikeRepository.create({
                user_id:    reportedUserId,
                report_id:  reportId,
                issued_by:  SYSTEM_USER_ID,
                type:       StrikeType.TEMP,
                reason:     `Auto-Suspend: ${threshold} offene Reports von verschiedenen Nutzern.`,
                expires_at: expiresAt,
            });
            await this.strikeRepository.save(strike);
        }

        // Notification/mail stay best-effort (swallowed on failure, like
        // before) — a duplicate notification or email on retry is a minor
        // annoyance, not a correctness bug, unlike a missing ban or strike.
        try {
            await this.notificationsService.notifyBanTemp(reportedUserId, 'Auto-Suspend', expiresAt);
        } catch (err) {
            this.logger.error(`Auto-Suspend-Notification an ${reportedUserId} fehlgeschlagen`, err);
        }

        const email = decryptEmail(user.email as Buffer | null);
        if (email) {
            try {
                await this.mailService.sendAutoSuspendEmail(email);
            } catch (err) {
                this.logger.error(`Auto-Suspend-E-Mail an ${reportedUserId} fehlgeschlagen`, err);
            }
        }
    }
}
