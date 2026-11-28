import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan, Between } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import Stripe from 'stripe';
import { Subscription } from './entities/subscription.entity';
import { PaymentLog } from './entities/payment-log.entity';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';
import { StripeService } from './stripe.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ModuleBroker } from '../../shared/broker/module-broker';
import { toPaymentEvent } from './payment-events';
import { CronLockService } from '../../../common/redis/cron-lock.service';

const PRICE_IDS: Record<string, string> = {
    monthly: 'price_1TRsRsCOHQFsQZnIt9XUXTFZ',
    yearly: 'price_1TRsTFCOHQFsQZnI8DiA91Y4',
    lifetime: 'price_1TRsTfCOHQFsQZnIqxccF4AY',
};

// Stripe liefert IDs mal als String, mal als expandiertes Objekt
const idOf = (v: unknown): string | null => (typeof v === 'string' ? v : (v as { id?: string } | null)?.id ?? null);
// Seit API 2025-03 steht das Abo unter parent.subscription_details statt invoice.subscription
const invoiceSubscriptionId = (invoice: any): string | null =>
    idOf(invoice.parent?.subscription_details?.subscription ?? invoice.subscription);

@Injectable()
export class PaymentService {
    constructor(
        @InjectRepository(Subscription)
        private readonly subscriptionRepository: Repository<Subscription>,
        @InjectRepository(PaymentLog)
        private readonly paymentLogRepository: Repository<PaymentLog>,
        private readonly stripeService: StripeService,
        private readonly notificationsService: NotificationsService,
        private readonly broker: ModuleBroker,
        private readonly cronLock: CronLockService,
    ) { }

    async getActiveSubscription(userId: string) {
        return this.subscriptionRepository.findOne({
            where: { user_id: userId, status: 'active' },
        });
    }

    async createSubscription(userId: string, dto: CreateSubscriptionDto) {
        const session = await this.stripeService.stripe.checkout.sessions.create({
            mode: dto.plan === 'lifetime' ? 'payment' : 'subscription',
            ui_mode: 'embedded_page' as any,
            line_items: [{ price: PRICE_IDS[dto.plan], quantity: 1 }],
            metadata: { userId, plan: dto.plan },
            return_url: process.env.STRIPE_RETURN_URL ?? 'http://localhost:3001/settings',
        });

        return { clientSecret: session.client_secret };
    }

    async cancelSubscription(userId: string, subscriptionId: string) {
        const subscription = await this.subscriptionRepository.findOne({
            where: { id: subscriptionId },
        });

        if (!subscription) throw new NotFoundException('Abonnement nicht gefunden');
        if (subscription.user_id !== userId) throw new ForbiddenException('Keine Berechtigung');

        subscription.status = 'cancelled';
        subscription.cancelled_at = new Date();

        const saved = await this.subscriptionRepository.save(subscription);

        if (subscription.provider_subscription_id) {
            try {
                await this.stripeService.stripe.subscriptions.cancel(
                    subscription.provider_subscription_id,
                );
            } catch (err: any) {
                console.error(
                    `[PaymentService] Stripe cancel failed for sub ${subscription.provider_subscription_id}:`,
                    err?.message,
                );
            }
        }

        return saved;
    }

    async getPaymentLogs(userId: string) {
        return this.paymentLogRepository.find({
            where: { user_id: userId },
            order: { created_at: 'DESC' },
        });
    }

    async handleWebhook(sig: string, rawBody: Buffer) {
        let event: any;

        try {
            if (!process.env.STRIPE_WEBHOOK_SECRET) throw new Error('STRIPE_WEBHOOK_SECRET env var is not set');
            const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
            event = this.stripeService.stripe.webhooks.constructEvent(
                rawBody,
                sig,
                webhookSecret,
            );
        } catch (err: any) {
            // Detail nur ins Log: der Text verriet sonst, welche Einstellung fehlt (z. B. STRIPE_WEBHOOK_SECRET)
            console.error('[PaymentService] Webhook abgelehnt:', err?.message);
            throw new BadRequestException('Webhook abgelehnt');
        }

        // Zahlungen anderer Module (metadata.kind, z. B. Shop) gehen neutral ueber den Broker.
        // Wirft der Empfaenger, antwortet der Webhook mit Fehler und Stripe stellt erneut zu.
        const forModule = await toPaymentEvent(this.stripeService.stripe as any, event);
        if (forModule) {
            const handled = await this.broker.dispatchPaymentEvent(forModule.kind, forModule.event);
            return { received: true, ...(handled ? {} : { ignored: forModule.kind }) };
        }

        switch (event.type) {
            // SEPA & Co.: completed kommt vor dem Geld (payment_status 'unpaid'), freigeschaltet wird
            // erst bei 'paid' — sofort oder spaeter mit async_payment_succeeded
            case 'checkout.session.completed':
            case 'checkout.session.async_payment_succeeded':
                await this.activateCheckout(event.data.object);
                break;

            // Lastschrift geplatzt: nichts freigeschaltet, das Stripe-Abo nicht weiterlaufen lassen
            case 'checkout.session.async_payment_failed': {
                const session = event.data.object as any;
                const userId = session.metadata?.userId;
                if (!userId || !session.metadata?.plan) break;
                const subId = idOf(session.subscription);
                if (subId) {
                    try {
                        await this.stripeService.stripe.subscriptions.cancel(subId);
                    } catch (err: any) {
                        console.error(`[PaymentService] Stripe cancel failed for sub ${subId}:`, err?.message);
                    }
                }
                await this.notificationsService.createNotification(userId, 'system', 'notifications.payment_failed', undefined, undefined, {});
                break;
            }

            // Verlaengerung bezahlt: Laufzeit bis zum neuen Periodenende. Nach einer spaet bezahlten
            // Rechnung (Cron hat schon auf expired gesetzt) wieder aktiv; gekuendigt bleibt gekuendigt.
            case 'invoice.paid': {
                const subId = invoiceSubscriptionId(event.data.object);
                if (!subId) break;
                const end = await this.periodEnd(subId);
                if (!end) break;
                await this.subscriptionRepository.query(
                    `UPDATE subscriptions SET expires_at = GREATEST(expires_at, $2),
                            status = CASE WHEN status = 'expired' THEN 'active'::subscription_status ELSE status END
                      WHERE provider_subscription_id = $1 AND plan <> 'lifetime'`,
                    [subId, end],
                );
                break;
            }

            // Nur Hinweis: Premium endet von selbst mit expires_at, wenn keine Rechnung mehr bezahlt wird
            case 'invoice.payment_failed': {
                const subId = invoiceSubscriptionId(event.data.object);
                const sub = subId ? await this.subscriptionRepository.findOne({
                    where: { provider_subscription_id: subId },
                }) : null;
                if (sub) {
                    await this.notificationsService.createNotification(sub.user_id, 'system', 'notifications.payment_failed', undefined, undefined, {});
                }
                break;
            }

            case 'customer.subscription.deleted': {
                const stripeSub = event.data.object as any;

                await this.subscriptionRepository.update(
                    { provider_subscription_id: stripeSub.id },
                    { status: 'cancelled', cancelled_at: new Date() },
                );
                break;
            }
        }

        return { received: true };
    }

    // Abo freischalten, nur wenn bezahlt. Je Checkout-Session genau eine Zeile (uq_sub_checkout_session):
    // completed + async_payment_succeeded oder eine erneute Zustellung legen nichts doppelt an.
    private async activateCheckout(session: any): Promise<void> {
        const userId = session.metadata?.userId;
        const plan = session.metadata?.plan;
        if (!userId || !plan || session.payment_status !== 'paid') return;

        const subId = idOf(session.subscription);
        // Laufende Abos bis zum Periodenende (invoice.paid verlaengert), lifetime ohne Ende
        const expiresAt = subId ? await this.periodEnd(subId) : null;

        const created = await this.subscriptionRepository.manager.transaction(async (m) => {
            const [row] = await m.query(
                `INSERT INTO subscriptions (user_id, plan, status, payment_provider, provider_subscription_id, checkout_session_id, started_at, expires_at)
                 VALUES ($1, $2, 'active', 'stripe', $3, $4, now(), $5)
                 ON CONFLICT (checkout_session_id) DO NOTHING
                 RETURNING id`,
                [userId, plan, subId, session.id, expiresAt],
            );
            if (!row) return false;
            await m.save(m.create(PaymentLog, {
                user_id: userId,
                subscription_id: row.id,
                amount: (session.amount_total ?? 0) / 100,
                currency: (session.currency ?? 'eur').toUpperCase(),
                status: 'success',
                provider_tx_id: idOf(session.payment_intent) ?? subId ?? 'unknown',
            }));
            return true;
        });
        if (created) {
            await this.notificationsService.createNotification(userId, 'system', 'notifications.payment_success', undefined, undefined, {});
        }
    }

    // Ende der laufenden Abrechnungsperiode (seit API 2025-03 an den Abo-Positionen)
    private async periodEnd(subscriptionId: string): Promise<Date | null> {
        const sub = await this.stripeService.stripe.subscriptions.retrieve(subscriptionId);
        const ends = sub.items.data.map((i) => i.current_period_end);
        return ends.length ? new Date(Math.max(...ends) * 1000) : null;
    }

    @Cron('0 8 * * *')
    async handleSubscriptionExpiryCheck(): Promise<void> {
        await this.cronLock.runOnce('payment:subscription-expiry', 60 * 60_000, async () => {
            const now = new Date();
            const in3Days = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

            const expiringSoon = await this.subscriptionRepository.find({
                where: { status: 'active', expires_at: Between(now, in3Days) },
            });

            for (const sub of expiringSoon) {
                await this.notificationsService.createNotification(sub.user_id, 'system', 'notifications.subscription_expiring', undefined, undefined, {});
            }

            const expired = await this.subscriptionRepository.find({
                where: { status: 'active', expires_at: LessThan(now) },
            });

            for (const sub of expired) {
                sub.status = 'expired';
                await this.subscriptionRepository.save(sub);
                await this.notificationsService.createNotification(sub.user_id, 'system', 'notifications.subscription_expired', undefined, undefined, {});
            }
        });
    }
}
