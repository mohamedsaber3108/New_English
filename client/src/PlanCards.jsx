// The plan cards of the pricing page, the account page and the console preview, from the plan catalog (GET /api/customer/catalog
// plans) and the price list of one country (GET /api/customer/prices). No plan name, line or price lives here.
import React, {useEffect, useState} from 'react';
import {Check, Clock3} from 'lucide-react';
import {moneyText} from './money.js';
import {PLAN_TEXT, guessCountry} from './planText.js';
import './planCards.css';

export function usePrices(on, catalog) {
  const [country, setCountry] = useState(() => { try { return localStorage.getItem('usam.country') || guessCountry(); } catch { return 'EG'; } }), [list, setList] = useState(null);
  const multi = catalog?.multiCurrency === true, use = multi ? country : 'EG';
  const load = () => fetch('/api/customer/prices?country=' + use, {credentials: 'same-origin'}).then(r => r.ok ? r.json() : null).then(setList).catch(() => setList(null));
  useEffect(() => { if (on) load(); }, [on, use]);
  const pick = c => { setCountry(c); try { localStorage.setItem('usam.country', c); } catch { /* private window */ } };
  return {list, country: use, setCountry: pick, multi, reload: load};
}
// A line is on the card only when it works today. The one exception says plainly that it is for later.
const onCard = f => f.available || f.key === 'languages.included';
const shownText = (i, lang) => moneyText(i.shown.amountMinor, i.shown.currency, lang, i.shown);
const chargeText = (i, lang) => moneyText(i.chargedMinor, i.chargedIn, lang);
export function ChargeNote({item, lang}) {
  const x = PLAN_TEXT[lang];
  return <p className="pc-charge">{item.about ? x.about(chargeText(item, lang), shownText(item, lang)) : x.charged(chargeText(item, lang))} {item.taxPercent ? (item.taxIncluded ? x.tax : x.taxAdded)(item.taxPercent, moneyText(item.taxMinor, item.chargedIn, lang)) : ''}</p>;
}

// action(plan, item) draws the button under a card; without it the card is a preview.
export function PlanCards({plans, prices, term, lang, action}) {
  const x = PLAN_TEXT[lang], find = (id, t) => prices?.items.find(i => i.id === id && i.term === t);
  return <div className="pc-grid" lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>{plans.map(p => {
    const free = p.id === 'free', item = free ? null : find(p.id, term), monthly = find(p.id, 'monthly');
    const freeMonths = term === 'yearly' && item && monthly && item.shown.amountMinor <= monthly.shown.amountMinor * 10.01;
    return <article key={p.id} className={'pc-card' + (p.badge?.[lang] ? ' best' : '')}>
      {p.badge?.[lang] && <span className="pc-badge">{p.badge[lang]}</span>}
      <h3>{p.name[lang]}</h3>{p.text?.[lang] && <p className="pc-text">{p.text[lang]}</p>}
      <div className="pc-price">{free ? <b>{x.zero}</b> : item ? <><b dir="ltr">{shownText(item, lang)}</b><span>{term === 'yearly' ? x.perYear : x.perMonth}</span></> : <span>{x.missing}</span>}</div>
      {item && term === 'yearly' && <small className="pc-sub">{x.equals(moneyText(Math.round(item.shown.amountMinor / 12), item.shown.currency, lang, {...item.shown, decimals: item.shown.decimals && 2}))}{freeMonths ? ` · ${x.free2}` : ''}</small>}
      {item && <ChargeNote item={item} lang={lang}/>}
      <ul>{p.features.filter(onCard).map((f, i) => <li key={f.key || i} className={f.available ? '' : 'soon'}>{f.available ? <Check size={16} aria-hidden="true"/> : <Clock3 size={16} aria-hidden="true"/>}<span>{f[lang]}{!f.available && <em> · {x.soon}</em>}</span></li>)}</ul>
      {action?.(p, item)}
    </article>;
  })}</div>;
}
export function TermSwitch({term, setTerm, lang}) {
  const x = PLAN_TEXT[lang];
  return <div className="pc-term" role="group" aria-label={`${x.monthly} / ${x.yearly}`}>{['monthly', 'yearly'].map(v => <button type="button" key={v} aria-pressed={term === v} className={term === v ? 'on' : ''} onClick={() => setTerm(v)}>{x[v]}</button>)}</div>;
}
export function CountryPicker({pricing, lang}) {
  if (!pricing.multi) return null;
  const x = PLAN_TEXT[lang], names = new Intl.DisplayNames([lang], {type: 'region'}), list = pricing.list?.countries || [pricing.country];
  return <label className="pc-country"><span>{x.country}</span><select value={pricing.country} onChange={e => pricing.setCountry(e.target.value)}>{list.map(c => <option key={c} value={c}>{c === 'US' ? x.other : names.of(c)}</option>)}</select></label>;
}
export function PriceFoot({list, lang}) {
  return <p className="pc-foot">{PLAN_TEXT[lang].once} {list?.rateDate && PLAN_TEXT[lang].rates(list.rateDate)} {list?.attribution && <a href={list.attribution.url} target="_blank" rel="noopener noreferrer" lang="en" dir="ltr">{list.attribution.text}</a>}</p>;
}
export function PricingBoard({catalog, lang, onPick}) {
  const [term, setTerm] = useState('monthly'), pricing = usePrices(true, catalog), x = PLAN_TEXT[lang];
  return <section className="m-section pc-board"><div className="pc-bar"><TermSwitch term={term} setTerm={setTerm} lang={lang}/><CountryPicker pricing={pricing} lang={lang}/></div>
    <PlanCards plans={catalog.plans} prices={pricing.list} term={term} lang={lang} action={(p, item) => p.id !== 'free' && !item ? null : <button type="button" className={p.badge?.[lang] ? 'm-action' : 'm-outline'} onClick={() => onPick(p.id, term)}>{p.id === 'free' ? x.start : x.choose}</button>}/>
    <PriceFoot list={pricing.list} lang={lang}/></section>;
}
// The account page: choose, read the exact charge again, then confirm. onOrder gets what the learner saw; a changed price is refused by the server.
export function PlanCheckout({catalog, lang, onOrder}) {
  const [term, setTerm] = useState('monthly'), [confirm, setConfirm] = useState(null), [busy, setBusy] = useState(false), pricing = usePrices(true, catalog), x = PLAN_TEXT[lang];
  const go = async item => { setBusy(true); try { if (await onOrder({plan: item.id, term: item.term, country: pricing.country, expectedAmountMinor: item.chargedMinor, currency: item.chargedIn})) setConfirm(null); else pricing.reload(); } finally { setBusy(false); } };
  const step = (item, label) => !item ? null : confirm === item.id + item.term ? <div className="pc-confirm" role="group"><ChargeNote item={item} lang={lang}/><button type="button" className="m-action" autoFocus disabled={busy} onClick={() => go(item)}>{catalog.checkoutAvailable ? x.confirm : x.request}</button> <button type="button" className="c-inline" disabled={busy} onClick={() => setConfirm(null)}>{x.back}</button></div>
    : <button type="button" className="m-action" disabled={busy} onClick={() => setConfirm(item.id + item.term)}>{label}</button>;
  const topup = catalog.topup && pricing.list?.items.find(i => i.term === 'once');
  return <div className="c-card"><div className="pc-bar"><TermSwitch term={term} setTerm={setTerm} lang={lang}/><CountryPicker pricing={pricing} lang={lang}/></div>
    <PlanCards plans={catalog.plans.filter(p => p.id !== 'free')} prices={pricing.list} term={term} lang={lang} action={(_p, item) => step(item, x.choose)}/>
    {topup && <div className="pc-topup" lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}><div><b>{x.more}</b><span>{topup.name?.[lang]}</span></div><b dir="ltr">{shownText(topup, lang)}</b>{step(topup, x.buy)}</div>}
    <PriceFoot list={pricing.list} lang={lang}/></div>;
}
