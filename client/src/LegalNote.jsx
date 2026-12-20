// The privacy, terms, refund, acceptable-use, accessibility and data-rights texts are the owner's legal wording and exist in
// Arabic only. On the English version of the site they stay Arabic (marked lang="ar" dir="rtl", so screen readers and the
// browser read them correctly) with one English line above them saying so, until the owner approves English wording.
import React from 'react';
import {t, getActiveLang} from './i18n/index.js';

export const legalAttrs = () => getActiveLang() === 'en' ? {lang: 'ar', dir: 'rtl'} : {};
export function LegalNote() {
  return getActiveLang() === 'en' ? <p className="legal-note" role="note" lang="en" dir="ltr">{t('legal.note')}</p> : null;
}
