-- Rollback for 008_price_book. Run by hand (the app never runs down files).
-- Roll the app back to a release before 008 first: from 008 on, checkout and the catalog read this table.
-- Orders are not touched (they hold their own amount). Price changes made after 008 are lost with the table, so
-- copy them out first if they matter (SELECT * FROM price_book).
DROP TABLE IF EXISTS price_book;
DELETE FROM schema_migrations WHERE name = '008_price_book.sql';
