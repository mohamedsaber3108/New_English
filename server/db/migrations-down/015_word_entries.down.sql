-- Rollback for 015_word_entries. Run by hand (the app never runs down files), only with WORD_ENTRIES not set to true.
-- Removes the word entries, their source rows and the content sources (with the stored WordNet notice). The licence
-- file licenses/wordnet.txt stays in the repo.
DROP TABLE IF EXISTS word_entry_sources;
DROP TABLE IF EXISTS word_entries;
DROP TABLE IF EXISTS content_sources;
DELETE FROM schema_migrations WHERE name = '015_word_entries.sql';
