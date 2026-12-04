# Language registry and pack spec (SHC-8)

`server/languages.js` holds the registry of languages the platform can teach and the spec every language pack must
meet. English is the first pack (`server/packs/en.js`). This is data and checks only: no learner screen uses it yet.

## Registry

| code | English | Arabic | dir | script | status | pack |
|---|---|---|---|---|---|---|
| `en` | English | الإنجليزية | ltr | Latn | active | `en` |
| `de` | German | الألمانية | ltr | Latn | planned | - |
| `fr` | French | الفرنسية | ltr | Latn | planned | - |
| `es` | Spanish | الإسبانية | ltr | Latn | planned | - |
| `ar` | Arabic | العربية | rtl | Arab | off | - |

- `code` is BCP 47 (`en`, `pt-BR`, `zh-Hans`). `dir` must fit the script (`Arab` and `Hebr` are right-to-left).
- `status`: `active` (taught now, needs a pack), `planned` (on the list, no pack), `off` (listed, not planned now).
- `validateRegistry()` refuses duplicate or malformed codes, a missing Arabic or English name, an unknown script or
  status, a direction that does not fit the script, and an active language without a pack.
- **What learners see:** `learnerLanguages()` returns active languages with a pack only (code, names, direction,
  script). `/api/health` `languagePacks` uses it (`["en"]`, as before). Planned and off languages never reach a learner.
- The marketing page's own list of languages and the contact form's language choice are unchanged (they show interest
  in planned languages, not courses).

## Pack spec

A pack is an object with metadata and five parts. The metadata is checked against `PACK_SCHEMA`:

| Field | Rule |
|---|---|
| `code` | BCP 47, in the registry, and the registry entry points at this pack |
| `locale` | BCP 47 locale of the same language (`en-US`) |
| `dir`, `script` | the same as the registry entry; `dir` fits the script |
| `cefr` | levels from `ABC`, `A1` ... `C2` (`ABC` is the starter level before A1) |
| `tts`, `stt` | `{locale, engine}`, engine `browser` or `none` |
| `phonology` | a non-empty id (`en-ipa`) |
| `contentVersion` | `major.minor` or `major.minor.patch` |
| `parts` | all of `lessons`, `vocabulary`, `audio`, `prompts`, `placement` |

Each part has a `source` (where the content lives) and a `load()` that returns it. `validatePack(pack)` loads every
part and checks the content:

| Part | Loaded content must have |
|---|---|
| `lessons` | `units` and `scenarios`, each non-empty, every item with an `id` and a `title`, no duplicate ids |
| `vocabulary` | `words`: a non-empty list of non-empty strings |
| `audio` | `{kind: 'tts', locale}` with the pack's `tts.locale`, or `{kind: 'files', files}` with at least one file |
| `prompts` | `features`: one entry per AI feature, each found in its source |
| `placement` | at least 3 `questions`, each with `id`, `skill`, `question`, 2+ `options` and a `level` from the pack's `cefr` |

`validatePack()` returns `{ok, errors}` and never throws: a part whose `load()` fails is reported as an error.

## English, the first pack

`server/packs/en.js` declares the English content where it already lives; nothing was moved.

| Part | Source |
|---|---|
| metadata | `packs.en` in `server/engine.js` (locale `en-US`, CEFR `ABC`..`C2`, speech `en-US`, phonology `en-ipa`, version `0.1`) |
| `lessons` | `units` and `scenarios` in `client/src/data.js` (console-entered curriculum lives in the database, migration 010) |
| `vocabulary` | the target words of the guided scenes (`scenarios[].words`) |
| `audio` | no recorded audio: the browser's speech synthesis in `en-US` |
| `prompts` | the coach and live-scene system prompts in `server/index.js` |
| `placement` | the starting check, `getAssessment()` in `server/engine.js` (the answer key stays there) |

`tests/languages.test.mjs` runs the validator on it, and refuses packs with a missing part, an unknown or malformed
code, a wrong direction, a direction that does not fit the script, a locale of another language, an unknown CEFR level,
empty or duplicate content, audio in another locale, a missing prompt and too few or wrongly levelled placement items.

## Not done here

- A database registry table (the matrix line names a migration). The registry is a reviewed code file for now; a table
  can be seeded from it when languages are managed in the console.
- German, French, Spanish or Arabic content. They stay planned or off.
