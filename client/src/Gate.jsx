// The two "sign in first" and "start a plan" pages shown on a workspace route when access needs an account or a plan.
// English first (the workspace is English); the Arabic text follows in its own right-to-left line.
import React, {useEffect} from 'react';
import {t, translatorFor} from './i18n/index.js';

export default function Gate({kind}) {
  const ar = translatorFor('ar');
  // Signed out on a workspace page: go straight to the sign-up form instead of a page with one more button.
  useEffect(() => { if (kind === 'signin') location.replace('#account?new'); }, [kind]);
  return <div className="marketing" lang="en" dir="ltr"><div className="c-page"><div className="c-card">
    <h1>{t(`gate.${kind}.1`)}</h1><p>{t(`gate.${kind}.2`)}</p>
    <a className="m-action" href="#account">{t(`gate.${kind}.3`)}</a><a className="c-inline" href="#landing">{t(`gate.${kind}.4`)}</a>
    <p className="gate-ar" lang="ar" dir="rtl"><b>{ar.t(`gate.${kind}.1`)}</b> {ar.t(`gate.${kind}.2`)}</p>
  </div></div></div>;
}
