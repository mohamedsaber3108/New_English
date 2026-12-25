// Step 2.4: say it again, better. Pure functions (tests/again.test.mjs): which one thing to change, and what the second try
// shows. One suggestion at most, never a list of mistakes, and kind words when nothing improved.
export const taskKey = (kind, id) => `${kind}:${String(id || 'task').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'task'}`;

// summary: {missing: [goal labels], unusedVocabulary: [word]}; note: an error-bank note {right}. In this order.
export function suggestion({missing = [], note = null, unused = []} = {}) {
  if (missing.length) return {kind: 'goal', value: missing[0]};
  if (note?.right) return {kind: 'mistake', value: note.right};
  if (unused.length) return {kind: 'word', value: unused[0]};
  return null;
}
// A try: {score, goals, goalsTotal, hints, words, seconds}. Unknown numbers are left out, never shown as 0.
const ROWS = [['goals', 1], ['score', 1], ['hints', -1], ['words', 1], ['seconds', 1]];
export function compare(first, second) {
  const rows = ROWS.filter(([k]) => Number.isFinite(first?.[k]) && Number.isFinite(second?.[k])).map(([key, dir]) => ({key, first: first[key], second: second[key], better: Math.sign(second[key] - first[key]) * dir}));
  const main = rows.filter(r => ['goals', 'score', 'hints'].includes(r.key)), side = rows.filter(r => !['goals', 'score', 'hints'].includes(r.key));
  const up = main.some(r => r.better > 0) || (!main.some(r => r.better < 0) && side.some(r => r.better > 0)), down = main.some(r => r.better < 0);
  const best = [...main, ...side].find(r => r.better > 0) || null;
  return {rows, result: up && !(down && (rows.find(r => r.key === 'score')?.better ?? 0) < 0) ? 'better' : down ? 'worse' : 'same', best: best?.key || null};
}
export const countWords = text => (String(text || '').match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || []).length;
