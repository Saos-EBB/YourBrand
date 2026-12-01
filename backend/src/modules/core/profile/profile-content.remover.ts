import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ModuleBroker, type RemovalResult } from '../../shared/broker/module-broker';

const FIELDS = { 'profile.bio': 'bio', 'profile.city': 'city', 'profile.nickname': 'nickname' } as const;

// Entfernt nach einem Moderationsurteil einen Profil-Freitext (refId = profiles.id) und gibt
// den alten Text zurueck: nach einem erfolgreichen Widerspruch kommt er zurueck (DSA Art. 20).
// Der Nickname ist Pflicht und eindeutig: er wird durch "nutzer-xxxxxxxx" ersetzt und nur
// zurueckgesetzt, wenn ihn inzwischen niemand anders hat und die Person ihn nicht geaendert hat.
@Injectable()
export class ProfileContentRemover implements OnModuleInit {
    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        private readonly broker: ModuleBroker,
    ) { }

    onModuleInit(): void {
        for (const [surface, column] of Object.entries(FIELDS)) {
            this.broker.provideContentRemoval(surface, (id) => this.remove(id, column), (id, prev) => this.restore(id, column, prev));
        }
    }

    private async remove(profileId: string, column: (typeof FIELDS)[keyof typeof FIELDS]): Promise<RemovalResult> {
        const replacement = column === 'nickname' ? `'nutzer-' || substr(md5(random()::text || p.id::text), 1, 8)` : 'NULL';
        // Alter Wert aus derselben Zeile vor dem Update (Unterabfrage sieht den alten Stand)
        const [rows] = await this.dataSource.query(
            `UPDATE profiles p SET ${column} = ${replacement}
               FROM (SELECT id, ${column} AS old FROM profiles WHERE id = $1 FOR UPDATE) o
              WHERE p.id = o.id AND o.old IS NOT NULL
          RETURNING o.old`,
            [profileId],
        );
        const row = Array.isArray(rows) ? rows[0] : undefined;
        return row ? { removed: true, previous: row.old } : { removed: false };
    }

    private async restore(profileId: string, column: (typeof FIELDS)[keyof typeof FIELDS], previous: string | null): Promise<boolean> {
        if (previous === null) return false;
        const guard = column === 'nickname'
            ? `p.nickname LIKE 'nutzer-%' AND NOT EXISTS (SELECT 1 FROM profiles x WHERE x.nickname = $2 AND x.id <> p.id)`
            : `p.${column} IS NULL`;
        const [rows] = await this.dataSource.query(
            `UPDATE profiles p SET ${column} = $2 WHERE p.id = $1 AND ${guard} RETURNING p.id`,
            [profileId, previous],
        );
        return Array.isArray(rows) && rows.length > 0;
    }
}
