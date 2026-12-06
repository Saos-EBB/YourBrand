import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { CronLockService } from '../../../../common/redis/cron-lock.service';
import type { PrivacyHook } from '../../../../common/privacy/privacy-hook';
import { PRIVACY_HOOKS } from '../../../../common/privacy/privacy-hooks.registry';

@Injectable()
export class PseudonymizationTask {
    private readonly logger = new Logger(PseudonymizationTask.name);
    // Datenschutz-Hooks der Module (common/privacy); als Feld, damit Tests sie ersetzen koennen
    hooks: readonly PrivacyHook[] = PRIVACY_HOOKS;

    constructor(
        private readonly dataSource: DataSource,
        private readonly cronLock: CronLockService,
    ) {}

    @Cron('0 2 * * *')
    async run() {
        await this.cronLock.runOnce('pseudonymization', 60 * 60_000, async () => {
            const rows: { id: string }[] = await this.dataSource.query(
                'SELECT id FROM users_pending_pseudonymization',
            );

            let count = 0;
            for (const { id } of rows) {
                try {
                    // Eine Transaktion je Konto: erst die Module (deleteUser), dann der Grabstein.
                    // Scheitert ein Schritt, bleibt das Konto unveraendert und kommt im naechsten Lauf wieder.
                    await this.dataSource.transaction(async (manager) => {
                        for (const hook of this.hooks) await hook.deleteUser?.(id, manager);
                        await manager.query('SELECT pseudonymize_user($1)', [id]);
                    });
                    count++;
                } catch (err) {
                    this.logger.error(`Pseudonymization failed for user ${id}`, err);
                }
            }

            this.logger.log(`Pseudonymized ${count} user(s)`);
        });
    }
}
