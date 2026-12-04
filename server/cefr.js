// FEA-4: loader and validator for the CEFR can-do descriptors (server/content/cefr-descriptors.js).
// Not used by any screen yet; the learner model (FEA-6) and placement v2 (FEA-5) will read it through loadDescriptors().
import {DESCRIPTORS} from './content/cefr-descriptors.js';
import {SOURCES} from './sources.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
// The skill areas: the four classic skills (speaking split into interaction and production), plus online interaction,
// mediation and strategies, as the requirements matrix (FEA-4) lists them.
export const SKILLS = ['listening', 'reading', 'spoken-interaction', 'spoken-production', 'writing', 'online-interaction', 'mediation', 'strategies'];
export const SKILL_GROUPS = {speaking: ['spoken-interaction', 'spoken-production']};
const ID = /^cefr\.([a-z-]+)\.(a1|a2|b1|b2|c1|c2)\.(\d+)$/;
const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;

// A descriptor's source must be a row of the source registry whose licence lets us use the text: our own wording
// (tier A, confirmed), or a tier B row with attribution. Unconfirmed or tier C sources are refused.
export const SOURCE_IDS = {'usam-own': 'cefr-descriptors'};
const sourceAllowed = s => { const row = SOURCES.find(r => r.id === SOURCE_IDS[s]); return !!row && row.verified !== 'unconfirmed' && (row.tier === 'A' || (row.tier === 'B' && row.attribution)); };

export function validateDescriptors(list) {
  const errors = [];
  if (!Array.isArray(list) || !list.length) return {ok: false, errors: ['no descriptors']};
  const ids = new Set();
  list.forEach((d, i) => {
    const at = `descriptor[${i}] (${d?.id})`;
    if (typeof d?.id !== 'string' || !ID.test(d.id)) errors.push(`${at}: id must look like cefr.<skill>.<level>.<n>`);
    else {
      if (ids.has(d.id)) errors.push(`${at}: duplicate id`);
      ids.add(d.id);
      const [, skill, level] = ID.exec(d.id);
      if (skill !== d.skill || level.toUpperCase() !== d.level) errors.push(`${at}: id does not match its skill and level`);
    }
    if (!LEVELS.includes(d?.level)) errors.push(`${at}: unknown level "${d?.level}"`);
    if (!SKILLS.includes(d?.skill)) errors.push(`${at}: unknown skill "${d?.skill}"`);
    if (typeof d?.en !== 'string' || d.en.trim().length < 15 || !LATIN.test(d.en) || ARABIC.test(d.en)) errors.push(`${at}: English text missing or not English`);
    if (typeof d?.ar !== 'string' || d.ar.trim().length < 10 || !ARABIC.test(d.ar)) errors.push(`${at}: Arabic text missing or not Arabic`);
    if (!sourceAllowed(d?.source)) errors.push(`${at}: source "${d?.source}" is not a registry row whose licence allows the text`);
  });
  for (const skill of SKILLS) for (const level of LEVELS) if (!list.some(d => d?.skill === skill && d?.level === level)) errors.push(`missing: ${skill} ${level}`);
  return {ok: errors.length === 0, errors};
}

// Returns the checked list, or throws when it is not valid (so a broken data file fails at start, not in a screen).
export function loadDescriptors(list = DESCRIPTORS) {
  const r = validateDescriptors(list);
  if (!r.ok) throw new Error('CEFR descriptors are not valid: ' + r.errors.slice(0, 5).join('; '));
  return list;
}

// The descriptors of one skill (or skill group, such as 'speaking') at one level.
export const descriptorsFor = (skill, level, list = loadDescriptors()) => { const skills = SKILL_GROUPS[skill] || [skill]; return list.filter(d => skills.includes(d.skill) && d.level === level); };
