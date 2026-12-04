-- 006_kpi_indexes (ADM-10 follow-up): index for the admin KPI filter on paid orders.
-- The KPI query now filters with paid_at >= (start of the Cairo day), which this index serves.
-- users.created_at already has users_created_at_idx (001). Additive only; the orders table is small, so a plain
-- CREATE INDEX (it runs inside the migration transaction, so not CONCURRENTLY) holds its write lock only briefly.
CREATE INDEX IF NOT EXISTS orders_paid_at_idx ON orders (paid_at) WHERE paid_at IS NOT NULL;
