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
ok(db.applied.includes('021_voice_sounds.sql'), 'migration 021 is applied');
const DAY = 86400000, now = Date.now();
ok(await s3.recordSounds(db, 'w1', ['v-f', 'p-b', 'v-f'], {now: now - 1 * DAY}) === 2, 'an attempt records each named sound once');
await s3.recordSounds(db, 'w1', ['v-f'], {now: now - 2 * DAY});
await s3.recordSounds(db, 'w1', ['v-f', 'made-up', 'constructor', 7, null], {now: now - 20 * DAY});
await s3.recordSounds(db, 'w1', ['p-b'], {now: now - 90 * DAY});
await s3.recordSounds(db, 'w1', ['th-z'], {now: now + 60000}); // a clock a minute ahead of the database
ok(await s3.recordSounds(db, 'w1', 'not-a-list') === 0 && await s3.recordSounds(db, 'w1', Array(20).fill('cluster').map((x, i) => i % 2 ? 'cluster' : 'o-u')) === 2, 'non-lists record nothing; repeats are removed and at most 6 are kept');
await s3.recordSounds(db, 'w2', ['th-s'], {now: now - DAY});
const w = await s3.weakSounds(db, 'w1');
ok(w.sounds[0].id === 'v-f' && w.sounds[0].total === 3 && w.sounds[0].label === '/v/ vs /f/' && w.sounds.find(x => x.id === 'p-b').total === 1, 'counts per sound over the last 8 weeks, most frequent first, with the label learners see');
ok(!w.sounds.some(x => ['made-up', 'constructor', 'th-s'].includes(x.id)), 'unknown ids and other learners are never counted');
const tz = w.sounds.find(x => x.id === 'th-z');
ok(w.sounds.every(x => x.weeks.length === 8 && x.weeks.every(Number.isFinite)) && tz?.weeks[7] === 1 && w.sounds[0].weeks[7] === 2, 'eight weekly buckets, this week last; a timestamp slightly in the future lands in this week');
ok((await s3.weakSounds(db, 'nobody')).sounds.length === 0, 'no attempts: an empty history');

console.log('-- wiring');
const vs = await src('client/src/stage3/VoiceStudio.jsx'), router = await src('server/stage3/router.js');
ok(/const named = cleanSounds\(\(r\.sounds \|\| \[\]\)\.map\(x => x\.id\)\);/.test(vs) && vs.indexOf('const named = cleanSounds') < vs.indexOf('if (r.passed)'), 'every scored attempt (passed or not) records the sounds it named');
const lib = await src('server/stage3/soundlib.js');
ok(!/^\s*import\s/m.test(lib), 'soundlib.js stays pure data (no imports), so the browser can share it');
ok(/router\.get\('\/platform\/me\/sounds', customer\.requireUser/.test(router) && /router\.post\('\/platform\/me\/sounds', customer\.requireUser/.test(router), 'reading and recording the history need sign-in and touch only the learner\'s own rows');
ok(/\(SENTENCE_LIBRARY\[cat\] \|\| \[\]\)/.test(vs) && /cat === 'For you'/.test(vs) && /ipaFor\(target\)/.test(vs), 'a "For you" tab with sentences for weak sounds, and IPA under library sentences');

await db.close?.();
if (failures) { console.error(`\nPack 5 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 5 tests passed.');
process.exit(0);
