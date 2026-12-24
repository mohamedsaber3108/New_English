// Picks the most natural English voice the device has, for every place the app reads English aloud.
// Browsers list voices late (the "voiceschanged" event), so the choice is made again when the list changes.
// Order: neural/natural online voices first (Edge "Online (Natural)", Chrome "Google", Apple "Premium"/"Enhanced"
// and Siri voices), then any voice for the accent, then any English voice. Without speech synthesis it returns null.
const RANK = [
  /\b(natural|neural)\b/i,
  /online/i,
  /^google (us|uk) english/i,
  /premium|enhanced|siri/i,
  /\b(samantha|ava|allison|aria|jenny|guy|zira|daniel|serena|karen|moira)\b/i,
];
let cache = null;

export function rankVoice(v, accent = 'en-US') {
  if (!v || !String(v.lang || '').toLowerCase().startsWith('en')) return -1;
  let score = 0;
  RANK.forEach((re, i) => { if (re.test(v.name || '')) score += (RANK.length - i) * 10; });
  if (String(v.lang).replace('_', '-').toLowerCase() === accent.toLowerCase()) score += 5;
  if (v.localService === false) score += 2; // network voices are usually the neural ones
  return score;
}

// The voice list is read in the body, not in a default parameter: the bundler mis-compiles an optional call there.
const deviceVoices = () => { const s = globalThis.speechSynthesis; return s && typeof s.getVoices === 'function' ? s.getVoices() || [] : []; };
export function bestVoice(accent = 'en-US', list) {
  const voices = list || deviceVoices();
  if (!voices.length) return null;
  if (cache && cache.accent === accent && cache.count === voices.length) return cache.voice;
  let best = null, top = -1;
  for (const v of voices) { const r = rankVoice(v, accent); if (r > top) { top = r; best = v; } }
  cache = {accent, count: voices.length, voice: top >= 0 ? best : null};
  return cache.voice;
}

// Builds an utterance with the best voice and a slightly slower default pace for learners.
export function englishUtterance(text, {rate = 1, accent = 'en-US'} = {}) {
  const u = new globalThis.SpeechSynthesisUtterance(text);
  u.lang = accent; u.rate = rate;
  const v = bestVoice(accent); if (v) { u.voice = v; u.lang = v.lang || accent; }
  return u;
}

if (typeof globalThis.speechSynthesis?.addEventListener === 'function') {
  globalThis.speechSynthesis.addEventListener('voiceschanged', () => { cache = null; });
}
