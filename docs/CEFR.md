# CEFR can-do descriptors (FEA-4)

`server/content/cefr-descriptors.js` holds CEFR can-do descriptors as data: one per skill and level, in English and
Arabic. `server/cefr.js` loads and checks them. No screen uses them yet; the learner model (FEA-6) and placement v2
(FEA-5) are the planned readers.

## Source: our own wording

Every descriptor is **written by USAM for this platform**, as concrete tasks from its own scenes (travel, work, study,
chat). The data uses the CEFR level names (A1 to C2) and the skill areas the CEFR names, and nothing else from it:

- no Council of Europe descriptor is copied, paraphrased line by line or translated;
- the Council of Europe's terms of use for its descriptor text are **unconfirmed** in this repo, so its text is not
  used. It is listed in the source registry as `coe-cefr-descriptors` (tier C, not used, reference only).

The descriptors are registered as `cefr-descriptors` (tier A, own work) in `server/sources.js`; this file is the
record that confirms it. Each descriptor carries `source: 'usam-own'`, and the validator accepts only a source that maps
to a registry row whose licence allows the text (tier A confirmed, or tier B with attribution). An unconfirmed or tier C
source is refused.

Note: own wording describes the same levels as the CEFR, but the descriptors are not an official CEFR mapping and are
not validated against learners. Results built on them must not be called an official CEFR certificate.

## Shape

| Field | Rule |
|---|---|
| `id` | `cefr.<skill>.<level>.<n>` (for example `cefr.reading.b1.1`), unique, never reused or renumbered |
| `level` | `A1`, `A2`, `B1`, `B2`, `C1`, `C2` (the app's starter level `ABC` has no descriptors) |
| `skill` | one of the eight below; the id carries the same skill and level |
| `en` | English text |
| `ar` | Arabic text |
| `source` | `usam-own` |

## Skills

| Skill | Meaning |
|---|---|
| `listening` | understanding speech |
| `reading` | understanding written text |
| `spoken-interaction` | speaking with others (with `spoken-production`, the `speaking` group) |
| `spoken-production` | speaking on one's own: describing, presenting |
| `writing` | producing written text |
| `online-interaction` | chats, forums, shared documents, video calls |
| `mediation` | passing meaning on to others: relaying, summarising, explaining |
| `strategies` | coping: asking for repetition, rephrasing, filling gaps |

The skill list follows the requirements matrix line for FEA-4 (spoken interaction, spoken production, listening,
reading, writing, online interaction, mediation, strategies).

## Loader and validator

- `validateDescriptors(list)` returns `{ok, errors}`. It refuses: a malformed or duplicate id, an id that does not match
  its skill and level, an unknown level or skill, missing or wrong-language English or Arabic text, a source the
  registry does not allow, and any skill and level pair with no descriptor (8 skills x 6 levels = 48 at least).
- `loadDescriptors()` returns the list or throws, so a broken data file fails at start.
- `descriptorsFor(skill, level)` returns the descriptors of one skill, or of the `speaking` group, at one level.

Tests: `tests/cefr.test.mjs`.

## Not done here

- A database table (the matrix line names migration 014). The data is a reviewed code file for now.
- More than one descriptor per cell, and any screen that shows them.
