// Grammar and style checks for the writing studio (feature 7), from a self-hosted LanguageTool server
// (https://github.com/languagetool-org/languagetool, free, LGPL). Off unless LANGUAGETOOL_URL is set, for example
// http://127.0.0.1:8010 when LanguageTool runs on the same server. The learner's text goes only to that server, and
// only from signed-in learners (the route needs a session and has its own rate limit).
// Plain http is accepted only for loopback or private addresses, so learner text never crosses the internet unencrypted.
const MAX = 2000, MAX_REPLY = 256 * 1024;
export const GRAMMAR_MAX_IN_FLIGHT = 4;
let inFlight = 0;

const PRIVATE_HOST = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\]|[a-z0-9-]+)$/i;
// The server address, or null when it is missing or unsafe: http(s) only, no user or password, no query or hash, and
// plain http only for loopback, private or single-label (container) hosts.
export function grammarUrl(env = process.env) {
  let u; try { u = new URL(String(env.LANGUAGETOOL_URL || '')); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) return null;
  if (u.protocol === 'http:' && !PRIVATE_HOST.test(u.hostname)) return null;
  return u.origin + u.pathname.replace(/\/+$/, '');
}
export const grammarConfigured = (env = process.env) => grammarUrl(env) !== null;

export function shapeMatches(data, text) {
  const list = Array.isArray(data?.matches) ? data.matches : [];
  return list.slice(0, 30).map(m => {
    const offset = Number(m.offset) || 0, length = Number(m.length) || 0;
    return {offset, length, text: String(text).slice(offset, offset + length).slice(0, 80), message: String(m.message || '').slice(0, 300),
      replacements: (Array.isArray(m.replacements) ? m.replacements : []).slice(0, 3).map(r => String(r?.value || '').slice(0, 60)).filter(Boolean),
      kind: String(m.rule?.issueType || 'grammar').slice(0, 30)};
  }).filter(m => m.length > 0 && m.offset >= 0 && m.offset + m.length <= String(text).length);
}

const unavailable = () => Object.assign(Error('The grammar checker is not available right now.'), {status: 503});

export async function checkGrammar(text, {env = process.env, fetchImpl = fetch, timeoutMs = 8000} = {}) {
  const base = grammarUrl(env);
  if (!base) throw Object.assign(Error('Grammar checks are not switched on.'), {status: 503});
  const all = String(text || ''), t = all.slice(0, MAX);
  if (t.trim().length < 3) throw Object.assign(Error('Write a sentence first.'), {status: 400});
  // One LanguageTool (a Java process) serves everyone: beyond a few checks at once the next one is turned away.
  if (inFlight >= GRAMMAR_MAX_IN_FLIGHT) throw Object.assign(Error('The grammar checker is busy. Try again in a few seconds.'), {status: 429});
  inFlight++;
  try {
    const body = new URLSearchParams({text: t, language: 'en-US', level: 'default'});
    let r;
    try { r = await fetchImpl(base + '/v2/check', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json'}, body, redirect: 'error', signal: AbortSignal.timeout(timeoutMs)}); }
    catch { throw unavailable(); }
    if (!r.ok) throw unavailable();
    let raw; try { raw = await r.text(); } catch { throw unavailable(); }
    if (raw.length > MAX_REPLY) throw unavailable();
    let data; try { data = JSON.parse(raw); } catch { throw unavailable(); }
    return {matches: shapeMatches(data, t), checked: t.length, truncated: all.length > MAX};
  } finally { inFlight--; }
}
