import { BadRequestException } from '@nestjs/common';
import { CoinService } from './coin.service';

// Attrappe: Kontostand, vorhandene Buchungen nach idempotency_key, Stripe-Session zum PaymentIntent
function setup(balance: number, txs: Record<string, { amount: number }> = {}) {
  const state = { balance, saved: [] as any[] };
  const findTx = async (_e: unknown, { where }: any) =>
    txs[where.idempotency_key] ?? null;
  const manager = {
    findOne: findTx,
    query: async (sql: string, params: any[]) => {
      if (sql.startsWith('SELECT balance')) return [{ balance: state.balance }];
      if (sql.startsWith('UPDATE user_coin_balance'))
        state.balance -= params[0];
      return [];
    },
    create: (_e: unknown, data: any) => data,
    save: async (data: any) => {
      state.saved.push(data);
      txs[data.idempotency_key] = data;
      return data;
    },
  };
  const dataSource: any = {
    manager: { findOne: async () => ({ balance: state.balance }) },
    transaction: (fn: (m: unknown) => unknown) => fn(manager),
  };
  const txRepo: any = { findOne: (opts: any) => findTx(null, opts) };
  const svc = new CoinService({} as any, txRepo, {} as any, dataSource);
  const list = jest.fn(async () => ({
    data: [{ id: 'cs_1', metadata: { userId: 'u1' } }],
  }));
  (svc as any).stripeClient = { checkout: { sessions: { list } } };
  return { svc, state, list };
}

describe('CoinService — Erstattung/Chargeback holt Coins zurueck', () => {
  it('Erstattung: gutgeschriebene Coins zurueck, einmalig', async () => {
    const { svc, state, list } = setup(600, { cs_1: { amount: 500 } });
    const e: any = {
      type: 'refunded',
      paymentIntentId: 'pi_1',
      metadata: { kind: 'coin' },
      refunds: [],
    };
    await svc.handlePaymentEvent(e);
    await svc.handlePaymentEvent(e);
    expect(list).toHaveBeenCalledWith({ payment_intent: 'pi_1', limit: 1 });
    expect(state.balance).toBe(100);
    expect(state.saved).toEqual([
      expect.objectContaining({
        amount: -500,
        type: 'purchase_clawback',
        idempotency_key: 'coin-chargeback-cs_1',
      }),
    ]);
  });

  it('Chargeback nach dem Ausgeben: nur bis 0, nie ins Minus', async () => {
    const { svc, state } = setup(120, { cs_1: { amount: 500 } });
    await svc.handlePaymentEvent({
      type: 'dispute_opened',
      paymentIntentId: 'pi_1',
      metadata: {},
      disputeId: 'dp_1',
      amountCents: 399,
      reason: 'fraudulent',
    });
    expect(state.balance).toBe(0);
    expect(state.saved[0].amount).toBe(-120);
  });

  it('nie gutgeschrieben: 0 buchen, Marker sperrt spaeteres Bestaetigen', async () => {
    const { svc, state } = setup(100);
    await svc.handlePaymentEvent({
      type: 'refunded',
      paymentIntentId: 'pi_1',
      metadata: {},
      refunds: [],
    });
    expect(state.balance).toBe(100);
    expect(state.saved[0]).toMatchObject({
      amount: -0,
      idempotency_key: 'coin-chargeback-cs_1',
    });
  });

  it('andere Events ignorieren', async () => {
    const { svc, list } = setup(100);
    await svc.handlePaymentEvent({
      type: 'canceled',
      paymentIntentId: 'pi_1',
      metadata: {},
    });
    expect(list).not.toHaveBeenCalled();
  });

  it('createCoinCheckout: nur eigene Pakete, nichts vom Prototyp', async () => {
    const { svc } = setup(0);
    await expect(
      svc.createCoinCheckout('u1', 'constructor' as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      svc.createCoinCheckout('u1', '__proto__' as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
