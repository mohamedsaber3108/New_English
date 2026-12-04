// SHC-5 / SEC-9: the source and licence registry. Every content source the app uses or plans to use has one row.
// This full list stays on the server side of the repo and is never bundled for the browser: it holds internal notes,
// paths and approval notes. The about page ships only client/src/attributions.js (id, name, attribution), and
// tests/sources.test.mjs checks that file equals attributions() below.
//
// Tiers: A = own work or public domain; B = permissive, attribution kept; C = restricted or needs an owner approval.
// Rights are decided by a person, not by code: `verified` names the file that confirms the licence, or 'unconfirmed'.
// A licence the repo does not confirm says 'unconfirmed'; a tier on such a row is the recorded intent, not a finding
// (`tierNote: 'intent, unconfirmed'`).
//
// status: 'in use' (shipped in this repo), 'runtime' (produced at run time, never stored as content),
//         'planned' (not used yet), 'not used' (installed or kept, but nothing loads it).
// Rules (tests/sources.test.mjs):
// - a tier C row with status 'in use' needs an `approval` note (who, when, what);
// - default taken, owner may change: a tier C row with status 'runtime' is exempt from that, but its `note` must say
//   'owner approval pending' until the owner records an approval;
// - a tier B row needs attribution text that contains the copyright line of the package's own LICENSE file.
export const TIERS = {A: 'own work or public domain', B: 'permissive, attribution kept', C: 'restricted or needs an owner approval'};
export const APPROVAL_PENDING = 'owner approval pending';
const OFL = 'Licensed under the SIL Open Font License, Version 1.1.';
const OFL_AR = 'مرخّص بموجب رخصة SIL المفتوحة للخطوط، الإصدار 1.1.';
// Where a shipped row's licence text is served: the build copies the package's LICENSE there (vite.config.js).
export const licensePath = id => `/licenses/${id}.txt`;

export const SOURCES = [
  {
    id: 'usam-lessons', name: 'USAM lesson content', kind: 'word lists, example sentences, scenes, exercises, story',
    licence: 'unconfirmed (no outside source is named in the repo)', tier: 'A', tierNote: 'intent, unconfirmed', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'learning workspace, guided scenes, review cards, starting check',
    files: ['client/src/data.js', 'server/engine.js', 'client/src/main.jsx', 'server/scenarios/data.js', 'client/src/pronunciationLab.js', 'server/content/word-entries.js', 'server/words.js'], packages: [],
    source: 'written in this repo (first commit 6c6023a)', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'in use', approval: '', note: '',
  },
  {
    id: 'usam-site-copy', name: 'USAM site text', kind: 'landing, pricing, FAQ and page text',
    licence: 'unconfirmed (no outside source is named in the repo)', tier: 'A', tierNote: 'intent, unconfirmed', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'marketing pages, built-in landing content',
    files: ['client/src/landingContent.js', 'server/landing.js', 'client/src/Marketing.jsx'], packages: [],
    source: 'written in this repo', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'in use', approval: '', note: '',
  },
  {
    id: 'usam-logo', name: 'USAM logo', kind: 'images',
    licence: 'USAM brand, used with the owner go-ahead (UI-01)', tier: 'A', tierNote: '', commercial: 'yes (own brand)', redistribution: 'no (brand)',
    attribution: '', used: 'headers, footers, workspace sidebar, onboarding',
    files: ['client/public/brand/usam-logo.png', 'client/public/brand/usam-navigation-logo.png'], packages: [],
    source: 'shared USAM kit (outputs/_shared/kit; sha256 in docs/SHARED_KIT.md)', verified: 'docs/SHARED_KIT.md', lastVerified: '2026-12-04', status: 'in use', approval: '', note: '',
  },
  {
    id: 'usam-language-mark', name: 'USAM Language mark and old wordmark', kind: 'images',
    licence: 'unconfirmed (no origin recorded in the repo)', tier: 'A', tierNote: 'intent, unconfirmed', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'browser tab icon, install manifest, offline cache; the old wordmark is kept but not loaded',
    files: ['client/public/brand/language-mark.svg', 'client/public/brand/usam-wordmark.png'], packages: [],
    source: 'in the repo since the first commit 6c6023a', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'in use', approval: '', note: '',
  },
  {
    id: 'font-dm-sans', name: 'DM Sans', kind: 'font',
    licence: 'OFL-1.1', tier: 'B', tierNote: '', commercial: 'yes (OFL-1.1)', redistribution: 'yes, with the licence; not sold on its own',
    attribution: `DM Sans: Copyright 2014 The DM Sans Project Authors (https://github.com/googlefonts/dm-fonts). ${OFL}`, attributionAr: `خط DM Sans: حقوق النشر 2014 لمؤلفي مشروع DM Sans. ${OFL_AR}`, used: 'English and Latin text',
    files: [], packages: ['@fontsource/dm-sans'],
    source: 'https://github.com/googlefonts/dm-fonts', verified: 'node_modules/@fontsource/dm-sans/LICENSE', lastVerified: '2026-12-04', status: 'in use', approval: '', note: '',
  },
  {
    id: 'font-ibm-plex-sans', name: 'IBM Plex Sans', kind: 'font',
    licence: 'OFL-1.1', tier: 'B', tierNote: '', commercial: 'yes (OFL-1.1)', redistribution: 'yes, with the licence; not sold on its own',
    attribution: `IBM Plex Sans: Copyright 2019 IBM Corp. All rights reserved. ${OFL}`, attributionAr: `خط IBM Plex Sans: حقوق النشر 2019 لشركة IBM، جميع الحقوق محفوظة. ${OFL_AR}`, used: 'English text',
    files: [], packages: ['@fontsource/ibm-plex-sans'],
    source: 'https://github.com/IBM/plex', verified: 'node_modules/@fontsource/ibm-plex-sans/LICENSE', lastVerified: '2026-12-04', status: 'in use', approval: '', note: '',
  },
  {
    id: 'font-ibm-plex-sans-arabic', name: 'IBM Plex Sans Arabic', kind: 'font',
    licence: 'OFL-1.1', tier: 'B', tierNote: '', commercial: 'yes (OFL-1.1)', redistribution: 'yes, with the licence; not sold on its own',
    attribution: `IBM Plex Sans Arabic: Copyright 2019 IBM Corp. All rights reserved. ${OFL}`, attributionAr: `خط IBM Plex Sans Arabic: حقوق النشر 2019 لشركة IBM، جميع الحقوق محفوظة. ${OFL_AR}`, used: 'Arabic text',
    files: [], packages: ['@fontsource/ibm-plex-sans-arabic'],
    source: 'https://github.com/IBM/plex', verified: 'node_modules/@fontsource/ibm-plex-sans-arabic/LICENSE', lastVerified: '2026-12-04', status: 'in use', approval: '', note: '',
  },
  {
    id: 'font-manrope', name: 'Manrope', kind: 'font',
    licence: 'OFL-1.1', tier: 'B', tierNote: '', commercial: 'yes (OFL-1.1)', redistribution: 'yes, with the licence; not sold on its own',
    attribution: `Manrope: Copyright 2019 The Manrope Project Authors (https://github.com/sharanda/manrope). ${OFL}`, attributionAr: `خط Manrope: حقوق النشر 2019 لمؤلفي مشروع Manrope. ${OFL_AR}`, used: 'nothing (no stylesheet imports it since ENL-UI-01)',
    files: [], packages: ['@fontsource/manrope'],
    source: 'https://github.com/sharanda/manrope', verified: 'node_modules/@fontsource/manrope/LICENSE', lastVerified: '2026-12-04', status: 'not used', approval: '', note: '',
  },
  {
    id: 'icons-lucide', name: 'Lucide icons', kind: 'icons (images)',
    licence: 'ISC (parts from Feather, MIT)', tier: 'B', tierNote: '', commercial: 'yes (ISC)', redistribution: 'yes, with the notice',
    attribution: 'Lucide icons: Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022. ISC License.', attributionAr: 'أيقونات Lucide: حقوق النشر لمساهمي Lucide لعام 2022، وأجزاء منها لـ Cole Bemis من 2013 إلى 2022 ضمن مشروع Feather (رخصة MIT). مرخّصة بموجب رخصة ISC.', used: 'icons on every page',
    files: [], packages: ['lucide-react'],
    source: 'https://lucide.dev', verified: 'node_modules/lucide-react/LICENSE', lastVerified: '2026-12-04', status: 'in use', approval: '', note: '',
  },
  {
    id: 'fsrs-6', name: 'FSRS-6 algorithm and default parameters (Open Spaced Repetition)', kind: 'scheduling formulas and 21 default parameters (no code copied)',
    licence: 'MIT (py-fsrs: Copyright (c) 2022 Open Spaced Repetition; ts-fsrs: Copyright (c) 2026 Open Spaced Repetition)', tier: 'B', tierNote: '', commercial: 'yes (MIT)', redistribution: 'yes, with the MIT notice',
    attribution: 'FSRS algorithm by Open Spaced Repetition (MIT licence): https://github.com/open-spaced-repetition/py-fsrs/blob/main/LICENSE', attributionAr: 'خوارزمية FSRS من مشروع Open Spaced Repetition، مرخّصة بموجب رخصة MIT.', used: 'server/fsrs.js, only when SCHEDULER=fsrs (off by default); our own implementation of the FSRS-6 formulas with the py-fsrs default parameters',
    files: ['server/fsrs.js'], packages: [], licenseFile: 'licenses/fsrs-6.txt',
    source: 'https://github.com/open-spaced-repetition/py-fsrs (fsrs/scheduler.py DEFAULT_PARAMETERS, FSRS-6)', verified: 'https://github.com/open-spaced-repetition/py-fsrs/blob/main/LICENSE', lastVerified: '2026-12-04', status: 'not used', approval: '', note: '',
  },
  {
    id: 'cefr-descriptors', name: 'USAM CEFR can-do descriptors', kind: 'can-do statements per skill and level (English and Arabic)',
    licence: 'unconfirmed (written by us in this repo for FEA-4, meant as own work; owner confirmation pending that no outside text was used)', tier: 'A', tierNote: 'intent, unconfirmed', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'not wired into a screen yet; for the learner model and placement v2',
    files: ['server/content/cefr-descriptors.js'], packages: [],
    source: 'written in this repo (docs/CEFR.md)', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'not used', approval: '', note: 'owner confirmation pending',
  },
  {
    id: 'coe-cefr-descriptors', name: 'Council of Europe CEFR descriptors', kind: 'reference only: level names and skill areas',
    licence: 'unconfirmed (the terms of use are not recorded in this repo)', tier: 'C', tierNote: '', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'reference only: the USAM descriptors are written in our own wording; the owner should confirm. They follow the level names (A1 to C2) and the skill areas',
    files: [], packages: [],
    source: 'CEFR (Council of Europe, 2001; Companion Volume 2020)', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'not used', approval: '', note: '',
  },
  {
    id: 'staff-content', name: 'Content entered in the operations console', kind: 'curriculum units, lessons, exercises; landing CMS text',
    licence: 'unconfirmed (depends on what staff enter)', tier: 'A', tierNote: 'intent, unconfirmed', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'curriculum tables (migration 010), landing CMS',
    files: [], packages: [],
    source: 'database, entered by staff', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'in use', approval: '', note: '',
  },
  {
    id: 'ai-replies', name: 'AI coach and live scene replies (OpenAI)', kind: 'AI output',
    licence: 'unconfirmed (provider terms are not in the repo)', tier: 'C', tierNote: '', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'coach and live scenes, only when OPENAI_API_KEY is set; shown to one learner, not stored as content',
    files: [], packages: [],
    source: 'server/ai.js (OpenAI-compatible endpoint)', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'runtime', approval: '', note: APPROVAL_PENDING,
  },
  {
    id: 'browser-speech', name: 'Browser speech voices', kind: 'audio (generated by the browser)',
    licence: 'unconfirmed (set by the browser and operating system)', tier: 'C', tierNote: '', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'read-aloud and voice typing, only when the learner presses a voice button; no audio file is stored',
    files: [], packages: [],
    source: 'Web Speech API in the learner browser', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'runtime', approval: '', note: APPROVAL_PENDING,
  },
  {
    id: 'wordnet', name: 'WordNet', kind: 'word entries and definitions',
    licence: 'WordNet 3.0 licence (Princeton University): use, copy, modify and distribute with the copyright notice and disclaimer on all copies; full text in licenses/wordnet.txt', tier: 'C', tierNote: '', commercial: 'yes, with the notice', redistribution: 'yes, with the notice on all copies',
    attribution: '', used: 'planned: synonyms of word entries (FEA-14); the field is schema-ready in server/words.js and no WordNet data is shipped',
    files: [], packages: [],
    source: 'https://wordnet.princeton.edu (WordNet 3.0)', verified: 'https://wordnetcode.princeton.edu/3.0/LICENSE', lastVerified: '2026-12-04', status: 'planned', approval: '', note: 'owner approval pending; the name of Princeton University or Princeton may not be used in advertising or publicity (licence)',
  },
];

// What the about page may show: only rows that are shipped or produced at run time and carry attribution text, and only
// their id, name and attribution. client/src/attributions.js must equal this (tests/sources.test.mjs).
export const attributions = (list = SOURCES) => list.filter(s => (s.status === 'in use' || s.status === 'runtime') && s.attribution).map(({id, name, attribution, attributionAr, packages, licenseFile}) => ({id, name, attribution, attributionAr, ...(packages.length || licenseFile ? {license: licensePath(id)} : {})}));
// The licence files the build ships: one per shipped row with a package, copied from node_modules/<package>/LICENSE,
// or, for a row without a package (formulas we implemented ourselves), from its licenseFile in this repo.
export const licenseFiles = (list = SOURCES) => list.filter(s => (s.status === 'in use' || s.status === 'runtime') && s.attribution && (s.packages.length || s.licenseFile)).map(s => ({id: s.id, from: s.packages.length ? `node_modules/${s.packages[0]}/LICENSE` : s.licenseFile, to: `licenses/${s.id}.txt`}));
