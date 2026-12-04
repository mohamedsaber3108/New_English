-- 015_word_entries (FEA-14): word entries as a content object with licence and source.
-- content_sources: where content comes from, with its licence, tier, status and, where the licence asks for it, the
-- full notice text (WordNet 3.0: stored word for word, with the URL and the fetch date).
-- word_entries: lemma, part of speech, CEFR level (our estimate), English and Arabic gloss, synonyms, collocations,
-- examples and common mistakes.
-- word_entry_sources: one row per entry, field and source: every filled field names where it came from.
CREATE TABLE content_sources (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  licence     text NOT NULL,
  tier        text NOT NULL CHECK (tier IN ('A', 'B', 'C')),
  status      text NOT NULL,
  notice      text,
  url         text,
  fetched_on  text,
  note        text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE word_entries (
  id            text PRIMARY KEY,
  lemma         text NOT NULL UNIQUE,
  pos           text NOT NULL,
  cefr          text NOT NULL CHECK (cefr IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  gloss_en      text NOT NULL,
  gloss_ar      text NOT NULL,
  synonyms      jsonb NOT NULL DEFAULT '[]',
  collocations  jsonb NOT NULL DEFAULT '[]',
  examples      jsonb NOT NULL DEFAULT '[]',
  mistakes      jsonb NOT NULL DEFAULT '[]',
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE word_entry_sources (
  entry_id   text NOT NULL REFERENCES word_entries (id) ON DELETE CASCADE,
  field      text NOT NULL CHECK (field IN ('lemma', 'gloss', 'synonyms', 'collocations', 'examples', 'mistakes')),
  source_id  text NOT NULL REFERENCES content_sources (id),
  PRIMARY KEY (entry_id, field, source_id)
);
CREATE INDEX word_entry_sources_source_idx ON word_entry_sources (source_id);
