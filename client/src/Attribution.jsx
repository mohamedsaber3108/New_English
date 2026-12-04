import React from 'react';
import {attributions} from './sources.js';

// SHC-5: the attribution block on the about page, built from the source registry (client/src/sources.js).
export default function Attribution(){const rows=attributions();return <section className="m-section m-attribution" aria-labelledby="m-attribution-title"><h2 id="m-attribution-title">المصادر والتراخيص</h2><p>نستخدم هذه المكونات المفتوحة ونلتزم بشروط تراخيصها:</p><ul>{rows.map(s=><li key={s.id} data-source={s.id} lang="en" dir="ltr">{s.attribution}</li>)}</ul></section>}
