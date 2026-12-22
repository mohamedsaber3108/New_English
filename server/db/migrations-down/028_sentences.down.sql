-- Undo 028: remove the example sentences. They can be imported again from the Tatoeba file.
DROP TABLE IF EXISTS sentence_words;
DROP TABLE IF EXISTS sentences;
DELETE FROM schema_migrations WHERE name = '028_sentences.sql';
