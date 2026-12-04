# Word entries (FEA-14)

`server/words.js` keeps word entries as a content object with licence and source, in migration
`015_word_entries.sql` (down file `015_word_entries.down.sql`). It is **off by default**: `WORD_ENTRIES=true`
lets `scripts/seed-word-entries.mjs` load the entries. There is **no route and no screen** in this row.

## What an entry holds

| Field | What |
|---|---|
| `lemma`, `pos`, `cefr` | the word, its part of speech, its CEFR level (our estimate; default taken, owner may change) |
| `gloss` | a short meaning in English and Arabic |
| `synonyms` | empty for now (would come from WordNet, see below) |
| `collocations` | common word partners |
| `examples` | an example sentence that uses the word |
| `mistakes` | a common mistake: wrong, right, and why (English and Arabic) |

The 24 entries are the target words of the six practice scenes, written by us for this platform
(`server/content/word-entries.js`).

## Every entry has a source row

`word_entry_sources` has one row per entry and filled field, naming the content source it came from. For our own
entries that is `usam-lessons` for lemma, gloss, collocations, examples and mistakes. `validateEntry()` refuses an
entry with a filled field that has no source row, or a row that names an unknown source; the seed refuses to write
anything when one entry is invalid. Tested: every stored entry has a source row.

## WordNet: the notice is kept

`licenses/wordnet.txt` is the official WordNet 3.0 licence, word for word, fetched by the Lead from
https://wordnetcode.princeton.edu/3.0/LICENSE on 2026-12-04. The `wordnet` row in `content_sources` stores the same
text as its notice, with the URL and the fetch date (tested).

The source stays **tier C with status "owner approval pending"**, our standing default for tier C sources. So no
WordNet data is shipped: the synonym field is empty, schema-ready and tested (a synonym gets a WordNet source row and
is refused while the approval is pending). The licence also says: the name of Princeton University or Princeton may
not be used in advertising or publicity pertaining to distribution of the software and/or database. The licence
notice must appear on all copies once WordNet data is used.

The source registry (`server/sources.js`, rows `wordnet` and `usam-lessons`) is updated on this branch after row 54
merges.

## Seed

`seedWordEntries()` loads the content sources and the entries in one transaction. It is idempotent (running it again
adds no row) and safe in parallel (4 seeds at once leave one row per entry and field). On a fresh database an invalid
entry stops it with 0 rows written. Tested on the embedded database, and on PostgreSQL in CI.

- **The code is the source of truth.** Each seed resets every content source (name, licence, tier, **status**,
  notice, URL, fetch date) and every entry from the code. A status changed by hand in the database (for example
  WordNet set to approved) is put back on the next seed; change it in `server/words.js` instead.
- `updated_at` moves only when a row's content changes; a re-seed of the same content keeps it.
- `scripts/seed-word-entries.mjs` uses `DATABASE_URL` (PostgreSQL in production) and the embedded database only when
  it is not set; it loads nothing unless `WORD_ENTRIES=true`.
- `licenses/wordnet.txt` reaches the server: `scripts/deploy.sh` unpacks `git archive` of the release, and the file is
  tracked and not export-ignored (tested). It is not copied into `dist/licenses` while the source is not "in use".

## Not done here

- No route and no learner screen.
- No WordNet data, ConceptNet or Universal Dependencies (later, after the owner's approval and a licence check).
