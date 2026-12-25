// Sound-focused practice (upgrades 12 and 13, feature 1 for the built-in sentences): short sentences of our own writing
// for each sound the Arabic-speaker tips name (ids from ARABIC_SPEAKER_SOUNDS in pronounce.js), each with a broad
// General American IPA transcription written by us. Shared by the server (weak-sounds history) and the Voice Studio.
// Pure data: no model, no service, no cost. A sound-by-sound scoring model is a later step (PROGRESS.md, C1).

const S = (level, text, ipa) => ({level, text, ipa});
export const SOUND_SENTENCES = {
  'p-b': [S('A1', 'Please pass the paper.', '/pliːz pæs ðə ˈpeɪpər/'), S('A2', 'Put the pen in your pocket.', '/pʊt ðə pɛn ɪn jʊr ˈpɑːkɪt/')],
  'v-f': [S('A1', 'Very good, I love it.', '/ˈvɛri ɡʊd aɪ lʌv ɪt/'), S('A2', 'I have five videos.', '/aɪ hæv faɪv ˈvɪdioʊz/')],
  'th-s': [S('A1', 'Thank you, I think so.', '/θæŋk juː aɪ θɪŋk soʊ/'), S('A2', 'Three thousand people.', '/θriː ˈθaʊzənd ˈpiːpəl/')],
  'th-t': [S('A1', 'Thank you, I think so.', '/θæŋk juː aɪ θɪŋk soʊ/'), S('A2', 'Three thousand people.', '/θriː ˈθaʊzənd ˈpiːpəl/')],
  'th-z': [S('A1', 'This is their brother.', '/ðɪs ɪz ðɛr ˈbrʌðər/'), S('A1', 'They live there.', '/ðeɪ lɪv ðɛr/')],
  'th-d': [S('A1', 'This is their brother.', '/ðɪs ɪz ðɛr ˈbrʌðər/'), S('A1', 'They live there.', '/ðeɪ lɪv ðɛr/')],
  'ch-sh': [S('A1', 'Choose a chair.', '/tʃuːz ə tʃɛr/'), S('A2', 'The cheese is cheap.', '/ðə tʃiːz ɪz tʃiːp/')],
  'i-ee': [S('A1', 'Sit on this ship.', '/sɪt ɑːn ðɪs ʃɪp/'), S('A1', 'The sheep is on the ship.', '/ðə ʃiːp ɪz ɑːn ðə ʃɪp/')],
  'e-i': [S('A1', 'Ten red pens.', '/tɛn rɛd pɛnz/'), S('A1', 'Get some rest.', '/ɡɛt sʌm rɛst/')],
  'o-u': [S('A1', 'Not a lot.', '/nɑːt ə lɑːt/'), S('A1', 'Not a nut.', '/nɑːt ə nʌt/')],
  cluster: [S('A2', 'Street sports are strong.', '/striːt spɔːrts ɑːr strɔːŋ/'), S('A2', 'Spring is special.', '/sprɪŋ ɪz ˈspɛʃəl/')],
};
export const SOUND_IDS = Object.keys(SOUND_SENTENCES);
// What the learner sees for each id (the same names as the tips in pronounce.js).
export const SOUND_LABELS = {'p-b': '/p/ vs /b/', 'v-f': '/v/ vs /f/', 'th-s': '/θ/ (th)', 'th-t': '/θ/ (th)', 'th-z': '/ð/ (th)', 'th-d': '/ð/ (th)', 'ch-sh': '/tʃ/ vs /ʃ/', 'i-ee': '/ɪ/ vs /iː/', 'e-i': '/e/ vs /ɪ/', 'o-u': '/ɒ/ vs /ʌ/', cluster: 'consonant clusters'};
// Known ids only, no repeats, at most 6 (what an attempt may record).
export const cleanSounds = list => Array.isArray(list) ? [...new Set(list.filter(id => typeof id === 'string' && Object.hasOwn(SOUND_SENTENCES, id)))].slice(0, 6) : [];
const BY_TEXT = new Map(Object.values(SOUND_SENTENCES).flat().map(s => [s.text, s.ipa]));
export const ipaFor = text => BY_TEXT.get(String(text || '').trim()) || null;
// Sentences for the given sounds (weakest first), no repeats; unknown ids are ignored. Empty list = every sound.
export function focusSentences(ids = [], max = 8) {
  const use = (ids.length ? ids : SOUND_IDS).filter(id => Object.hasOwn(SOUND_SENTENCES, id));
  const out = [], seen = new Set();
  for (const id of use) for (const s of SOUND_SENTENCES[id]) if (!seen.has(s.text) && out.length < max) { seen.add(s.text); out.push({...s, sound: id}); }
  return out;
}

// Step 2.6: pairs of words that differ in one sound Arabic does not separate (or that an Egyptian ear joins).
export const SOUND_PAIRS = {
  'p-b': [['pear', 'bear'], ['pack', 'back'], ['cap', 'cab'], ['pie', 'buy'], ['rope', 'robe'], ['pin', 'bin']],
  'v-f': [['van', 'fan'], ['very', 'ferry'], ['leave', 'leaf'], ['save', 'safe'], ['view', 'few']],
  'i-ee': [['ship', 'sheep'], ['live', 'leave'], ['fill', 'feel'], ['sit', 'seat'], ['chip', 'cheap'], ['hit', 'heat']],
  'th-s': [['think', 'sink'], ['thing', 'sing'], ['mouth', 'mouse'], ['path', 'pass']],
  'th-z': [['breathe', 'breeze'], ['clothe', 'close'], ['bathe', 'bays']],
  'ch-sh': [['chair', 'share'], ['cheap', 'sheep'], ['watch', 'wash'], ['chip', 'ship'], ['catch', 'cash']],
};
// Ten questions: the learner's weakest sounds first, then the others in turn. One word of a pair is the answer.
export function soundRound(weak = [], n = 10, random = Math.random) {
  const alias = {'th-t': 'th-s', 'th-d': 'th-z'}, mine = [...new Set(weak.map(id => alias[id] || id))].filter(id => Object.hasOwn(SOUND_PAIRS, id));
  const order = [...mine, ...mine, ...Object.keys(SOUND_PAIRS)], used = new Set(), out = [];
  for (let i = 0; out.length < n && i < 200; i++) {
    const sound = order[i % order.length], left = SOUND_PAIRS[sound].filter(p => !used.has(sound + p[0]));
    if (!left.length) continue;
    const pair = left[Math.floor(random() * left.length)]; used.add(sound + pair[0]);
    out.push({sound, label: SOUND_LABELS[sound], pair, answer: pair[random() < .5 ? 0 : 1]});
  }
  return out;
}
