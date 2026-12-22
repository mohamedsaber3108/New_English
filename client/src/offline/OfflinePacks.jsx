// C16: "Offline lessons" panel on the Practice page. Save a pack while online; practise it later on the offline page.
import React, {useEffect, useState} from 'react';
import {packsSupported, fetchIndex, savedPacks, savePack, removePack} from './packs.js';
import {t} from '../i18n/index.js';
import {useLang} from '../i18n/react.js';

const kb = n => t('offline.panel.kb', {v0: Math.max(1, Math.round(n / 1024))});

export default function OfflinePacks({allowedIds, ownerId, enabled = true}) {
  useLang();
  const [packs, setPacks] = useState(null), [saved, setSaved] = useState({}), [busy, setBusy] = useState(''), [msg, setMsg] = useState('');
  const supported = packsSupported();
  const refresh = () => Promise.all([fetchIndex(), savedPacks()]).then(([p, s]) => { setPacks(p); setSaved(s); }).catch(e => { setPacks([]); setMsg(e.message); });
  useEffect(() => { if (supported && enabled) refresh(); }, [supported, enabled]);
  if (!enabled) return null;
  const act = async (p, fn, done) => { setBusy(p.id); setMsg(''); try { await fn(); await refresh(); setMsg(done); } catch (e) { setMsg(e.message || t('offline.panel.error')); } setBusy(''); };
  return <section className="offline-packs" aria-labelledby="offline-packs-title">
    <h2 id="offline-packs-title">{t('offline.panel.title')}</h2>
    <p>{t('offline.panel.intro')}</p>
    {!supported ? <p className="offline-note">{t('offline.panel.unsupported')}</p>
      : packs === null ? <p className="offline-note">{t('offline.panel.loading')}</p>
      : <ul className="offline-list">{packs.map(p => {
        const have = saved[p.id], stale = have && have !== p.version;
        return <li key={p.id} className="offline-item">
          <div><b>{p.title}</b> <span className="pill-label">{p.levels.join(', ')}</span><p>{p.description} {t('offline.panel.counts', {v0: p.situations, v1: p.texts, v2: kb(p.bytes)})}</p></div>
          <div className="offline-actions">
            {have && !stale && <span className="offline-saved" aria-label={t('offline.panel.saved_label', {v0: p.title})}>{t('offline.panel.saved')}</span>}
            {(!have || stale) && <button type="button" disabled={busy === p.id} onClick={() => act(p, () => savePack(p, {allowedIds, ownerId}), t('offline.panel.done_saved', {v0: p.title}))}>{stale ? t('offline.panel.update') : t('offline.panel.save')}</button>}
            {have && <button type="button" className="secondary" disabled={busy === p.id} onClick={() => act(p, () => removePack(p), t('offline.panel.done_removed', {v0: p.title}))}>{t('offline.panel.remove')}</button>}
          </div>
        </li>;
      })}</ul>}
    <p role="status" className="offline-note">{msg}</p>
  </section>;
}
