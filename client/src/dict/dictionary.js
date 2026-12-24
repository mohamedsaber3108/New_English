// A small English to Arabic dictionary built from the app's own content: the 216 course words and every reader
// glossary. lookup() finds a word even with a plural, past or -ing ending ("tickets", "booked", "booking").
import {ALL_LESSONS} from '../course/courseData.js';
import {READER_TEXTS} from '../readerTexts.js';

const norm = w => String(w || '').toLowerCase().replace(/[’`]/g, "'").replace(/^[^a-z']+|[^a-z']+$/g, '');
let table = null;

function build() {
  const t = new Map();
  const add = (en, ar, ex) => { const k = norm(en); if (k && ar && !t.has(k)) t.set(k, {en: String(en), ar: String(ar), ex: ex || ''}); };
  for (const l of ALL_LESSONS) for (const w of l.words || []) add(w.en, w.ar, w.ex);
  for (const r of READER_TEXTS) for (const [en, g] of Object.entries(r.glossary || {})) add(en, g.ar || g[1], g.en || g[0]);
  return t;
}
const entries = () => (table ||= build());

// Candidate base forms for an inflected word, most likely first.
export function baseForms(word) {
  const w = norm(word), out = [w];
  if (w.endsWith("'s")) out.push(w.slice(0, -2));
  if (w.endsWith('ies')) out.push(w.slice(0, -3) + 'y');
  if (w.endsWith('es')) out.push(w.slice(0, -2));
  if (w.endsWith('s')) out.push(w.slice(0, -1));
  if (w.endsWith('ied')) out.push(w.slice(0, -3) + 'y');
  if (w.endsWith('ed')) out.push(w.slice(0, -2), w.slice(0, -1));
  if (w.endsWith('ing')) out.push(w.slice(0, -3), w.slice(0, -3) + 'e');
  if (/(.)\1(ed|ing)$/.test(w)) out.push(w.replace(/(.)\1(ed|ing)$/, '$1'));
  return [...new Set(out.filter(x => x.length > 1))];
}

export function lookup(word) {
  const t = entries();
  for (const f of baseForms(word)) { const e = t.get(f); if (e) return e; }
  return null;
}

// Splits a sentence into tokens; known words (one word or a two-word phrase like "get up") carry their entry.
export function tapTokens(text) {
  const parts = String(text || '').split(/(\s+)/), out = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p || /^\s+$/.test(p)) { if (p) out.push({text: p}); continue; }
    const two = i + 2 < parts.length ? entries().get(norm(p) + ' ' + norm(parts[i + 2])) : null;
    if (two) { out.push({text: p + parts[i + 1] + parts[i + 2], entry: two}); i += 2; continue; }
    out.push({text: p, entry: lookup(p)});
  }
  return out;
}

export const dictionarySize = () => entries().size;
