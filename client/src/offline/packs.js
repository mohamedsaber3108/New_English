// C16 offline lesson packs, app side. Saves public packs (/packs/<id>.json, built by server/offlinePacks.js) into their
// own Cache Storage bucket, which the offline page (client/public/offline-practice.js) plays with no network.
// Also sends the lessons finished offline (localStorage "usam-offline-done") to the server once, as normal learning
// activities with their own client ids, so a retry never counts twice.
// Privacy: the queue is tied to the learner who saved the packs (a random marker, not an email). If someone else signs
// in on the same device, the queue is dropped, not sent to their account. Sign-out clears the queue and the marker.
export const PACKS_CACHE = 'usam-language-packs';
export const QUEUE_KEY = 'usam-offline-done';
export const OWNER_KEY = 'usam-offline-owner';

export const packsSupported = () => typeof caches !== 'undefined' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

export async function fetchIndex(fetchImpl = fetch) {
  const r = await fetchImpl('/packs/index.json', {cache: 'no-store'});
  if (!r.ok) throw Error('Offline lessons are not available right now.');
  const idx = await r.json();
  return Array.isArray(idx?.packs) ? idx.packs : [];
}

// {id: version} of the packs saved on this device.
export async function savedPacks(cacheStorage = caches) {
  const c = await cacheStorage.open(PACKS_CACHE), out = {};
  for (const req of await c.keys()) {
    const m = new URL(req.url).pathname.match(/^\/packs\/([a-z0-9-]{1,20})\.json$/);
    if (!m) continue;
    try { out[m[1]] = (await (await c.match(req)).json()).version || '?'; } catch { /* broken file: shown as not saved */ }
  }
  return out;
}

// Keeps only scenes the Control Center allows today (an admin may hide built-in scenes).
export function filterPack(pack, allowedIds) {
  if (!Array.isArray(allowedIds)) return pack;
  const allow = new Set(allowedIds);
  return {...pack, situations: (pack.situations || []).filter(s => allow.has(s.id))};
}

export async function savePack(entry, {allowedIds, ownerId, cacheStorage = caches, fetchImpl = fetch, store = localStorage} = {}) {
  const r = await fetchImpl(entry.file, {cache: 'no-store'});
  if (!r.ok) throw Error('Could not download this pack. Try again.');
  const pack = filterPack(await r.json(), allowedIds);
  const c = await cacheStorage.open(PACKS_CACHE);
  await c.put(entry.file, new Response(JSON.stringify(pack), {headers: {'Content-Type': 'application/json'}}));
  if (ownerId) bindOwner(store, ownerId);
  return pack;
}
export async function removePack(entry, cacheStorage = caches) { const c = await cacheStorage.open(PACKS_CACHE); await c.delete(entry.file); }

// The marker is a hash of the account id, so localStorage never holds the id itself.
const marker = id => { let h = 0x811c9dc5; const s = 'usam:' + id; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
export function bindOwner(store, ownerId) { const m = marker(ownerId), cur = store.getItem(OWNER_KEY); if (cur && cur !== m) store.removeItem(QUEUE_KEY); store.setItem(OWNER_KEY, m); }
export function readQueue(store = localStorage) { try { const v = JSON.parse(store.getItem(QUEUE_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
export function clearOffline(store = localStorage) { try { store.removeItem(QUEUE_KEY); store.removeItem(OWNER_KEY); } catch { /* storage blocked */ } }

// Sends the queue for this learner. post(body) -> truthy on success. Entries that fail stay for the next try;
// entries the server rejects as invalid (post returns 'drop') are removed. Returns how many were sent.
export async function flushQueue(ownerId, post, store = localStorage) {
  const q = readQueue(store);
  if (!q.length || !ownerId) return 0;
  const owner = store.getItem(OWNER_KEY);
  if (owner && owner !== marker(ownerId)) { store.removeItem(QUEUE_KEY); return 0; } // someone else's lessons: never sent to this account
  let sent = 0;
  const left = [];
  for (const e of q) {
    if (!e || typeof e.clientId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(e.clientId)) continue;
    const r = await post({clientId: e.clientId, ref: e.ref, title: e.title, words: e.words || [], summary: e.summary || '', metrics: {...(e.metrics || {}), offline: true}});
    if (r === 'drop') continue;
    if (r) sent++; else left.push(e);
  }
  if (left.length) store.setItem(QUEUE_KEY, JSON.stringify(left)); else store.removeItem(QUEUE_KEY);
  return sent;
}
