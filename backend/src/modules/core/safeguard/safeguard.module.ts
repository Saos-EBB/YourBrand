import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { SAFEGUARD_EVAL_QUEUE, DEFAULT_JOB_OPTIONS } from '../../../common/queue/queue.constants';
import { SafeguardFlagsService } from './safeguard-flags.service';
import { SafeguardIntakeService } from './safeguard-intake.service';

// Schutz-Moderation, pro Mandant an/aus (modules.safeguard, Teile in tenant.json
// "safeguard"). Kennt keine anderen Feature-Module: Meldungen und oeffentliche Inhalte
// kommen als Events, den Chat-Ausschnitt liefert der Broker. Die Einstufung durch JEV
// laeuft im Worker (SafeguardEvalProcessor, registriert in worker.module.ts).
@Module({
    imports: [BullModule.registerQueue({ name: SAFEGUARD_EVAL_QUEUE, defaultJobOptions: DEFAULT_JOB_OPTIONS })],
    providers: [SafeguardFlagsService, SafeguardIntakeService],
})
export class SafeguardModule { }
