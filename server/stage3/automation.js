// Stage 3 automation engine, pure part: rule schema, validation, audience matching and message templates.
// The runner (server/stage3/automation-runner.js) gathers learner facts from the database, calls matchRule() and
// performs the action. A rule:
//   {id, name, enabled, conditions: [{field, op, value}], action: {type, ...}, cooldownDays}
// Every condition must hold (AND). An action runs at most once per learner per rule per cooldown period, so a rule
// that matches every hour does not spam anyone.

export const FIELDS = {
  daysInactive: {label: 'Days since last activity', type: 'number'},
  daysSinceSignup: {label: 'Days since sign-up', type: 'number'},
  streak: {label: 'Current streak (days)', type: 'number'},
  xp: {label: 'Total XP', type: 'number'},
  weekXp: {label: 'XP in the last 7 days', type: 'number'},
  sessions: {label: 'Activities completed', type: 'number'},
  situationsDone: {label: 'Situations completed', type: 'number'},
  subscription: {label: 'Subscription', type: 'enum', options: ['active', 'none']},
  emailVerified: {label: 'Email verified', type: 'enum', options: ['yes', 'no']},
  status: {label: 'Account status', type: 'enum', options: ['active', 'suspended']},
};
export const OPS = {gte: '≥', lte: '≤', eq: '=', neq: '≠'};
export const ACTIONS = {
  message: {label: 'Send an in-app message', fields: ['title', 'body', 'tone']},
  bonus_xp: {label: 'Give bonus XP', fields: ['amount', 'title']},
  admin_digest: {label: 'Add to the admin digest only', fields: []},
};

export const PRESET_RULES = [
  {id: 'welcome', name: 'Welcome new learners', enabled: true, cooldownDays: 3650, conditions: [{field: 'daysSinceSignup', op: 'lte', value: 1}],
    action: {type: 'message', tone: 'success', title: 'Welcome to USAM Language, {name}!', body: 'Start with a 4-minute situation or say your first sentence in the Voice Studio. Small steps every day work best.'}},
  {id: 'winback-3', name: 'Win back after 3 quiet days', enabled: true, cooldownDays: 7, conditions: [{field: 'daysInactive', op: 'gte', value: 3}, {field: 'daysInactive', op: 'lte', value: 30}, {field: 'status', op: 'eq', value: 'active'}],
    action: {type: 'message', tone: 'info', title: 'We miss you, {name}', body: 'Your next conversation is waiting. Five minutes today keeps your English moving.'}},
  {id: 'streak-7', name: 'Reward a 7-day streak', enabled: true, cooldownDays: 7, conditions: [{field: 'streak', op: 'gte', value: 7}],
    action: {type: 'bonus_xp', amount: 50, title: 'Streak bonus: 7 days in a row'}},
  {id: 'unverified', name: 'Flag unverified emails after 2 days', enabled: false, cooldownDays: 30, conditions: [{field: 'emailVerified', op: 'eq', value: 'no'}, {field: 'daysSinceSignup', op: 'gte', value: 2}],
    action: {type: 'admin_digest'}},
];

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const bad = msg => Object.assign(Error(msg), {status: 400});

export function validateRule(input) {
  if (!input || typeof input !== 'object') throw bad('Rule must be an object.');
  const id = clean(input.id, 40).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) throw bad('id: 2-40 lower-case letters, digits or dashes.');
  const name = clean(input.name, 80);
  if (name.length < 3) throw bad('name: at least 3 characters.');
  const cooldownDays = Number(input.cooldownDays ?? 7);
  if (!Number.isInteger(cooldownDays) || cooldownDays < 1 || cooldownDays > 3650) throw bad('cooldownDays: a whole number from 1 to 3650.');
  if (!Array.isArray(input.conditions) || input.conditions.length < 1 || input.conditions.length > 8) throw bad('conditions: 1 to 8 conditions.');
  const conditions = input.conditions.map((c, i) => {
    const f = Object.hasOwn(FIELDS, c?.field ?? '') ? FIELDS[c.field] : undefined;
    if (!f) throw bad(`conditions[${i}].field: unknown field.`);
    if (!Object.hasOwn(OPS, c.op ?? '')) throw bad(`conditions[${i}].op: one of ${Object.keys(OPS).join(', ')}.`);
    // group (upgrade 4): conditions in the same group must all match; the rule matches when any group matches.
    const group = c.group === undefined ? 0 : c.group;
    if (typeof group !== 'number' || !Number.isInteger(group) || group < 0 || group > 3) throw bad(`conditions[${i}].group: 0 to 3.`);
    const g = group ? {group} : {};
    if (f.type === 'number') { const v = Number(c.value); if (!Number.isFinite(v) || v < 0 || v > 1e7) throw bad(`conditions[${i}].value: a number from 0.`); return {field: c.field, op: c.op, value: v, ...g}; }
    if (!f.options.includes(c.value) || !['eq', 'neq'].includes(c.op)) throw bad(`conditions[${i}]: use = or ≠ with ${f.options.join(' or ')}.`);
    return {field: c.field, op: c.op, value: c.value, ...g};
  });
  const a = input.action || {};
  if (!Object.hasOwn(ACTIONS, a?.type ?? '')) throw bad('action.type: message, bonus_xp or admin_digest.');
  let action;
  if (a.type === 'message') {
    const title = clean(a.title, 100), body = clean(a.body, 600), tone = ['info', 'success', 'warning'].includes(a.tone) ? a.tone : 'info';
    if (title.length < 3 || body.length < 3) throw bad('action: a message needs a title and a body.');
    action = {type: 'message', title, body, tone};
  } else if (a.type === 'bonus_xp') {
    const amount = Number(a.amount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 500) throw bad('action.amount: 1 to 500 XP.');
    action = {type: 'bonus_xp', amount, title: clean(a.title, 100) || 'Bonus XP'};
  } else action = {type: 'admin_digest'};
  return {id, name, enabled: input.enabled !== false, cooldownDays, conditions, action};
}

const test = (c, facts) => {
  const v = facts[c.field];
  if (v === undefined || v === null) return false;
  switch (c.op) { case 'gte': return v >= c.value; case 'lte': return v <= c.value; case 'eq': return v === c.value; case 'neq': return v !== c.value; default: return false; }
};
// Conditions without a group are group 0. All conditions of one group must match (AND); any group may match (OR).
export function matchRule(rule, facts) {
  if (!rule.conditions?.length) return false; // a rule must say who it is for (old rules always had conditions)
  const groups = new Map();
  for (const c of rule.conditions) { const k = c.group || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
  for (const list of groups.values()) if (list.every(c => test(c, facts))) return true;
  return false;
}

// {name} {streak} {xp} {weekXp}: only these placeholders, filled with plain text.
export const fillTemplate = (s, facts) => String(s).replace(/\{(name|streak|xp|weekXp)\}/g, (_, k) => k === 'name' ? (String(facts.firstName || 'there')) : String(facts[k] ?? ''));

// The cooldown period key: rules with the same key for a learner have already acted.
export const periodKey = (rule, now = Date.now()) => `${rule.id}:${Math.floor(now / (rule.cooldownDays * 86400000))}`;
