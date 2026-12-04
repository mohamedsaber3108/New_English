# CEFR can-do descriptors (FEA-4)

`server/content/cefr-descriptors.js` holds CEFR can-do descriptors as data: one per skill and level, in English and
Arabic. `server/cefr.js` loads and checks them. No screen uses them yet; the learner model (FEA-6) and placement v2
(FEA-5) are the planned readers.

## Source: written by us, owner confirmation pending

Every descriptor is **written by us for this platform**, as concrete tasks from its own scenes (a travel desk, a job
interview, a chat with a colleague, a lesson task). The data uses the CEFR level names (A1 to C2) and the skill areas
the CEFR names. After the Reviewer flagged lines that echoed the Council of Europe self-assessment grid, those lines
were rewritten from scratch around these scenes.

- The framework is the CEFR (Council of Europe, 2001; Companion Volume 2020); online interaction, mediation and
  strategies come from the 2020 Companion Volume. In a second round the judges named more lines that echoed official
  ideas (strategies B1, B2, C1, C2, reading C2, spoken interaction B1 and C2, listening C1); they were reworded again
  around the platform's scenes.
- The descriptors are written in our own wording; the owner should confirm. That is our intent, not a
  checked fact. **The owner should confirm the wording before it is used.**
- The test's guard lists 10 well-known Council of Europe phrases. It catches only those exact phrases; it cannot prove
  that no other wording echoes the grid.
- The Council of Europe's terms of use for its descriptor text are **unconfirmed** in this repo, so its text is not
  used. It is listed in the source registry as `coe-cefr-descriptors` (tier C, not used, reference only).

The descriptors are registered as `cefr-descriptors` in `server/sources.js`: tier A as intent, licence and `verified`
**unconfirmed**, note "owner confirmation pending". This doc does not confirm the row. Each descriptor carries
`source: 'usam-own'`. The validator accepts only a registered tier A or tier B source (tier C and unknown sources are
refused), and `loadDescriptors()` refuses to hand the list out while the row is unconfirmed. When the owner confirms,
set `verified` to the record of that confirmation and clear the note.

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
- `loadDescriptors()` returns the list or throws: when the data is broken (it fails at start), and while the source row
  says "owner confirmation pending".
- `descriptorsFor(skill, level)` returns the descriptors of one skill, or of the `speaking` group, at one level.

Tests: `tests/cefr.test.mjs`.

## Not done here

- A database table (the matrix line names migration 014). The data is a reviewed code file for now.
- More than one descriptor per cell, and any screen that shows them.
