-- 008_price_book (ADM-14 / FEA-21 / O19-10.3): prices as data. One row per plan, term and currency, in minor units
-- (piastres: 30000 = EGP 300), with the time it takes effect. A change is a new row (rows are never edited), so the
-- history stays. The current price is the latest row whose effective_from has passed. Orders copy their amount when
-- they are created, so a later price change never touches an existing order.
CREATE TABLE price_book (
  id              text PRIMARY KEY,
  plan            text NOT NULL CHECK (plan IN ('essential', 'plus')),
  term            text NOT NULL CHECK (term IN ('monthly', 'yearly')),
  currency        text NOT NULL DEFAULT 'EGP' CHECK (currency = 'EGP'),
  amount_minor    bigint NOT NULL CHECK (amount_minor > 0 AND amount_minor % 100 = 0),
  effective_from  timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      text,
  reason          text NOT NULL,
  UNIQUE (plan, term, currency, effective_from)
);
CREATE INDEX price_book_current_idx ON price_book (plan, term, currency, effective_from DESC);

-- The prices that were in code until now (server/customer.js), effective from the start.
INSERT INTO price_book (id, plan, term, currency, amount_minor, effective_from, reason) VALUES
  ('seed-essential-monthly', 'essential', 'monthly', 'EGP', 30000, '2000-01-01T00:00:00Z', 'initial price book (prices from code)'),
  ('seed-essential-yearly', 'essential', 'yearly', 'EGP', 300000, '2000-01-01T00:00:00Z', 'initial price book (prices from code)'),
  ('seed-plus-monthly', 'plus', 'monthly', 'EGP', 45000, '2000-01-01T00:00:00Z', 'initial price book (prices from code)'),
  ('seed-plus-yearly', 'plus', 'yearly', 'EGP', 450000, '2000-01-01T00:00:00Z', 'initial price book (prices from code)');
