-- 019_payment_idempotency_and_coin_clawback.sql
-- subscriptions.checkout_session_id: Stripe-Checkout-Session, aus der das Abo entstand.
--   PaymentService legt je Session genau eine Zeile an (INSERT ... ON CONFLICT DO NOTHING):
--   checkout.session.completed + async_payment_succeeded oder eine erneute Zustellung
--   erzeugen kein zweites Abo und keine zweite payment_logs-Zeile. Alte Zeilen bleiben NULL
--   (NULLs kollidieren im Unique-Index nicht).
-- chk_coin_tx_type += purchase_clawback: Rueckbuchung gekaufter Coins bei Erstattung/Chargeback
--   (direkter Coin-Kauf und eingeloeste Shop-Codes "coins:N"). Liste sonst wie 016.
-- Idempotent wie 002-018 (IF NOT EXISTS / DROP ... IF EXISTS).

ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS checkout_session_id character varying(255);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sub_checkout_session ON public.subscriptions (checkout_session_id);

ALTER TABLE public.coin_transactions DROP CONSTRAINT IF EXISTS chk_coin_tx_type;
ALTER TABLE public.coin_transactions ADD CONSTRAINT chk_coin_tx_type CHECK (type IN (
  'purchase','earned_beef_open','earned_comment',
  'earned_win','earned_vote_win','earned_bet_win','spent_vote','house_cut',
  'lottery_win','starting_bonus',
  'spent_beef_open','spent_beef_accept','refund_beef_open',
  'purchase_clawback'
));
