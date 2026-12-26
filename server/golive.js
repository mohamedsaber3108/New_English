// K6/K7: every feature the owner can turn on, in one list. The Go-live panel (Control Center), scripts/enable.sh,
// scripts/disable.sh and docs/OWNER_LAST_STEPS.md are all built from it, so a new switch needs one entry here.
//   keys: what the item needs. {env, label, secret?, optional?, fallback?, generate?}. A key's value is never returned.
//   set:  environment values that turn the item on. Without `set`, the item is on as soon as its keys are there.
//   off:  values written when it is turned off (otherwise the `set` names, or the keys when there is no `set`, are removed).
//   test: the self-test ('email', 'ai', 'languagetool', 'sentences'). built: false = the code is not there yet.
import {createMailer} from './email/index.js';
import {chat, aiConfigured} from './ai.js';
import {ltPatterns} from './languagetool.js';

const KEY = (env, label, more = {}) => ({env, label, ...more});
export const GOLIVE_ITEMS = [
  {id: 'free', name: 'Free plan', what: 'Learners open the first lessons and scenes before they pay.', set: {FREE_TIER: 'on'}},
  {id: 'trial', name: '7-day trial', what: 'A new learner gets the full course for 7 days, once.', set: {TRIAL: 'on'}},
  {id: 'tour', name: 'First-visit tour', what: 'A short tour of the menu on the first visit.', set: {TOUR: 'on'}},
  {id: 'translate', name: 'Tap a word', what: 'Tapping a word in a lesson or scene shows its Arabic meaning.', set: {TAP_TRANSLATE: 'on'}},
  {id: 'unittests', name: 'Unit tests', what: 'A test after each unit and a certificate for the level.', set: {UNIT_TESTS: 'on'}},
  {id: 'streak', name: 'Streak freeze and daily goal', what: 'A missed day does not break the streak; learners choose a daily goal.', set: {STREAK_FREEZE: 'on'}},
  {id: 'referrals', name: 'Invite a friend', what: 'A learner whose friend subscribes gets a free week.', set: {REFERRALS: 'on'}},
  {id: 'offline', name: 'Offline lessons', what: 'Learners save lessons and practise without internet.', set: {OFFLINE_PACKS: 'on'}},
  {id: 'age', name: 'Age question at sign-up', what: 'Sign-up asks the age range; under 18 means no live coach and no marketing messages.', set: {AGE_ASK: 'on'}, note: 'Ask the lawyer first (docs/DATA_MAP.md).'},
  {id: 'ses', name: 'Email', what: 'Password reset and other messages arrive by email.', set: {EMAIL_PROVIDER: 'ses'}, test: 'email', keys: [
    KEY('AWS_ACCESS_KEY_ID', 'Amazon access key ID'), KEY('AWS_SECRET_ACCESS_KEY', 'Amazon secret access key', {secret: true}),
    KEY('SES_REGION', 'Amazon region, for example eu-central-1'), KEY('EMAIL_FROM', 'Verified sender address')]},
  {id: 'weekly', name: 'Weekly progress email', what: 'One email a week with the learner\'s progress.', needs: 'ses', set: {WEEKLY_EMAIL: 'on'}, keys: [
    KEY('WEEKLY_EMAIL_SECRET', 'Unsubscribe-link secret', {secret: true, generate: true})]},
  {id: 'ai', name: 'Live AI coach', what: 'The coach answers live; without it, guided practice stays open.', test: 'ai', keys: [
    KEY('OPENAI_API_KEY', 'AI provider key', {secret: true}), KEY('OPENAI_MODEL', 'Model name from the provider\'s price page', {fallback: 'gpt-4o-mini', optional: true}),
    KEY('AI_MONTHLY_LIMIT_USD', 'Most to spend on AI in one month, in US dollars', {fallback: '50', optional: true}),
    KEY('AI_PRICE_IN_PER_1K_MICRO', 'Provider price for input: millionths of a dollar per 1,000 tokens (USD 0.10 per 1M = 100)', {fallback: '100', optional: true}),
    KEY('AI_PRICE_OUT_PER_1K_MICRO', 'Provider price for output, the same way (USD 0.50 per 1M = 500)', {fallback: '500', optional: true})]},
  {id: 'catalog', name: 'Plan catalog', what: 'What Free, Pro and Max include comes from the Plans screen, and Pro opens the coach with its own allowance.', set: {PLAN_CATALOG: 'on'}, note: 'Look at the preview in Prices & plans first.'},
  {id: 'currencies', name: 'Dollar prices and other currencies', what: 'A learner outside Egypt sees the price in dollars and in the local currency.', set: {MULTI_CURRENCY: 'on'}, note: 'Then open Prices & plans and press "Use the 2026 prices".', keys: [
    KEY('FX_SOURCE_URL', 'Where the daily exchange rates come from', {fallback: 'https://open.er-api.com/v6/latest/USD'})]},
  {id: 'allowance', name: 'Coach messages per month', what: 'Learners see how many coach messages are left; a failed answer does not use one.', needs: 'catalog', set: {COACH_ALLOWANCE: 'on'}},
  {id: 'topup', name: 'Extra coach messages', what: 'A learner who used this month\'s messages can buy 3,000 more.', needs: 'allowance', set: {COACH_TOPUP: 'on'}, note: 'The top-up needs a price in Prices & plans.'},
  {id: 'scenes-plus', name: 'Scenes that teach', what: 'Arabic help inside a scene, partners who remember, a map of scenes done alone, and three faces for how the learner felt.', set: {SCENE_PLUS: 'on'}},
  {id: 'placement', name: 'Better level test', what: 'A four-minute test that follows the answers, with an optional speaking and writing sample. The six questions stay as the fallback.', set: {PLACEMENT_V2: 'true'}},
  {id: 'first-month', name: 'My first month', what: 'Four promises on My course, each kept by a real scene.', set: {FIRST_MONTH: 'on'}},
  {id: 'today', name: 'One clear next step', what: 'Today shows one main button, the missions and the words due, and says why.', set: {NEXT_ACTIVITY_PLAN: 'true'}},
  {id: 'report', name: 'Session report', what: 'Three lines after each session: what went well, one thing to fix, what comes back.', set: {SESSION_REPORT: 'true'}},
  {id: 'say-again', name: 'Say it again, better', what: 'After a task: one thing to change, a second try, both tries side by side, and the task again a week later.', set: {SAY_AGAIN: 'on'}},
  {id: 'missions', name: 'Missions that fit the learner', what: 'Three missions a day at the learner\'s level, a weekly goal and one real-life task. The server checks each one.', set: {MISSIONS: 'on'}},
  {id: 'error-bank', name: 'Mistakes from Arabic', what: 'A three-minute drill, and one short note when a learner\'s sentence has a known mistake.', set: {ERROR_BANK: 'on'}},
  {id: 'seasons', name: 'Seasons', what: 'The Ramadan season and the 7-day speaking challenge, with a season certificate.', set: {SEASONS: 'on'}, note: 'Then open Control Center, Practice content, Seasons and show the one you want.'},
  {id: 'languagetool', name: 'Grammar check', what: 'Writing gets grammar notes from a checker on our own server.', test: 'languagetool', keys: [
    KEY('LANGUAGETOOL_URL', 'Address of the checker', {fallback: 'http://127.0.0.1:8081'})]},
  {id: 'sentences', name: 'Example sentences', what: 'Real example sentences with Arabic under a word.', set: {SENTENCES: 'on'}, test: 'sentences', note: 'Import the sentences first: scripts/import-tatoeba.mjs.'},
  {id: 'teacher', name: 'Teacher mode', what: 'Teachers open classes and give assignments.', set: {TEACHER_MODE: 'on'}, keys: [
    KEY('TEACHER_EMAILS', 'Teacher emails, with commas between them')]},
  {id: 'fsrs', name: 'Smarter review timing', what: 'Each word comes back at a time that fits the learner\'s memory.', set: {SCHEDULER: 'fsrs'}},
  {id: 'automation', name: 'Automatic learner messages', what: 'The rules in Control Center, Automation, run by themselves.', set: {STAGE3_AUTOMATION: 'on'}},
  {id: 'push', name: 'Push reminders', what: 'A reminder on the phone at the time the learner chose.', built: false},
  {id: 'sentry', name: 'Error tracking', what: 'Errors reach the team without personal data.', built: false},
  {id: 'payments', name: 'Card payments', what: 'Learners pay by card on the site.', set: {PAYMENTS_ENABLED: 'true', PAYMENT_PROVIDER: 'mpgs'}, off: {PAYMENTS_ENABLED: 'false'}, note: 'This is the last item to open.', keys: [
    KEY('MPGS_MERCHANT_ID', 'Merchant ID from the bank'), KEY('MPGS_API_PASSWORD', 'API password from the bank', {secret: true}),
    KEY('MPGS_GATEWAY_HOST', 'Gateway host from the bank'), KEY('MPGS_WEBHOOK_SECRET', 'Webhook secret from the bank', {secret: true, optional: true})]},
];
export const golive = id => GOLIVE_ITEMS.find(x => x.id === id) || null;

const present = (env, name) => String(env[name] || '').trim() !== '';
export function itemState(item, env = process.env) {
  const needed = (item.keys || []).filter(k => !k.optional);
  const keys = !needed.length ? null : needed.every(k => present(env, k.env));
  const switched = Object.entries(item.set || {}).every(([k, v]) => String(env[k] || '').toLowerCase() === v);
  return {keys, on: item.built !== false && switched && keys !== false, switched: item.set ? switched : keys === true};
}
export const enableCommand = id => `sudo bash /opt/usam-language/current/scripts/enable.sh ${id}`;
export const disableCommand = id => `sudo bash /opt/usam-language/current/scripts/disable.sh ${id}`;
export function lastStep(item) {
  if (item.built === false) return 'Not ready yet: it is still being built.';
  const asks = (item.keys || []).filter(k => !k.generate).map(k => k.label + (k.optional ? ' (optional)' : ''));
  return [item.needs ? `Turn on "${golive(item.needs).name}" first.` : '', item.note || '', asks.length ? `Have ready: ${asks.join('; ')}.` : '', `Run: ${enableCommand(item.id)}`].filter(Boolean).join(' ');
}
// For the panel: yes/no answers only, never a value.
export const goliveView = (env = process.env) => GOLIVE_ITEMS.map(x => ({id: x.id, name: x.name, what: x.what, ...itemState(x, env), built: x.built !== false, test: x.test || null, lastStep: lastStep(x)}));

const TESTS = {
  async email({env, to, mailer = createMailer({env})}) {
    const r = await mailer.send({to, subject: 'USAM Language: test email', text: 'Email works. You can delete this message.'});
    return r.ok ? {ok: true, detail: `Sent to ${to}.`} : {ok: false, detail: `Not sent: ${r.error || 'unknown reason'}.`};
  },
  async ai({ai = chat, env}) {
    const model = env.OPENAI_MODEL || 'gpt-4o-mini';
    if (ai === chat && !aiConfigured()) return {ok: false, detail: 'No key.'};
    try { await ai({messages: [{role: 'user', content: 'Reply with the word ready.'}], temperature: 0, feature: 'selftest', maxTokens: 16}); return {ok: true, detail: `The model ${model} answered.`}; }
    catch (e) { return {ok: false, detail: `The model ${model} did not answer: ${e.kind || 'error'}. Check the model name and the key.`}; }
  },
  async languagetool({env, lt = ltPatterns}) {
    const r = await lt('She go to work yesterday and she are happy.', {env});
    return r.source === 'languagetool' ? {ok: true, detail: `The checker answered with ${r.matches.length} notes.`} : {ok: false, detail: `The checker did not answer: ${r.reason}.`};
  },
  async sentences({db}) {
    if (!db) return {ok: true, detail: 'Open the Go-live panel to count the sentences.'};
    const n = Number((await db.query('SELECT count(*)::int AS n FROM sentences')).rows[0].n);
    return n ? {ok: true, detail: `${n} sentences are ready.`} : {ok: false, detail: 'No sentences yet: run the import.'};
  },
};
export async function selfTest(item, deps = {}) {
  if (!item?.test) return {ok: false, detail: 'This item has no self-test.'};
  return TESTS[item.test]({env: process.env, ...deps});
}

// ---- the env file (scripts/golive.mjs) ----
const quote = v => /^[A-Za-z0-9_.\/:@+=,-]*$/.test(v) ? v : !v.includes("'") ? `'${v}'` : '"' + v.replace(/([\\"$`])/g, '\\$1') + '"';
// Sets each name once (null removes it). Other lines and comments stay as they are.
export function editEnv(text, changes) {
  for (const [k, v] of Object.entries(changes)) if (!/^[A-Z][A-Z0-9_]*$/.test(k) || (v !== null && /[\r\n\0]/.test(v))) throw new Error(`${k}: a value must be one line`);
  const kept = text.replace(/\n+$/, '').split('\n').filter(l => { const m = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)=/.exec(l); return !(m && Object.hasOwn(changes, m[1])); });
  return [...kept, ...Object.entries(changes).filter(([, v]) => v !== null).map(([k, v]) => `${k}=${quote(v)}`)].join('\n').replace(/^\n/, '') + '\n';
}
export function offChanges(item) {
  const out = Object.fromEntries((item.set ? Object.keys(item.set) : (item.keys || []).map(k => k.env)).map(k => [k, null]));
  return item.off ? {...item.off} : out;
}

export function ownerDoc() {
  return `# Owner's last steps

Made from \`server/golive.js\` with \`node scripts/golive.mjs docs > docs/OWNER_LAST_STEPS.md\`. Do not edit it by hand.
The same list, with what is on now, is in the Control Center under **Go-live**.
Every command first copies \`/etc/usam-language.env\` to a dated backup, then restarts the site and checks it.
` + GOLIVE_ITEMS.map(x => `
## ${x.name} (\`${x.id}\`)

- **For learners:** ${x.what}
- **You give:** ${x.built === false ? 'nothing yet, it is still being built' : (x.keys || []).filter(k => !k.generate).map(k => k.label + (k.optional ? ' (optional)' : '')).join('; ') || 'your yes'}
${x.built === false ? '' : `${x.needs ? `- **First:** turn on \`${x.needs}\`\n` : ''}${x.note ? `- **Note:** ${x.note}\n` : ''}- **On:** \`${enableCommand(x.id)}\`
- **Check:** the command ends with \`OK: ${x.id} is on\`
- **Off:** \`${disableCommand(x.id)}\`
`}`).join('');
}
