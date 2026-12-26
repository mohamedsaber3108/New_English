// Stage 3 platform client: calls /api/platform/* on the real server. In the static preview build (no server) the same
// pure engines run in the browser, so every engine still works for a demo.
import {hasConsent, askConsent} from '../voice/consentGate.jsx';
import {bestVoice} from '../voice/naturalVoice.js';
import {publicControl} from '../../../server/stage3/control.js';
import {scorePronunciation} from '../../../server/stage3/pronounce.js';
import {startSituation, roleplayTurn, summarise, situationCard} from '../../../server/stage3/roleplay.js';
import {challengeFor} from '../../../server/stage3/challenges.js';
import {achievements, levelFromXp, dailyRing, leagueTable} from '../../../server/stage3/gamify.js';

// The scene library is only needed by the static preview (the live site asks the server), so it is its own file.
const scenes = () => import('../../../server/stage3/situations.js').then(m => m.BUILTIN_SITUATIONS);
export const STATIC = import.meta.env.VITE_STATIC_PREVIEW === 'true';

async function call(path, body, method) {
  const r = await fetch('/api/platform/' + path, {method: method || (body ? 'POST' : 'GET'), headers: body ? {'Content-Type': 'application/json'} : {}, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined});
  let d = {}; try { d = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(Error(d.error || 'Something went wrong. Please try again.'), {status: r.status, paused: !!d.paused});
  return d;
}

const today = () => new Date().toISOString().slice(0, 10);
const localStats = profile => ({xp: profile?.xp || 0, streak: profile?.streak || 0, sessions: profile?.sessions?.length || 0,
  situationsDone: (profile?.sessions || []).filter(s => String(s.id || '').startsWith('situation-')).length,
  situationStars3: (profile?.sessions || []).filter(s => String(s.id || '').startsWith('situation-') && s.metrics?.stars === 3).length,
  pronunciationBest: Math.max(0, ...(profile?.sessions || []).filter(s => s.id === 'pronunciation').map(s => s.metrics?.score || 0)),
  pronunciationAttempts: (profile?.sessions || []).filter(s => s.id === 'pronunciation').length, reviewsDone: 0,
  challengesDone: (profile?.sessions || []).filter(s => String(s.id || '').startsWith('challenge-')).length,
  todayXp: (profile?.sessions || []).filter(s => String(s.date || '').slice(0, 10) === today()).length * 25, weekXp: profile?.xp || 0});

export const platform = {
  async config() {
    if (STATIC) return {...publicControl(null), situations: (await scenes()).map(situationCard)};
    return call('config');
  },
  async challenge() {
    if (STATIC) return {challenge: challengeFor(today(), undefined, await scenes()), done: false};
    return call('challenge');
  },
  async score(body) {
    if (STATIC) return scorePronunciation(body);
    return call('pronunciation/score', body);
  },
  async start(id) {
    if (STATIC) { const s = (await scenes()).find(x => x.id === id); const state = startSituation(s); return {state, reply: state.transcript[0].text, suggestions: (s.nodes[s.start].intents || []).slice(0, 3).map(i => i.label)}; }
    return call(`situations/${encodeURIComponent(id)}/start`, {});
  },
  async turn(id, state, reply, extra) {
    if (STATIC) { const s = (await scenes()).find(x => x.id === id); const out = roleplayTurn(s, state, reply); return {...out, summary: out.status !== 'ongoing' ? summarise(s, out) : null}; }
    return call(`situations/${encodeURIComponent(id)}/turn`, {state, reply, ...extra});
  },
  // Step 2.1 (SCENE_PLUS): null for a visitor, or when the switch is off.
  async sceneMap() { if (STATIC) return null; try { return await call('situations/map'); } catch { return null; } },
  async feeling(play, feeling) { return call('situations/feeling', {play, feeling}); },
  async sceneMemory() { if (STATIC) return null; try { return await call('me/scene-memory'); } catch { return null; } },
  async forgetScene(what) { return call('me/scene-memory/forget', what); },
  async me(profile, gamification) {
    if (STATIC) { const stats = localStats(profile); return {stats, level: levelFromXp(stats.xp, gamification), ring: dailyRing(stats.todayXp, gamification), achievements: achievements(stats, gamification)}; }
    try { return await call('me'); } catch (e) { if (e.status !== 401) throw e; const stats = localStats(profile); return {stats, level: levelFromXp(stats.xp, gamification), ring: dailyRing(stats.todayXp, gamification), achievements: achievements(stats, gamification), local: true}; }
  },
  async recordSounds(sounds) { if (STATIC || !sounds?.length) return null; try { return await call('me/sounds', {sounds}); } catch { return null; } },
  async mySounds() { if (STATIC) return null; try { return await call('me/sounds'); } catch (e) { if (e.status === 401) return null; throw e; } },
  async leaderboard(profile) {
    if (STATIC) { const me = {id: 'me', name: (profile?.name || 'You').split(' ')[0], weekXp: profile?.xp || 0, me: true}; const demo = ['Nour', 'Karim', 'Salma', 'Youssef', 'Hana', 'Omar', 'Laila', 'Ziad', 'Farah', 'Adam'].map((n, i) => ({id: 'd' + i, name: n + ' ' + 'ABCDEFGHIJ'[i] + '.', weekXp: 40 + ((i * 37) % 260)})); return {enabled: true, demo: true, tier: 0, tierName: 'Bronze', rows: leagueTable([...demo, me], {}, 0)}; }
    return call('leaderboard');
  },
  // The server checks today's recorded activity first; that record is sent at the same moment, so a 409 is retried once.
  async completeChallenge(score) { if (STATIC) return {ok: true, local: true}; for (let i = 0; ; i++) { try { return await call('challenge/complete', {score}); } catch (e) { if (e.status === 401) return {ok: true, local: true}; if (e.status === 409 && i === 0) { await new Promise(r => setTimeout(r, 2000)); continue; } throw e; } } },
  // Feature 7: grammar checks for signed-in learners (the server sends the text to its own LanguageTool).
  async grammar(text) { return call('grammar', {text}); },
  async messages() { if (STATIC) return {messages: []}; try { return await call('messages'); } catch { return {messages: []}; } },
  async read(id) { if (!STATIC) return call(`messages/${encodeURIComponent(id)}/read`, {}); },
};

// ---------------- browser speech helpers (voice engine)
export const speechSupport = () => ({tts: 'speechSynthesis' in globalThis, stt: !!(globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition), mic: !!navigator.mediaDevices?.getUserMedia});

export function pickVoice(accent = 'en-US') {
  return bestVoice(accent);
}
export function speak(text, {rate = 1, accent = 'en-US', volume = 1, onBoundary, onEnd} = {}) {
  if (!('speechSynthesis' in globalThis)) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = accent; u.rate = rate; u.volume = volume; const v = pickVoice(accent); if (v) u.voice = v;
  if (onBoundary) u.onboundary = e => onBoundary(e.charIndex);
  u.onend = () => onEnd?.(); u.onerror = () => onEnd?.();
  speechSynthesis.speak(u);
  return true;
}

// Speech recognition with live interim text. Returns a stop() function, or null when unsupported.
export function recognise({accent = 'en-US', onInterim, onFinal, onEnd, continuous = false}) {
  const R = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!R) return null;
  if (!hasConsent('speech')) { askConsent('speech').then(() => onEnd?.()); return () => {}; } // the learner taps the microphone again after agreeing
  const r = new R(); r.lang = accent; r.interimResults = true; r.continuous = continuous; r.maxAlternatives = 1;
  let finalText = '', conf = null;
  r.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) { const res = e.results[i]; if (res.isFinal) { finalText += res[0].transcript + ' '; conf = res[0].confidence; } else interim += res[0].transcript; }
    onInterim?.((finalText + interim).trim());
  };
  r.onerror = () => {};
  r.onend = () => { onFinal?.(finalText.trim(), conf); onEnd?.(); };
  try { r.start(); } catch { return null; }
  return () => { try { r.stop(); } catch {} };
}

// Microphone level meter for the live waveform. Returns stop(); calls onLevels(array of 0..1) every frame.
export async function micMeter(onLevels, bars = 24) {
  if (!navigator.mediaDevices?.getUserMedia) return () => {};
  let stream, ctx, raf;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true}});
    ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser(); an.fftSize = 256; src.connect(an);
    const data = new Uint8Array(an.frequencyBinCount);
    const loop = () => { an.getByteFrequencyData(data); const step = Math.floor(data.length / bars); onLevels(Array.from({length: bars}, (_, i) => Math.min(1, (data[i * step + 2] || 0) / 200))); raf = requestAnimationFrame(loop); };
    loop();
  } catch { return () => {}; }
  return () => { cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); ctx?.close?.(); };
}
