import React from 'react';
import {ATTRIBUTIONS} from './attributions.js';
import {t, getActiveLang} from './i18n/index.js';

// SHC-5: the attribution block on the about page. It ships only the public part of the registry
// (client/src/attributions.js): the Arabic credit, the English credit as written in the licence, and a link to the
// licence text the build copies to /licenses/<id>.txt. The full registry (server/sources.js) stays out of the bundle.
export default function Attribution(){return <section className="m-section m-attribution" aria-labelledby="m-attribution-title"><h2 id="m-attribution-title">{t('attr.attribution.1')}</h2><p>{t('attr.attribution.2')}</p><ul>{ATTRIBUTIONS.map(s=><li key={s.id} data-source={s.id}>{getActiveLang()==='ar'&&<><span>{s.attributionAr}</span> </>}<span lang="en" dir="ltr">{s.attribution}</span> <a href={s.license} lang="en" dir="ltr" aria-label={t('attr.attribution.3', {name: s.name})}>License text</a></li>)}</ul></section>}
