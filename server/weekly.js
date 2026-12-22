// K4: a weekly progress email for learners. Off unless WEEKLY_EMAIL=on. It sends through the K1 mailer (server/email)
// that the caller passes in, so this file has no hard link to the email provider.
//
// Who gets it: active accounts with a verified email, learning reminders not turned off (preferences.learning), the
// no unsubscribe on record (meta key weekly-unsub:<id>, written by the unsubscribe link), and at least one learning
// activity in the last 7 days. Learners with no activity get nothing. At most one email per learner per
// week: the send is claimed in the meta table first, and the claim is released if the send fails.
// Unsubscribe: every email links to /api/unsubscribe/weekly?t=TOKEN. The token is signed (HMAC) so nobody can
// unsubscribe someone else; the page asks for one click (POST), so a mail scanner opening the link changes nothing.
import {createHmac, timingSafeEqual} from 'node:crypto';
import express from 'express';
import {learnerDay} from './learning.js';

const DAY = 86400000;
export const weeklyEnabled = (env = process.env) => String(env.WEEKLY_EMAIL || '').toLowerCase() === 'on';
export const weeklySecret = (env = process.env) => String(env.WEEKLY_EMAIL_SECRET || '').length >= 24 ? String(env.WEEKLY_EMAIL_SECRET) : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

// ---- signed unsubscribe token: "<userId>.<signature>" ----
const sig = (userId, secret) => createHmac('sha256', secret).update('weekly-unsubscribe:' + userId).digest('base64url');
export const unsubscribeToken = (userId, secret) => `${Buffer.from(String(userId)).toString('base64url')}.${sig(userId, secret)}`;
export function readUnsubscribeToken(token, secret) {
  if (!secret || typeof token !== 'string' || token.length > 300) return null;
  const [idPart, mac, extra] = token.split('.');
  if (!idPart || !mac || extra !== undefined) return null;
  let userId; try { userId = Buffer.from(idPart, 'base64url').toString('utf8'); } catch { return null; }
  if (!userId || userId.length > 80) return null;
  const a = Buffer.from(mac), b = Buffer.from(sig(userId, secret));
  return a.length === b.length && timingSafeEqual(a, b) ? userId : null;
}

// ---- the week ----
// The 7 learner days that end yesterday (Cairo days), so a run on Monday covers the Monday to Sunday just finished.
export function weekRange(now = Date.now()) {
  return {from: learnerDay(now - 7 * DAY), to: learnerDay(now - DAY), key: learnerDay(now - 7 * DAY)};
}

// ---- who and what ----
export async function weeklyCandidates(db, {from, to, limit = 500}) {
  const {rows} = await db.query(`SELECT u.id, u.email, u.name, count(*) AS activities, COALESCE(sum(a.xp), 0) AS xp, count(DISTINCT a.day) AS days
      FROM users u JOIN learning_activities a ON a.user_id = u.id
     WHERE u.status = 'active' AND u.email_verified
       AND (u.preferences->>'learning') IS DISTINCT FROM 'false'
       AND NOT EXISTS (SELECT 1 FROM meta m WHERE m.key = 'weekly-unsub:' || u.id)
       AND a.kind <> 'legacy' AND a.day >= $1 AND a.day <= $2
     GROUP BY u.id, u.email, u.name ORDER BY u.id LIMIT $3`, [from, to, limit]);
  return rows.map(r => ({id: r.id, email: r.email, name: r.name, activities: Number(r.activities), xp: Number(r.xp), days: Number(r.days)}));
}

// ---- the email, Arabic first and English below, equal in content ----
export function weeklyEmail({name = '', stats, unsubscribeUrl, appUrl = ''}) {
  const who = String(name || '').trim().split(/\s+/)[0].slice(0, 40);
  const {activities, xp, days} = stats;
  const ar = [`مرحباً ${who}،`, `هذا ملخص أسبوعك في USAM Language:`, `• أيام التعلّم: ${days} من 7`, `• الأنشطة المكتملة: ${activities}`, `• نقاط الخبرة: ${xp}`, days >= 5 ? 'أسبوع رائع. استمر!' : 'خطوة صغيرة كل يوم تكفي. ابدأ نشاط اليوم.'];
  const en = [`Hello ${who},`, `Here is your week on USAM Language:`, `• Learning days: ${days} of 7`, `• Activities finished: ${activities}`, `• XP earned: ${xp}`, days >= 5 ? 'A great week. Keep going!' : 'A small step every day is enough. Start today\'s activity.'];
  const foot = [`لإيقاف هذا البريد الأسبوعي: ${unsubscribeUrl}`, `To stop this weekly email: ${unsubscribeUrl}`];
  const text = [...ar, ...(appUrl ? [appUrl] : []), '', '----', '', ...en, ...(appUrl ? [appUrl] : []), '', ...foot].join('\n');
  const block = (lines, dir) => `<div dir="${dir}" style="font-family:Arial,sans-serif;line-height:1.7">${lines.map(l => `<p style="margin:4px 0">${esc(l)}</p>`).join('')}</div>`;
  const html = `${block(ar, 'rtl')}${appUrl ? `<p><a href="${esc(appUrl)}">${esc(appUrl)}</a></p>` : ''}<hr>${block(en, 'ltr')}<p style="color:#666;font-size:12px"><a href="${esc(unsubscribeUrl)}">إيقاف البريد الأسبوعي / Stop this weekly email</a></p>`;
  return {subject: `ملخص أسبوعك · Your weekly progress (${days}/7)`, text, html};
}

// ---- the run ----
// -> {skipped: 'off'|'no_secret'|'no_mailer'} or {candidates, sent, failed, alreadySent}
export async function runWeekly({db, mailer, env = process.env, now = Date.now(), limit = 500}) {
  if (!weeklyEnabled(env)) return {skipped: 'off'};
  const secret = weeklySecret(env);
  if (!secret) return {skipped: 'no_secret'};
  if (!mailer?.enabled) return {skipped: 'no_mailer'};
  const origin = String(env.SITE_ORIGIN || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(origin)) return {skipped: 'no_origin'};
  const {from, to, key} = weekRange(now);
  const out = {candidates: 0, sent: 0, failed: 0, alreadySent: 0};
  for (const c of await weeklyCandidates(db, {from, to, limit})) {
    out.candidates++;
    const claim = `weekly-email:${key}:${c.id}`;
    const got = await db.query("INSERT INTO meta (key, value) VALUES ($1, 'true'::jsonb) ON CONFLICT (key) DO NOTHING RETURNING key", [claim]);
    if (!got.rows.length) { out.alreadySent++; continue; }
    const msg = weeklyEmail({name: c.name, stats: c, unsubscribeUrl: `${origin}/api/unsubscribe/weekly?t=${unsubscribeToken(c.id, secret)}`, appUrl: origin});
    let res; try { res = await mailer.send({to: c.email, ...msg}); } catch { res = {ok: false}; }
    if (res?.ok) out.sent++;
    else { out.failed++; await db.query('DELETE FROM meta WHERE key = $1', [claim]); } // released: the next run may try again
  }
  return out;
}

// ---- unsubscribe pages and route ----
const page = (title, body) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title></head><body style="font-family:Arial,sans-serif;max-width:480px;margin:40px auto;padding:0 16px;line-height:1.7">${body}</body></html>`;
export function weeklyRouter(customer, {log = () => {}, env = process.env} = {}) {
  const router = express.Router();
  const secret = () => weeklySecret(env);
  const gone = res => res.status(404).type('html').send(page('404', '<p>الرابط غير صالح. / This link is not valid.</p>'));
  router.get('/unsubscribe/weekly', (req, res) => {
    const t = String(req.query.t || '');
    if (!weeklyEnabled(env) || !readUnsubscribeToken(t, secret())) return gone(res);
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(page('Weekly email', `<p>هل تريد إيقاف البريد الأسبوعي؟</p><p>Stop the weekly progress email?</p><form method="post" action="/api/unsubscribe/weekly"><input type="hidden" name="t" value="${esc(t)}"><button type="submit" style="font-size:16px;padding:10px 18px">إيقاف / Stop</button></form>`));
  });
  router.post('/unsubscribe/weekly', express.urlencoded({extended: false, limit: '2kb'}), async (req, res) => {
    const userId = weeklyEnabled(env) ? readUnsubscribeToken(String(req.body?.t || req.query.t || ''), secret()) : null;
    if (!userId) return gone(res);
    try {
      const db = await customer.db();
      // Stored in the meta table, not in preferences: saving the account settings rewrites preferences and would undo it.
      await db.query("INSERT INTO meta (key, value) VALUES ($1, 'true'::jsonb) ON CONFLICT (key) DO NOTHING", ['weekly-unsub:' + userId]);
      res.setHeader('Cache-Control', 'no-store');
      res.type('html').send(page('Done', '<p>تم إيقاف البريد الأسبوعي. لن نرسله مرة أخرى.</p><p>Done. You will not get the weekly email again.</p>'));
    } catch (e) {
      log('error', 'weekly unsubscribe failed', {error: String(e?.message || e).slice(0, 200)});
      res.status(503).type('html').send(page('Error', '<p>حدث خطأ. حاول لاحقاً. / Something went wrong. Try again later.</p>'));
    }
  });
  return router;
}
