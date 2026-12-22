// USAM Language logo (2026-12 redesign, asked for by the owner): a vector mark (a speech bubble with a sound wave,
// for "learn by speaking") and the USAM wordmark in live text. One SVG, sharp at every size, no image download, and it
// follows the theme: the wordmark takes the text colour, so there is no white chip on the dark theme.
//   variant="nav"  headers and the workspace sidebar
//   variant="full" footers and onboarding (a little larger)
// The old kit PNGs stay in client/public/brand (docs/SHARED_KIT.md) but are no longer shown.
import React, {useId} from 'react';
import './logo.css';

export function LogoMark({size = 38}) {
  const id = useId().replace(/:/g, '');
  return <svg className="usam-mark" viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={'um-g-' + id} x1="6" y1="4" x2="44" y2="46" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#8DEBC6"/><stop offset=".55" stopColor="#34B89A"/><stop offset="1" stopColor="#14705F"/></linearGradient>
      <linearGradient id={'um-s-' + id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".45"/><stop offset="1" stopColor="#fff" stopOpacity="0"/></linearGradient>
    </defs>
    <rect x="2" y="2" width="44" height="44" rx="13" fill={`url(#um-g-${id})`}/>
    <rect x="2" y="2" width="44" height="22" rx="13" fill={`url(#um-s-${id})`}/>
    <path d="M13 15.5a4.5 4.5 0 0 1 4.5-4.5h13a4.5 4.5 0 0 1 4.5 4.5v10a4.5 4.5 0 0 1-4.5 4.5h-6.2l-6.1 5.3c-.7.6-1.7.1-1.7-.8V30h-.5A3 3 0 0 1 13 27v-11.5Z" fill="#06231D" opacity=".9"/>
    <g stroke="#8DEBC6" strokeWidth="2.4" strokeLinecap="round"><path d="M18.5 20.5v1.5"/><path d="M22.5 17.5v7.5"/><path d="M26.5 19v4.5"/><path d="M30.5 18.2v6"/></g>
    <circle cx="38" cy="10" r="3.2" fill="#E8C35F" stroke="#06231D" strokeWidth="1.4"/>
  </svg>;
}

export default function Logo({variant = 'nav', className = ''}) {
  return <span className={'usam-logo usam-logo--' + variant + (className ? ' ' + className : '')} role="img" aria-label="USAM" lang="en">
    <LogoMark size={variant === 'full' ? 42 : 36}/>
    <span className="usam-word" aria-hidden="true">USAM</span>
  </span>;
}
