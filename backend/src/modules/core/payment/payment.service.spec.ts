import { PaymentService } from './payment.service';

const PERIOD_END = 1_900_000_000;

// Attrappen: Stripe liefert das Event aus "event", Abo-Positionen mit Periodenende
function setup(event: any, opts: { duplicate?: boolean } = {}) {
  const queries: { sql: string; params: unknown[] }[] = [];
  const saved: any[] = [];
  const m = {
    query: jest.fn(async (sql: string, params: unknown[]) => {
      queries.push({ sql, params });
      return opts.duplicate ? [] : [{ id: 'sub-row-1' }];
    }),
    create: (_e: unknown, data: any) => data,
    save: async (data: any) => {
      saved.push(data);
      return data;
    },
  };
  const subscriptionRepository: any = {
    manager: { transaction: (fn: (m: unknown) => unknown) => fn(m) },
    query: jest.fn(async (sql: string, params: unknown[]) => {
      queries.push({ sql, params });
      return [];
    }),
    findOne: jest.fn(async () => ({ user_id: 'u1' })),
    update: jest.fn(async () => undefined),
  };
  const stripe = {
    webhooks: { constructEvent: () => event },
    subscriptions: {
      retrieve: jest.fn(async () => ({
        items: { data: [{ current_period_end: PERIOD_END }] },
      })),
      cancel: jest.fn(async () => undefined),
    },
  };
  const notifications = { createNotification: jest.fn(async () => undefined) };
  const svc = new PaymentService(
    subscriptionRepository,
    {} as any,
    { stripe } as any,
    notifications as any,
    {} as any,
    {} as any,
  );
  return { svc, queries, saved, stripe, notifications, subscriptionRepository };
}

const session = (over: Record<string, unknown> = {}) => ({
  id: 'cs_1',
  metadata: { userId: 'u1', plan: 'monthly' },
  payment_status: 'paid',
  subscription: 'sub_1',
  payment_intent: null,
  amount_total: 499,
  currency: 'eur',
  ...over,
});

describe('PaymentService.handleWebhook — Abos', () => {
  beforeAll(() => {
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
  });

  it('completed, aber unbezahlt (SEPA): nichts freischalten', async () => {
    const { svc, queries, notifications } = setup({
      type: 'checkout.session.completed',
      data: { object: session({ payment_status: 'unpaid' }) },
    });
    await svc.handleWebhook('sig', Buffer.from(''));
    expect(queries).toEqual([]);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('async_payment_succeeded: aktiv bis Periodenende, Session-ID als Schluessel', async () => {
    const { svc, queries, saved, notifications } = setup({
      type: 'checkout.session.async_payment_succeeded',
      data: { object: session() },
    });
    await svc.handleWebhook('sig', Buffer.from(''));
    expect(queries[0].sql).toContain(
      'ON CONFLICT (checkout_session_id) DO NOTHING',
    );
    expect(queries[0].params).toEqual([
      'u1',
      'monthly',
      'sub_1',
      'cs_1',
      new Date(PERIOD_END * 1000),
    ]);
    expect(saved).toEqual([
      expect.objectContaining({
        subscription_id: 'sub-row-1',
        amount: 4.99,
        provider_tx_id: 'sub_1',
      }),
    ]);
    expect(notifications.createNotification).toHaveBeenCalledWith(
      'u1',
      'system',
      'notifications.payment_success',
      undefined,
      undefined,
      {},
    );
  });

  it('lifetime: ohne Ablauf', async () => {
    const { svc, queries, stripe } = setup({
      type: 'checkout.session.completed',
      data: {
        object: session({
          subscription: null,
          payment_intent: 'pi_1',
          metadata: { userId: 'u1', plan: 'lifetime' },
        }),
      },
    });
    await svc.handleWebhook('sig', Buffer.from(''));
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
    expect(queries[0].params[4]).toBeNull();
  });

  it('erneute Zustellung: keine zweite Zahlung, keine zweite Nachricht', async () => {
    const { svc, saved, notifications } = setup(
      { type: 'checkout.session.completed', data: { object: session() } },
      { duplicate: true },
    );
    await svc.handleWebhook('sig', Buffer.from(''));
    expect(saved).toEqual([]);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('async_payment_failed: Stripe-Abo beenden, Hinweis, nichts freischalten', async () => {
    const { svc, queries, stripe, notifications } = setup({
      type: 'checkout.session.async_payment_failed',
      data: { object: session({ payment_status: 'unpaid' }) },
    });
    await svc.handleWebhook('sig', Buffer.from(''));
    expect(queries).toEqual([]);
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith('sub_1');
    expect(notifications.createNotification).toHaveBeenCalledWith(
      'u1',
      'system',
      'notifications.payment_failed',
      undefined,
      undefined,
      {},
    );
  });

  it('invoice.paid: Laufzeit bis zum neuen Periodenende (Abo-ID unter parent)', async () => {
    const invoice = {
      parent: { subscription_details: { subscription: 'sub_1' } },
    };
    const { svc, queries } = setup({
      type: 'invoice.paid',
      data: { object: invoice },
    });
    await svc.handleWebhook('sig', Buffer.from(''));
    expect(queries[0].sql).toContain('GREATEST(expires_at, $2)');
    expect(queries[0].params).toEqual(['sub_1', new Date(PERIOD_END * 1000)]);
  });

  it('subscription.deleted: kuendigt genau das Abo der ID', async () => {
    const { svc, subscriptionRepository } = setup({
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_1' } },
    });
    await svc.handleWebhook('sig', Buffer.from(''));
    expect(subscriptionRepository.update).toHaveBeenCalledWith(
      { provider_subscription_id: 'sub_1' },
      expect.objectContaining({ status: 'cancelled' }),
    );
  });

  it('subscription.deleted ohne ID: nichts aendern (kein where ohne Filter)', async () => {
    const { svc, subscriptionRepository } = setup({
      type: 'customer.subscription.deleted',
      data: { object: {} },
    });
    await svc.handleWebhook('sig', Buffer.from(''));
    expect(subscriptionRepository.update).not.toHaveBeenCalled();
  });

  it('invoice.payment_failed: nur Hinweis', async () => {
    const invoice = {
      parent: { subscription_details: { subscription: 'sub_1' } },
    };
    const { svc, queries, notifications, subscriptionRepository } = setup({
      type: 'invoice.payment_failed',
      data: { object: invoice },
    });
    await svc.handleWebhook('sig', Buffer.from(''));
    expect(subscriptionRepository.findOne).toHaveBeenCalledWith({
      where: { provider_subscription_id: 'sub_1' },
    });
    expect(queries).toEqual([]);
    expect(notifications.createNotification).toHaveBeenCalledWith(
      'u1',
      'system',
      'notifications.payment_failed',
      undefined,
      undefined,
      {},
    );
  });
});
