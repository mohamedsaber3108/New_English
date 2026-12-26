// Step 2.7 (FIRST_MONTH=on): "My first month". Four promises, one for each week, over scenes that already exist. A week never
// closes. A week is kept only by proof the server recorded: a finished scene, or the learner's own "about me" recording.
export const firstMonthOn = (env = process.env) => env.FIRST_MONTH === 'on';
export const ABOUT_ME = 'voice:about-me';

const low = l => ['A1', 'A2'].includes(l || 'A2');
const S = (id, more = {}) => ({kind: 'scene', id, ...more}), REC = n => ({kind: 'about-me', n});
const travel = {title: 'I can handle a trip', titleAr: 'أقدر أتصرف في السفر', steps: [S('airport-checkin'), S('hotel-problem')]};
export function promises({level, goal} = {}) {
  const customer = {title: 'I can answer a customer', titleAr: 'أقدر أرد على عميل', steps: low(level) ? [S('supermarket-help'), S('cafe-order')] : [S('phone-booking'), S('angry-customer')]};
  const interview = low(level) ? {title: 'I can explain what I need', titleAr: 'أقدر أشرح محتاج إيه', steps: [S('doctor-visit')]} : {title: 'I can get through an interview', titleAr: 'أقدر أعدّي إنترفيو', steps: [S('job-interview', {twice: true})]};
  const study = {title: 'I can speak up in class', titleAr: 'أقدر أتكلم في المحاضرة', steps: [S(['B2', 'C1', 'C2'].includes(level) ? 'team-meeting' : 'phone-booking')]};
  const middle = goal === 'Travel & everyday life' ? [travel, interview] : goal === 'Study & university' ? [customer, study] : goal === 'Career & interviews' ? [interview, customer] : [customer, interview];
  return [{title: 'I can introduce myself', titleAr: 'أقدر أعرّف نفسي', steps: [S('meet-neighbour', {stars: 2}), REC(1)]}, ...middle,
    {title: 'I can keep a conversation going', titleAr: 'أقدر أكمّل حوار مفتوح', steps: [S('small-talk', {alone: true}), REC(2)]}].map((p, i) => ({week: i + 1, ...p}));
}
export function stepDone(step, plays, recordings) {
  if (step.kind === 'about-me') return recordings >= step.n;
  const mine = plays.filter(p => p.id === step.id && p.stars >= (step.stars || 1) && (!step.alone || !p.helped));
  return step.twice ? plays.filter(p => p.id === step.id).some((p, i, a) => i > 0 && p.score >= a[0].score) : mine.length > 0;
}
export async function firstMonth(q, user, scenes) {
  const plays = (await q.query("SELECT situation_id, score, stars, helped FROM scene_plays WHERE user_id = $1 AND status = 'success' ORDER BY created_at LIMIT 500", [user.id])).rows.map(r => ({id: r.situation_id, score: Number(r.score), stars: Number(r.stars), helped: r.helped}));
  // two recordings on two different days: the second is heard beside the first
  const recordings = Number((await q.query("SELECT count(DISTINCT day) AS n FROM learning_activities WHERE user_id = $1 AND metrics->>'task' = $2", [user.id, ABOUT_ME])).rows[0].n), title = new Map(scenes.map(s => [s.id, s.title]));
  const weeks = promises({level: user.profile?.level, goal: user.profile?.goal}).map(w => { const steps = w.steps.filter(s => s.kind !== 'scene' || title.has(s.id)).map(s => ({...s, title: s.kind === 'scene' ? title.get(s.id) : null, done: stepDone(s, plays, recordings)})); return {...w, steps, done: steps.length > 0 && steps.every(s => s.done)}; });
  return {weeks, now: (weeks.find(w => !w.done) || {week: 5}).week};
}
export function registerFirstMonth(router, {customer, stage3, fail}) {
  router.get('/platform/first-month', customer.requireUser, async (req, res) => {
    if (!firstMonthOn()) return res.status(404).json({error: 'This part is not open yet.'});
    try { const db = await customer.db(); res.setHeader('Cache-Control', 'private, no-store'); res.json(await firstMonth(db, req.customer, await stage3.allSituations(db, await stage3.controlCached(() => customer.db())))); } catch (e) { fail(res, e); }
  });
}
