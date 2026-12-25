// ADM-20 CSV export (POST /api/admin/export/:dataset). Needs data.export AND the read permission of the dataset,
// a recent password re-entry and a reason; every download writes an audit row (dataset, rows, reason, sha256 of the
// file). The file is UTF-8 with a BOM (so Excel shows Arabic) and is safe to open in a spreadsheet: a cell that
// starts with = + - @ tab or carriage return gets a leading apostrophe, so it can never run as a formula.
import {createHash} from 'node:crypto';

export const MAX_ROWS = 10000; // shortcut: one file of up to 10,000 rows; add paging when a dataset grows past that
const iso = v => v == null ? '' : new Date(typeof v === 'number' ? v : v).toISOString();

// dataset id -> the read permission it also needs, its columns (header, value), and its query.
export const DATASETS = {
  learners: {perm: 'users.read', label: 'المتعلمون', columns: [
    ['id', r => r.id], ['name', r => r.name], ['email', r => r.email], ['status', r => r.status], ['email_verified', r => r.email_verified ? 'yes' : 'no'],
    ['created_at', r => iso(r.created_at)], ['english_plan', r => r.plan || ''], ['english_expires_at', r => r.expires_at ? iso(Number(r.expires_at)) : '']],
    sql: `SELECT u.id, u.name, u.email, u.status, u.email_verified, u.created_at, e.plan, e.expires_at FROM users u
      LEFT JOIN entitlements e ON e.user_id = u.id AND e.language = 'English' ORDER BY u.created_at DESC, u.id DESC LIMIT $1`},
  orders: {perm: 'orders.read', label: 'الطلبات', columns: [
    ['reference', r => r.reference], ['created_at', r => iso(r.created_at)], ['user_id', r => r.user_id || ''], ['language', r => r.language], ['plan', r => r.plan],
    ['term', r => r.term], ['amount', r => r.amount], ['currency', r => r.currency || 'EGP'], ['amount_minor', r => r.amount_minor], ['status', r => r.status], ['paid_at', r => iso(r.paid_at)],
    ['expires_at', r => r.expires_at ? iso(Number(r.expires_at)) : ''], ['refunded_at', r => iso(r.refunded_at)]],
    sql: `SELECT reference, created_at, user_id, language, plan, term, amount, currency, amount_minor, status, paid_at, expires_at, refunded_at FROM orders ORDER BY created_at DESC, reference DESC LIMIT $1`},
};
export const isDataset = id => typeof id === 'string' && Object.hasOwn(DATASETS, id);

// One CSV cell: neutralise formula starts, then quote when needed (RFC 4180).
export function cell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export const toCsv = (columns, rows) => '\uFEFF' + [columns.map(([h]) => cell(h)).join(','), ...rows.map(r => columns.map(([, f]) => cell(f(r))).join(','))].join('\r\n') + '\r\n';

// Newest first, so a file cut at maxRows drops the OLDEST rows (the response says truncated). maxRows can be injected (tests).
export async function buildExport(q, id, now = Date.now(), maxRows = MAX_ROWS) {
  const d = DATASETS[id];
  const rows = (await q.query(d.sql, [maxRows + 1])).rows;
  const truncated = rows.length > maxRows, kept = rows.slice(0, maxRows);
  const csv = toCsv(d.columns, kept);
  return {csv, rows: kept.length, truncated, filename: `usam-${id}-${new Date(now).toISOString().slice(0, 10)}.csv`, sha256: createHash('sha256').update(csv).digest('hex')};
}
