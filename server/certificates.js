// FEA-15: the CEFR-style level certificate (migration 016), behind CERTIFICATES=true. A learner issues a certificate
// from their latest placement result; it has a random number and a QR code that holds only the verify URL with that
// number. The public verify page shows only what the learner chose to share (the level and skill levels always, the
// name only if they opted in) and says "not valid" for an unknown, revoked or replaced number. The "PDF" is a print
// page: the browser's "Save as PDF" makes the file (no PDF package, no paid service). Admins can revoke and reissue
// (server/admin.js). The wording says "CEFR-style level" and never "CEFR certified". See docs/CERTIFICATES.md.
import {randomBytes, randomUUID} from 'node:crypto';
import {encodeQr, qrSvgPath} from '../client/src/qr.js';
import {CERTIFICATE_TEXT} from '../client/src/certificateText.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const REVOKE_REASONS = ['issued-in-error', 'learner-request', 'misuse', 'other'];
export const certificatesEnabled = (env = process.env) => env.CERTIFICATES === 'true';

// Learner-facing text, English and Arabic (the judges review it), one copy shared with the app.
// {level}, {date}, {number}, {name}, {url} are filled.
export const TEXT = CERTIFICATE_TEXT;
const fill = (t, vars) => ({en: t.en.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ''), ar: t.ar.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')});

// A random certificate number: USL- and four groups of four from an alphabet without look-alike characters (80 bits).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'.split('');
export function newNumber() {
  const b = randomBytes(16), out = [];
  for (let i = 0; i < 16; i++) out.push(ALPHABET[b[i] % ALPHABET.length]);
  return 'USL-' + [0, 4, 8, 12].map(i => out.slice(i, i + 4).join('')).join('-');
}
export const NUMBER_RE = /^USL-[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/;
export const cleanNumber = raw => { const n = String(raw ?? '').trim().toUpperCase(); return NUMBER_RE.test(n) ? n : null; };

const row = r => r && {id: r.id, number: r.number, userId: r.user_id, level: r.level, skillLevels: r.skill_levels || {}, assessmentId: r.assessment_id, shareName: r.share_name, displayName: r.display_name,
  issuedAt: new Date(r.issued_at).toISOString(), status: r.status, revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null, revokeReason: r.revoke_reason, replacedBy: r.replaced_by};
const byNumber = async (q, number) => row((await q.query('SELECT * FROM certificates WHERE number = $1', [number])).rows[0]);
// The learner's own certificates, newest first.
export const listFor = async (q, userId) => (await q.query('SELECT * FROM certificates WHERE user_id = $1 ORDER BY issued_at DESC, id DESC', [userId])).rows.map(row);
// The learner's own certificate by number, or null.
export const ownCertificate = async (q, userId, number) => { const c = await byNumber(q, number); return c && c.userId === userId ? c : null; };

// What the learner sees of their own certificate (no internal ids).
export const learnerView = c => ({number: c.number, level: c.level, skillLevels: c.skillLevels, shareName: c.shareName, displayName: c.displayName, issuedAt: c.issuedAt, status: c.status, replacedBy: c.replacedBy});
// What anyone may see: only valid certificates, and only the shared facts. Unknown, revoked and replaced look the same.
export function publicView(c) {
  if (!c || c.status !== 'valid') return {valid: false};
  return {valid: true, number: c.number, level: c.level, skillLevels: c.skillLevels, issuedAt: c.issuedAt.slice(0, 10), ...(c.shareName && c.displayName ? {name: c.displayName} : {})};
}
export async function verify(q, rawNumber) {
  const number = cleanNumber(rawNumber);
  return publicView(number ? await byNumber(q, number) : null);
}

const insert = async (q, c) => {
  await q.query('INSERT INTO certificates (id, number, user_id, level, skill_levels, assessment_id, share_name, display_name, issued_at) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9)',
    [c.id, c.number, c.userId, c.level, JSON.stringify(c.skillLevels || {}), c.assessmentId, c.shareName, c.displayName, c.issuedAt]);
  return byNumber(q, c.number);
};
const skillLevelsOf = result => Object.fromEntries(Object.entries(result?.skillLevels || {}).filter(([k, v]) => Object.hasOwn(TEXT.skillNames, k) && LEVELS.includes(v)));

// K4.6: a certificate earned by passing a course unit test. Its assessment_id is "unit:<unit id>", it is one per unit,
// and it never replaces or is replaced by the placement certificate that issue() makes.
export const COURSE_PREFIX = 'unit:';
export const isCourseCertificate = c => String(c?.assessmentId || '').startsWith(COURSE_PREFIX);
export async function issueLevel(db, user, {level, unitId, shareName = false}) {
  if (!LEVELS.includes(level) || !/^[a-z0-9-]{1,40}$/.test(String(unitId))) return {error: 'Bad unit.', status: 400};
  return db.tx(async q => {
    await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    const key = COURSE_PREFIX + unitId;
    const have = (await listFor(q, user.id)).find(c => c.status === 'valid' && c.assessmentId === key);
    if (have) return {certificate: have, existing: true};
    const name = shareName ? String(user.name || '').replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || null : null;
    const made = await insert(q, {id: randomUUID(), number: newNumber(), userId: user.id, level, skillLevels: {}, assessmentId: key, shareName: !!name, displayName: name, issuedAt: new Date().toISOString()});
    return {certificate: made, existing: false};
  });
}

// Issues a certificate from the learner's latest placement result (inside a transaction, learner row locked). The same
// result and the same name choice give back the same valid certificate; a newer result, or a changed name choice,
// replaces it (the old one is revoked with reason "replaced"). Returns {certificate} or {error, status}.
export async function issue(db, repo, user, {shareName = false} = {}) {
  return db.tx(async q => {
    await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    const latest = await repo.learning.latestPlacement(q, user.id); // a real placement test; an admin override does not count
    const level = latest?.result?.level;
    if (!latest || !LEVELS.includes(level)) return {error: TEXT.noResult, status: 409};
    const name = shareName ? String(user.name || '').replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || null : null;
    const current = (await listFor(q, user.id)).find(c => c.status === 'valid' && !isCourseCertificate(c)); // course level certificates are separate (issueLevel)
    if (current && current.assessmentId === latest.id && current.shareName === !!name && current.displayName === name) return {certificate: current, existing: true};
    const next = {id: randomUUID(), number: newNumber(), userId: user.id, level, skillLevels: skillLevelsOf(latest.result), assessmentId: latest.id, shareName: !!name, displayName: name, issuedAt: new Date().toISOString()};
    const made = await insert(q, next);
    if (current) await q.query("UPDATE certificates SET status = 'revoked', revoked_at = now(), revoke_reason = 'replaced', replaced_by = $2 WHERE id = $1", [current.id, made.number]);
    return {certificate: made, existing: false};
  });
}

// Admin: revoke a valid certificate (q: the admin action's transaction). Returns the certificate or {error, status}.
export async function revoke(q, number, reason) {
  const c = await byNumber(q, number);
  if (!c) return {error: 'Certificate not found.', status: 404};
  if (c.status !== 'valid') return {error: 'This certificate is already revoked.', status: 409};
  await q.query("UPDATE certificates SET status = 'revoked', revoked_at = now(), revoke_reason = $2 WHERE id = $1 AND status = 'valid'", [c.id, reason]);
  return {certificate: await byNumber(q, number)};
}
// Admin: reissue = revoke the old one and issue a new number with the same facts.
export async function reissue(q, number, reason) {
  const c = await byNumber(q, number);
  if (!c) return {error: 'Certificate not found.', status: 404};
  if (c.status !== 'valid') return {error: 'Only a valid certificate can be reissued.', status: 409};
  const made = await insert(q, {...c, id: randomUUID(), number: newNumber(), issuedAt: new Date().toISOString()});
  await q.query("UPDATE certificates SET status = 'revoked', revoked_at = now(), revoke_reason = $2, replaced_by = $3 WHERE id = $1", [c.id, 'reissued: ' + reason, made.number]);
  return {old: await byNumber(q, number), certificate: made};
}
// An admin reason: from the list; a 3-200 character note only with "other".
export function reasonFrom(body = {}) {
  const reason = String(body?.reason ?? '').trim();
  if (!REVOKE_REASONS.includes(reason)) return {error: `Choose a reason: ${REVOKE_REASONS.join(', ')}.`};
  const note = body?.note == null ? '' : String(body.note).replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  if (reason !== 'other' && note) return {error: 'A note is only for the reason "other".'};
  if (reason === 'other' && (note.length < 3 || note.length > 200)) return {error: 'With "other", add a note of 3 to 200 characters.'};
  return {reason, ...(reason === 'other' ? {note} : {})};
}

// ---- pages (server-rendered, escaped) ----
export const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[ch]);
// The verify URL in the QR code holds only the certificate number (no name, no level, no learner id).
export const verifyUrl = (origin, number) => `${String(origin).replace(/\/+$/, '')}/verify/${encodeURIComponent(number)}`;
export function qrSvg(url) {
  const {size, modules} = encodeQr(url), m = 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size + 2 * m} ${size + 2 * m}" width="160" height="160" role="img" aria-label="${esc('QR code: ' + url)}"><rect width="100%" height="100%" fill="#fff"/><path d="${qrSvgPath(modules, m)}" fill="#000"/></svg>`;
}
export const both = (t, tag = 'p', cls = '') => `<${tag}${cls ? ` class="${cls}"` : ''}><span lang="en" dir="ltr">${esc(t.en)}</span><br><span lang="ar" dir="rtl">${esc(t.ar)}</span></${tag}>`;
// numbers, dates and level codes stay left to right inside the Arabic text
const ltr = v => `<bdi dir="ltr">${esc(v)}</bdi>`;
export const bothFilled = (t, vars, tag = 'p', cls = '') => {
  const f = k => (s => s.replace(/\{(\w+)\}/g, (_, x) => `\u0000${x}\u0000`))(k);
  const render = s => esc(f(s)).replace(/\u0000(\w+)\u0000/g, (_, x) => ltr(vars[x] ?? ''));
  return `<${tag}${cls ? ` class="${cls}"` : ''}><span lang="en" dir="ltr">${render(t.en)}</span><br><span lang="ar" dir="rtl">${render(t.ar)}</span></${tag}>`;
};
export const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title>
<style>body{font-family:system-ui,"IBM Plex Sans Arabic",sans-serif;margin:0;background:#f6f8f7;color:#10201b}main{max-width:720px;margin:24px auto;background:#fff;padding:32px;border:2px solid #0d6b57;border-radius:12px}h1{margin-top:0}.level{font-size:1.6rem;font-weight:700}.qr{margin-top:16px}.muted{color:#44544f;font-size:.92rem}.no-print{margin-top:16px}button{min-height:44px;padding:8px 16px;border-radius:10px;border:1px solid #0d6b57;background:#0d6b57;color:#fff;cursor:pointer}button:focus-visible{outline:3px solid #087c65;outline-offset:2px}@media print{body{background:#fff}main{border:2px solid #000;margin:0 auto}.no-print{display:none}}</style>
</head><body><main>${body}</main></body></html>`;
const skillsBlock = levels => Object.keys(levels || {}).length ? `${both(TEXT.skills, 'h2')}<ul>${Object.entries(levels).map(([k, v]) => `<li><span lang="en" dir="ltr">${esc(TEXT.skillNames[k].en)}: ${ltr(v)}</span> · <span lang="ar" dir="rtl">${esc(TEXT.skillNames[k].ar)}: ${ltr(v)}</span></li>`).join('')}</ul>` : '';

// The learner's print page ("Save as PDF").
export function printPage(c, origin) {
  const url = verifyUrl(origin, c.number);
  return page(`${TEXT.title.en} ${c.number}`, [
    both(TEXT.title, 'h1'),
    c.shareName && c.displayName ? bothFilled(TEXT.holder, {name: c.displayName}) : '',
    bothFilled(TEXT.level, {level: c.level}, 'p', 'level'),
    skillsBlock(c.skillLevels),
    bothFilled(TEXT.issued, {date: c.issuedAt.slice(0, 10)}),
    bothFilled(TEXT.number, {number: c.number}),
    `<div class="qr">${qrSvg(url)}</div>`,
    bothFilled(TEXT.verifyAt, {url}, 'p', 'muted'),
    both(TEXT.basis, 'p', 'muted'),
    `<div class="no-print"><button type="button" data-print><span lang="en">${esc(TEXT.print.en)}</span> · <span lang="ar" dir="rtl">${esc(TEXT.print.ar)}</span></button></div>`,
    // The page policy allows scripts only from this site, so the Print button cannot use an inline onclick.
    `<script src="${PRINT_SCRIPT_PATH}" defer></script>`,
  ].join('\n'));
}
export const PRINT_SCRIPT_PATH = '/api/certificate-print.js';
export const PRINT_SCRIPT = "document.addEventListener('click',function(e){var t=e.target;if(t&&t.closest&&t.closest('[data-print]'))window.print();});";
// The public verify page: only the shared facts of a valid certificate.
export function verifyPage(v) {
  if (!v.valid) return page(TEXT.verifyTitle.en, [both(TEXT.verifyTitle, 'h1'), both(TEXT.notValid, 'p', 'invalid')].join('\n'));
  return page(TEXT.verifyTitle.en, [
    both(TEXT.verifyTitle, 'h1'), both(TEXT.valid, 'p', 'valid'),
    v.name ? bothFilled(TEXT.holder, {name: v.name}) : '',
    bothFilled(TEXT.level, {level: v.level}, 'p', 'level'), skillsBlock(v.skillLevels),
    bothFilled(TEXT.issued, {date: v.issuedAt}), bothFilled(TEXT.number, {number: v.number}),
    both(TEXT.shownOnly, 'p', 'muted'), both(TEXT.basis, 'p', 'muted'),
  ].join('\n'));
}
export {fill};
