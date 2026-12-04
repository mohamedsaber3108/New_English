// The details text of one audit row in the admin audit list. React escapes it as text (no HTML is ever built from it);
// this also drops control and bidi-control characters (which could reorder or hide text) and caps each value, so a
// free-text note (for example the "other" note of a placement override) shows as plain text, in place.
// C0 controls, DEL and C1 controls (U+0080-U+009F), the Arabic letter mark (U+061C), zero-width and direction marks,
// bidi embeddings and isolates, word joiners and other invisible format characters (U+2060-U+206F), and the BOM.
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
// A value longer than max is cut and ends with "...", so a cut is visible.
export const plainText = (v, max = 200) => { const t = String(v ?? '').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max) + '...' : t; };

export function auditMetaText(meta) {
  const m = meta && typeof meta === 'object' ? meta : {};
  if (m.reason) return [`reason: ${plainText(m.reason, 120)}`, ...(m.note ? [`note: ${plainText(m.note)}`] : [])].join(' · ');
  return Object.entries(m).slice(0, 3).map(([k, v]) => `${plainText(k, 40)}: ${plainText(typeof v === 'object' ? JSON.stringify(v) : v)}`).join(' · ') || '—';
}
