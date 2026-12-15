// Pack 5 (voice): sound-focused sentences with IPA (upgrade 13, feature 1 for built-in sentences) and the learner's
// weak-sounds history (upgrade 12).
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';
import {SOUND_SENTENCES, SOUND_IDS, focusSentences, ipaFor} from '../server/stage3/soundlib.js';
import {ARABIC_SPEAKER_SOUNDS, scorePronunciation} from '../server/stage3/pronounce.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = p => readFile(new URL('../' + p, import.meta.url), 'utf8');

console.log('-- sentence library');
const tipIds = ARABIC_SPEAKER_SOUNDS.map(x => x.id);
ok(tipIds.every(id => SOUND_IDS.includes(id)) && SOUND_IDS.includes('cluster'), 'every sound the tips name has practice sentences (and consonant clusters)');
ok(Object.values(SOUND_SENTENCES).flat().every(s => /^\/[^/]+\/$/.test(s.ipa) && ['A1', 'A2', 'B1'].includes(s.level) && /[.?!]$/.test(s.text)), 'each sentence has a level and an IPA line in slashes');
for (const rule of ARABIC_SPEAKER_SOUNDS) {
  const hits = SOUND_SENTENCES[rule.id].filter(s => {
    const swapped = s.text.toLowerCase().replace(/[.,?!]/g, '').split(/\s+/).map(w => { const re = new RegExp(rule.from.source, 'g'); return re.test(w) ? w.replace(new RegExp(rule.from.source, 'g'), rule.to) : w; }).join(' ');
    return swapped !== s.text.toLowerCase().replace(/[.,?!]/g, '') && (scorePronunciation({target: s.text, transcript: swapped}).sounds || []).some(x => x.sound === rule.sound);
  });
  ok(hits.length >= 1, `${rule.id}: saying it with the typical swap is caught as ${rule.sound} (${hits.length} of ${SOUND_SENTENCES[rule.id].length})`);
}
ok(ipaFor('Choose a chair.') === '/tʃuːz ə tʃɛr/' && ipaFor('No such sentence.') === null, 'IPA is found by the sentence text');
const fs = focusSentences(['v-f', 'constructor', 'p-b'], 3);
ok(fs.length === 3 && fs[0].sound === 'v-f' && fs.every(s => s.sound !== 'constructor'), 'weakest sound first; unknown or inherited ids are ignored');
ok(new Set(focusSentences([], 50).map(s => s.text)).size === focusSentences([], 50).length && focusSentences([], 50).length >= 16, 'with no history, every sound is offered once (no repeats)');

console.log('-- weak sounds');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
const s3 = createStage3(repo);
await db.query("INSERT INTO users (id, email, name, password) VALUES ('w1', 'w1@example.test', 'Weak One', 'x'), ('w2', 'w2@example.test', 'Other', 'x')");
const act = (id, user, daysAgo, metrics) => db.query("INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at) VALUES ($1,$2,null,'pronunciation','pronunciation','Voice','Pronunciation','[]'::jsonb,'',$3::jsonb,5,'2026-12-01', now() - ($4 || ' days')::interval)", [id, user, JSON.stringify(metrics), String(daysAgo)]);
await act('a1', 'w1', 1, {score: 70, sounds: ['v-f', 'p-b']});
await act('a2', 'w1', 2, {score: 60, sounds: ['v-f']});
await act('a3', 'w1', 20, {score: 80, sounds: ['v-f', 'made-up', 'constructor']});
await act('a4', 'w1', 90, {score: 50, sounds: ['p-b']});
await act('a5', 'w1', 3, {score: 90});
await act('a6', 'w1', 4, {score: 90, sounds: 'not-a-list'});
await act('a7', 'w2', 1, {score: 50, sounds: ['th-s']});
const w = await s3.weakSounds(db, 'w1');
ok(w.sounds[0].id === 'v-f' && w.sounds[0].total === 3 && w.sounds.find(x => x.id === 'p-b').total === 1, 'counts per sound over the last 8 weeks, most frequent first');
ok(!w.sounds.some(x => x.id === 'made-up' || x.id === 'constructor' || x.id === 'th-s'), 'unknown ids and other learners are never counted');
ok(w.attempts === 5 && w.sounds[0].weeks.length === 8 && w.sounds[0].weeks[7] === 2 && w.sounds[0].weeks.reduce((a, b) => a + b, 0) === 3, 'eight weekly buckets, this week last; attempts without sounds still count as attempts');
ok((await s3.weakSounds(db, 'nobody')).sounds.length === 0, 'no attempts: an empty history');

console.log('-- wiring');
const vs = await src('client/src/stage3/VoiceStudio.jsx'), router = await src('server/stage3/router.js');
ok(/sounds: r\.sounds\.map\(x => x\.id\)\.filter\(id => Object\.hasOwn\(SOUND_SENTENCES, id\)\)\.slice\(0, 6\)/.test(vs), 'a scored attempt records the sounds it named (known ids only, at most 6)');
ok(/router\.get\('\/platform\/me\/sounds', customer\.requireUser/.test(router), 'the history needs sign-in and is the learner\'s own');
ok(/\(SENTENCE_LIBRARY\[cat\] \|\| \[\]\)/.test(vs) && /cat === 'For you'/.test(vs) && /ipaFor\(target\)/.test(vs), 'a "For you" tab with sentences for weak sounds, and IPA under library sentences');

await db.close?.();
if (failures) { console.error(`\nPack 5 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 5 tests passed.');
process.exit(0);
