// ADM-23 landing page text blocks (hero title, hero second line, subtitle, button, FAQ items), draft or published,
// versioned. Stored in one `meta` row (no migration). The public page reads only the PUBLISHED version
// (GET /api/landing-content) and keeps its built-in text for every block that is missing. Text only: no HTML is
// accepted here, and the page prints it as text (React escapes it), so a tag could never run.
import {createHash} from 'node:crypto';

export const LANDING_KEY = 'landing_content';
export const LIMITS = {heroTitle: 80, heroEm: 80, heroSubtitle: 300, cta: 40, faqQ: 150, faqA: 600, faqs: 12};
export const HISTORY_MAX = 30; // shortcut: only the last 30 versions are listed (not their text); move to a table if full history is needed
const BLOCKS = ['heroTitle', 'heroEm', 'heroSubtitle', 'cta', 'faqs'];
const bad = message => Object.assign(Error(message), {status: 400});

const text = (v, max, name) => {
  if (typeof v !== 'string') throw bad(`${name} must be text.`);
  const s = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n/g, '\n').trim();
  if (s.length > max) throw bad(`${name} is too long (at most ${max} characters).`);
  if (/<[a-z!/?]/i.test(s)) throw bad(`${name} is plain text: no HTML.`);
  return s;
};

// Checks a draft body and returns the clean content. A block that is empty or missing is left out (the page then
// shows its built-in text). Unknown keys are refused so a typo is not saved silently.
export function parseContent(body = {}) {
  const c = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  for (const k of Object.keys(c)) if (!BLOCKS.includes(k)) throw bad(`Unknown block: ${k.slice(0, 40)}.`);
  const out = {};
  for (const k of BLOCKS.filter(b => b !== 'faqs')) {
    if (c[k] === undefined || c[k] === null) continue;
    const s = text(c[k], LIMITS[k], k);
    if (s) out[k] = s;
  }
  if (c.faqs !== undefined && c.faqs !== null) {
    if (!Array.isArray(c.faqs)) throw bad('faqs must be a list.');
    if (c.faqs.length > LIMITS.faqs) throw bad(`At most ${LIMITS.faqs} questions.`);
    const faqs = c.faqs.map((f, i) => {
      if (!f || typeof f !== 'object' || Array.isArray(f)) throw bad(`Question ${i + 1} is not valid.`);
      const q = text(f.q ?? '', LIMITS.faqQ, `Question ${i + 1}`), a = text(f.a ?? '', LIMITS.faqA, `Answer ${i + 1}`);
      if (!q && !a) return null;
      if (!q || !a) throw bad(`Question ${i + 1} needs both a question and an answer.`);
      return {q, a};
    }).filter(Boolean);
    if (faqs.length) out.faqs = faqs;
  }
  if (!Object.keys(out).length) throw bad('Write at least one block.');
  return out;
}

export const contentHash = content => createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 16);
const note = (state, e) => [...(state.history || []), e].slice(-HISTORY_MAX);
const empty = () => ({counter: 0, draft: null, published: null, history: []});
export const normalize = raw => ({...empty(), ...(raw && typeof raw === 'object' ? raw : {})});

// Saving a draft makes the next version number; it replaces any earlier unpublished draft.
export function saveDraft(raw, content, who, now) {
  const s = normalize(raw), version = s.counter + 1;
  return {...s, counter: version, draft: {version, content, editedBy: who.id, editedByName: who.name, editedAt: now}, history: note(s, {version, action: 'draft', by: who.id, byName: who.name, at: now, hash: contentHash(content)})};
}

// Publishing needs the version the administrator read; a newer save in between gives 409 instead of publishing text they did not see.
export function publishDraft(raw, version, who, now) {
  const s = normalize(raw);
  if (!s.draft) throw Object.assign(Error('There is no draft to publish.'), {status: 404});
  if (Number(version) !== s.draft.version) throw Object.assign(Error('The draft changed. Reload and read it again before publishing.'), {status: 409});
  const published = {version: s.draft.version, content: s.draft.content, publishedBy: who.id, publishedByName: who.name, publishedAt: now};
  return {...s, draft: null, published, history: note(s, {version: published.version, action: 'publish', by: who.id, byName: who.name, at: now, hash: contentHash(published.content)})};
}

// What the console sees (draft, published, recent history) and what visitors see (published content only).
export const adminView = raw => { const s = normalize(raw); return {draft: s.draft ? {...s.draft, hash: contentHash(s.draft.content)} : null, published: s.published ? {...s.published, hash: contentHash(s.published.content)} : null, history: s.history, limits: LIMITS}; };
export const publicView = raw => { const p = normalize(raw).published; return p ? {version: p.version, content: p.content} : {version: null, content: null}; };
