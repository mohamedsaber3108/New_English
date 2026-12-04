// SHC-8: the language registry and the language pack spec.
//
// LANGUAGES lists every language the platform can teach. Only `active` ones reach learners (learnerLanguages());
// `planned` and `off` are listed so the plan is visible, with no pack yet. A pack is declared in server/packs/<code>.js:
// metadata (locale, direction, script, CEFR levels, speech locales, phonology, content version) and five parts
// (lessons, vocabulary, audio, AI prompts, placement items). Each part points at content where it already lives and
// loads it; validatePack() checks the metadata against PACK_SCHEMA and every part's content. Nothing is moved.
// Data only: no screen uses this file yet. See docs/LANGUAGE_PACKS.md.

export const STATUSES = ['active', 'planned', 'off'];
export const CEFR = ['ABC', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']; // ABC = a starter level before A1, as the app uses
export const PARTS = ['lessons', 'vocabulary', 'audio', 'prompts', 'placement'];
// The direction a script is written in. A pack or registry entry whose direction disagrees with its script is refused.
export const SCRIPT_DIR = {Latn: 'ltr', Cyrl: 'ltr', Grek: 'ltr', Hans: 'ltr', Hant: 'ltr', Jpan: 'ltr', Kore: 'ltr', Deva: 'ltr', Arab: 'rtl', Hebr: 'rtl'};
// BCP 47, the subset used here: a 2-3 letter language, optional 4-letter script, optional 2-letter or 3-digit region.
export const BCP47 = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/;

// Deep-frozen: the array, every entry and every name object. Nothing at run time can change the registry (in strict
// mode, as every ES module is, a write throws a TypeError).
const deepFreeze = v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.values(v).forEach(deepFreeze); Object.freeze(v); } return v; };
export const LANGUAGES = deepFreeze([
  {code: 'en', name: {en: 'English', ar: 'الإنجليزية'}, dir: 'ltr', script: 'Latn', status: 'active', pack: 'en'},
  {code: 'de', name: {en: 'German', ar: 'الألمانية'}, dir: 'ltr', script: 'Latn', status: 'planned', pack: null},
  {code: 'fr', name: {en: 'French', ar: 'الفرنسية'}, dir: 'ltr', script: 'Latn', status: 'planned', pack: null},
  {code: 'es', name: {en: 'Spanish', ar: 'الإسبانية'}, dir: 'ltr', script: 'Latn', status: 'planned', pack: null},
  {code: 'ar', name: {en: 'Arabic', ar: 'العربية'}, dir: 'rtl', script: 'Arab', status: 'off', pack: null},
]);

// The pack metadata schema (JSON-Schema style, checked by checkSchema below; no package needed).
export const PACK_SCHEMA = {
  type: 'object',
  required: ['code', 'locale', 'dir', 'script', 'cefr', 'tts', 'stt', 'phonology', 'contentVersion', 'parts'],
  properties: {
    code: {type: 'string', pattern: BCP47},
    locale: {type: 'string', pattern: BCP47},
    dir: {type: 'string', enum: ['ltr', 'rtl']},
    script: {type: 'string', enum: Object.keys(SCRIPT_DIR)},
    cefr: {type: 'array', items: {type: 'string', enum: CEFR}, minItems: 1},
    tts: {type: 'object', required: ['locale', 'engine'], properties: {locale: {type: 'string', pattern: BCP47}, engine: {type: 'string', enum: ['browser', 'none']}}},
    stt: {type: 'object', required: ['locale', 'engine'], properties: {locale: {type: 'string', pattern: BCP47}, engine: {type: 'string', enum: ['browser', 'none']}}},
    phonology: {type: 'string', minLength: 1},
    contentVersion: {type: 'string', pattern: /^\d+\.\d+(?:\.\d+)?$/},
    parts: {type: 'object', required: PARTS},
  },
};
function checkSchema(schema, value, path, errors) {
  const t = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (schema.type && t !== schema.type) { errors.push(`${path}: expected ${schema.type}, got ${t}`); return; }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: "${value}" is not one of ${schema.enum.join(', ')}`);
  if (schema.pattern && !schema.pattern.test(value)) errors.push(`${path}: "${value}" has the wrong form`);
  if (schema.minLength && String(value).length < schema.minLength) errors.push(`${path}: empty`);
  if (schema.minItems && value.length < schema.minItems) errors.push(`${path}: needs at least ${schema.minItems}`);
  if (schema.items && t === 'array') value.forEach((v, i) => checkSchema(schema.items, v, `${path}[${i}]`, errors));
  for (const k of schema.required || []) if (value?.[k] === undefined) errors.push(`${path}.${k}: missing`);
  for (const [k, s] of Object.entries(schema.properties || {})) if (value?.[k] !== undefined) checkSchema(s, value[k], `${path}.${k}`, errors);
}

// ---- what each part's loaded content must look like ----
const nonEmptyText = v => typeof v === 'string' && v.trim().length > 0;
const PART_CHECKS = {
  // lessons: units and scenes, each with an id and a title
  lessons: c => {
    const e = [];
    for (const k of ['units', 'scenarios']) {
      if (!Array.isArray(c?.[k]) || !c[k].length) { e.push(`lessons.${k}: missing or empty`); continue; }
      c[k].forEach((x, i) => { if (!nonEmptyText(x?.id) || !nonEmptyText(x?.title)) e.push(`lessons.${k}[${i}]: needs id and title`); });
      const ids = c[k].map(x => x?.id); if (new Set(ids).size !== ids.length) e.push(`lessons.${k}: duplicate ids`);
    }
    return e;
  },
  // vocabulary: target words, non-empty strings
  vocabulary: c => !Array.isArray(c?.words) || !c.words.length ? ['vocabulary.words: missing or empty'] : c.words.flatMap((w, i) => nonEmptyText(w) ? [] : [`vocabulary.words[${i}]: empty`]),
  // audio: either recorded files (a non-empty list; the paths themselves are not checked yet) or speech synthesis in
  // the pack's locale
  audio: (c, pack) => {
    if (c?.kind === 'tts') return c.locale === pack.tts?.locale ? [] : [`audio.locale "${c?.locale}" differs from tts.locale "${pack.tts?.locale}"`];
    if (c?.kind === 'files') return Array.isArray(c.files) && c.files.length ? [] : ['audio.files: missing or empty'];
    return ['audio.kind: must be "tts" or "files"'];
  },
  // prompts: one entry per AI feature, found in its source
  prompts: c => !Array.isArray(c?.features) || !c.features.length ? ['prompts.features: missing or empty'] : c.features.flatMap((f, i) => f?.found === true ? [] : [`prompts.features[${i}] (${f?.feature}): prompt not found in ${f?.source}`]),
  // placement: questions with an id, a skill, a CEFR level the pack teaches, a question and 2+ options
  placement: (c, pack) => {
    if (!Array.isArray(c?.questions) || c.questions.length < 3) return ['placement.questions: at least 3 needed'];
    return c.questions.flatMap((q, i) => {
      const e = [];
      if (!nonEmptyText(q?.id) || !nonEmptyText(q?.skill) || !nonEmptyText(q?.question)) e.push(`placement.questions[${i}]: needs id, skill and question`);
      if (!pack.cefr?.includes(q?.level)) e.push(`placement.questions[${i}]: level "${q?.level}" is not in the pack's CEFR list`);
      if (!Array.isArray(q?.options) || q.options.length < 2) e.push(`placement.questions[${i}]: needs 2+ options`);
      return e;
    });
  },
};

export function validateRegistry(list = LANGUAGES) {
  const errors = [];
  const codes = list.map(l => l?.code);
  if (new Set(codes).size !== codes.length) errors.push('registry: duplicate codes');
  list.forEach((l, i) => {
    const at = `registry[${i}] (${l?.code})`;
    if (!BCP47.test(String(l?.code || ''))) errors.push(`${at}: code is not BCP 47`);
    if (!nonEmptyText(l?.name?.en) || !nonEmptyText(l?.name?.ar)) errors.push(`${at}: needs an English and an Arabic name`);
    if (!(l?.script in SCRIPT_DIR)) errors.push(`${at}: unknown script "${l?.script}"`);
    else if (l.dir !== SCRIPT_DIR[l.script]) errors.push(`${at}: direction "${l?.dir}" is wrong for script ${l.script}`);
    if (!STATUSES.includes(l?.status)) errors.push(`${at}: unknown status "${l?.status}"`);
    if (l?.status === 'active' && !nonEmptyText(l?.pack)) errors.push(`${at}: an active language needs a pack`);
  });
  return {ok: errors.length === 0, errors};
}

// Checks a pack: the schema, that its code is in the registry with the same direction and script, that the direction
// fits the script, and that every part loads and has valid content. Returns {ok, errors}; never throws.
export async function validatePack(pack, {registry = LANGUAGES} = {}) {
  const errors = [];
  checkSchema(PACK_SCHEMA, pack, 'pack', errors);
  if (!pack || typeof pack !== 'object') return {ok: false, errors};
  const entry = registry.find(l => l.code === pack.code);
  if (!entry) errors.push(`pack.code "${pack.code}" is not in the language registry`);
  else {
    if (entry.dir !== pack.dir) errors.push(`pack.dir "${pack.dir}" differs from the registry ("${entry.dir}")`);
    if (entry.script !== pack.script) errors.push(`pack.script "${pack.script}" differs from the registry ("${entry.script}")`);
    if (entry.pack !== pack.code) errors.push(`the registry does not point ${entry.code} at this pack`);
  }
  if (pack.script in SCRIPT_DIR && pack.dir !== SCRIPT_DIR[pack.script]) errors.push(`pack.dir "${pack.dir}" is wrong for script ${pack.script}`);
  if (typeof pack.locale === 'string' && typeof pack.code === 'string' && pack.locale.split('-')[0] !== pack.code.split('-')[0]) errors.push(`pack.locale "${pack.locale}" is not a locale of ${pack.code}`);
  for (const part of PARTS) {
    const p = pack.parts?.[part];
    if (!p) continue; // reported by the schema as missing
    if (!nonEmptyText(p.source) || typeof p.load !== 'function') { errors.push(`parts.${part}: needs a source and a load()`); continue; }
    let content;
    try { content = await p.load(); } catch (e) { errors.push(`parts.${part}: load() failed (${e.message})`); continue; }
    errors.push(...PART_CHECKS[part](content, pack));
  }
  return {ok: errors.length === 0, errors};
}

// What learners may see: active languages only, with a pack. Planned and off languages never reach a learner.
export const learnerLanguages = (list = LANGUAGES) => list.filter(l => l.status === 'active' && l.pack).map(({code, name, dir, script}) => ({code, name, dir, script}));
