import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ModuleBroker } from '../../shared/broker/module-broker';

// Entfernt nach einem Moderationsurteil einen Aushang (refId = board_posts.id), weich:
// nach einem erfolgreichen Widerspruch ist er wieder da (falls noch nicht abgelaufen).
@Injectable()
export class BoardContentRemover implements OnModuleInit {
    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        private readonly broker: ModuleBroker,
    ) { }

    onModuleInit(): void {
        this.broker.provideContentRemoval(
            'board.post',
            async (postId) => {
                const [rows] = await this.dataSource.query(
                    `UPDATE board_posts SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
                    [postId],
                );
                return { removed: Array.isArray(rows) && rows.length > 0 };
            },
            async (postId) => {
                const [rows] = await this.dataSource.query(
                    `UPDATE board_posts SET deleted_at = NULL WHERE id = $1 AND deleted_at IS NOT NULL RETURNING id`,
                    [postId],
                );
                return Array.isArray(rows) && rows.length > 0;
            },
        );
    }
}
