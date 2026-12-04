// SHC-7: rule-based PII masker for text that is about to leave this server (an AI provider) or reach a log line.
// It masks email addresses, Egyptian phone numbers, Egyptian national ID numbers and card-like numbers, in any digit
// script, with any separators between the digit groups.
//
// Before searching, a normalised copy is made: format characters (\p{Cf}: RLM, LRM, ALM U+061C, zero-width joiners ...)
// are removed and every decimal digit (\p{Nd}: Arabic-Indic, Extended Arabic-Indic, fullwidth, Devanagari ...) becomes
// ASCII. Matches are found in the copy and replaced in the original through a position map.
//
// It FAILS CLOSED: maskOrDrop() returns {ok: false, text: null} when the input is not a string, is too long, the masker
// throws, or the result still looks like it holds an email or a long number by a check broader than the masker. Callers
// must then drop the text (no mask, no send). maskMessages() throws MaskError for the same cases.
//
// Not wired into server/ai.js yet: that waits for the provider adapter (row 42). See docs/PII_MASKER.md.

export const MAX_LENGTH = 20000; // longer input is dropped, not masked
export const TOKENS = {email: '[EMAIL]', phone: '[PHONE]', nationalId: '[NATIONAL_ID]', card: '[CARD]', number: '[NUMBER]'};
export class MaskError extends Error { constructor(message) { super(message); this.kind = 'mask_failed'; } }

// ---- normalising ----
// The value of any \p{Nd} digit: Unicode puts decimal digits in runs that start at zero (some runs hold several sets of
// ten, such as the mathematical digits), so the value is the distance to the start of the run, modulo 10.
const ND = /\p{Nd}/u, CF = /\p{Cf}/u;
const digitCache = new Map();
function digitValue(cp) {
  if (cp >= 0x30 && cp <= 0x39) return cp - 0x30;
  if (digitCache.has(cp)) return digitCache.get(cp);
  let start = cp; while (start > 0 && ND.test(String.fromCodePoint(start - 1))) start--;
  const v = (cp - start) % 10; digitCache.set(cp, v); return v;
}
// Returns {text, from, to}: the copy, and for each UTF-16 unit of it the [from, to) range of the original it stands for.
export function normalise(s) {
  let text = ''; const from = [], to = [];
  for (let i = 0; i < s.length;) {
    const cp = s.codePointAt(i), w = cp > 0xFFFF ? 2 : 1, ch = String.fromCodePoint(cp);
    if (CF.test(ch)) { i += w; continue; }
    // decimal digits of any script -> ASCII; other non-ASCII characters are NFKC-folded, so the fullwidth at-sign
    // ＠ and small ﹫ become @, fullwidth letters become ASCII, and circled or superscript digits (category No,
    // such as ① ² ⑩) become ASCII digits
    const out = cp < 0x80 ? ch : ND.test(ch) ? String(digitValue(cp)) : ch.normalize('NFKC');
    for (let k = 0; k < out.length; k++) { text += out[k]; from.push(i); to.push(i + w); }
    i += w;
  }
  return {text, from, to};
}
export const latinDigits = s => normalise(s).text;

// ---- patterns (on the normalised copy) ----
// Bounded so no input can make them slow: local part 1..64, at most 10 domain labels of 1..63, a TLD of 2..24 letters.
const EMAIL = /[A-Za-z0-9._%+-]{1,64}@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.){1,10}[A-Za-z]{2,24}(?![A-Za-z0-9-])/g;
// Separators between digit groups, any number of them: any whitespace (also NBSP, thin and narrow no-break spaces,
// newlines), any dash (hyphen, non-breaking hyphen, en and em dash, minus ...), and . / _ , ٫ ٬ ( ).
// The Arabic comma ، (U+060C) and semicolon ؛ (U+061B) count too.
// Also + * = (and × ÷), so a line such as 3*3=9, 7*7=49, 11*11=121 is masked as [NUMBER] by the masker itself; the
// final check stays a backstop only.
const SEP = '[\\s\\p{Pd}\\u2212._/,\\u060C\\u061B\\u066B\\u066C()+*=\\u00D7\\u00F7]';
const DIGIT_RUN = new RegExp(`\\+?\\(?\\d(?:${SEP}*\\d)*`, 'gu');
const LONG_RUN = 9; // digits: an unclassified run this long is masked anyway ([NUMBER]); shorter runs are prices, years, times

const luhn = d => { let sum = 0; for (let i = 0; i < d.length; i++) { let n = Number(d[d.length - 1 - i]); if (i % 2) { n *= 2; if (n > 9) n -= 9; } sum += n; } return sum % 10 === 0; };
// Egyptian national ID: 14 digits, century 2 (1900s) or 3 (2000s), then YYMMDD, then 7 more digits.
const NATIONAL_ID = /^[23]\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{7}$/;
// Egyptian phones, with the trunk 0 or the country code (+20, 0020, 20): mobiles 010/011/012/015 + 8 digits,
// Cairo and Alexandria landlines 02/03 + 7 or 8 digits.
const PHONE = /^(?:(?:0020|20)0?|0)(?:1[0125]\d{8}|[23]\d{7,8})$/;

function classify(run) {
  const digits = run.replace(/\D/g, '');
  if (NATIONAL_ID.test(digits)) return 'nationalId';
  if (PHONE.test(digits)) return 'phone';
  if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return 'card';
  if (digits.length >= LONG_RUN) return 'number';
  return null;
}

// Masks one string. Throws on a non-string or over-long input; use maskOrDrop() unless you handle that yourself.
export function maskText(text) {
  if (typeof text !== 'string') throw new MaskError('not text');
  if (text.length > MAX_LENGTH) throw new MaskError('too long');
  const found = {email: 0, phone: 0, nationalId: 0, card: 0, number: 0};
  const n = normalise(text);
  const spans = [];
  for (const m of n.text.matchAll(EMAIL)) spans.push([m.index, m.index + m[0].length, 'email']);
  // digits inside an email were masked with it: blank them (same length) before the digit search
  let rest = n.text;
  for (const [a, b] of spans) rest = rest.slice(0, a) + 'x'.repeat(b - a) + rest.slice(b);
  for (const m of rest.matchAll(DIGIT_RUN)) { const kind = classify(m[0]); if (kind) spans.push([m.index, m.index + m[0].length, kind]); }
  spans.sort((x, y) => x[0] - y[0]);
  let out = '', last = 0;
  for (const [a, b, kind] of spans) {
    const s = n.from[a], e = n.to[b - 1];
    if (s < last) continue; // cannot happen (spans do not overlap); never write over text already replaced
    found[kind]++;
    out += text.slice(last, s) + TOKENS[kind];
    last = e;
  }
  return {text: out + text.slice(last), found};
}

// What must not survive masking, checked more broadly than the masker looks: after the same normalising, an email
// shape (unbounded, any letters), or 9+ digits joined by ANY run of characters that are not letters, digits or a colon
// (so every separator the masker knows, plus * # + = ; quotes, brackets and the rest; colons are left out so clock
// times such as 10:30 do not join).
const LEAK_EMAIL = /[\p{L}\p{N}._%+-]@[\p{L}\p{N}-]+\.[\p{L}]{2}/u;
const LEAK_RUN = /\d(?:[^\p{L}\p{N}:]*\d)*/gu;
export function looksUnmasked(t) {
  // any number character NFKC did not fold to a digit (other \p{No}, \p{Nl} such as Roman numerals) counts as a digit
  // here, and the at-sign look-alikes count as @, so the backstop is wider than the masker
  const n = normalise(t).text.replace(/[\p{No}\p{Nl}]/gu, '0').replace(/[\uFF20\uFE6B]/g, '@');
  if (LEAK_EMAIL.test(n)) return true;
  for (const m of n.matchAll(LEAK_RUN)) if (m[0].replace(/\D/g, '').length >= LONG_RUN) return true;
  return false;
}

// The fail-closed entry point. `mask` is injectable for tests only.
export function maskOrDrop(text, {mask = maskText} = {}) {
  try {
    const r = mask(text);
    if (!r || typeof r.text !== 'string' || looksUnmasked(r.text)) return {ok: false, text: null, reason: 'unsafe result'};
    return {ok: true, text: r.text, found: r.found};
  } catch (e) {
    return {ok: false, text: null, reason: e instanceof MaskError ? e.message : 'masker error'};
  }
}

// For an AI call: every message content, and a message name when there is one, masked, or nothing is sent (throws).
export function maskMessages(messages) {
  if (!Array.isArray(messages)) throw new MaskError('not a message list');
  return messages.map(m => {
    const r = maskOrDrop(m?.content);
    if (!r.ok) throw new MaskError('a message could not be masked: ' + r.reason);
    const out = {...m, content: r.text};
    if (m && m.name !== undefined) {
      const nm = maskOrDrop(m.name);
      if (!nm.ok) throw new MaskError('a message name could not be masked: ' + nm.reason);
      out.name = nm.text;
    }
    return out;
  });
}

// For a log field: the masked text, or a fixed marker when it cannot be masked (the original never goes to the log).
export const forLog = text => { const r = maskOrDrop(text); return r.ok ? r.text : '[dropped]'; };
