// Grammar and style checks for the writing studio (feature 7), from a self-hosted LanguageTool server
// (https://github.com/languagetool-org/languagetool, free, LGPL). Off unless LANGUAGETOOL_URL is set, for example
// http://127.0.0.1:8010 when LanguageTool runs on the same server. The learner's text goes only to that server.
const MAX = 2000;
export const grammarConfigured = (env = process.env) => /^https?:\/\/[^\s]+$/.test(String(env.LANGUAGETOOL_URL || ''));

export function shapeMatches(data, text) {
  const list = Array.isArray(data?.matches) ? data.matches : [];
  return list.slice(0, 30).map(m => {
    const offset = Number(m.offset) || 0, length = Number(m.length) || 0;
    return {offset, length, text: String(text).slice(offset, offset + length).slice(0, 80), message: String(m.message || '').slice(0, 300),
      replacements: (Array.isArray(m.replacements) ? m.replacements : []).slice(0, 3).map(r => String(r?.value || '').slice(0, 60)).filter(Boolean),
      kind: String(m.rule?.issueType || 'grammar').slice(0, 30)};
  }).filter(m => m.length > 0 && m.offset >= 0 && m.offset + m.length <= String(text).length);
}

export async function checkGrammar(text, {env = process.env, fetchImpl = fetch} = {}) {
  if (!grammarConfigured(env)) throw Object.assign(Error('Grammar checks are not switched on.'), {status: 503});
  const t = String(text || '').slice(0, MAX);
  if (t.trim().length < 3) throw Object.assign(Error('Write a sentence first.'), {status: 400});
  const url = String(env.LANGUAGETOOL_URL).replace(/\/$/, '') + '/v2/check';
  const body = new URLSearchParams({text: t, language: 'en-US', level: 'default'});
  const r = await fetchImpl(url, {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json'}, body, redirect: 'error', signal: AbortSignal.timeout(8000)});
  if (!r.ok) throw Object.assign(Error('The grammar checker is not available right now.'), {status: 503});
  return {matches: shapeMatches(await r.json(), t), checked: t.length};
}
