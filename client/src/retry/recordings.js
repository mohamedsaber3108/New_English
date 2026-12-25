// Recordings stay on this device (IndexedDB) and are never sent. Used for "hear day 1 beside day 30" and "about me".
const DB = 'usam-recordings', STORE = 'clips', MAX = 20;
const open = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, {keyPath: 'id'}); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, fn) => { const db = await open(); try { return await new Promise((ok, no) => { const q = fn(db.transaction(STORE, mode).objectStore(STORE)); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); } finally { db.close(); } };
export async function saveClip(key, blob) {
  try {
    await run('readwrite', s => s.put({id: `${key}|${Date.now()}`, key, at: Date.now(), blob}));
    // the first clip of each task is kept to compare; the oldest others go
    const all = await clips(), firsts = new Set(Object.values(all.reduce((m, c) => { m[c.key] ??= c.id; return m; }, {})));
    for (const c of all.filter(c => !firsts.has(c.id)).slice(0, Math.max(0, all.length - MAX))) await run('readwrite', s => s.delete(c.id));
    return true;
  } catch { return false; }
}
export async function clips(key) { try { const all = await run('readonly', s => s.getAll()); return all.filter(c => !key || c.key === key).sort((a, b) => a.at - b.at); } catch { return []; } }

// Records while speech recognition listens. stop() gives {blob, seconds}. Null when the browser cannot record.
export async function recorder() {
  if (!globalThis.MediaRecorder || !navigator.mediaDevices?.getUserMedia) return null;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio: true}), rec = new MediaRecorder(stream), parts = [], from = Date.now();
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; rec.start();
    return {stop: () => new Promise(done => { rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); done({blob: new Blob(parts, {type: rec.mimeType || 'audio/webm'}), seconds: (Date.now() - from) / 1000}); }; if (rec.state === 'inactive') rec.onstop(); else rec.stop(); })};
  } catch { return null; }
}
