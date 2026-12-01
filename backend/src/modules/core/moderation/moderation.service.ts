import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Report } from './entities/report.entity';
import { Strike } from './entities/strike.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { User } from '../auth/entities/user.entity';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CreateReportDto } from './dto/create-report.dto';
import { CreateReviewDto } from './dto/create-review.dto';
import { CreateStrikeDto, StrikeType } from './dto/create-strike.dto';
import { AUTO_SUSPEND_QUEUE } from '../../../common/queue/queue.constants';
import { BanListService } from '../../../common/redis/ban-list.service';
import { AppEvents, ReportCreatedEvent } from '../../shared/events/app-events';

@Injectable()
export class ModerationService {
    constructor(
        @InjectRepository(Report)
        private readonly reportRepository: Repository<Report>,
        @InjectRepository(Strike)
        private readonly strikeRepository: Repository<Strike>,
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        @InjectDataSource()
        private readonly dataSource: DataSource,
        private readonly eventEmitter: EventEmitter2,
        @InjectQueue(AUTO_SUSPEND_QUEUE)
        private readonly autoSuspendQueue: Queue,
        private readonly banList: BanListService,
        private readonly notifications: NotificationsService,
    ) { }

    async createReport(reporterId: string, dto: CreateReportDto) {
        if (reporterId === dto.reported_user_id) {
            throw new BadRequestException('Eigene Person kann nicht gemeldet werden');
        }

        // Eine offene Meldung je Paar: weitere Meldungen derselben Person
        // erzeugen weder Ticket noch neuen Auto-Suspend-Lauf.
        const open = await this.reportRepository.findOne({
            where: { reporter_id: reporterId, reported_user_id: dto.reported_user_id, status: 'open', deleted_at: IsNull() },
        });
        if (open) return open;

        // Gemeldete Person muss existieren (sonst FK-Fehler = 500), die Nachricht
        // aus einer Konversation des Melders stammen.
        const reported = await this.userRepository.findOne({ where: { id: dto.reported_user_id }, select: { id: true } });
        if (!reported) throw new NotFoundException('Benutzer nicht gefunden');
        if (dto.message_id) {
            const [msg] = await this.dataSource.query(
                `SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id
                  WHERE m.id = $1 AND (c.user_a_id = $2 OR c.user_b_id = $2)`,
                [dto.message_id, reporterId],
            );
            if (!msg) throw new NotFoundException('Nachricht nicht gefunden');
        }

        const report = this.reportRepository.create({
            reporter_id: reporterId,
            reported_user_id: dto.reported_user_id,
            message_id: dto.message_id ?? null,
            reason: dto.reason,
            description: dto.description ?? null,
            status: 'open',
            intent_category: null,
            reviewed_by: null,
            reviewed_at: null,
        });

        const saved = await this.reportRepository.save(report);

        this.eventEmitter.emit('ticket.new', {});
        // safeguard (falls an) wertet die Meldung aus; ohne Zuhoerer passiert nichts
        this.eventEmitter.emit(AppEvents.reportCreated, {
            reportId: saved.id,
            reporterId,
            reportedUserId: dto.reported_user_id,
            messageId: dto.message_id ?? null,
            reason: dto.reason,
            description: dto.description ?? null,
        } satisfies ReportCreatedEvent);

        await this.autoSuspendQueue.add('check-auto-suspend', {
            reportedUserId: dto.reported_user_id,
            reportId: saved.id,
        });

        return saved;
    }

    // These three back @Roles('admin') routes — a platform-wide moderation
    // queue, not "reports/strikes I personally filed/received". Used to
    // filter on the calling admin's own id (copy-paste from a likely
    // earlier self-service version), so an admin only ever saw their own.
    async getReports() {
        return this.reportRepository.find({
            order: { created_at: 'DESC' },
        });
    }

    async getReport(reportId: string) {
        const report = await this.reportRepository.findOne({ where: { id: reportId } });

        if (!report) throw new NotFoundException('Meldung nicht gefunden');
        return report;
    }

    async getStrikes() {
        return this.strikeRepository.find({
            order: { created_at: 'DESC' },
        });
    }

    // Ueber die API immer mit Meldung; intern (Schutz-Moderation bei oeffentlichen Inhalten) auch ohne
    // notify: Person benachrichtigen (mit Link zur Begruendung). Die Schutz-Moderation schickt ihre eigene.
    async createStrike(adminId: string, dto: Omit<CreateStrikeDto, 'report_id'> & { report_id?: string | null }, opts: { notify?: boolean } = {}) {
        const user = await this.userRepository.findOne({ where: { id: dto.user_id } });
        if (!user) throw new NotFoundException('Benutzer nicht gefunden');

        if (dto.report_id) {
            const report = await this.reportRepository.findOne({ where: { id: dto.report_id } });
            if (!report) throw new NotFoundException('Meldung nicht gefunden');
        }

        if (dto.type === StrikeType.TEMP && !dto.expires_at) {
            throw new BadRequestException('expires_at ist erforderlich bei temporärem Strike');
        }
        if (dto.type === StrikeType.PERMANENT && dto.expires_at) {
            throw new BadRequestException('expires_at darf nicht gesetzt sein bei permanentem Strike');
        }

        const strike = this.strikeRepository.create({
            user_id: dto.user_id,
            report_id: dto.report_id ?? null,
            issued_by: adminId,
            type: dto.type,
            reason: dto.reason,
            expires_at: dto.expires_at ?? null,
        });
        await this.strikeRepository.save(strike);

        if (dto.type === StrikeType.TEMP || dto.type === StrikeType.PERMANENT) {
            user.is_banned = true;
            user.ban_reason = dto.reason;
            user.ban_expires_at = dto.expires_at ?? null;
            await this.userRepository.save(user);
            await this.banList.ban(dto.user_id, user.ban_expires_at);
        }

        if (opts.notify !== false) {
            if (dto.type === StrikeType.PERMANENT) await this.notifications.notifyBanPermanent(dto.user_id, dto.reason, strike.id);
            else if (dto.type === StrikeType.TEMP) await this.notifications.notifyBanTemp(dto.user_id, dto.reason, new Date(dto.expires_at!), strike.id);
            else await this.notifications.notifyWarning(dto.user_id, dto.reason, strike.id);
        }

        return strike;
    }

    async reviewReport(adminId: string, reportId: string, dto: CreateReviewDto) {
        const report = await this.reportRepository.findOne({ where: { id: reportId } });
        if (!report) throw new NotFoundException('Meldung nicht gefunden');
        if (report.status === 'closed') throw new ForbiddenException('Meldung ist bereits geschlossen');

        report.status = dto.status;
        report.intent_category = dto.intent_category ?? null;
        report.reviewed_by = adminId;
        report.reviewed_at = new Date();

        return this.reportRepository.save(report);
    }
}
