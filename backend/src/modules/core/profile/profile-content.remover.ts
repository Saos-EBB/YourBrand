import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ModuleBroker } from '../../shared/broker/module-broker';

// Entfernt nach einem Moderationsurteil einen Profil-Freitext (refId = profiles.id).
// Der Nickname ist Pflicht und eindeutig: er wird durch "nutzer-xxxxxxxx" ersetzt.
@Injectable()
export class ProfileContentRemover implements OnModuleInit {
    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        private readonly broker: ModuleBroker,
    ) { }

    onModuleInit(): void {
        this.broker.provideContentRemoval('profile.bio', (id) => this.update(id, `bio = NULL`, `bio IS NOT NULL`));
        this.broker.provideContentRemoval('profile.city', (id) => this.update(id, `city = NULL`, `city IS NOT NULL`));
        this.broker.provideContentRemoval('profile.nickname', (id) =>
            this.update(id, `nickname = 'nutzer-' || substr(md5(random()::text || id::text), 1, 8)`, `true`),
        );
    }

    private async update(profileId: string, set: string, where: string): Promise<boolean> {
        const [rows] = await this.dataSource.query(`UPDATE profiles SET ${set} WHERE id = $1 AND ${where} RETURNING id`, [profileId]);
        return Array.isArray(rows) && rows.length > 0;
    }
}
