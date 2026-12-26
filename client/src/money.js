// Money and plan lines shared by the server, the pricing page and the console preview. Pure functions only.
export const exponent = code => ['KWD', 'JOD'].includes(code) ? 3 : 2; // minor units as banks count them (ISO 4217)
export const MAX_BELOW = 0.03;
export const ROUNDINGS = ['end99', 'tenth9', 'nearest9', 'nearest100', 'nearest1000'];

// The friendly price nearest to the exact one, but never more than 3% below it. Whole and part units, not minor.
export function roundPrice(exact, rule) {
  const [step, end] = {end99: [1, 0.99], tenth9: [0.1, 0.09], nearest9: [10, 9], nearest100: [100, 0], nearest1000: [1000, 0]}[rule];
  const low = Math.floor((exact - end) / step + 1e-9) * step + end, high = low + step, floor = exact * (1 - MAX_BELOW);
  const v = low > 0 && low >= floor && exact - low <= high - exact ? low : high;
  return Math.round(v * 1000) / 1000;
}

// "EGP 299", "$5.99", "299 جنيه": the same digits on the page, the bank page and the receipt.
export function moneyText(minor, currency, lang = 'en', {symbol = currency, decimals} = {}) {
  const v = minor / 10 ** exponent(currency), d = decimals ?? (Number.isInteger(v) ? 0 : exponent(currency));
  const n = v.toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
  if (currency === 'EGP') return lang === 'ar' ? `${n} جنيه` : `EGP ${n}`;
  if (currency === 'USD') return `$${n}`;
  return /^[A-Z]{3}$/.test(symbol) ? `${symbol} ${n}` : `${symbol}${n}`;
}

const NUM = n => Number(n).toLocaleString('en-US'); // Latin digits in both languages, the site default
// The lines of one plan card. features: [{key, type, label, partial, available}] in display order. A value that gives nothing has
// no line, except the free plan's "first 3 lessons" kind (partial). available false = say "coming", never as a promise.
export function planLines(plan, features) {
  const out = [];
  for (const f of features) {
    const v = plan.features[f.key], partial = f.type === 'bool' && v === false && plan.id === 'free' && f.partial;
    if (!partial && (v === false || v === 0 || v === undefined || (Array.isArray(v) && !v.length))) continue;
    if (f.key === 'languages.included' && v < 2) continue;
    const fill = (s, n, all) => s.replace('{n}', v === 'all' ? all : typeof v === 'number' ? n(v) : '');
    const label = partial || {ar: fill(f.label.ar, NUM, 'كلها'), en: fill(f.label.en, NUM, 'all')};
    out.push({key: f.key, value: v, ar: label.ar, en: label.en, available: f.available});
  }
  for (const l of plan.lines || []) out.push({key: null, ar: l.ar, en: l.en, available: true, textOnly: true});
  return out;
}
// What changed between two catalogs, for the console: [{plan, what, from, to}].
export function catalogDiff(a, b) {
  const out = [], show = v => v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v), ids = [...new Set([...a.plans, ...b.plans].map(p => p.id))];
  if (a.plans.map(p => p.id).join() !== b.plans.map(p => p.id).join()) out.push({plan: '', what: 'plans', from: a.plans.map(p => p.id).join(', '), to: b.plans.map(p => p.id).join(', ')});
  for (const id of ids) {
    const x = a.plans.find(p => p.id === id), y = b.plans.find(p => p.id === id);
    if (!x || !y) continue;
    for (const k of ['name', 'badge', 'text', 'hidden', 'lines']) if (show(x[k]) !== show(y[k])) out.push({plan: id, what: k, from: show(x[k]), to: show(y[k])});
    for (const k of new Set([...Object.keys(x.features), ...Object.keys(y.features)])) if (show(x.features[k]) !== show(y.features[k])) out.push({plan: id, what: k, from: show(x.features[k]), to: show(y.features[k])});
  }
  return out;
}
