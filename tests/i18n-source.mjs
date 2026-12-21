// Tests that read a screen's source text to check what it says (for example a text that must stay, or a link that must exist)
// use readClient(). The screens now call t('area.part.n') instead of holding the words, so readClient puts the words of
// one language back in place of each call: {t('k')} in markup becomes the text, a="{t('k')}" becomes a="text", and a bare
// t('k') becomes a quoted string. A test written against the Arabic source keeps working with lang 'ar' (the default);
// the same check can be made with lang 'en' for the English version.
import {readFile} from 'node:fs/promises';
import {messages, messagesEn} from '../client/src/i18n/index.js';

const quote = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'";
// t('key', {v0: expr, v1: expr}) is put back as the template string it came from: `Table ${expr} per day`.
const splitTop = str => { const out = []; let depth = 0, cur = '', q = null; for (const ch of str) { if (q) { cur += ch; if (ch === q) q = null; continue; } if (ch === "'" || ch === '"' || ch === '`') { q = ch; cur += ch; continue; } if ('([{'.includes(ch)) depth++; if (')]}'.includes(ch)) depth--; if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur); return out; };
const expandCalls = (src, look) => {
  let out = '', i = 0; const re = /\bt\('([a-z0-9_.]+)', *\{/g; let m;
  while ((m = re.exec(src))) {
    let depth = 1, j = re.lastIndex; while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
    if (src[j] !== ')') continue; // not a plain call
    const text = look(m[1]); if (text === undefined) continue;
    const vars = {}; for (const part of splitTop(src.slice(re.lastIndex, j - 1))) { const k = part.indexOf(':'); if (k > 0) vars[part.slice(0, k).trim()] = part.slice(k + 1).trim(); }
    const tpl = text.replace(/[`\\]|\$\{/g, c => '\\' + c).replace(/\{(\w+)\}/g, (x, n) => Object.hasOwn(vars, n) ? '${' + vars[n] + '}' : x);
    out += src.slice(i, m.index) + '`' + tpl + '`'; i = j + 1; re.lastIndex = j + 1;
  }
  return out + src.slice(i);
};
export function expandKeys(src, lang = 'ar') {
  const table = lang === 'en' ? messagesEn : messages;
  const look = k => { const v = table[k] ?? messagesEn[k]; return typeof v === 'string' ? v : typeof v === 'object' ? v.other : undefined; };
  return expandCalls(src, look)
    .replace(/=\{t\('([a-z0-9_.]+)'\)\}/g, (m, k) => look(k) === undefined ? m : `="${look(k).replace(/"/g, '&quot;')}"`)
    .replace(/\{t\('([a-z0-9_.]+)'\)\}/g, (m, k) => look(k) === undefined ? m : look(k))
    .replace(/\bt\('([a-z0-9_.]+)'(?:, *\{[^}]*\})?\)/g, (m, k) => look(k) === undefined ? m : quote(look(k)))
    .replace(/\{' '\}/g, ' ');
}
export const readClient = async (path, lang = 'ar') => expandKeys(await readFile(new URL('../client/src/' + path.replace(/^client\/src\//, ''), import.meta.url), 'utf8'), lang);
