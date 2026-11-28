-- 016_coin_tx_bet_win_and_beef_refund.sql
-- chk_coin_tx_type kannte zwei Typen nicht, die der Code bucht:
--   earned_bet_win    Auszahlung an richtig tippende Voter (beef-resolution.service). Ohne den Typ
--                     scheiterte jede Aufloesung mit Wettgewinnern am CHECK und rollte immer wieder zurueck.
--   refund_beef_open  Rueckbuchung des Einsatzes, wenn ein Admin einen Beef ablehnt (beef.service reject).
-- Liste sonst unveraendert (Stand 001_baseline).
ALTER TABLE public.coin_transactions DROP CONSTRAINT IF EXISTS chk_coin_tx_type;
ALTER TABLE public.coin_transactions ADD CONSTRAINT chk_coin_tx_type CHECK (type IN (
  'purchase','earned_beef_open','earned_comment',
  'earned_win','earned_vote_win','earned_bet_win','spent_vote','house_cut',
  'lottery_win','starting_bonus',
  'spent_beef_open','spent_beef_accept','refund_beef_open'
));
