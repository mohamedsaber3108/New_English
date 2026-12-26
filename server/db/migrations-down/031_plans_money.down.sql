-- Undo 031. It refuses while data exists that the old rules cannot hold; nothing is changed then.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM entitlements WHERE plan NOT IN ('essential', 'plus')) OR EXISTS (SELECT 1 FROM price_book WHERE plan NOT IN ('essential', 'plus') OR term = 'once' OR currency <> 'EGP')
     OR EXISTS (SELECT 1 FROM orders WHERE term IS NULL OR currency <> 'EGP') THEN
    RAISE EXCEPTION '031 cannot be undone: there are USD prices, new plans or top-up orders. Nothing was changed.';
  END IF;
END $$;
DROP TABLE IF EXISTS coach_credits;
ALTER TABLE orders ALTER COLUMN term SET NOT NULL;
ALTER TABLE orders DROP COLUMN IF EXISTS catalog_version, DROP COLUMN IF EXISTS product_id, DROP COLUMN IF EXISTS product_kind, DROP COLUMN IF EXISTS billing_country,
  DROP COLUMN IF EXISTS tax_percent, DROP COLUMN IF EXISTS tax_minor, DROP COLUMN IF EXISTS fx_at, DROP COLUMN IF EXISTS fx_rate, DROP COLUMN IF EXISTS usd_minor, DROP COLUMN IF EXISTS amount_minor;
DROP TABLE IF EXISTS tax_rates;
DROP TABLE IF EXISTS fx_rates;
DROP TABLE IF EXISTS currencies;
ALTER TABLE price_book DROP CONSTRAINT price_book_amount_minor_check, DROP CONSTRAINT price_book_currency_check, DROP CONSTRAINT price_book_term_check, DROP CONSTRAINT price_book_plan_check;
ALTER TABLE price_book ADD CONSTRAINT price_book_plan_check CHECK (plan IN ('essential', 'plus')), ADD CONSTRAINT price_book_term_check CHECK (term IN ('monthly', 'yearly')),
  ADD CONSTRAINT price_book_currency_check CHECK (currency = 'EGP'), ADD CONSTRAINT price_book_amount_minor_check CHECK (amount_minor > 0 AND amount_minor % 100 = 0);
ALTER TABLE entitlements DROP CONSTRAINT entitlements_plan_check, DROP COLUMN IF EXISTS catalog_versions;
ALTER TABLE entitlements ADD CONSTRAINT entitlements_plan_check CHECK (plan IN ('essential', 'plus'));
DROP TABLE IF EXISTS plan_catalog;
DELETE FROM schema_migrations WHERE name = '031_plans_money.sql';
