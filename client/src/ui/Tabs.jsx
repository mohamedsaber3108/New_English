// SHC-2 UI kit: Tabs (WAI-ARIA tabs pattern). role=tablist / tab / tabpanel; only the selected tab is in the tab order (roving
// tabindex); arrow keys move and select, Home and End jump, and in a right-to-left list the arrows follow what the eye sees.
// Controlled: pass `value` and `onChange`. Every panel is rendered (the others are `hidden`) so aria-controls always points
// at a real element. `dir` defaults to the direction the browser computes for the list.
import React, {useId, useRef} from 'react';
import {tabKeyTarget, hasShortcutModifier} from './keys.js';

export function Tabs({tabs, value, onChange, label, dir, className = ''}) {
  const base = 'usam-tabs-' + useId().replace(/:/g, ''), list = useRef(null), buttons = useRef([]);
  const index = Math.max(0, tabs.findIndex(t => t.id === value));
  const onKeyDown = e => {
    if (hasShortcutModifier(e)) return; // Alt+Left (Back), Ctrl+Home, Cmd+Arrow ... belong to the browser
    const d = dir || (typeof getComputedStyle === 'function' && list.current ? getComputedStyle(list.current).direction : 'ltr');
    const next = tabKeyTarget(e.key, index, tabs.length, d);
    if (next === null) return;
    e.preventDefault();
    onChange(tabs[next].id);
    buttons.current[next]?.focus();
  };
  return <div className={`usam-tabs ${className}`.trim()} dir={dir}>
    <div className="usam-tablist" role="tablist" aria-label={label} ref={list} onKeyDown={onKeyDown}>
      {tabs.map((t, i) => <button key={t.id} type="button" role="tab" id={`${base}-tab-${t.id}`} aria-selected={i === index} aria-controls={`${base}-panel-${t.id}`} tabIndex={i === index ? 0 : -1}
        className={'usam-tab' + (i === index ? ' selected' : '')} ref={el => { buttons.current[i] = el; }} onClick={() => onChange(t.id)}>{t.label}</button>)}
    </div>
    {tabs.map((t, i) => <div key={t.id} role="tabpanel" id={`${base}-panel-${t.id}`} aria-labelledby={`${base}-tab-${t.id}`} hidden={i !== index} tabIndex={0} className="usam-tabpanel">{t.panel}</div>)}
  </div>;
}
