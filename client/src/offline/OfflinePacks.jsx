// C16: "Offline lessons" panel on the Practice page. Save a pack while online; practise it later on the offline page.
import React, {useEffect, useState} from 'react';
import {packsSupported, fetchIndex, savedPacks, savePack, removePack} from './packs.js';

const kb = n => Math.max(1, Math.round(n / 1024)) + ' KB';

export default function OfflinePacks({allowedIds, ownerId, enabled = true}) {
  const [packs, setPacks] = useState(null), [saved, setSaved] = useState({}), [busy, setBusy] = useState(''), [msg, setMsg] = useState('');
  const supported = packsSupported();
  const refresh = () => Promise.all([fetchIndex(), savedPacks()]).then(([p, s]) => { setPacks(p); setSaved(s); }).catch(e => { setPacks([]); setMsg(e.message); });
  useEffect(() => { if (supported && enabled) refresh(); }, [supported, enabled]);
  if (!enabled) return null;
  const act = async (p, fn, done) => { setBusy(p.id); setMsg(''); try { await fn(); await refresh(); setMsg(done); } catch (e) { setMsg(e.message || 'Something went wrong. Try again.'); } setBusy(''); };
  return <section className="offline-packs" aria-labelledby="offline-packs-title">
    <h2 id="offline-packs-title">Offline lessons</h2>
    <p>Save a pack on this device. With no internet, open the site and you can still have the conversations and read the texts. What you finish offline is added to your progress the next time you are online.</p>
    {!supported ? <p className="offline-note">This browser cannot save lessons for offline use.</p>
      : packs === null ? <p className="offline-note">Loading packs…</p>
      : <ul className="offline-list">{packs.map(p => {
        const have = saved[p.id], stale = have && have !== p.version;
        return <li key={p.id} className="offline-item">
          <div><b>{p.title}</b> <span className="pill-label">{p.levels.join(', ')}</span><p>{p.description} {p.situations} conversations, {p.texts} texts, {kb(p.bytes)}.</p></div>
          <div className="offline-actions">
            {have && !stale && <span className="offline-saved" aria-label={`${p.title} is saved`}>Saved</span>}
            {(!have || stale) && <button type="button" disabled={busy === p.id} onClick={() => act(p, () => savePack(p, {allowedIds, ownerId}), `${p.title} is saved on this device.`)}>{stale ? 'Update' : 'Save offline'}</button>}
            {have && <button type="button" className="secondary" disabled={busy === p.id} onClick={() => act(p, () => removePack(p), `${p.title} was removed from this device.`)}>Remove</button>}
          </div>
        </li>;
      })}</ul>}
    <p role="status" className="offline-note">{msg}</p>
  </section>;
}
