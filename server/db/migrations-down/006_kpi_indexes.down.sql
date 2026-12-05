-- Rollback for 006_kpi_indexes. Run by hand (the app never runs down files). Drops an index only; no data is lost.
DROP INDEX IF EXISTS orders_paid_at_idx;
DELETE FROM schema_migrations WHERE name = '006_kpi_indexes.sql';
