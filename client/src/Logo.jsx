// Official USAM logo (UI-01). Exact copies of the kit PNGs in client/public/brand (see docs/SHARED_KIT.md).
//   variant="nav"  usam-navigation-logo.png 1000x559: headers and the workspace sidebar (eager: it is above the fold)
//   variant="full" usam-logo.png 900x491: footers and onboarding
// width/height are the real pixel sizes, so the browser reserves the right box before the image loads (no layout shift);
// CSS sets the shown size. The PNG is black on white: on the dark theme it sits on a light chip (.usam-logo in
// styles.css), on the light theme it is shown plain. No colour filters.
import React from 'react';
import {LOGOS} from './logos.js';

export default function Logo({variant = 'nav', className = ''}) {
  const l = LOGOS[variant] || LOGOS.nav;
  return <span className={'usam-logo usam-logo--' + variant + (className ? ' ' + className : '')}>
    <img src={l.src} width={l.width} height={l.height} alt="USAM" lang="en" loading={l.loading} decoding="async"/>
  </span>;
}
