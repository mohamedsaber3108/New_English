// C16 offline lesson packs: pack builder (server/offlinePacks.js), the offline player's pure parts
// (client/public/offline-practice.js), the app side (client/src/offline/packs.js), service-worker wiring and privacy rules.
import {readFile} from 'node:fs/promises';
import {buildPacks, contentHash, PACK_GROUPS, PACKS_CACHE} from '../server/offlinePacks.js';
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';
import {validateSituation} from '../server/stage3/roleplay.js';
import {READER_TEXTS} from '../client/src/readerTexts.js';
import * as app from '../client/src/offline/packs.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');

console.log('-- pack builder');
const {index, files} = buildPacks();
const all = Object.values(files);
ok(index.packs.length === Object.keys(files).length && index.packs.length >= 3, `${index.packs.length} packs, one file each`);
ok(all.flatMap(p => p.situations).length === BUILTIN_SITUATIONS.length && all.flatMap(p => p.texts).length === READER_TEXTS.length, 'every built-in situation and every reader text is in exactly one pack');
ok(all.every(p => p.situations.every(s => validateSituation({...s, partner: {...s.partner}}).length === 0)), 'every packed situation still passes the situation validator');
ok(index.packs.every(e => /^\/packs\/[a-z0-9-]+\.json$/.test(e.file) && e.bytes > 0 && e.bytes < 200000 && e.version === files[e.file.slice(7)].version), 'index entries name their file, size (under 200 KB) and version');
const again = buildPacks();
ok(JSON.stringify(again) === JSON.stringify({index, files}) && contentHash('abc') === contentHash('abc') && contentHash('abc') !== contentHash('abd'), 'the build is deterministic and the version is a content hash');
const changed = buildPacks({texts: READER_TEXTS.map((t, i) => i === 0 ? {...t, title: t.title + '!'} : t)});
ok(changed.files['a1.json'].version !== files['a1.json'].version && changed.files['b1.json'].version === files['b1.json'].version, 'changing one text changes only its pack version');
const text = JSON.stringify({index, files});
ok(!/@|password|userId|user_id|"(email|phone)":|\/api\//i.test(text), 'packs hold course content only: no addresses, account fields, ids or /api paths');
ok(PACK_GROUPS.every(g => g.levels.length) && PACKS_CACHE === 'usam-language-packs', 'groups and the cache name are defined');

console.log('-- offline player (pure parts)');
await import('../client/public/offline-practice.js');
const O = globalThis.OfflinePractice;
const cafe = files['a1.json'].situations.find(s => s.id === 'cafe-order') || all.flatMap(p => p.situations).find(s => s.id === 'cafe-order');
let st = O.startScene(cafe);
let r = O.sceneTurn(cafe, st, 'Can I have a coffee, please?');
ok(r.matched && r.state.goals.includes('order') && r.state.node !== cafe.start, 'a fitting reply moves the scene on and ticks the goal');
r = O.sceneTurn(cafe, r.state, 'banana helicopter');
ok(!r.matched && r.hint && r.state.misses === 1, 'a reply that fits nothing gets the hint and no dead end');
ok(O.matchIntent('I want a cofee', cafe.nodes[cafe.start].intents)?.goal === 'order', 'one wrong letter still matches');
ok(O.matchIntent('', cafe.nodes[cafe.start].intents) === null, 'an empty reply matches nothing');
let s2 = O.startScene(cafe);
for (let i = 0; i < 12 && s2.status === 'ongoing'; i++) s2 = O.sceneTurn(cafe, s2, 'hmm well').state;
ok(s2.status !== 'ongoing' && s2.turns <= 12, 'a scene always ends within 12 turns');
const res = O.sceneResult(cafe, {...s2, goals: cafe.goals.map(g => g.id), used: cafe.vocabulary});
ok(res.stars === 3 && res.score === 100, 'all goals and words give 3 stars');
const mem = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
const store = mem();
const e = O.queueEntry({ref: 'situation-Cafe Order!', title: 'x'.repeat(300), words: Array(20).fill('w')});
ok(/^off-[0-9a-f]{24}$/.test(e.clientId) && e.ref === 'situation-cafe-order-' && e.title.length === 120 && e.words.length === 6 && e.metrics.offline === true, 'a queue entry has a random client id, a clean ref and capped fields');
for (let i = 0; i < 60; i++) O.pushQueue(store, O.queueEntry({ref: 'reader', title: 'Reader ' + i}));
ok(O.readQueue(store).length === O.QUEUE_MAX && O.readQueue(store).at(-1).title === 'Reader 59', `the queue keeps the last ${O.QUEUE_MAX} lessons`);
ok(!('text' in e) && !JSON.stringify(e).includes('banana'), 'nothing the learner typed is kept in the queue');

console.log('-- app side: owner and sending');
{
  const s = mem(), posted = [];
  app.bindOwner(s, 'user-a');
  O.pushQueue(s, O.queueEntry({ref: 'reader', title: 'Reader: one'}));
  O.pushQueue(s, O.queueEntry({ref: 'situation-cafe-order', title: 'Café'}));
  ok(!String(s.getItem(app.OWNER_KEY)).includes('user-a'), 'the owner marker is a hash, not the account id');
  ok(await app.flushQueue('user-b', b => { posted.push(b); return true; }, s) === 0 && posted.length === 0 && app.readQueue(s).length === 0, "another learner signing in drops the queue: it is never sent to their account");
  app.bindOwner(s, 'user-a');
  O.pushQueue(s, O.queueEntry({ref: 'reader', title: 'Reader: one'}));
  O.pushQueue(s, O.queueEntry({ref: 'reader', title: 'Reader: two'}));
  O.pushQueue(s, O.queueEntry({ref: 'reader', title: 'Reader: bad'}));
  let n = 0;
  const sent = await app.flushQueue('user-a', b => { posted.push(b); n++; return n === 1 ? true : n === 2 ? false : 'drop'; }, s);
  ok(sent === 1 && app.readQueue(s).length === 1 && app.readQueue(s)[0].title === 'Reader: two', 'sent and rejected entries leave the queue; a failed one stays for the next try');
  ok(posted.every(b => /^off-/.test(b.clientId) && b.metrics.offline === true), 'each send carries its own client id, so a retry never counts twice');
  app.clearOffline(s);
  ok(s.getItem(app.QUEUE_KEY) === null && s.getItem(app.OWNER_KEY) === null, 'sign-out clears the queue and the owner marker');
  const pack = {situations: [{id: 'a'}, {id: 'b'}], texts: [1]};
  ok(app.filterPack(pack, ['b']).situations.map(x => x.id).join() === 'b' && app.filterPack(pack, undefined) === pack && app.filterPack(pack, []).situations.length === 0, 'scenes an admin hid are not saved offline');
}
{
  const cache = new Map(), cs = {open: async () => ({put: async (k, v) => cache.set(k, await v.text()), delete: async k => cache.delete(k),
    keys: async () => [...cache.keys()].map(k => ({url: 'https://x.test' + k})), match: async req => ({json: async () => JSON.parse(cache.get(new URL(req.url).pathname))})})};
  const entry = index.packs[0], s = mem();
  const fetchImpl = async url => ({ok: true, json: async () => url === '/packs/index.json' ? index : files[url.slice(7)]});
  ok((await app.fetchIndex(fetchImpl)).length === index.packs.length, 'the index is read');
  await app.savePack(entry, {allowedIds: BUILTIN_SITUATIONS.map(x => x.id), ownerId: 'user-a', cacheStorage: cs, fetchImpl, store: s});
  ok((await app.savedPacks(cs))[entry.id] === entry.version && s.getItem(app.OWNER_KEY), 'saving a pack stores it with its version and marks the owner');
  await app.removePack(entry, cs);
  ok(Object.keys(await app.savedPacks(cs)).length === 0, 'remove deletes it');
}

console.log('-- service worker and pages');
await import('../client/public/sw-policy.js');
const P = globalThis.SWPolicy;
ok(P.PRECACHE.includes('/offline-practice.js') && P.isCacheableRequest({method: 'GET', mode: 'no-cors', destination: 'script', url: 'https://x.test/offline-practice.js'}, 'https://x.test'), 'the offline player is precached with the offline page');
ok(P.keepsCache(PACKS_CACHE) && !P.keepsCache('usam-language-old') && P.PACKS_CACHE === PACKS_CACHE && P.isPackPath('/packs/a1.json') && !P.isPackPath('/packs/../api/x.json'), 'the packs bucket survives releases and sign-out; only /packs/<id>.json names');
ok(!P.isCacheableRequest({method: 'GET', mode: 'cors', destination: '', url: 'https://x.test/packs/a1.json'}, 'https://x.test'), 'packs never go into the release cache (only the learner saves them)');
const sw = await read('client/public/sw.js'), html = await read('client/public/offline.html'), player = await read('client/public/offline-practice.js');
ok(/!keepsCache\(k\)/.test(sw) && /if \(keepsCache\(k\)\) continue;/.test(sw), 'activate and sign-out both keep the packs bucket');
ok(/<section id="practice" lang="en" dir="ltr"/.test(html) && /<script src="\/offline-practice\.js"><\/script>/.test(html) && !/<script>[^<]/.test(html), 'the offline page has the practice area and no inline script');
ok(!/fetch\(/.test(player) && !/\/api\//.test(player), 'the offline player makes no network request');
const main = await read('client/src/main.jsx'), swc = await read('client/src/swCache.js'), vite = await read('vite.config.js');
const idx = await read('server/index.js');
ok(/offlinePacks:process\.env\.OFFLINE_PACKS==='on'/.test(idx) && /offline=\{offlineOn&&/.test(main) && /setOfflineOn\(d\.offlinePacks===true\)/.test(main) && /OFFLINE_PACKS=on/.test(await read('.env.example')), 'the panel is off unless OFFLINE_PACKS=on (health flag, documented in .env.example)');
ok(/root\.hidden = true/.test(player), 'with nothing saved the offline page looks exactly as before');
ok(/flushQueue\(account\.id/.test(main) && /addEventListener\('online',send\)/.test(main) && /<OfflinePacks ownerId=\{account\?\.id\}/.test(main), 'the app sends offline lessons when online and shows the panel on Practice');
ok(/clearOffline\(\)/.test(swc), 'sign-out clears the offline queue');
ok(/offlinePacks\(\)\]/.test(vite) && /buildPacks\(\)/.test(vite), 'the build writes the packs');

if (failures) { console.error(`\nOffline pack tests FAILED (${failures}).`); process.exit(1); }
console.log('\nOffline pack tests passed.');
