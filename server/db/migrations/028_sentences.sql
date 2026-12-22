-- 028_sentences (K2): example sentences for words, imported from Tatoeba English-Arabic pairs.
-- Tatoeba sentences are licensed CC BY 2.0 FR. Every row keeps its Tatoeba ids and author names so the
-- attribution can be shown with each sentence. Nothing here is personal data about learners.
-- Additive only. The down file removes both tables.
CREATE TABLE sentences (
  id bigint PRIMARY KEY,                 -- the Tatoeba id of the English sentence
  ar_id bigint,                          -- the Tatoeba id of the Arabic translation
  en text NOT NULL CHECK (char_length(en) BETWEEN 1 AND 300),
  ar text NOT NULL CHECK (char_length(ar) BETWEEN 1 AND 600),
  en_author text NOT NULL DEFAULT '',
  ar_author text NOT NULL DEFAULT '',
  license text NOT NULL DEFAULT 'CC BY 2.0 FR',
  source text NOT NULL DEFAULT 'tatoeba',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sentence_words (
  word text NOT NULL CHECK (char_length(word) BETWEEN 1 AND 40),
  sentence_id bigint NOT NULL REFERENCES sentences(id) ON DELETE CASCADE,
  PRIMARY KEY (word, sentence_id)
);
CREATE INDEX sentence_words_sentence ON sentence_words (sentence_id);
