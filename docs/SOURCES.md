# Sources and licences (SHC-5 / SEC-9)

The registry is `client/src/sources.js` (`SOURCES`). Every content source the app uses or plans to use has one row:
name, kind, licence, tier, commercial use, redistribution, attribution text, where it is used, the content files or
packages it covers, a source file or URL, the file that confirms the licence (`verified`), the date it was last checked,
a status and, for tier C, an approval note.

Rights are decided by a person, not by code. A licence the repo does not confirm is written as **unconfirmed**. Nothing
here is a guess.

## Tiers

| Tier | Meaning | Rule |
|---|---|---|
| A | own work or public domain | none |
| B | permissive, attribution kept | attribution text required; shown on the about page |
| C | restricted, or needs an owner approval | a row with status `in use` needs an `approval` note (who, when, what) |

Status: `in use` (shipped in this repo), `runtime` (produced at run time, never stored as content), `planned`,
`not used` (installed or kept, nothing loads it).

## Rows

| id | Source | Licence | Tier | Status | Confirmed by |
|---|---|---|---|---|---|
| usam-lessons | USAM lesson content (`data.js`, `engine.js`, `main.jsx`) | unconfirmed | A | in use | unconfirmed |
| usam-site-copy | USAM site text (`landingContent.js`, `server/landing.js`, `Marketing.jsx`) | unconfirmed | A | in use | unconfirmed |
| usam-logo | USAM logo PNGs | USAM brand, owner go-ahead (UI-01) | A | in use | `docs/SHARED_KIT.md` |
| usam-language-mark | `language-mark.svg`, old `usam-wordmark.png` | unconfirmed | A | in use | unconfirmed |
| font-dm-sans | DM Sans | OFL-1.1 | B | in use | `node_modules/@fontsource/dm-sans/LICENSE` |
| font-ibm-plex-sans | IBM Plex Sans | OFL-1.1 | B | in use | `node_modules/@fontsource/ibm-plex-sans/LICENSE` |
| font-ibm-plex-sans-arabic | IBM Plex Sans Arabic | OFL-1.1 | B | in use | `node_modules/@fontsource/ibm-plex-sans-arabic/LICENSE` |
| font-manrope | Manrope | OFL-1.1 | B | not used | `node_modules/@fontsource/manrope/package.json` |
| icons-lucide | Lucide icons | ISC (parts MIT, Feather) | B | in use | `node_modules/lucide-react/LICENSE` |
| staff-content | content entered in the console (curriculum, landing CMS) | unconfirmed | A | in use | unconfirmed |
| ai-replies | AI coach and live scene replies (OpenAI) | unconfirmed | C | runtime | unconfirmed |
| browser-speech | browser speech voices | unconfirmed | C | runtime | unconfirmed |
| wordnet | WordNet (PRS row 55) | unconfirmed | C | planned | unconfirmed |

## Unconfirmed (needs the owner)

These rows have no file in the repo that confirms the licence or origin. The tier is the recorded intent, not a finding.

- usam-lessons: written in this repo since the first commit `6c6023a`; no outside source is named. The owner should
  confirm nothing was copied from a third party.
- usam-site-copy: same as above.
- usam-language-mark: no origin recorded for the SVG mark and the old wordmark.
- staff-content: depends on what staff enter. A per-row source link for console content is not built yet (see below).
- ai-replies: the provider terms are not in the repo. Tier C until the owner records an approval. They are `runtime`:
  shown to one learner, not stored. Saving AI output as lesson content needs an approved tier C row first.
- browser-speech: set by the learner's browser and operating system.
- wordnet: planned for row 55, which must keep its licence notice.

## What the test checks

`tests/sources.test.mjs` fails when:
- a content file has no row: any image, audio, video, font or data file under `client/public`, `client/src` or `server`,
  any `@fontsource` package in `package.json`, and the known content code files;
- a row names a file that does not exist;
- a tier C row is `in use` without an approval note;
- a tier B row has no attribution text, or a row has a bad tier, status or missing field;
- this file does not list every row, or every unconfirmed row under "Unconfirmed";
- the about page does not render the attribution block from the registry.

## Not done here

- A database source table and a publish gate for console content (the matrix ENG-SHC-05 line names a migration). This
  row is the file registry and its test; the per-row source link is a follow-up.
- Legal wording. The attribution block lists the licence notices only.
