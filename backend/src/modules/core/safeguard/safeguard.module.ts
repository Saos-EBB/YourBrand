import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import {
  SAFEGUARD_EVAL_QUEUE,
  DEFAULT_JOB_OPTIONS,
} from '../../../common/queue/queue.constants';
import { SafeguardFlagsService } from './safeguard-flags.service';
import { SafeguardIntakeService } from './safeguard-intake.service';
import { SafeguardCasesService } from './safeguard-cases.service';
import { SafeguardController } from './safeguard.controller';
import { ModerationModule } from '../moderation/moderation.module';
import { AdminModule } from '../admin/admin.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { JwtGuard } from '../../../common/guards/jwt.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { OwnerGuard } from '../../../common/guards/owner.guard';
import { JwtAllowBannedGuard } from '../../../common/guards/jwt-allow-banned.guard';
import { SafeguardAppealsService } from './safeguard-appeals.service';
import { SafeguardTransparencyService } from './safeguard-transparency.service';

// Schutz-Moderation, pro Mandant an/aus (modules.safeguard, Teile in tenant.json
// "safeguard"). Kennt keine anderen Feature-Module: Meldungen und oeffentliche Inhalte
// kommen als Events, den Chat-Ausschnitt liefert der Broker. Die Einstufung durch JEV
// laeuft im Worker (SafeguardEvalProcessor, registriert in worker.module.ts).
@Module({
  imports: [
    BullModule.registerQueue({
      name: SAFEGUARD_EVAL_QUEUE,
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    }),
    // Basis-Module (immer an): Strikes, Sperren, Benachrichtigungen
    ModerationModule,
    AdminModule,
    NotificationsModule,
  ],
  controllers: [SafeguardController],
  providers: [
    SafeguardFlagsService,
    SafeguardIntakeService,
    SafeguardCasesService,
    SafeguardAppealsService,
    SafeguardTransparencyService,
    JwtGuard,
    JwtAllowBannedGuard,
    RolesGuard,
    OwnerGuard,
  ],
})
export class SafeguardModule {}
