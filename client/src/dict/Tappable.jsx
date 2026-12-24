// Tap a word to see its Arabic meaning. Only words the dictionary knows become buttons; the card closes with
// Escape, a second tap or a tap outside. Off unless the server says tapTranslate (TAP_TRANSLATE=on).
import React, {useEffect, useRef, useState} from 'react';
import {Volume2, X} from 'lucide-react';
import {tapTokens} from './dictionary.js';
import './dict.css';

let enabled = false;
export const setTapTranslate = on => { enabled = !!on; };
export const tapTranslateOn = () => enabled;

export function Tappable({text, say, className = ''}) {
  const [open, setOpen] = useState(-1), root = useRef(null);
  useEffect(() => {
    if (open < 0) return undefined;
    const away = e => { if (!root.current?.contains(e.target)) setOpen(-1); };
    const esc = e => { if (e.key === 'Escape') setOpen(-1); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!enabled) return <span className={className} lang="en">{text}</span>;
  const toks = tapTokens(text);
  return <span ref={root} className={'tap-text ' + className} lang="en">{toks.map((tk, i) => !tk.entry ? <React.Fragment key={i}>{tk.text}</React.Fragment> :
    <span key={i} className="tap-wrap">
      <button type="button" className={'tap-word' + (open === i ? ' open' : '')} aria-expanded={open === i} onClick={e => { e.stopPropagation(); setOpen(open === i ? -1 : i); }}>{tk.text}</button>
      {open === i && <span className="tap-card" role="dialog" aria-label={tk.entry.en}>
        <span className="tap-head"><b lang="en">{tk.entry.en}</b>
          {say && <button type="button" className="tap-icon" aria-label={'Listen: ' + tk.entry.en} onClick={e => { e.stopPropagation(); say(tk.entry.en, .85); }}><Volume2 size={15}/></button>}
          <button type="button" className="tap-icon" aria-label="Close" onClick={e => { e.stopPropagation(); setOpen(-1); }}><X size={14}/></button></span>
        <span className="tap-ar" lang="ar" dir="rtl">{tk.entry.ar}</span>
        {tk.entry.ex && <small lang="en">{tk.entry.ex}</small>}
      </span>}
    </span>)}</span>;
}
