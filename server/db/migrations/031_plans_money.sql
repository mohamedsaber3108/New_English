-- 031_plans_money (phase 1, steps 1.1 to 1.6): plan catalog, USD prices, currencies, exact order amounts, coach credits.
-- Only adds tables and nullable columns and widens CHECKs. No price is changed or added here.

-- 1.1 what a plan includes, append-only; the newest row whose effective_from has passed is in force.
CREATE TABLE plan_catalog (
  version         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  doc             jsonb NOT NULL,
  effective_from  timestamptz NOT NULL DEFAULT now(),
  created_by      text,
  reason          text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
-- The catalog versions a paid period was bought under: [{"v": 3, "until": <epoch ms>}]. Null = today's catalog only.
ALTER TABLE entitlements ADD COLUMN catalog_versions jsonb;

-- 1.2 plans the owner adds, and 1.6 top-ups and packs (term 'once'): a safe id instead of two fixed names.
ALTER TABLE entitlements DROP CONSTRAINT entitlements_plan_check;
ALTER TABLE entitlements ADD CONSTRAINT entitlements_plan_check CHECK (plan ~ '^[a-z][a-z0-9-]{1,30}$');
ALTER TABLE price_book DROP CONSTRAINT price_book_plan_check;
ALTER TABLE price_book ADD CONSTRAINT price_book_plan_check CHECK (plan ~ '^[a-z][a-z0-9-]{1,30}$');
ALTER TABLE price_book DROP CONSTRAINT price_book_term_check;
ALTER TABLE price_book ADD CONSTRAINT price_book_term_check CHECK (term IN ('monthly', 'yearly', 'once'));

-- 1.3 USD next to EGP; whole pounds stay the rule for EGP only.
ALTER TABLE price_book DROP CONSTRAINT price_book_currency_check;
ALTER TABLE price_book ADD CONSTRAINT price_book_currency_check CHECK (currency IN ('EGP', 'USD'));
ALTER TABLE price_book DROP CONSTRAINT price_book_amount_minor_check;
ALTER TABLE price_book ADD CONSTRAINT price_book_amount_minor_check CHECK (amount_minor > 0 AND (currency <> 'EGP' OR amount_minor % 100 = 0));
CREATE TABLE currencies (
  code         text PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$' AND code NOT IN ('EGP', 'USD')),
  name_en      text NOT NULL,
  name_ar      text NOT NULL,
  symbol       text NOT NULL,
  decimals     integer NOT NULL CHECK (decimals BETWEEN 0 AND 3),
  rounding     text NOT NULL CHECK (rounding IN ('end99', 'tenth9', 'nearest9', 'nearest100', 'nearest1000')),
  enabled      boolean NOT NULL DEFAULT true,
  charge       boolean NOT NULL DEFAULT false,
  manual_rate  numeric CHECK (manual_rate IS NULL OR manual_rate > 0),
  updated_by   text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
INSERT INTO currencies (code, name_en, name_ar, symbol, decimals, rounding) VALUES
  ('SAR', 'Saudi riyal', 'ريال سعودي', 'SAR', 2, 'end99'), ('AED', 'UAE dirham', 'درهم إماراتي', 'AED', 2, 'end99'),
  ('KWD', 'Kuwaiti dinar', 'دينار كويتي', 'KWD', 3, 'tenth9'), ('QAR', 'Qatari riyal', 'ريال قطري', 'QAR', 2, 'end99'),
  ('JOD', 'Jordanian dinar', 'دينار أردني', 'JOD', 3, 'tenth9'), ('MAD', 'Moroccan dirham', 'درهم مغربي', 'MAD', 2, 'end99'),
  ('EUR', 'Euro', 'يورو', '€', 2, 'end99'), ('GBP', 'Pound sterling', 'جنيه إسترليني', '£', 2, 'end99'),
  ('INR', 'Indian rupee', 'روبية هندية', '₹', 0, 'nearest9'), ('PKR', 'Pakistani rupee', 'روبية باكستانية', 'Rs', 0, 'nearest9'),
  ('BDT', 'Bangladeshi taka', 'تاكا بنغلاديشية', '৳', 0, 'nearest9'), ('NGN', 'Nigerian naira', 'نيرة نيجيرية', '₦', 0, 'nearest100'),
  ('IDR', 'Indonesian rupiah', 'روبية إندونيسية', 'Rp', 0, 'nearest1000');
CREATE TABLE fx_rates (
  id          bigserial PRIMARY KEY,
  currency    text NOT NULL,
  per_usd     numeric NOT NULL CHECK (per_usd > 0),
  source      text NOT NULL,
  fetched_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fx_rates_latest ON fx_rates (currency, fetched_at DESC);
CREATE TABLE tax_rates (
  country   text PRIMARY KEY CHECK (country ~ '^[A-Z]{2}$'),
  percent   numeric NOT NULL CHECK (percent BETWEEN 0 AND 50),
  included  boolean NOT NULL DEFAULT false,
  enabled   boolean NOT NULL DEFAULT false
);
INSERT INTO tax_rates (country, percent, included, enabled) VALUES ('EG', 14, true, true);

-- 1.4 exact amounts on the order. orders.amount (whole units) is still written, so every old reader keeps working.
ALTER TABLE orders ADD COLUMN amount_minor bigint;
ALTER TABLE orders ADD COLUMN usd_minor bigint;
ALTER TABLE orders ADD COLUMN fx_rate numeric;
ALTER TABLE orders ADD COLUMN fx_at timestamptz;
ALTER TABLE orders ADD COLUMN tax_minor bigint;
ALTER TABLE orders ADD COLUMN tax_percent numeric;
ALTER TABLE orders ADD COLUMN billing_country text;
ALTER TABLE orders ADD COLUMN product_kind text NOT NULL DEFAULT 'plan' CHECK (product_kind IN ('plan', 'topup', 'pack'));
ALTER TABLE orders ADD COLUMN product_id text;
ALTER TABLE orders ADD COLUMN catalog_version integer;
ALTER TABLE orders ALTER COLUMN term DROP NOT NULL; -- a top-up has no term
UPDATE orders SET amount_minor = amount::bigint * 100 WHERE amount_minor IS NULL;

-- 1.6 coach messages: one row per grant; the one that expires first is spent first.
CREATE TABLE coach_credits (
  id               text PRIMARY KEY,
  user_id          text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind             text NOT NULL CHECK (kind IN ('monthly', 'rollover', 'topup', 'gift')),
  amount           integer NOT NULL CHECK (amount > 0),
  remaining        integer NOT NULL CHECK (remaining >= 0 AND remaining <= amount),
  valid_from       timestamptz NOT NULL,
  expires_at       timestamptz NOT NULL,
  order_reference  text,
  period           text,
  UNIQUE (user_id, kind, period)
);
CREATE INDEX coach_credits_open ON coach_credits (user_id, expires_at) WHERE remaining > 0;
CREATE UNIQUE INDEX coach_credits_order ON coach_credits (order_reference) WHERE order_reference IS NOT NULL;
