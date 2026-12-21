// The EN | ع switch for the pages that have both languages (marketing, account, trust pages). The choice is kept on the
// device. The names are fixed (the visible text is part of the name); aria-pressed says which one is on.
import React from 'react';
import {chooseLang, getActiveLang} from './lang.js';
import {useLang} from './react.js';
import {applyPageMeta, routeOf} from '../pageMeta.js';

export default function LanguageSwitch({className = 'lang-switch'}) {
  const lang = useLang();
  const pick = next => {
    if (next === getActiveLang()) return;
    chooseLang(next);
    applyPageMeta(routeOf(globalThis.location?.hash)); // <html lang>, dir, title and description follow; the page renders again
  };
  return <div className={className} role="group" aria-label="Language / اللغة">
    <button type="button" lang="en" aria-label="English" aria-pressed={lang === 'en'} onClick={() => pick('en')}>EN</button>
    <button type="button" lang="ar" aria-label="العربية" aria-pressed={lang === 'ar'} onClick={() => pick('ar')}>ع</button>
  </div>;
}
