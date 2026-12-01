import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { RedisModule } from './common/redis/redis.module';
import { QueueModule } from './common/queue/queue.module';
import { MailModule } from './common/mail/mail.module';
import {
    MEDIA_PROCESSING_QUEUE,
    AUTO_SUSPEND_QUEUE,
    MEDIA_TICKET_QUEUE,
    GDPR_EXPORT_QUEUE,
    SHOP_INVOICE_QUEUE,
    SAFEGUARD_EVAL_QUEUE,
    DEFAULT_JOB_OPTIONS,
} from './common/queue/queue.constants';
import { SystemSettingsService } from './modules/core/system-settings/system-settings.service';
import { SystemSetting } from './modules/core/system-settings/entities/system-setting.entity';
import { NotificationsService } from './modules/core/notifications/notifications.service';
import { Notification } from './modules/core/notifications/entities/notification.entity';
import { NotificationSettings } from './modules/core/notifications/entities/notification-settings.entity';
import { MediaUpload } from './modules/core/media/entities/media-upload.entity';
import { Strike } from './modules/core/moderation/entities/strike.entity';
import { User } from './modules/core/auth/entities/user.entity';
import { MediaProcessor } from './modules/core/media/media.processor';
import { AutoSuspendProcessor } from './modules/core/moderation/auto-suspend.processor';
import { MediaTicketProcessor } from './modules/core/moderation/media-ticket.processor';
import { GdprExportProcessor } from './modules/core/gdpr/gdpr-export.processor';
import { ShopInvoiceProcessor } from './modules/core/shop/shop-invoice.processor';
import { SafeguardEvalProcessor } from './modules/core/safeguard/safeguard-eval.processor';
import appConfig from './config/app.config';
import databaseConfig from './config/database.config';

// Deliberately its own root module, NOT AppModule. If the worker booted
// AppModule, every @Processor provider registered in a feature module would
// also be instantiated by the API process (main.ts also boots AppModule) —
// both processes would then pull jobs off the same queues. Same entities/
// services/helpers as the API (same codebase, same src/), just a leaner,
// HTTP-free module graph: no controllers, no guards, no gateways.
@Module({
    imports: [
        ConfigModule.forRoot({
            isGlobal: true,
            load: [appConfig, databaseConfig],
            envFilePath: '.env',
        }),
        // Each app instance (API, worker) is its own Nest application — Nest's
        // "global" providers only reach modules within the same instance, so
        // this needs its own forRoot() even though AppModule also has one.
        EventEmitterModule.forRoot(),
        TypeOrmModule.forRootAsync({
            imports: [ConfigModule],
            useFactory: (configService: ConfigService) => ({
                type: 'postgres',
                host: configService.get('database.host'),
                port: configService.get<number>('database.port'),
                database: configService.get('database.name'),
                username: configService.get('database.user'),
                password: configService.get('database.password'),
                // Worker darf laenger (GDPR-Export, Rechnungen), aber nicht unbegrenzt; siehe app.module.ts.
                extra: {
                    max: configService.get<number>('database.poolMax'),
                    statement_timeout: 120_000,
                    idle_in_transaction_session_timeout: 60_000,
                },
                entities: [__dirname + '/**/*.entity{.ts,.js}'],
                synchronize: false,
                logging: configService.get('app.nodeEnv') === 'development',
            }),
            inject: [ConfigService],
        }),
        TypeOrmModule.forFeature([MediaUpload, User, SystemSetting, Notification, NotificationSettings, Strike]),
        RedisModule,
        QueueModule,
        MailModule,
        BullModule.registerQueue(
            { name: MEDIA_PROCESSING_QUEUE, defaultJobOptions: DEFAULT_JOB_OPTIONS },
            { name: AUTO_SUSPEND_QUEUE, defaultJobOptions: DEFAULT_JOB_OPTIONS },
            { name: MEDIA_TICKET_QUEUE, defaultJobOptions: DEFAULT_JOB_OPTIONS },
            { name: GDPR_EXPORT_QUEUE, defaultJobOptions: DEFAULT_JOB_OPTIONS },
            // Bekommt nur Jobs, wenn das Modul shop an ist (sonst reiht niemand ein)
            { name: SHOP_INVOICE_QUEUE, defaultJobOptions: DEFAULT_JOB_OPTIONS },
            // Bekommt nur Jobs, wenn das Modul safeguard an ist und JEV eingerichtet ist
            { name: SAFEGUARD_EVAL_QUEUE, defaultJobOptions: DEFAULT_JOB_OPTIONS },
        ),
    ],
    // SystemSettingsService/NotificationsService directly instead of importing
    // SystemSettingsModule/NotificationsModule — both also provide JwtGuard,
    // which needs JwtService (SharedJwtModule, API-only). The worker has no
    // HTTP surface, so it only needs the services themselves. MailModule has
    // no guard, safe to import as-is.
    providers: [
        MediaProcessor, AutoSuspendProcessor, MediaTicketProcessor, GdprExportProcessor, ShopInvoiceProcessor, SafeguardEvalProcessor,
        SystemSettingsService, NotificationsService,
    ],
})
export class WorkerModule { }
