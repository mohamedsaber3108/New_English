// Steps 1.2 and 1.3: everything about the plans, inside the "Prices & plans" tab: what each plan includes, the preview of
// the pricing page, the versions, the currencies and the taxes. Every save is a new version with a reason; none is lost.
import React, {useState} from 'react';
import {PlanCards, TermSwitch} from './PlanCards.jsx';
import {planLines, catalogDiff, roundPrice, moneyText, exponent, ROUNDINGS} from './money.js';
import {t} from './i18n/index.js';

const copy = v => JSON.parse(JSON.stringify(v));
const day = v => v ? new Date(v).toLocaleString('en-GB', {dateStyle: 'medium', timeStyle: 'short'}) : '—';
const ROUND_TEXT = {end99: t('admin.plans.1'), tenth9: t('admin.plans.2'), nearest9: t('admin.plans.3'), nearest100: t('admin.plans.4'), nearest1000: t('admin.plans.5')};

function Cell({f, value, onChange, label}) {
  if (f.type === 'bool') return <input type="checkbox" aria-label={label} checked={!!value} onChange={e => onChange(e.target.checked)}/>;
  if (f.type === 'list') return <input aria-label={label} value={(value || []).join(', ')} onChange={e => onChange(e.target.value.split(',').map(x => x.trim()).filter(Boolean))}/>;
  return <><input type="number" aria-label={label} min={f.min} max={f.max} disabled={value === 'all'} value={value === 'all' ? '' : value} onChange={e => onChange(e.target.value === '' ? 0 : Math.round(Number(e.target.value)))}/>
    {f.all && <label><input type="checkbox" checked={value === 'all'} onChange={e => onChange(e.target.checked ? 'all' : 0)}/> {t('admin.plans.6')}</label>}</>;
}

// The prices of the preview: Egypt's own list as it is typed now.
const previewPrices = d => ({items: d.all.filter(r => r.currency === 'EGP').map(r => ({id: r.plan, term: r.term, shown: {currency: 'EGP', amountMinor: r.amountMinor, decimals: 0}, chargedIn: 'EGP', chargedMinor: r.amountMinor, about: false}))});

export function PlansEditor({d, act, call, reload, canWrite, Notice}) {
  const c = d.catalog, [doc, setDoc] = useState(() => copy(c.current.doc)), [from, setFrom] = useState(''), [term, setTerm] = useState('monthly'), [show, setShow] = useState(false), [newId, setNewId] = useState(''), [line, setLine] = useState({plan: 'essential', ar: '', en: '', ok: false}), [open, setOpen] = useState(null);
  const edit = fn => setDoc(x => { const n = copy(x); fn(n); return n; }), changes = catalogDiff(c.current.doc, doc), both = [['ar', t('admin.plans.7')], ['en', t('admin.plans.8')]];
  const touched = [...new Set(changes.map(x => x.plan).filter(Boolean))], learners = touched.reduce((a, id) => a + (c.learners[id] || 0), 0);
  const save = async e => { e.preventDefault(); if (await act.run(() => call('plans', {method: 'POST', body: {doc, ...(from && {effectiveFrom: new Date(from).toISOString()})}, reasonHint: t('admin.plans.9')}), t('admin.plans.10'))) reload(); };
  const restore = async v => { if (await act.run(() => call(`plans/${v}/restore`, {method: 'POST', body: {}, reasonHint: t('admin.plans.11', {v0: v})}), t('admin.plans.12', {v0: v}))) reload(); };
  const cards = doc.plans.filter(p => !p.hidden).map(p => ({...p, features: planLines(p, c.features)}));
  const versions = [{version: 0, doc: null, effectiveFrom: null, reason: t('admin.plans.13')}, ...c.versions].reverse();
  return <div className="x-card pl-edit"><h2>{t('admin.plans.14')}</h2>
    {!c.on && <Notice kind="info">{t('admin.plans.15')}</Notice>}
    <p>{t('admin.plans.16')}</p>
    <form className="pl-edit" onSubmit={save}>
      <div className="cc-scroll"><table className="cc-table"><thead><tr><th>{t('admin.plans.17')}</th>{doc.plans.map((p, i) => <th key={p.id}><b lang="en" dir="ltr">{p.id}</b>
        <div className="ad-row"><button type="button" className="ad-btn ghost" disabled={!canWrite || !i} aria-label={t('admin.plans.18', {v0: p.id})} onClick={() => edit(n => { n.plans.splice(i - 1, 0, n.plans.splice(i, 1)[0]); })}>←</button><button type="button" className="ad-btn ghost" disabled={!canWrite || i === doc.plans.length - 1} aria-label={t('admin.plans.19', {v0: p.id})} onClick={() => edit(n => { n.plans.splice(i + 1, 0, n.plans.splice(i, 1)[0]); })}>→</button></div>
        <label><input type="checkbox" checked={p.hidden} disabled={!canWrite} onChange={e => edit(n => { n.plans[i].hidden = e.target.checked; })}/> {t('admin.plans.20')}</label></th>)}</tr></thead>
        <tbody>{[['name', t('admin.plans.21'), 40], ['badge', t('admin.plans.22'), 40], ['text', t('admin.plans.23'), 160]].flatMap(([k, label, max]) => both.map(([l, lang]) => <tr key={k + l}><th scope="row">{label} ({lang})</th>{doc.plans.map((p, i) => <td key={p.id}><input aria-label={`${p.id}: ${label} (${lang})`} lang={l} dir={l === 'ar' ? 'rtl' : 'ltr'} maxLength={max} disabled={!canWrite} value={p[k][l]} onChange={e => edit(n => { n.plans[i][k][l] = e.target.value; })}/></td>)}</tr>))}
          {c.features.map(f => <tr key={f.key}><th scope="row">{f.label.en.replace('{n}', '…')}<br/><small>{f.available ? '' : t('admin.plans.24')}</small></th>{doc.plans.map((p, i) => <td key={p.id}><fieldset disabled={!canWrite} style={{border: 0, padding: 0, margin: 0}}><Cell f={f} label={`${p.id}: ${f.label.en.replace('{n}', '')}`} value={p.features[f.key]} onChange={v => edit(n => { n.plans[i].features[f.key] = v; })}/></fieldset></td>)}</tr>)}
          <tr><th scope="row">{t('admin.plans.25')}</th>{doc.plans.map((p, i) => <td key={p.id}>{p.lines.map((l, j) => <div className="pl-line" key={j}><span lang="ar" dir="rtl">{l.ar}</span><span>{l.en}</span><small>{t('admin.plans.26')}</small>{canWrite && <button type="button" className="ad-btn ghost" onClick={() => edit(n => { n.plans[i].lines.splice(j, 1); })}>{t('admin.plans.27')}</button>}</div>)}</td>)}</tr>
        </tbody></table></div>
      {canWrite && <><div className="pl-form"><label className="ad-filter"><span>{t('admin.plans.28')}</span><select value={line.plan} onChange={e => setLine({...line, plan: e.target.value})}>{doc.plans.map(p => <option key={p.id} value={p.id}>{p.name.en}</option>)}</select></label>
          <label className="ad-filter"><span>{t('admin.plans.29')}</span><input lang="ar" dir="rtl" maxLength={100} value={line.ar} onChange={e => setLine({...line, ar: e.target.value})}/></label><label className="ad-filter"><span>{t('admin.plans.30')}</span><input maxLength={100} value={line.en} onChange={e => setLine({...line, en: e.target.value})}/></label>
          <label><input type="checkbox" checked={line.ok} style={{width: 'auto', minWidth: 0}} onChange={e => setLine({...line, ok: e.target.checked})}/> {t('admin.plans.31')}</label>
          <button type="button" className="ad-btn" disabled={!line.ok || !line.ar.trim() || !line.en.trim()} onClick={() => { edit(n => { n.plans.find(p => p.id === line.plan).lines.push({ar: line.ar.trim(), en: line.en.trim(), textOnly: true}); }); setLine({...line, ar: '', en: '', ok: false}); }}>{t('admin.plans.32')}</button></div>
        <div className="pl-form"><label className="ad-filter"><span>{t('admin.plans.33')}</span><input value={newId} pattern="[a-z][a-z0-9\-]{1,30}" onChange={e => setNewId(e.target.value.toLowerCase())}/></label><button type="button" className="ad-btn" disabled={!/^[a-z][a-z0-9-]{1,30}$/.test(newId) || doc.plans.some(p => p.id === newId)} onClick={() => { edit(n => { n.plans.push({...copy(n.plans.find(p => p.id === 'essential')), id: newId, hidden: true}); }); setNewId(''); }}>{t('admin.plans.34')}</button></div></>}
      <div className="ad-row"><button type="button" className="ad-btn" aria-expanded={show} onClick={() => setShow(!show)}>{t('admin.plans.35')}</button></div>
      {show && <div className="pl-preview"><TermSwitch term={term} setTerm={setTerm} lang="en"/>{['ar', 'en'].map(l => <div key={l} style={{marginTop: 18}}><PlanCards plans={cards} prices={previewPrices(d)} term={term} lang={l}/></div>)}</div>}
      {changes.length > 0 && <div><b>{t('admin.plans.36', {v0: changes.length})}</b><ul className="pl-diff">{changes.map((x, i) => <li key={i}>{[x.plan, x.what].filter(Boolean).join(' · ')}: {x.from} → {x.to}</li>)}</ul><p>{t('admin.plans.37', {v0: learners})}</p></div>}
      {canWrite && <div className="pl-form"><label className="ad-filter"><span>{t('admin.plans.38')}</span><input type="datetime-local" value={from} onChange={e => setFrom(e.target.value)}/></label><button type="submit" className="ad-btn primary" disabled={act.busy || !changes.length}>{t('admin.plans.39')}</button></div>}
    </form>
    <h3>{t('admin.plans.40')}</h3>
    {versions.map(v => <div key={v.version}><div className="ad-line"><b>{t('admin.plans.41', {v0: v.version})}</b><span>{day(v.effectiveFrom)}</span><bdi>{v.reason}</bdi>{v.version === c.current.version ? <span>{t('admin.plans.42')}</span> : <>
      {v.doc && <button type="button" className="ad-btn ghost" onClick={() => setOpen(open === v.version ? null : v.version)}>{t('admin.plans.43')}</button>}{canWrite && <button type="button" className="ad-btn ghost" disabled={act.busy} onClick={() => restore(v.version)}>{t('admin.plans.44')}</button>}</>}</div>
      {open === v.version && <ul className="pl-diff">{catalogDiff(c.current.doc, v.doc).map((x, i) => <li key={i}>{[x.plan, x.what].filter(Boolean).join(' · ')}: {x.from} → {x.to}</li>)}</ul>}</div>)}
  </div>;
}

export function CurrenciesPanel({d, act, call, reload, canWrite, Notice}) {
  const [edits, setEdits] = useState({}), [test, setTest] = useState({usd: '5.99', code: 'INR'}), [tax, setTax] = useState({country: '', percent: '', included: false, enabled: false});
  const of = c => ({...c, ...edits[c.code]}), set = (c, k, v) => setEdits(e => ({...e, [c.code]: {...e[c.code], [k]: v}}));
  const save = async c => { const e = {...edits[c.code]}; if ('manualRate' in e) e.manualRate = e.manualRate === '' || e.manualRate === null ? null : Number(e.manualRate); if (await act.run(() => call('currencies/' + c.code, {method: 'POST', body: e, reasonHint: t('admin.plans.45', {v0: c.code})}), t('admin.plans.46'))) reload(); };
  const saveTax = async (country, body) => { if (await act.run(() => call('taxes/' + country, {method: 'POST', body, reasonHint: t('admin.plans.47')}), t('admin.plans.46'))) reload(); };
  const cur = d.currencies.find(c => c.code === test.code), usd = Number(test.usd);
  return <div className="x-card pl-edit"><h2>{t('admin.plans.48')}</h2><p>{t('admin.plans.49')}</p>{!d.multiCurrency && <Notice kind="info">{t('admin.plans.50')}</Notice>}
    <div className="cc-scroll"><table className="cc-table"><thead><tr><th>{t('admin.plans.51')}</th><th>{t('admin.plans.52')}</th><th>{t('admin.plans.53')}</th><th>{t('admin.plans.54')}</th><th>{t('admin.plans.55')}</th><th>{t('admin.plans.56')}</th><th/></tr></thead><tbody>{d.currencies.map(c => { const v = of(c); return <tr key={c.code}><td><b>{c.code}</b> {c.name.en}{c.moved && <small> · {t('admin.plans.57')}</small>}</td>
      <td><input type="checkbox" disabled={!canWrite} aria-label={t('admin.plans.58', {v0: c.code})} checked={v.enabled} onChange={e => set(c, 'enabled', e.target.checked)}/></td><td><input type="checkbox" disabled={!canWrite} aria-label={t('admin.plans.59', {v0: c.code})} checked={v.charge} onChange={e => set(c, 'charge', e.target.checked)}/></td>
      <td><input type="number" step="any" min="0" disabled={!canWrite} aria-label={t('admin.plans.60', {v0: c.code})} value={v.manualRate ?? ''} onChange={e => set(c, 'manualRate', e.target.value)}/></td>
      <td><select disabled={!canWrite} aria-label={t('admin.plans.61', {v0: c.code})} value={v.rounding} onChange={e => set(c, 'rounding', e.target.value)}>{ROUNDINGS.map(r => <option key={r} value={r}>{ROUND_TEXT[r]}</option>)}</select></td><td>{c.lastRate ? <>{c.lastRate}<br/><small>{day(c.lastAt)}</small></> : '—'}</td>
      <td>{canWrite && edits[c.code] && <button type="button" className="ad-btn primary" disabled={act.busy} onClick={() => save(c)}>{t('admin.plans.62')}</button>}</td></tr>; })}</tbody></table></div>
    <div className="pl-form"><label className="ad-filter"><span>{t('admin.plans.63')}</span><input type="number" step="0.01" min="0" value={test.usd} onChange={e => setTest({...test, usd: e.target.value})}/></label><label className="ad-filter"><span>{t('admin.plans.64')}</span><select value={test.code} onChange={e => setTest({...test, code: e.target.value})}>{d.currencies.map(c => <option key={c.code}>{c.code}</option>)}</select></label>
      <p role="status">{usd > 0 && cur?.use ? t('admin.plans.65', {v0: usd.toFixed(2), v1: moneyText(Math.round(roundPrice(usd * cur.use.rate, cur.rounding) * 10 ** exponent(cur.code)), cur.code, 'en', cur)}) : t('admin.plans.66')}</p></div>
    <p><small><a href={d.attribution.url} target="_blank" rel="noopener noreferrer">{d.attribution.text}</a></small></p>
    <h3>{t('admin.plans.67')}</h3><p>{t('admin.plans.68')}</p>
    {d.taxes.map(x => <div className="ad-line" key={x.country}><b>{x.country}</b><span>{x.percent}%</span><span>{x.included ? t('admin.plans.69') : t('admin.plans.70')}</span>{canWrite ? <label><input type="checkbox" checked={x.enabled} disabled={act.busy} onChange={e => saveTax(x.country, {percent: x.percent, included: x.included, enabled: e.target.checked})}/> {t('admin.plans.71')}</label> : <span>{x.enabled ? t('admin.plans.71') : '—'}</span>}</div>)}
    {canWrite && <div className="pl-form"><label className="ad-filter"><span>{t('admin.plans.72')}</span><input maxLength={2} value={tax.country} onChange={e => setTax({...tax, country: e.target.value.toUpperCase()})}/></label><label className="ad-filter"><span>{t('admin.plans.73')}</span><input type="number" min="0" max="50" step="0.1" value={tax.percent} onChange={e => setTax({...tax, percent: e.target.value})}/></label>
      <label><input type="checkbox" style={{width: 'auto', minWidth: 0}} checked={tax.included} onChange={e => setTax({...tax, included: e.target.checked})}/> {t('admin.plans.69')}</label><button type="button" className="ad-btn" disabled={act.busy || tax.country.length !== 2 || tax.percent === ''} onClick={() => saveTax(tax.country, {percent: Number(tax.percent), included: tax.included, enabled: false})}>{t('admin.plans.74')}</button></div>}
  </div>;
}
