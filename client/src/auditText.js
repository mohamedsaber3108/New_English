// The details text of one audit row in the admin audit list. React escapes it as text (no HTML is ever built from it);
// this also drops control and bidi-control characters (which could reorder or hide text) and caps each value, so a
// free-text note (for example the "other" note of a placement override) shows as plain text, in place.
const UNSAFE = /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
export const plainText = (v, max = 200) => String(v ?? '').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function auditMetaText(meta) {
  const m = meta && typeof meta === 'object' ? meta : {};
  if (m.reason) return [`reason: ${plainText(m.reason, 120)}`, ...(m.note ? [`note: ${plainText(m.note)}`] : [])].join(' · ');
  return Object.entries(m).slice(0, 3).map(([k, v]) => `${plainText(k, 40)}: ${plainText(typeof v === 'object' ? JSON.stringify(v) : v)}`).join(' · ') || '—';
}
