// ADM-18 command palette: Cmd+K on macOS, Ctrl+K elsewhere (or the button) opens a dialog to jump to a section or a
// common action. Only sections this role may open are listed (the console's own tabs) and actions that need a write
// permission are hidden without it (client/src/palette.js). Arabic search. Arrow keys move, Enter opens and moves focus
// to the opened section, Esc closes and puts focus back. While it is open the page behind is inert and focus stays in
// the dialog. It does nothing while another modal dialog (password re-entry, reason) is open. No new package.
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Search} from 'lucide-react';
import {paletteEntries, search, isPaletteKey, isMacPlatform} from './palette.js';
import {t} from './i18n/index.js';

const otherModalOpen = () => !!document.querySelector('[aria-modal="true"]:not(.ad-pal)');

export function CommandPalette({tabs, perms, onGo}) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [i, setI] = useState(0);
  const input = useRef(null), back = useRef(null);
  const mac = useMemo(() => isMacPlatform(), []);
  const entries = useMemo(() => paletteEntries(tabs, perms), [tabs, perms]);
  const results = useMemo(() => search(entries, q), [entries, q]);
  const show = () => { if (otherModalOpen()) return; back.current = document.activeElement; setQ(''); setI(0); setOpen(true); };
  // focus goes back one frame later, after the page behind stops being inert (an inert element cannot take focus)
  const close = () => { setOpen(false); const el = back.current; back.current = null; requestAnimationFrame(() => { if (el && typeof el.focus === 'function' && document.contains(el)) el.focus(); }); };
  const choose = e => {
    if (!e) return;
    setOpen(false); back.current = null; onGo(e.tab);
    // focus lands on the opened section's tab, so keyboard and screen-reader users continue from there
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector('.ad-tabs button[aria-current="page"]')?.focus()));
  };
  // The listener is attached once (it depends only on `mac`) and calls the newest open/show/close through a ref, so it
  // is not removed and added again on every render.
  const latest = useRef({open, show, close});
  latest.current = {open, show, close};
  useEffect(() => {
    const onKey = e => {
      if (!isPaletteKey(e, mac)) return;
      const {open: isOpen, show: doShow, close: doClose} = latest.current;
      if (!isOpen && otherModalOpen()) return; // the password or reason dialog keeps the keyboard
      e.preventDefault();
      if (isOpen) doClose(); else doShow();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mac]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const root = document.getElementById('root'), was = root?.inert;
    if (root) root.inert = true; // the page behind can be neither clicked nor reached with Tab or a screen reader
    return () => { if (root) root.inert = !!was; };
  }, [open]);
  useEffect(() => { setI(0); }, [q]);
  const onKeyDown = e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setI(n => Math.min(n + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setI(n => Math.max(n - 1, 0)); }
    else if (e.key === 'Enter') { if (e.nativeEvent?.isComposing || e.isComposing) return; e.preventDefault(); choose(results[i]); }
    else if (e.key === 'Tab') { e.preventDefault(); input.current?.focus(); } // focus stays in the dialog
  };
  // a click anywhere on the panel except the box keeps focus in the box (options choose on mousedown)
  const keepFocus = e => { if (e.target !== input.current) e.preventDefault(); };
  const optionId = n => 'ad-pal-opt-' + n;
  const keyLabel = mac ? '⌘ K' : 'Ctrl K';
  return <>
    <button type="button" className="ad-btn ghost ad-pal-open" onClick={show} aria-haspopup="dialog" aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}><Search size={15} aria-hidden="true"/>{' '}{t('palette.commandpalette.1')}{' '}<kbd lang="en" dir="ltr">{keyLabel}</kbd></button>
    {open && createPortal(<div className="ad-pal-back" dir="ltr" lang="en" onMouseDown={e => { if (e.target === e.currentTarget) { e.preventDefault(); close(); } }}>
      <div className="ad-pal" role="dialog" aria-modal="true" aria-label={t('palette.commandpalette.2')} onKeyDown={onKeyDown} onMouseDown={keepFocus}>
        <input ref={input} className="ad-pal-input" type="search" value={q} onChange={e => setQ(e.target.value)}
          placeholder={t('palette.commandpalette.3')} aria-label={t('palette.commandpalette.4')} role="combobox" aria-expanded="true" aria-controls="ad-pal-list" aria-autocomplete="list"
          aria-activedescendant={results.length ? optionId(i) : undefined}/>
        <p className="ad-sr" role="status" aria-live="polite">{results.length ? t('palette.commandpalette.5', {v0: results.length}) : t('palette.commandpalette.6')}</p>
        <ul id="ad-pal-list" className="ad-pal-list" role="listbox" aria-label={t('palette.commandpalette.7')}>
          {results.map((e, n) => <li key={e.id} id={optionId(n)} role="option" aria-selected={n === i} className={n === i ? 'active' : ''} onMouseEnter={() => setI(n)} onMouseDown={ev => { ev.preventDefault(); choose(e); }}>
            <span>{e.label}</span><small>{e.kind === 'section' ? 'Section' : 'Action'}</small></li>)}
        </ul>
        {!results.length && <p className="ad-pal-empty">{t('palette.commandpalette.8')}</p>}
        <p className="ad-pal-hint"><small>{t('palette.commandpalette.9')}{' '}<kbd lang="en" dir="ltr">{t('palette.commandpalette.10')}</kbd>{' '}{t('palette.commandpalette.11')}{' '}<kbd lang="en" dir="ltr">{t('palette.commandpalette.12')}</kbd>{' '}{t('palette.commandpalette.13')}</small></p>
      </div>
    </div>, document.body)}
  </>;
}
