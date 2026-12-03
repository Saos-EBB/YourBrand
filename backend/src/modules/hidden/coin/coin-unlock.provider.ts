import { Injectable, OnModuleInit } from '@nestjs/common';
import { ModuleBroker } from '../../shared/broker/module-broker';
import { CoinService } from './coin.service';

// Shop-Codes wie "coins:500" schreiben ueber die Vermittlung gut. Typ
// 'purchase': die Coins wurden im Shop gekauft (chk_coin_tx_type).
// "coins:revoke" holt sie bei Erstattung der Bestellung zurueck (nie ins Minus).
// Zahlungs-Events 'coin': Erstattung/Chargeback eines direkten Coin-Kaufs.
@Injectable()
export class CoinUnlockProvider implements OnModuleInit {
  constructor(
    private readonly coins: CoinService,
    private readonly broker: ModuleBroker,
  ) {}

  onModuleInit() {
    this.broker.provideUnlock('coins', ({ userId, amount, idempotencyKey }) =>
      this.coins.addCoins(
        userId,
        amount,
        'purchase',
        undefined,
        idempotencyKey,
      ),
    );
    this.broker.provideUnlock(
      'coins:revoke',
      async ({ userId, amount, idempotencyKey }) => {
        await this.coins.clawBackCoins(userId, amount, idempotencyKey);
      },
    );
    this.broker.handlePaymentEvents('coin', (e) =>
      this.coins.handlePaymentEvent(e),
    );
  }
}
