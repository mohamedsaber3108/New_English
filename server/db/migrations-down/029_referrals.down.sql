-- Undo 029: remove the referral tables. Free weeks already given stay (they are normal entitlement dates).
DROP TABLE IF EXISTS referrals;
DROP TABLE IF EXISTS referral_codes;
DELETE FROM schema_migrations WHERE name = '029_referrals.sql';
