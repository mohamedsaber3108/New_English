// Calls for the practice loop (steps 2.3 to 2.8). A 404 means the switch is off: the part simply does not show.
const PREVIEW = import.meta.env.VITE_STATIC_PREVIEW === 'true';
async function call(path, body) {
  const r = await fetch('/api/' + path, {method: body ? 'POST' : 'GET', headers: body ? {'Content-Type': 'application/json'} : {}, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(d.error || 'Something went wrong. Please try again.'), {status: r.status, score: d.score, data: d});
  return d;
}
const quiet = path => PREVIEW ? Promise.resolve(null) : call(path).catch(() => null);
export const practice = {
  missions: () => quiet('platform/missions'), mission: (slot, what, body = {}) => call(`platform/missions/${slot}/${what}`, body), week: (what, body) => call(`platform/missions/week/${what}`, body),
  seasons: () => quiet('platform/seasons'), join: (id, honour) => call(`platform/seasons/${id}/join`, {honour}), day: (id, day, text) => call(`platform/seasons/${id}/days/${day}`, {text}),
  drill: () => call('platform/errors/drill'), answer: (id, answer) => call('platform/errors/answer', {id, answer}),
  again: () => quiet('platform/again'), firstMonth: () => quiet('platform/first-month'), sample: body => call('assessment/sample', body), placement: body => call('assessment/v2', body),
  plan: () => quiet('customer/learning/plan'), report: id => quiet(`customer/learning/sessions/${encodeURIComponent(id)}/report`),
};
