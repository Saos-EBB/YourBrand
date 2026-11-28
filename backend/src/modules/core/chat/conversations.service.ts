import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Conversation } from './entities/conversation.entity';

@Injectable()
export class ConversationsService {
    constructor(
        @InjectRepository(Conversation)
        private readonly conversationRepo: Repository<Conversation>,
    ) { }

    // Single source of truth for "these two users need a conversation" — contact-request
    // acceptance, swipe matches and admin direct chats each used to run their own,
    // slightly different existence check (see docs/audit.html, Fund "Konkurrierendes
    // Datenmodell"). user_a_id/user_b_id order doesn't matter here:
    // trg_conversations_sort_users normalizes it on INSERT.
    async getOrCreate(
        userIdA: string,
        userIdB: string,
        opts: { contactRequestId?: string } = {},
    ): Promise<Conversation> {
        const existing = await this.conversationRepo
            .createQueryBuilder('c')
            .where(
                '(c.user_a_id = :a AND c.user_b_id = :b) OR (c.user_a_id = :b AND c.user_b_id = :a)',
                { a: userIdA, b: userIdB },
            )
            .getOne();

        if (existing) {
            // Reviving a soft- or fully-deleted conversation reuses the same row
            // instead of creating a duplicate pair (uq_conversation_users).
            // Von beiden geloescht (purged_at): der alte Verlauf kommt nicht zurueck.
            // Gemeldete Nachrichten bleiben fuer die Moderation, aber als geloescht
            // (Inhalt geht nicht mehr raus); alle anderen werden entfernt.
            if (existing.purged_at) {
                await this.conversationRepo.manager.transaction(async (m) => {
                    await m.query(
                        `UPDATE messages SET is_deleted = true, deleted_at = COALESCE(deleted_at, now())
                          WHERE conversation_id = $1 AND id IN (SELECT message_id FROM reports WHERE message_id IS NOT NULL)`,
                        [existing.id],
                    );
                    await m.query(
                        `DELETE FROM messages
                          WHERE conversation_id = $1 AND id NOT IN (SELECT message_id FROM reports WHERE message_id IS NOT NULL)`,
                        [existing.id],
                    );
                });
                existing.last_message_at = null;
            }
            existing.deleted_at_a = null;
            existing.deleted_at_b = null;
            existing.purged_at = null;
            if (opts.contactRequestId) existing.contact_request_id = opts.contactRequestId;
            return this.conversationRepo.save(existing);
        }

        const conversation = this.conversationRepo.create({
            user_a_id: userIdA,
            user_b_id: userIdB,
            contact_request_id: opts.contactRequestId ?? null,
        });
        return this.conversationRepo.save(conversation);
    }
}
