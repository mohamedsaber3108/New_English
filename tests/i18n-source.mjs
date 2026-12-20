// Tests that read a screen's source text to check what it says (for example a text that must stay, or a link that must exist)
// use readClient(). The screens now call t('area.part.n') instead of holding the words, so readClient puts the words of
// one language back in place of each call: {t('k')} in markup becomes the text, a="{t('k')}" becomes a="text", and a bare
// t('k') becomes a quoted string. A test written against the Arabic source keeps working with lang 'ar' (the default);
// the same check can be made with lang 'en' for the English version.
import {readFile} from 'node:fs/promises';
import {messages, messagesEn} from '../client/src/i18n/index.js';

const quote = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'";
export function expandKeys(src, lang = 'ar') {
  const table = lang === 'en' ? messagesEn : messages;
  const look = k => { const v = table[k] ?? messagesEn[k]; return typeof v === 'string' ? v : typeof v === 'object' ? v.other : undefined; };
  return src
    .replace(/=\{t\('([a-z0-9_.]+)'\)\}/g, (m, k) => look(k) === undefined ? m : `="${look(k).replace(/"/g, '&quot;')}"`)
    .replace(/\{t\('([a-z0-9_.]+)'\)\}/g, (m, k) => look(k) === undefined ? m : look(k))
    .replace(/\bt\('([a-z0-9_.]+)'(?:, *\{[^}]*\})?\)/g, (m, k) => look(k) === undefined ? m : quote(look(k)))
    .replace(/\{' '\}/g, ' ');
}
export const readClient = async (path, lang = 'ar') => expandKeys(await readFile(new URL('../client/src/' + path.replace(/^client\/src\//, ''), import.meta.url), 'utf8'), lang);
