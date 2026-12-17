// D3 audience builder (pure). A broadcast can go to one of three fixed audiences ('all', 'active', 'subscribers') or
// to a custom audience: up to six rules joined by "all of" or "any of". The custom form is checked here, and
// compiled to SQL where every field name and operator comes from the table below and every value is a numbered
// query parameter, never text pasted into the query. The browser imports this file for the same checks and the
// plain-words description, so the screen and the server agree.
export const AUDIENCE_PRESETS = ['all', 'active', 'subscribers'];
export const AUDIENCE_MAX_RULES = 6;
export const AUDIENCE_FIELDS = {
  lastActive: {label: 'Days since last practice', unit: 'days', max: 3650, never: 100000, ops: ['gte', 'lte']},
  xp: {label: 'Total XP', unit: 'XP', max: 10000000, ops: ['gte', 'lte']},
  accountAge: {label: 'Days since sign-up', unit: 'days', max: 3650, ops: ['gte', 'lte']},
  plan: {label: 'Plan', values: ['subscriber', 'free'], ops: ['is']}
};
export const AUDIENCE_OP_LABEL = {gte: 'at least', lte: 'at most', is: 'is'};
const bad = msg => Object.assign(Error(msg), {status: 400});

// Returns a preset name, or {match, rules} with every rule checked and copied (nothing else is kept).
export function cleanAudience(input) {
  if (input == null) return 'all';
  if (typeof input === 'string') { if (AUDIENCE_PRESETS.includes(input)) return input; throw bad('audience: all, active, subscribers or a custom audience.'); }
  if (typeof input !== 'object' || Array.isArray(input)) throw bad('audience: all, active, subscribers or a custom audience.');
  const match = input.match === undefined ? 'all' : input.match;
  if (match !== 'all' && match !== 'any') throw bad('audience.match: all or any.');
  if (!Array.isArray(input.rules) || !input.rules.length) throw bad('A custom audience needs at least one rule.');
  if (input.rules.length > AUDIENCE_MAX_RULES) throw bad(`A custom audience has at most ${AUDIENCE_MAX_RULES} rules.`);
  const rules = input.rules.map((r, i) => {
    const at = `audience rule ${i + 1}`;
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw bad(`${at} must be {field, op, value}.`);
    const f = typeof r.field === 'string' && Object.hasOwn(AUDIENCE_FIELDS, r.field) ? AUDIENCE_FIELDS[r.field] : null;
    if (!f) throw bad(`${at}: unknown field.`);
    if (!f.ops.includes(r.op)) throw bad(`${at}: ${r.field} takes ${f.ops.map(o => AUDIENCE_OP_LABEL[o]).join(' or ')}.`);
    if (f.values) { if (!f.values.includes(r.value)) throw bad(`${at}: ${r.field} is ${f.values.join(' or ')}.`); }
    else if (typeof r.value !== 'number' || !Number.isInteger(r.value) || r.value < 0 || r.value > f.max) throw bad(`${at}: ${f.label} must be a whole number from 0 to ${f.max}.`);
    return {field: r.field, op: r.op, value: r.value};
  });
  return {match, rules};
}

// Plain words for the screen and the audit log: "Days since last practice is at least 30 and Plan is free".
export function describeAudience(a) {
  if (typeof a === 'string') return {all: 'All active accounts', active: 'Practised in the last 14 days', subscribers: 'Current subscribers'}[a] || a;
  const part = r => { const f = AUDIENCE_FIELDS[r.field]; return `${f.label} ${AUDIENCE_OP_LABEL[r.op]} ${f.values ? r.value : r.value + (f.unit === 'XP' ? ' XP' : '')}`; };
  return a.rules.map(part).join(a.match === 'any' ? ' or ' : ' and ');
}

// {where, params}: where starts with WHERE and uses $startAt, $startAt + 1 ... for the values in params.
// A learner who never practised counts as "100000 days since last practice", so "inactive for 30 days or more" includes them.
export function compileAudience(audience, startAt = 1, now = Date.now()) {
  const a = cleanAudience(audience);
  if (typeof a === 'string') throw Error('compileAudience takes a custom audience.');
  const params = [], ph = v => { params.push(v); return '$' + (startAt + params.length - 1); };
  const OP = {gte: '>=', lte: '<='};
  const parts = a.rules.map(r => {
    if (r.field === 'lastActive') return `COALESCE(EXTRACT(EPOCH FROM (now() - (SELECT max(a.created_at) FROM learning_activities a WHERE a.user_id = users.id))) / 86400, ${AUDIENCE_FIELDS.lastActive.never}) ${OP[r.op]} ${ph(r.value)}::numeric`;
    if (r.field === 'xp') return `COALESCE((SELECT sum(a.xp) FROM learning_activities a WHERE a.user_id = users.id), 0) ${OP[r.op]} ${ph(r.value)}::numeric`;
    if (r.field === 'accountAge') return `EXTRACT(EPOCH FROM (now() - users.created_at)) / 86400 ${OP[r.op]} ${ph(r.value)}::numeric`;
    return `${r.value === 'free' ? 'NOT ' : ''}EXISTS (SELECT 1 FROM entitlements e WHERE e.user_id = users.id AND e.expires_at > ${ph(now)}::bigint)`;
  });
  return {where: `WHERE status = 'active' AND (${parts.join(a.match === 'any' ? ' OR ' : ' AND ')})`, params};
}
