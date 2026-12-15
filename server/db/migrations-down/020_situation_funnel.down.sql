-- Reverts 020_situation_funnel (counts only; no learner data).
DROP TABLE IF EXISTS situation_funnel;
DELETE FROM schema_migrations WHERE name = '020_situation_funnel.sql';
