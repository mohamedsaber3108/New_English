// Steps 2.3 and 2.5: what "done" means. The browser never says "done": it sends the learner's words, or the server looks at
// what it recorded itself (finished scenes, reviewed cards). The text is measured and not stored.
import {scorePronunciation} from './pronounce.js';

const wordsOf = t => String(t || '').toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || [];
export const similarity = (target, text) => scorePronunciation({target, transcript: String(text || '').slice(0, 600), durationMs: 0, confidence: null, config: {passScore: 75, l1Tips: false}}).score;

// -> {ok, score?, need?}: need says in plain words what is missing.
export function checkText(check, text) {
  const raw = String(text || '').slice(0, 4000), words = wordsOf(raw);
  if (check.type === 'voice' || check.type === 'listen') {
    const score = similarity(check.text, raw), min = check.minScore || 70;
    return {ok: score >= min, score, need: score >= min ? null : `You reached ${score} of 100. You need ${min}. Try once more.`};
  }
  if (check.type === 'words') {
    const n = new Set(words.filter(w => w.length > 1)).size, min = check.count || 8;
    return {ok: n >= min, count: n, need: n >= min ? null : `You have ${n} different words. You need ${min}.`};
  }
  // speak and write: enough words, enough different words (so one word is not repeated), and the words the task asks for
  const min = check.minWords || 12, missing = (check.include || []).filter(w => !words.includes(w));
  const enough = words.length >= min && new Set(words).size >= Math.min(8, Math.ceil(min / 3));
  return {ok: enough && !missing.length, count: words.length, need: words.length < min ? `You have ${words.length} words. You need ${min}.` : !enough ? 'Use different words.' : missing.length ? `Use: ${missing.join(', ')}.` : null};
}
export const TEXT_TYPES = ['voice', 'listen', 'words', 'speak', 'write'];

// Finished scenes the server recorded (scene_plays): the best stars, and whether a later try did at least as well.
export async function sceneDone(q, userId, situationId, {minStars = 1, since}) {
  return (await q.query(`SELECT 1 FROM scene_plays WHERE user_id = $1 AND situation_id = $2 AND status = 'success' AND stars >= $3 AND created_at >= $4 LIMIT 1`, [userId, situationId, minStars, since])).rows.length > 0;
}
export async function retryDone(q, userId, situationId, since) {
  const rows = (await q.query('SELECT score, created_at FROM scene_plays WHERE user_id = $1 AND situation_id = $2 ORDER BY created_at LIMIT 200', [userId, situationId])).rows;
  return rows.some((r, i) => i > 0 && new Date(r.created_at) >= new Date(since) && Number(r.score) >= Number(rows[0].score));
}
export const reviewedSince = async (q, userId, sinceMs) => Number((await q.query('SELECT count(*) AS n FROM review_events WHERE user_id = $1 AND reviewed_at >= $2', [userId, sinceMs])).rows[0].n);

// The start of a Cairo calendar day as a time (Cairo is UTC+2, or +3 in summer).
export function dayStart(day) {
  for (const h of [2, 3]) { const t = Date.parse(`${day}T00:00:00Z`) - h * 3600000; if (new Intl.DateTimeFormat('en-CA', {timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23', day: '2-digit', month: '2-digit', year: 'numeric'}).format(t).endsWith('00')) return t; }
  return Date.parse(`${day}T00:00:00Z`) - 2 * 3600000;
}
