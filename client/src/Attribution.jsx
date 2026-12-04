import React from 'react';
import {ATTRIBUTIONS} from './attributions.js';

// SHC-5: the attribution block on the about page. It ships only id, name and attribution (client/src/attributions.js);
// the full source registry (server/sources.js) stays out of the browser bundle.
export default function Attribution(){return <section className="m-section m-attribution" aria-labelledby="m-attribution-title"><h2 id="m-attribution-title">المصادر والتراخيص</h2><p>مكونات مفتوحة نستخدمها في المنصة:</p><ul>{ATTRIBUTIONS.map(s=><li key={s.id} data-source={s.id} lang="en" dir="ltr">{s.attribution}</li>)}</ul></section>}
