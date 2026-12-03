// ADM-18 command palette: Ctrl+K / Cmd+K (or the button) opens a dialog to jump to a section or a common action.
// Only sections this role may open are listed (the console's own tabs) and actions that need a write permission are
// hidden without it (client/src/palette.js). Arabic search. Arrow keys move, Enter opens, Esc closes and focus goes
// back to where it was. A small component of its own: no new package.
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Search} from 'lucide-react';
import {paletteEntries, search, isPaletteKey} from './palette.js';

export function CommandPalette({tabs, perms, onGo}) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [i, setI] = useState(0);
  const input = useRef(null), back = useRef(null);
  const entries = useMemo(() => paletteEntries(tabs, perms), [tabs, perms]);
  const results = useMemo(() => search(entries, q), [entries, q]);
  const show = () => { back.current = document.activeElement; setQ(''); setI(0); setOpen(true); };
  const close = () => { setOpen(false); const el = back.current; back.current = null; if (el && typeof el.focus === 'function' && document.contains(el)) el.focus(); };
  const choose = e => { if (!e) return; setOpen(false); back.current = null; onGo(e.tab); };
  useEffect(() => {
    const onKey = e => { if (isPaletteKey(e)) { e.preventDefault(); if (open) close(); else show(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { setI(0); }, [q]);
  const onKeyDown = e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setI(n => Math.min(n + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setI(n => Math.max(n - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(results[i]); }
    else if (e.key === 'Tab') e.preventDefault(); // focus stays in the dialog
  };
  const optionId = n => 'ad-pal-opt-' + n;
  return <>
    <button type="button" className="ad-btn ghost ad-pal-open" onClick={show} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K"><Search size={15} aria-hidden="true"/> بحث سريع <kbd lang="en" dir="ltr">Ctrl K</kbd></button>
    {open && <div className="ad-pal-back" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="ad-pal" role="dialog" aria-modal="true" aria-label="بحث سريع في لوحة التشغيل">
        <input ref={input} className="ad-pal-input" type="search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={onKeyDown}
          placeholder="اكتب اسم قسم أو إجراء…" aria-label="ابحث عن قسم أو إجراء" role="combobox" aria-expanded="true" aria-controls="ad-pal-list" aria-autocomplete="list"
          aria-activedescendant={results.length ? optionId(i) : undefined}/>
        <ul id="ad-pal-list" className="ad-pal-list" role="listbox" aria-label="النتائج">
          {results.map((e, n) => <li key={e.id} id={optionId(n)} role="option" aria-selected={n === i} className={n === i ? 'active' : ''} onMouseEnter={() => setI(n)} onMouseDown={ev => { ev.preventDefault(); choose(e); }}>
            <span>{e.label}</span><small>{e.kind === 'section' ? 'قسم' : 'إجراء'}</small></li>)}
        </ul>
        {!results.length && <p className="ad-pal-empty" role="status">لا توجد نتيجة. جرّب كلمة أخرى.</p>}
        <p className="ad-pal-hint"><small>↑ ↓ للتنقل · Enter للفتح · Esc للإغلاق</small></p>
      </div>
    </div>}
  </>;
}
