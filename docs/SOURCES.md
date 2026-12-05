# Sources and licences (SHC-5 / SEC-9)

The registry is `server/sources.js` (`SOURCES`). Every content source the app uses or plans to use has one row:
name, kind, licence, tier, commercial use, redistribution, attribution text, where it is used, the content files or
packages it covers, a source file or URL, the file that confirms the licence (`verified`), the date it was last checked,
a status, an approval note and a status note.

The full registry is not bundled for the browser: it holds internal notes and, later, approval notes. The about page
ships only `client/src/attributions.js`, with the id, name and attribution of each shipped source that needs credit.
`tests/sources.test.mjs` fails if that file differs from the registry's `attributions()` or if any client file imports
the registry.

Each credit is shown in Arabic and in English (the English is the licence's own copyright line), with a link to the
licence text. The build copies each credited package's `LICENSE` byte for byte to `dist/licenses/<id>.txt`
(`vite.config.js`, `ship-licenses`; the list is `licenseFiles()` in the registry). The test checks the files exist,
match the packages and are linked.

Rights are decided by a person, not by code. A licence the repo does not confirm is written as **unconfirmed**. Nothing
here is a guess.

## Tiers

| Tier | Meaning | Rule |
|---|---|---|
| A | own work or public domain | none |
| B | permissive, attribution kept | attribution text required, containing the copyright line of the package's own `LICENSE`; shown on the about page |
| C | restricted, or needs an owner approval | a row with status `in use` needs an `approval` note (who, when, what) |

Status: `in use` (shipped in this repo), `runtime` (produced at run time, never stored as content), `planned`,
`not used` (installed or kept, nothing loads it).

**Default taken, owner may change:** a tier C row with status `runtime` is exempt from the approval check, but until
the owner records an approval its note must say "owner approval pending". The test enforces this. Today that is
`ai-replies` and `browser-speech`.

## Rows

| id | Source | Licence | Tier | Status | Confirmed by |
|---|---|---|---|---|---|
| usam-lessons | USAM lesson content (`data.js`, `engine.js`, `main.jsx`) | unconfirmed | A (intent, unconfirmed) | in use | unconfirmed |
| usam-site-copy | USAM site text (`landingContent.js`, `server/landing.js`, `Marketing.jsx`) | unconfirmed | A (intent, unconfirmed) | in use | unconfirmed |
| usam-logo | USAM logo PNGs | USAM brand, owner go-ahead (UI-01) | A | in use | `docs/SHARED_KIT.md` |
| usam-language-mark | `language-mark.svg`, old `usam-wordmark.png` | unconfirmed | A (intent, unconfirmed) | in use | unconfirmed |
| font-dm-sans | DM Sans | OFL-1.1 | B | in use | `node_modules/@fontsource/dm-sans/LICENSE` |
| font-ibm-plex-sans | IBM Plex Sans | OFL-1.1 | B | in use | `node_modules/@fontsource/ibm-plex-sans/LICENSE` |
| font-ibm-plex-sans-arabic | IBM Plex Sans Arabic | OFL-1.1 | B | in use | `node_modules/@fontsource/ibm-plex-sans-arabic/LICENSE` |
| font-manrope | Manrope | OFL-1.1 | B | not used | `node_modules/@fontsource/manrope/LICENSE` |
| icons-lucide | Lucide icons | ISC (parts MIT, Feather) | B | in use | `node_modules/lucide-react/LICENSE` |
| fsrs-6 | FSRS-6 formulas and default parameters (Open Spaced Repetition, py-fsrs), our own code in `server/fsrs.js` | MIT | B | not used | https://github.com/open-spaced-repetition/py-fsrs/blob/main/LICENSE |
| cefr-descriptors | USAM CEFR can-do descriptors (`server/content/cefr-descriptors.js`) | unconfirmed (written by us; owner confirmation pending) | A (intent, unconfirmed) | not used | unconfirmed |
| coe-cefr-descriptors | CEFR (Council of Europe, 2001; Companion Volume 2020) descriptors, reference only | unconfirmed | C | not used | unconfirmed |
| staff-content | content entered in the console (curriculum, landing CMS) | unconfirmed | A (intent, unconfirmed) | in use | unconfirmed |
| ai-replies | AI coach and live scene replies (OpenAI) | unconfirmed | C | runtime | unconfirmed |
| browser-speech | browser speech voices | unconfirmed | C | runtime | unconfirmed |
| wordnet | WordNet 3.0 (PRS row 55) | WordNet 3.0 licence, notice in licenses/wordnet.txt | C | planned (owner approval pending; no WordNet data shipped) | https://wordnetcode.princeton.edu/3.0/LICENSE (2026-12-04) |

Credit for `fsrs-6`: "FSRS algorithm by Open Spaced Repetition (MIT licence)",
https://github.com/open-spaced-repetition/py-fsrs/blob/main/LICENSE. The about page shows it once the scheduler is in
use (`SCHEDULER=fsrs`); while the flag is off the row stays "not used".

## Unconfirmed (needs the owner)

These rows have no file in the repo that confirms the licence or origin. A tier on them is the recorded intent, not a
finding.

- usam-lessons: written in this repo since the first commit `6c6023a`; no outside source is named. The owner should
  confirm nothing was copied from a third party.
- usam-site-copy: same as above.
- usam-language-mark: no origin recorded for the SVG mark and the old wordmark.
- cefr-descriptors: written by us for this platform; the owner should confirm the wording shares nothing with the Council of Europe descriptors before use. Until then `loadDescriptors()` refuses to load them (docs/CEFR.md).
- coe-cefr-descriptors: the framework is the CEFR (Council of Europe, 2001; Companion Volume 2020). The skill areas online interaction, mediation and strategies come from the 2020 Companion Volume. Its terms for the descriptor text are not recorded here. The USAM descriptors are written in our own wording and follow the level names and skill areas; the owner should confirm. If the owner confirms the terms, a tier B row with attribution could allow quoting.
- staff-content: depends on what staff enter. A per-row source link for console content is not built yet (see below).
- ai-replies: tier C, runtime, owner approval pending. The provider terms are not in the repo. Shown to one learner, not stored. Saving AI output as lesson content needs an approved tier C row first.
- browser-speech: tier C, runtime, owner approval pending. Set by the learner's browser and operating system.
- wordnet: licence confirmed (WordNet 3.0, notice kept in licenses/wordnet.txt and stored with the word entries); its data is not used yet (owner approval pending), so the synonym field is empty. The name of Princeton University or Princeton may not be used in advertising or publicity.

## What the test checks

`tests/sources.test.mjs` fails when:
- a content file has no row. Detection is by file name and type, not by reading the content: any image, audio, video,
  font or data file under `client/public`, `client/src` or `server`; any file whose name looks like content (`data`,
  `content`, `words`, `vocab`, `sentences`, `lessons` ...); the known content code files; and any `@fontsource` or
  icon package in `package.json`. Content written inside another code file under a neutral name is not detected;
- a row names a file that does not exist;
- a tier C row is `in use` without an approval note, or a tier C `runtime` row without an approval lacks the
  "owner approval pending" note;
- a tier B row's attribution does not contain the copyright line of its package's `LICENSE`, or its `verified` field
  does not point at that file;
- a row of unconfirmed origin is not marked "intent, unconfirmed", or a row has a bad tier, status or missing field;
- `client/src/attributions.js` differs from the registry's `attributions()`, ships more than id, name and attribution,
  or a client file imports the registry;
- this file does not list every row, every unconfirmed row under "Unconfirmed", or the runtime exemption.

## Not done here

- A database source table and a publish gate for console content (the matrix ENG-SHC-05 line names a migration). This
  row is the file registry and its test; the per-row source link is a follow-up.
- Legal wording. The attribution block lists the licence notices only.
