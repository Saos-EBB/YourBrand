import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ModuleBroker, MessageContext } from '../../shared/broker/module-broker';

// Bietet ueber den Broker die Nachrichten um eine gemeldete Nachricht herum an
// (safeguard wertet Meldungen damit aus, ohne die Chat-Tabellen zu kennen).
// Nur der Ausschnitt, nie der ganze Verlauf.
@Injectable()
export class MessageContextProvider implements OnModuleInit {
    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        private readonly broker: ModuleBroker,
    ) { }

    onModuleInit(): void {
        this.broker.provideMessageContext((messageId, around) => this.load(messageId, around));
        // Nach einem Moderationsurteil: Nachricht fuer beide Seiten ausblenden (wie Loeschen durch den Absender)
        this.broker.provideContentRemoval(
            'chat',
            async (messageId) => {
                const [rows] = await this.dataSource.query(
                    `UPDATE messages SET is_deleted = true, deleted_at = COALESCE(deleted_at, now())
                      WHERE id = $1 AND is_deleted = false RETURNING id`,
                    [messageId],
                );
                return { removed: Array.isArray(rows) && rows.length > 0 };
            },
            // Nach erfolgreichem Widerspruch: wieder sichtbar, solange der Inhalt nicht endgueltig geloescht ist
            async (messageId) => {
                const [rows] = await this.dataSource.query(
                    `UPDATE messages SET is_deleted = false, deleted_at = NULL
                      WHERE id = $1 AND is_deleted = true AND purged_at IS NULL RETURNING id`,
                    [messageId],
                );
                return Array.isArray(rows) && rows.length > 0;
            },
        );
    }

    async load(messageId: string, around: number): Promise<MessageContext | null> {
        const [conv] = await this.dataSource.query(
            `SELECT c.id, c.user_a_id, c.user_b_id, m.sent_at
               FROM messages m JOIN conversations c ON c.id = m.conversation_id
              WHERE m.id = $1`,
            [messageId],
        );
        if (!conv) return null;
        const n = Math.max(0, Math.min(around, 50));
        // Beide Haelften ueber idx_msg_conversation (conversation_id, sent_at DESC)
        const rows: { id: string; sender_id: string; content: string | null; type: string; sent_at: Date }[] = await this.dataSource.query(
            `SELECT * FROM (
                (SELECT id, sender_id, content, type::text AS type, sent_at FROM messages
                  WHERE conversation_id = $1 AND (sent_at, id) < ($2::timestamptz, $3::uuid)
                  ORDER BY sent_at DESC, id DESC LIMIT $4)
                UNION ALL
                (SELECT id, sender_id, content, type::text AS type, sent_at FROM messages
                  WHERE conversation_id = $1 AND (sent_at, id) >= ($2::timestamptz, $3::uuid)
                  ORDER BY sent_at, id LIMIT $4 + 1)
             ) x ORDER BY sent_at, id`,
            [conv.id, conv.sent_at, messageId, n],
        );
        return {
            conversationId: conv.id,
            participants: [conv.user_a_id, conv.user_b_id],
            messages: rows.map((r) => ({ id: r.id, senderId: r.sender_id, text: r.content, type: r.type, sentAt: r.sent_at })),
        };
    }
}
