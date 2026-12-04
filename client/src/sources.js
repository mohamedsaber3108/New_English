// SHC-5 / SEC-9: the source and licence registry. Every content source the app uses or plans to use has one row.
// Tiers: A = own work or public domain; B = permissive, attribution kept; C = restricted or needs an owner approval.
// Rights are decided by a person, not by code: `verified` names the file that confirms the licence, or 'unconfirmed'.
// Nothing here is a guess: an unconfirmed licence says 'unconfirmed'. tests/sources.test.mjs keeps this list, the
// content files in the repo and docs/SOURCES.md in step. The about page builds its attribution block from this list.
//
// status: 'in use' (shipped in this repo), 'runtime' (produced at run time, never stored as content),
//         'planned' (not used yet), 'not used' (installed or kept, but nothing loads it).
// A tier C row with status 'in use' needs an `approval` note (who, when, what). A tier B row needs attribution text.
export const TIERS = {A: 'ملك المنصة أو ملك عام', B: 'ترخيص مفتوح مع ذكر المصدر', C: 'مقيد أو يحتاج موافقة'};

export const SOURCES = [
  {
    id: 'usam-lessons', name: 'USAM lesson content', kind: 'word lists, example sentences, scenes, exercises, story',
    licence: 'unconfirmed (no outside source is named in the repo)', tier: 'A', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'learning workspace, guided scenes, review cards, starting check',
    files: ['client/src/data.js', 'server/engine.js', 'client/src/main.jsx'], packages: [],
    source: 'written in this repo (first commit 6c6023a)', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'in use', approval: '',
  },
  {
    id: 'usam-site-copy', name: 'USAM site text', kind: 'landing, pricing, FAQ and page text',
    licence: 'unconfirmed (no outside source is named in the repo)', tier: 'A', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'marketing pages, built-in landing content',
    files: ['client/src/landingContent.js', 'server/landing.js', 'client/src/Marketing.jsx'], packages: [],
    source: 'written in this repo', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'in use', approval: '',
  },
  {
    id: 'usam-logo', name: 'USAM logo', kind: 'images',
    licence: 'USAM brand, used with the owner go-ahead (UI-01)', tier: 'A', commercial: 'yes (own brand)', redistribution: 'no (brand)',
    attribution: '', used: 'headers, footers, workspace sidebar, onboarding',
    files: ['client/public/brand/usam-logo.png', 'client/public/brand/usam-navigation-logo.png'], packages: [],
    source: '/home/ec2-user/projects/usam-ops-status/outputs/_shared/kit (sha256 in docs/SHARED_KIT.md)', verified: 'docs/SHARED_KIT.md', lastVerified: '2026-12-04', status: 'in use', approval: '',
  },
  {
    id: 'usam-language-mark', name: 'USAM Language mark and old wordmark', kind: 'images',
    licence: 'unconfirmed (no origin recorded in the repo)', tier: 'A', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'browser tab icon, install manifest, offline cache; the old wordmark is kept but not loaded',
    files: ['client/public/brand/language-mark.svg', 'client/public/brand/usam-wordmark.png'], packages: [],
    source: 'in the repo since the first commit 6c6023a', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'in use', approval: '',
  },
  {
    id: 'font-dm-sans', name: 'DM Sans', kind: 'font',
    licence: 'OFL-1.1', tier: 'B', commercial: 'yes (OFL-1.1)', redistribution: 'yes, with the licence; not sold on its own',
    attribution: 'DM Sans, Copyright 2014 The DM Sans Project Authors, SIL Open Font License 1.1', used: 'English and Latin text',
    files: [], packages: ['@fontsource/dm-sans'],
    source: 'https://github.com/googlefonts/dm-fonts', verified: 'node_modules/@fontsource/dm-sans/LICENSE', lastVerified: '2026-12-04', status: 'in use', approval: '',
  },
  {
    id: 'font-ibm-plex-sans', name: 'IBM Plex Sans', kind: 'font',
    licence: 'OFL-1.1', tier: 'B', commercial: 'yes (OFL-1.1)', redistribution: 'yes, with the licence; not sold on its own',
    attribution: 'IBM Plex Sans, Copyright 2019 IBM Corp., SIL Open Font License 1.1', used: 'English text',
    files: [], packages: ['@fontsource/ibm-plex-sans'],
    source: 'https://github.com/IBM/plex', verified: 'node_modules/@fontsource/ibm-plex-sans/LICENSE', lastVerified: '2026-12-04', status: 'in use', approval: '',
  },
  {
    id: 'font-ibm-plex-sans-arabic', name: 'IBM Plex Sans Arabic', kind: 'font',
    licence: 'OFL-1.1', tier: 'B', commercial: 'yes (OFL-1.1)', redistribution: 'yes, with the licence; not sold on its own',
    attribution: 'IBM Plex Sans Arabic, Copyright 2019 IBM Corp., SIL Open Font License 1.1', used: 'Arabic text',
    files: [], packages: ['@fontsource/ibm-plex-sans-arabic'],
    source: 'https://github.com/IBM/plex', verified: 'node_modules/@fontsource/ibm-plex-sans-arabic/LICENSE', lastVerified: '2026-12-04', status: 'in use', approval: '',
  },
  {
    id: 'font-manrope', name: 'Manrope', kind: 'font',
    licence: 'OFL-1.1', tier: 'B', commercial: 'yes (OFL-1.1)', redistribution: 'yes, with the licence; not sold on its own',
    attribution: 'Manrope, SIL Open Font License 1.1', used: 'nothing (no stylesheet imports it since ENL-UI-01)',
    files: [], packages: ['@fontsource/manrope'],
    source: 'npm @fontsource/manrope', verified: 'node_modules/@fontsource/manrope/package.json', lastVerified: '2026-12-04', status: 'not used', approval: '',
  },
  {
    id: 'icons-lucide', name: 'Lucide icons', kind: 'icons (images)',
    licence: 'ISC (parts from Feather, MIT)', tier: 'B', commercial: 'yes (ISC)', redistribution: 'yes, with the notice',
    attribution: 'Lucide icons, Copyright Lucide Contributors 2022 and Cole Bemis 2013-2022 (Feather), ISC licence', used: 'icons on every page',
    files: [], packages: ['lucide-react'],
    source: 'https://lucide.dev', verified: 'node_modules/lucide-react/LICENSE', lastVerified: '2026-12-04', status: 'in use', approval: '',
  },
  {
    id: 'staff-content', name: 'Content entered in the operations console', kind: 'curriculum units, lessons, exercises; landing CMS text',
    licence: 'unconfirmed (depends on what staff enter)', tier: 'A', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'curriculum tables (migration 010), landing CMS',
    files: [], packages: [],
    source: 'database, entered by staff', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'in use', approval: '',
  },
  {
    id: 'ai-replies', name: 'AI coach and live scene replies (OpenAI)', kind: 'AI output',
    licence: 'unconfirmed (provider terms are not in the repo)', tier: 'C', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'coach and live scenes, only when OPENAI_API_KEY is set; shown to one learner, not stored as content',
    files: [], packages: [],
    source: 'server/ai.js (OpenAI-compatible endpoint)', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'runtime', approval: '',
  },
  {
    id: 'browser-speech', name: 'Browser speech voices', kind: 'audio (generated by the browser)',
    licence: 'unconfirmed (set by the browser and operating system)', tier: 'C', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'read-aloud and voice typing, only when the learner presses a voice button; no audio file is stored',
    files: [], packages: [],
    source: 'Web Speech API in the learner browser', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'runtime', approval: '',
  },
  {
    id: 'wordnet', name: 'WordNet', kind: 'word entries and definitions',
    licence: 'unconfirmed (not in the repo yet; row 55 keeps its notice)', tier: 'C', commercial: 'unconfirmed', redistribution: 'unconfirmed',
    attribution: '', used: 'planned: word entries (PRS row 55, FEA-14)',
    files: [], packages: [],
    source: 'unconfirmed', verified: 'unconfirmed', lastVerified: '2026-12-04', status: 'planned', approval: '',
  },
];

// The attribution block shows only rows that are shipped or produced at run time and that carry attribution text.
export const attributions = () => SOURCES.filter(s => (s.status === 'in use' || s.status === 'runtime') && s.attribution);
