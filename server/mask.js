// SHC-7: rule-based PII masker for text that is about to leave this server (an AI provider) or reach a log line.
// It masks email addresses, Egyptian phone numbers, Egyptian national ID numbers and card-like numbers, in Latin and
// Arabic-Indic digits (٠-٩ and ۰-۹), with spaces, dots or dashes between the digits.
//
// It FAILS CLOSED: maskOrDrop() returns {ok: false, text: null} when the input is not a string, is too long, the masker
// throws, or the result still looks like it holds an email or a long number. Callers must then drop the text (no mask,
// no send) instead of passing the original through. maskMessages() throws MaskError for the same cases.
//
// Not wired into server/ai.js yet: that waits for the provider adapter (row 42). See docs/PII_MASKER.md.

export const MAX_LENGTH = 20000; // longer input is dropped, not masked
export const TOKENS = {email: '[EMAIL]', phone: '[PHONE]', nationalId: '[NATIONAL_ID]', card: '[CARD]', number: '[NUMBER]'};
export class MaskError extends Error { constructor(message) { super(message); this.kind = 'mask_failed'; } }

// Arabic-Indic (U+0660..0669) and Extended Arabic-Indic (U+06F0..06F9) digits become Latin, one UTF-16 unit for one, so
// positions in the normalised copy are positions in the original.
export const latinDigits = s => s.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, d => String((d.charCodeAt(0) & 0xF) % 10));

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// a run of digits with up to two of space, dot, dash or bracket between two digits ("(010) 123-4567"); a "+" or "("
// just before is part of it
const DIGIT_RUN = /\+?\(?\d(?:[ .\-()]{0,2}\d)*/g;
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
  let out = text.replace(EMAIL, () => { found.email++; return TOKENS.email; });
  const norm = latinDigits(out);
  let res = '', last = 0;
  for (const m of norm.matchAll(DIGIT_RUN)) {
    const kind = classify(m[0]);
    if (!kind) continue;
    found[kind]++;
    res += out.slice(last, m.index) + TOKENS[kind];
    last = m.index + m[0].length;
  }
  out = res + out.slice(last);
  return {text: out, found};
}

// What must not survive masking: an email shape, or a run of LONG_RUN or more digits (any script).
export const looksUnmasked = t => { EMAIL.lastIndex = 0; if (EMAIL.test(t)) return true; return [...latinDigits(t).matchAll(DIGIT_RUN)].some(m => m[0].replace(/\D/g, '').length >= LONG_RUN); };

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

// For an AI call: every message content masked, or nothing is sent (throws MaskError).
export function maskMessages(messages, opts) {
  if (!Array.isArray(messages)) throw new MaskError('not a message list');
  return messages.map(m => {
    const r = maskOrDrop(m?.content, opts);
    if (!r.ok) throw new MaskError('a message could not be masked: ' + r.reason);
    return {...m, content: r.text};
  });
}

// For a log field: the masked text, or a fixed marker when it cannot be masked (the original never goes to the log).
export const forLog = (text, opts) => { const r = maskOrDrop(text, opts); return r.ok ? r.text : '[dropped]'; };
