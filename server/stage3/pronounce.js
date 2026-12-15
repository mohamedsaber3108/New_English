// Stage 3 pronunciation engine. Pure (no Node or browser APIs), so the server route and the static preview share it.
//
//   scorePronunciation({target, transcript, durationMs, confidence, config}) -> {
//     score 0..100, accuracy, completeness, fluency, words: [{word, heard, status: 'ok'|'close'|'missed'|'extra', similarity}],
//     verdict: 'excellent'|'good'|'keep-going'|'try-again', tips: [string], passed: boolean }
//
// How it works
//  1. Both texts are normalised (lower case, contractions expanded, numbers kept, punctuation dropped).
//  2. Words are aligned with a weighted edit distance (Needleman-Wunsch), where substituting two words costs
//     1 - similarity. Similarity mixes spelling distance and a sound key (a compact Metaphone-like code), so
//     "though"/"tho" or "write"/"right" count as close instead of wrong (speech recognisers mishear homophones).
//  3. accuracy = mean similarity over target words; completeness = share of target words heard at all;
//     fluency = speaking rate against a natural band (110-170 words per minute) when a duration is known.
//  4. score = weighted mix (weights from the engine config), rounded.

export const DEFAULT_PRONUNCIATION_CONFIG = {l1Tips: true, passScore: 70, weights: {accuracy: 0.6, completeness: 0.25, fluency: 0.15}, closeAt: 0.72, okAt: 0.9, wpm: [110, 170]};

const CONTRACTIONS = {"i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are', "it's": 'it is', "that's": 'that is', "what's": 'what is', "there's": 'there is', "can't": 'can not', "cannot": 'can not', "won't": 'will not', "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not', "i'll": 'i will', "you'll": 'you will', "we'll": 'we will', "i've": 'i have', "you've": 'you have', "we've": 'we have', "i'd": 'i would', "you'd": 'you would', "let's": 'let us', "couldn't": 'could not', "wouldn't": 'would not', "shouldn't": 'should not', "haven't": 'have not', "hasn't": 'has not'};

export function normalise(text) {
  return String(text || '').toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean)
    .flatMap(w => ((Object.hasOwn(CONTRACTIONS, w) && CONTRACTIONS[w]) || w.replace(/^'+|'+$/g, '')).split(' ')).filter(Boolean);
}

// A small phonetic key: enough to treat common mishearings as close. Not a full Metaphone.
export function soundKey(word) {
  let w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';
  const rules = [[/^kn|^gn|^pn|^wr/, m => m[1]], [/^x/, 's'], [/^wh/, 'w'], [/ph/g, 'f'], [/gh(?=[^aeiou]|$)/g, ''], [/ght/g, 't'], [/ck/g, 'k'], [/q/g, 'k'], [/x/g, 'ks'],
    [/c(?=[iey])/g, 's'], [/c/g, 'k'], [/dg(?=[eiy])/g, 'j'], [/g(?=[iey])/g, 'j'], [/sch/g, 'sk'], [/sh|ti(?=[ao])|ci(?=[ao])/g, 'x'], [/th/g, '0'], [/tch/g, 'x'], [/ch/g, 'x'],
    [/z/g, 's'], [/v/g, 'f'], [/mb$/, 'm'], [/(.)\1+/g, '$1']];
  for (const [re, to] of rules) w = w.replace(re, to);
  const first = w[0];
  return (first + w.slice(1).replace(/[aeiouyhw]/g, '')).toUpperCase();
}

export function editDistance(a, b) {
  a = String(a); b = String(b);
  if (a === b) return 0;
  const prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]; prev[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = prev[j]; prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1)); diag = t; }
  }
  return prev[b.length];
}

export function wordSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const spell = 1 - editDistance(a, b) / Math.max(a.length, b.length);
  const ka = soundKey(a), kb = soundKey(b);
  const sound = ka && kb ? 1 - editDistance(ka, kb) / Math.max(ka.length, kb.length) : 0;
  return Math.max(0, Math.min(1, Math.max(spell, sound * 0.95)));
}

// Global alignment of target words to heard words. Returns pairs [targetIndex|null, heardIndex|null].
export function alignWords(target, heard) {
  const n = target.length, m = heard.length, GAP = 0.85;
  const cost = Array.from({length: n + 1}, () => new Float64Array(m + 1)), back = Array.from({length: n + 1}, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i++) { cost[i][0] = i * GAP; back[i][0] = 1; }
  for (let j = 1; j <= m; j++) { cost[0][j] = j * GAP; back[0][j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const sub = cost[i - 1][j - 1] + (1 - wordSimilarity(target[i - 1], heard[j - 1])) * 1.4, del = cost[i - 1][j] + GAP, ins = cost[i][j - 1] + GAP;
    if (sub <= del && sub <= ins) { cost[i][j] = sub; back[i][j] = 0; } else if (del <= ins) { cost[i][j] = del; back[i][j] = 1; } else { cost[i][j] = ins; back[i][j] = 2; }
  }
  const out = [];
  for (let i = n, j = m; i > 0 || j > 0;) {
    const b = back[i][j];
    if (i > 0 && j > 0 && b === 0) { out.push([i - 1, j - 1]); i--; j--; } else if (i > 0 && (j === 0 || b === 1)) { out.push([i - 1, null]); i--; } else { out.push([null, j - 1]); j--; }
  }
  return out.reverse();
}

const clamp01 = x => Math.max(0, Math.min(1, x));

// Sounds Arabic speakers often swap (L1 interference). Each rule rewrites the target spelling the way the learner
// is likely to say it; when a rewrite of the target matches what was heard, we name the sound, not just the word.
export const ARABIC_SPEAKER_SOUNDS = [
  {id: 'p-b', sound: '/p/ vs /b/', from: /p/g, to: 'b', tip: 'Hold your lips shut, then release a small puff of air with no voice: /p/ as in "park", not "bark".'},
  {id: 'v-f', sound: '/v/ vs /f/', from: /v/g, to: 'f', tip: 'Touch your top teeth to your lower lip and add voice (feel the buzz): /v/ as in "very", not "fery".'},
  {id: 'th-s', sound: '/θ/ (th)', from: /th/g, to: 's', tip: 'Put your tongue between your teeth and blow gently: "think", not "sink".'},
  {id: 'th-t', sound: '/θ/ (th)', from: /th/g, to: 't', tip: 'Tongue between the teeth, then blow: "three", not "tree".'},
  {id: 'th-z', sound: '/ð/ (th)', from: /th/g, to: 'z', tip: 'Tongue between the teeth with voice: "this", not "zis".'},
  {id: 'th-d', sound: '/ð/ (th)', from: /th/g, to: 'd', tip: 'Tongue between the teeth with voice: "they", not "day".'},
  {id: 'ch-sh', sound: '/tʃ/ vs /ʃ/', from: /ch/g, to: 'sh', tip: 'Start /tʃ/ with the tongue touching the roof of the mouth, like t + sh: "chair", not "share".'},
  {id: 'i-ee', sound: '/ɪ/ vs /iː/', from: /i(?=[^aeiou])/g, to: 'ee', tip: 'Keep /ɪ/ short and relaxed: "ship", not "sheep".'},
  {id: 'e-i', sound: '/e/ vs /ɪ/', from: /e(?=[^aeiou]|$)/g, to: 'i', tip: 'Open the mouth a little more for /e/: "pen", not "pin".'},
  {id: 'o-u', sound: '/ɒ/ vs /ʌ/', from: /o(?=[^aeiou])/g, to: 'u', tip: 'Round your lips for /ɒ/: "not", not "nut".'},
];
const EPENTHESIS = {id: 'cluster', sound: 'consonant clusters', tip: 'Start straight on the consonants with no vowel before or between them: "street", not "estreet" or "sitreet".'};
export function arabicSpeakerHints(words) {
  const found = [];
  for (const w of words) {
    if (!w.word || !w.heard || w.word === w.heard) continue;
    const variants = ARABIC_SPEAKER_SOUNDS.filter(r => w.word.search(r.from) >= 0).map(r => ({r, v: w.word.replace(r.from, r.to)}));
    // An exact rewrite wins; otherwise the closest rewrite that is one letter off what was heard.
    let hit = variants.find(x => x.v === w.heard)?.r || null;
    if (!hit) {
      const base = editDistance(w.word, w.heard);
      const near = variants.map(x => ({...x, d: editDistance(x.v, w.heard)})).filter(x => x.v.length > 2 && x.d <= 1 && x.d < base).sort((a, b) => a.d - b.d)[0];
      hit = near?.r || null;
    }
    if (!hit && /^s[ptkcl]|^[bdfgkpt][lr]/.test(w.word) && (w.heard === 'e' + w.word || w.heard === 'i' + w.word || w.heard.replace(/^(.)[ie]/, '$1') === w.word)) hit = EPENTHESIS;
    if (hit && !found.some(f => f.id === hit.id)) found.push({id: hit.id, sound: hit.sound, word: w.word, heard: w.heard, tip: hit.tip});
  }
  return found;
}

export function scorePronunciation({target, transcript, durationMs = 0, confidence = null, config = {}} = {}) {
  const c = {...DEFAULT_PRONUNCIATION_CONFIG, ...config, weights: {...DEFAULT_PRONUNCIATION_CONFIG.weights, ...(config.weights || {})}};
  const t = normalise(target).slice(0, 80), h = normalise(transcript).slice(0, 120);
  if (!t.length) throw Object.assign(Error('A target sentence is required.'), {status: 400});
  const words = [];
  let simSum = 0, heardCount = 0;
  for (const [ti, hi] of alignWords(t, h)) {
    if (ti === null) { words.push({word: null, heard: h[hi], status: 'extra', similarity: 0}); continue; }
    const s = hi === null ? 0 : wordSimilarity(t[ti], h[hi]);
    const status = s >= c.okAt ? 'ok' : s >= c.closeAt ? 'close' : 'missed';
    if (hi !== null && s >= c.closeAt) heardCount++;
    simSum += s;
    words.push({word: t[ti], heard: hi === null ? null : h[hi], status, similarity: Math.round(s * 100) / 100});
  }
  const accuracy = clamp01(simSum / t.length), completeness = clamp01(heardCount / t.length);
  let fluency = null;
  if (durationMs > 400 && h.length) {
    const wpm = h.length / (durationMs / 60000), [lo, hi] = c.wpm;
    fluency = wpm >= lo && wpm <= hi ? 1 : wpm < lo ? clamp01(wpm / lo) : clamp01(hi / wpm + 0.15);
  }
  if (typeof confidence === 'number' && confidence > 0 && confidence <= 1) fluency = fluency == null ? confidence : (fluency * 0.7 + confidence * 0.3);
  const w = c.weights, parts = [[accuracy, w.accuracy], [completeness, w.completeness]];
  if (fluency != null) parts.push([fluency, w.fluency]);
  const totalW = parts.reduce((a, [, x]) => a + x, 0) || 1;
  const score = Math.round(100 * parts.reduce((a, [v, x]) => a + v * x, 0) / totalW);
  const extra = words.filter(x => x.status === 'extra').length, missed = words.filter(x => x.status === 'missed'), close = words.filter(x => x.status === 'close');
  const tips = [];
  if (!h.length) tips.push('We did not hear anything. Check the microphone and speak a little closer.');
  if (missed.length) tips.push(`Say these words clearly: ${missed.slice(0, 4).map(x => `"${x.word}"`).join(', ')}.`);
  if (close.length) tips.push(`Almost there with ${close.slice(0, 3).map(x => `"${x.word}"`).join(', ')}. Listen once more and copy the stress.`);
  if (extra > 2) tips.push('Some extra words were heard. Read only the sentence shown.');
  if (fluency != null && fluency < 0.6) tips.push(durationMs && h.length / (durationMs / 60000) < c.wpm[0] ? 'Try a steadier, slightly faster pace. Link the words together.' : 'Slow down a little so every word is clear.');
  const sounds = c.l1Tips ? arabicSpeakerHints(words) : [];
  for (const x of sounds.slice(0, 2)) tips.unshift(`${x.sound} in "${x.word}" (we heard "${x.heard}"). ${x.tip}`);
  if (!tips.length) tips.push('Clear and natural. Try the slower voice off and match the native speed.');
  const verdict = score >= 90 ? 'excellent' : score >= c.passScore ? 'good' : score >= 45 ? 'keep-going' : 'try-again';
  return {score, accuracy: Math.round(accuracy * 100), completeness: Math.round(completeness * 100), fluency: fluency == null ? null : Math.round(fluency * 100), words, verdict, tips, sounds, passed: score >= c.passScore};
}
