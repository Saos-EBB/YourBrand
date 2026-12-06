import { Module } from '@nestjs/common';
import { MailOutboxSender } from './mail-outbox.sender';
import { MailService } from './mail.service';

// MailOutboxSender laeuft per @Cron nur dort, wo ScheduleModule geladen ist (API-Prozess, nicht der Worker)
@Module({
    providers: [MailService, MailOutboxSender],
    exports: [MailService],
})
export class MailModule { }
