// ADM-23 landing page text blocks (hero title, hero second line, subtitle, button, FAQ items), draft or published,
// versioned. Stored in one `meta` row (no migration). The public page reads only the PUBLISHED version
// (GET /api/landing-content) and keeps its built-in text for every block that is missing. Text only: no HTML is
// accepted here, and the page prints it as text (React escapes it), so a tag could never run. No prices (they live on the
// pricing page) and no repeated FAQ question. The previous published text is kept in full for "restore previous", and
// "back to built-in" clears the published text (the text that was live stays as the previous one).
import {createHash} from 'node:crypto';

export const LANDING_KEY = 'landing_content';
export const LIMITS = {heroTitle: 80, heroEm: 80, heroSubtitle: 300, cta: 40, faqQ: 150, faqA: 600, faqs: 12, heroTitleEn: 80, heroEmEn: 80, heroSubtitleEn: 300, ctaEn: 40};
export const HISTORY_MAX = 30; // shortcut: only the last 30 versions are listed (not their text); move to a table if full history is needed
// Each text block has an Arabic text (the key) and an English text (the key + 'En'). The English page shows the English text and the
// Arabic page the Arabic one; a block left empty keeps the page's built-in text in that language. A question can have an Arabic pair
// (q, a), an English pair (qEn, aEn) or both.
const BLOCKS = ['heroTitle', 'heroEm', 'heroSubtitle', 'cta', 'heroTitleEn', 'heroEmEn', 'heroSubtitleEn', 'ctaEn', 'faqs'];
const bad = message => Object.assign(Error(message), {status: 400});

// Prices live on the pricing page, so an amount next to a currency (جنيه, EGP, ج.م) is refused. Arabic-Indic digits are
// read as digits. shortcut: only digits next to a currency word are caught (not "three hundred pounds" in words, and not a
// currency written another way); widen the list if editors find a way around it.
const AMOUNT = '[0-9][0-9,.\\u066B\\u066C]*';
// English currency words need a word edge, so "compound 2" or "Pounding" is not a price. Up to two words may sit between the number and the
// currency ("300 Egyptian pounds"). A pound or dollar sign counts too.
const CURRENCY = '(?:\\u062C\\u0646\\u064A\\u0647|\\u062C\\u0646\\u064A\\u0629|(?<![A-Za-z])(?:EGP|pounds?)(?![A-Za-z])|\\u062C\\s?\\.\\s?\\u0645\\.?)';
const PRICE_RE = new RegExp(`${AMOUNT}\\s*(?:[A-Za-z]+\\s+){0,2}${CURRENCY}|${CURRENCY}\\s*${AMOUNT}|[\\u00A3$]\\s?${AMOUNT}|${AMOUNT}\\s?[\\u00A3$]`, 'i');
// What the price check reads: Arabic-Indic and full-width digits as digits, and the invisible characters that could split a word
// (soft hyphen, zero-width joiner, direction marks) taken out. The saved text is not changed by this.
const asciiDigits = s => s.replace(/[\u0660-\u0669]/g, d => d.charCodeAt(0) - 0x660).replace(/[\u06F0-\u06F9]/g, d => d.charCodeAt(0) - 0x6F0).replace(/[\uFF10-\uFF19]/g, d => d.charCodeAt(0) - 0xFF10).replace(/[\u00ad\u200d\u200e\u200f]/g, '');
const text = (v, max, name) => {
  if (typeof v !== 'string') throw bad(`${name} must be text.`);
  // control characters out; bidi embedding/override/isolate controls (U+202A-202E, U+2066-2069) out, because they can make text
  // read differently from what was checked. Zero-width characters U+200B, U+200C, U+2060 and U+FEFF go too, so a price
  // split by one of them is still seen as a price. The plain direction marks U+200E and U+200F stay (Arabic text needs them).
  const s = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069\u200b\u200c\u2060\ufeff]/g, '').replace(/\r\n/g, '\n').trim();
  if (s.length > max) throw bad(`${name} is too long (at most ${max} characters).`);
  if (/<[a-z!/?]/i.test(s)) throw bad(`${name} is plain text: no HTML.`);
  if (PRICE_RE.test(asciiDigits(s))) throw bad(`${name} has a price. Prices are not allowed in landing text: they live on the pricing page.`);
  return s;
};
// Two questions are the same when they match after trimming, lower-casing and collapsing spaces and direction marks.
const sameQuestion = q => q.replace(/[\u200e\u200f]/g, '').replace(/\s+/g, ' ').toLowerCase();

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
    const pair = (f, i, qk, ak, label) => {
      const q = text(f[qk] ?? '', LIMITS.faqQ, `${label}${i + 1}`), a = text(f[ak] ?? '', LIMITS.faqA, `${label === 'Question ' ? 'Answer ' : 'English answer '}${i + 1}`);
      if (!q && !a) return null;
      if (!q || !a) throw bad(`${label}${i + 1} needs both a question and an answer.`);
      return [q, a];
    };
    const faqs = c.faqs.map((f, i) => {
      if (!f || typeof f !== 'object' || Array.isArray(f)) throw bad(`Question ${i + 1} is not valid.`);
      const ar = pair(f, i, 'q', 'a', 'Question '), en = pair(f, i, 'qEn', 'aEn', 'English question ');
      if (!ar && !en) return null;
      return {...(ar ? {q: ar[0], a: ar[1]} : {}), ...(en ? {qEn: en[0], aEn: en[1]} : {})};
    }).filter(Boolean);
    for (const [k, label] of [['q', 'Question'], ['qEn', 'English question']]) {
      const seen = new Map();
      faqs.forEach((f, i) => { if (!f[k]) return; const key = sameQuestion(f[k]); if (seen.has(key)) throw bad(`${label} ${i + 1} repeats an earlier question (the same as question ${seen.get(key) + 1}). Each question may appear once.`); seen.set(key, i); });
    }
    if (faqs.length) out.faqs = faqs;
  }
  if (!Object.keys(out).length) throw bad('Write at least one block.');
  return out;
}

export const contentHash = content => createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 16);
const note = (state, e) => [...(state.history || []), e].slice(-HISTORY_MAX);
const empty = () => ({counter: 0, draft: null, published: null, previous: null, history: []});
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
  // `previous` keeps the full text of what was live before, so one click can bring it back (the last live text if nothing is live now)
  return {...s, draft: null, published, previous: s.published || s.previous, history: note(s, {version: published.version, action: 'publish', by: who.id, byName: who.name, at: now, hash: contentHash(published.content)})};
}

// Restore previous: the previous published text goes live again under a NEW version number (numbers never go back), and the
// text it replaces becomes the new `previous`, so a second restore undoes the first. `version` is the previous version the
// administrator saw; a different one gives 409. The draft is not touched.
export function restorePrevious(raw, version, who, now) {
  const s = normalize(raw);
  if (!s.previous) throw Object.assign(Error('There is no earlier published version to restore.'), {status: 404});
  if (Number(version) !== s.previous.version) throw Object.assign(Error('The previous version changed. Reload and read it again before restoring.'), {status: 409});
  const counter = s.counter + 1;
  const published = {version: counter, content: s.previous.content, restoredFrom: s.previous.version, publishedBy: who.id, publishedByName: who.name, publishedAt: now};
  return {...s, counter, published, previous: s.published || null, history: note(s, {version: counter, action: 'restore', restoredFrom: s.previous.version, by: who.id, byName: who.name, at: now, hash: contentHash(published.content)})};
}

// Back to the built-in text: nothing is published any more, so visitors see the page's own text. The text that was live is
// kept as `previous` (restore brings it back). `version` is the published version the administrator saw.
export function clearPublished(raw, version, who, now) {
  const s = normalize(raw);
  if (!s.published) throw Object.assign(Error('Nothing is published: visitors already see the built-in text.'), {status: 404});
  if (Number(version) !== s.published.version) throw Object.assign(Error('The published version changed. Reload and read it again.'), {status: 409});
  const counter = s.counter + 1;
  return {...s, counter, published: null, previous: s.published, history: note(s, {version: counter, action: 'builtin', replaced: s.published.version, by: who.id, byName: who.name, at: now, hash: contentHash(s.published.content)})};
}

// What the console sees (draft, published, previous with its full text, recent history) and what visitors see (published only).
const withHash = x => x ? {...x, hash: contentHash(x.content)} : null;
export const adminView = raw => { const s = normalize(raw); return {draft: withHash(s.draft), published: withHash(s.published), previous: withHash(s.previous), history: s.history, limits: LIMITS}; };
export const publicView = raw => { const p = normalize(raw).published; return p ? {version: p.version, content: p.content} : {version: null, content: null}; };
