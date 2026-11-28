import {
    BadRequestException,
    ForbiddenException,
    Inject,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, MoreThan, Repository } from 'typeorm';
import Redis from 'ioredis';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { REDIS_CLIENT } from '../../../common/redis/redis.constants';
import { dropDeck } from './deck-cache';
import { DECK_EXCLUDE_SQL } from './matching.service';
import { redisOr } from '../../../common/redis/redis-fail-open';
import { Swipe, SwipeAction } from './entities/swipe.entity';
import { Match } from './entities/match.entity';
import { ConversationsService } from '../chat/conversations.service';
import { Profile } from '../profile/entities/profile.entity';
import { Subscription } from '../payment/entities/subscription.entity';
import { SwipeDto } from './dto/swipe.dto';
import { isModuleEnabled } from '../../../common/tenant/tenant-config.loader';

const FREE_SWIPE_LIMIT = 20;
// Tageszaehler (UTC-Tag) in Redis: DELETE /discover/swipes loescht die Zeilen
// in swipes, der Zaehler bleibt. Zaehlt also auch zurueckgesetzte Swipes.
const SWIPE_COUNT_TTL_S = 2 * 24 * 60 * 60;
const swipeCountKey = (userId: string) => `swipes:count:${userId}:${new Date().toISOString().slice(0, 10)}`;

@Injectable()
export class SwipeService {
    constructor(
        @InjectRepository(Swipe)
        private readonly swipeRepo: Repository<Swipe>,
        @InjectRepository(Match)
        private readonly matchRepo: Repository<Match>,
        private readonly conversationsService: ConversationsService,
        @InjectRepository(Profile)
        private readonly profileRepo: Repository<Profile>,
        @InjectRepository(Subscription)
        private readonly subscriptionRepo: Repository<Subscription>,
        @InjectDataSource()
        private readonly dataSource: DataSource,
        @Inject(REDIS_CLIENT)
        private readonly redis: Redis,
        private readonly eventEmitter: EventEmitter2,
    ) {}

    async swipe(
        swiperId: string,
        dto: SwipeDto,
    ): Promise<{ matched: boolean; conversation_id: string | null; pending_caretaker?: boolean }> {
        if (swiperId === dto.target_user_id) {
            throw new BadRequestException('Cannot swipe yourself.');
        }

        // Dieselbe Sichtbarkeit wie das Deck: veroeffentlicht, nicht gebannt/geloescht,
        // kein enhanced_protection/vulnerable_flag, keine Blockierung ($1 = Betrachter)
        const targetVisible = await this.dataSource.query(
            `SELECT 1
               FROM profiles p
               JOIN users u ON u.id = p.user_id AND u.is_banned = false AND u.deleted_at IS NULL
              WHERE p.user_id = $2 AND p.is_published = true${DECK_EXCLUDE_SQL}
              LIMIT 1`,
            [swiperId, dto.target_user_id],
        );
        if (!targetVisible.length) throw new NotFoundException('User not found.');

        await this.enforceSwipeLimit(swiperId);

        // Upsert the swipe (re-swiping overwrites previous decision)
        await this.dataSource.query(
            `INSERT INTO swipes (swiper_id, swiped_id, action, swiped_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (swiper_id, swiped_id)
             DO UPDATE SET action = EXCLUDED.action, swiped_at = NOW()`,
            [swiperId, dto.target_user_id, dto.action],
        );
        if (dto.action !== SwipeAction.LIKE) {
            return { matched: false, conversation_id: null };
        }

        // Check mutual like
        const theyLikedMe = await this.swipeRepo.findOne({
            where: {
                swiper_id: dto.target_user_id,
                swiped_id: swiperId,
                action: SwipeAction.LIKE,
            },
            select: { id: true },
        });

        if (!theyLikedMe) {
            return { matched: false, conversation_id: null };
        }

        // Blockierung in irgendeine Richtung: kein Match, keine Unterhaltung
        const [blocked] = await this.dataSource.query(
            `SELECT 1 FROM blocks
              WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)
              LIMIT 1`,
            [swiperId, dto.target_user_id],
        );
        if (blocked) return { matched: false, conversation_id: null };

        // Betreuung (Modul caretaker), wie ChatService.acceptRequest: Ist eine
        // Seite schutzbeduerftig mit aktiver Betreuung (can_set_protection),
        // entsteht statt Match und Unterhaltung eine Anfrage an sie, deren Ja
        // schon steht (gegenseitiges Like) und die die Betreuung freigibt
        // (CareService.decide legt dann die Unterhaltung an).
        if (isModuleEnabled('caretaker')) {
            const [protectedRow] = await this.dataSource.query<{ user_id: string }[]>(
                `SELECT ma.user_id FROM managed_accounts ma JOIN users u ON u.id = ma.user_id
                  WHERE ma.user_id = ANY($1::uuid[]) AND u.vulnerable_flag AND ma.can_set_protection
                    AND ma.accepted_at IS NOT NULL AND ma.revoked_at IS NULL
                    AND (ma.expires_at IS NULL OR ma.expires_at > now())
                  LIMIT 1`,
                [[swiperId, dto.target_user_id]],
            );
            if (protectedRow) {
                const receiverId = protectedRow.user_id;
                const senderId = receiverId === swiperId ? dto.target_user_id : swiperId;
                // DO NOTHING greift auch bei uq_contact_request_active (schon offen/angenommen)
                await this.dataSource.query(
                    `INSERT INTO contact_requests (sender_id, receiver_id, receiver_accepted_at, caretaker_status)
                     VALUES ($1, $2, now(), 'pending')
                     ON CONFLICT DO NOTHING`,
                    [senderId, receiverId],
                );
                this.eventEmitter.emit('care.approval_needed', { receiverId });
                return { matched: false, conversation_id: null, pending_caretaker: true };
            }
        }

        // Ensure canonical pair order (smaller UUID first) for the UNIQUE constraint
        const [userA, userB] =
            swiperId < dto.target_user_id
                ? [swiperId, dto.target_user_id]
                : [dto.target_user_id, swiperId];

        // Idempotent: match may already exist if the row was somehow created twice
        const existing = await this.matchRepo.findOne({
            where: { user_a_id: userA, user_b_id: userB },
            select: { id: true, conversation_id: true },
        });
        if (existing) {
            return { matched: true, conversation_id: existing.conversation_id };
        }

        // Reuses an existing conversation (e.g. from a prior contact request or
        // admin chat) instead of creating a duplicate pair — conversations has
        // no unique constraint on (user_a_id, user_b_id) to catch that itself.
        const conversation = await this.conversationsService.getOrCreate(userA, userB);

        // Create Match
        const match = this.matchRepo.create({
            user_a_id: userA,
            user_b_id: userB,
            conversation_id: conversation.id,
        });
        await this.matchRepo.save(match);

        return { matched: true, conversation_id: conversation.id };
    }

    async resetSwipes(userId: string): Promise<void> {
        await this.dataSource.query(
            `DELETE FROM swipes WHERE swiper_id = $1`,
            [userId],
        );
        await dropDeck(this.redis, userId);
    }

    // Atomar: der Redis-Zaehler wird zuerst erhoeht, erst dann wird entschieden (kein Pruefen-dann-Eintragen,
    // das parallele Requests durchlaesst). Ueber dem Limit geht der Schritt zurueck. Faellt Redis aus,
    // bleibt die DB-Zaehlung der letzten 24 h.
    private async enforceSwipeLimit(userId: string): Promise<void> {
        const countKey = swipeCountKey(userId);
        const [isPremium, countResult, incr] = await Promise.all([
            this.subscriptionRepo.findOne({
                where: [
                    { user_id: userId, status: 'active', expires_at: IsNull() },
                    { user_id: userId, status: 'active', expires_at: MoreThan(new Date()) },
                ],
                select: { id: true },
            }),
            this.dataSource.query<{ count: string }[]>(
                `SELECT COUNT(*)::int AS count
                 FROM swipes
                 WHERE swiper_id = $1
                   AND swiped_at > NOW() - INTERVAL '24 hours'`,
                [userId],
            ),
            redisOr(() => this.redis.multi().incr(countKey).expire(countKey, SWIPE_COUNT_TTL_S).exec(), null),
        ]);
        if (isPremium) return;
        const counted = Number(incr?.[0]?.[1] ?? 0); // inkl. dieses Swipes
        if (Number(countResult[0].count) >= FREE_SWIPE_LIMIT || counted > FREE_SWIPE_LIMIT) {
            if (counted) await redisOr(() => this.redis.decr(countKey), null);
            throw new ForbiddenException(
                `Swipe-Limit erreicht (${FREE_SWIPE_LIMIT} pro Tag). Upgrade auf Premium für unlimitierte Swipes.`,
            );
        }
    }
}
