// C11: pitch tracking for shadowing. The learner's microphone is analysed in the browser; no audio is uploaded.
// The overlay shows two lines: a model intonation line for the sentence (a teaching model, not a teacher's recording)
// and the learner's own pitch, each in semitones around its own median so different voices can be compared fairly.
// Pure functions are exported for tests; capturePitch touches the microphone only when it is called.

export const PITCH_MIN_HZ = 70, PITCH_MAX_HZ = 500;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

// Average-pool to roughly 11 kHz so pitch detection stays cheap on a phone.
export function downsample(input, factor = 1) {
  const f = Math.max(1, Math.floor(factor));
  if (f === 1) return Float32Array.from(input);
  const out = new Float32Array(Math.floor(input.length / f));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let j = 0; j < f; j++) sum += input[i * f + j];
    out[i] = sum / f;
  }
  return out;
}

// Autocorrelation pitch detector. Returns Hz, or null when the frame is quiet or not clearly voiced.
// It is intentionally simple and deterministic so the same frame always gives the same answer in tests.
export function detectPitch(input, sampleRate, {minHz = PITCH_MIN_HZ, maxHz = PITCH_MAX_HZ, threshold = 0.01} = {}) {
  const buf = input instanceof Float32Array ? input : Float32Array.from(input || []);
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || buf.length < 64) return null;
  // Remove DC first: a constant offset has perfect correlation at every lag and would look like a high pitch.
  let avg = 0;
  for (let i = 0; i < buf.length; i++) avg += buf[i];
  avg /= buf.length;
  let energy = 0;
  for (let i = 0; i < buf.length; i++) { const v = buf[i] - avg; energy += v * v; }
  const rms = Math.sqrt(energy / buf.length);
  if (rms < threshold) return null;
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxLag = Math.min(Math.floor(sampleRate / minHz), Math.floor(buf.length / 2));
  if (maxLag <= minLag) return null;
  const n = buf.length - maxLag;
  const corr = new Float64Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0, a = 0, b = 0;
    for (let i = 0; i < n; i++) { const x = buf[i], y = buf[i + lag]; sum += x * y; a += x * x; b += y * y; }
    corr[lag] = a > 0 && b > 0 ? sum / Math.sqrt(a * b) : 0;
  }
  // First strong peak, not the largest one: a later peak at twice the lag is the octave below.
  let lag = -1, best = 0;
  for (let l = minLag + 1; l < maxLag; l++) {
    if (corr[l] > 0.8 && corr[l] >= corr[l - 1] && corr[l] >= corr[l + 1]) { lag = l; best = corr[l]; break; }
  }
  // Fall back only to a real local peak. A monotonically falling correlation must not pick minLag (~500 Hz).
  if (lag < 0) {
    for (let l = minLag + 1; l < maxLag; l++) if (corr[l] >= corr[l - 1] && corr[l] >= corr[l + 1] && corr[l] > best) { best = corr[l]; lag = l; }
  }
  if (lag < 0 || best < 0.75) return null;
  // Parabolic interpolation between neighbouring lags gives a smoother frequency.
  const y0 = corr[lag - 1] || 0, y1 = corr[lag], y2 = corr[lag + 1] || 0, denom = 2 * (2 * y1 - y0 - y2);
  const shift = denom ? (y2 - y0) / denom : 0;
  const refined = lag + (Number.isFinite(shift) ? clamp(shift, -1, 1) : 0);
  const hz = sampleRate / refined;
  return hz >= minHz * 0.9 && hz <= maxHz * 1.1 ? hz : null;
}

const median = a => {
  const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const smooth = (a, radius = 1) => a.map((_, i) => {
  let sum = 0, n = 0;
  for (let j = Math.max(0, i - radius); j <= Math.min(a.length - 1, i + radius); j++) { sum += a[j]; n++; }
  return sum / n;
});
export function resample(values, points = 64) {
  if (!values.length) return [];
  if (values.length === 1) return Array(points).fill(values[0]);
  return Array.from({length: points}, (_, i) => {
    const at = i / (points - 1) * (values.length - 1), lo = Math.floor(at), hi = Math.min(values.length - 1, lo + 1), t = at - lo;
    return values[lo] * (1 - t) + values[hi] * t;
  });
}

const semitones = (hz, center) => 12 * Math.log2(hz / center);
// Voiced frames -> semitones around the speaker's own median, smoothed and resampled to `points`.
// When frames carry timestamps, time is preserved: a pause keeps its place in the chart instead of being squeezed
// out, and unvoiced gaps sit at the middle line. Without timestamps the contour is evenly sampled.
export function pitchContour(frames, points = 64) {
  const all = (frames || []).filter(f => f && Number.isFinite(Number(f.at)));
  const voiced = (frames || []).map(f => ({at: Number(f?.at), hz: Number(f?.hz)}))
    .filter(v => Number.isFinite(v.hz) && v.hz >= PITCH_MIN_HZ * 0.85 && v.hz <= PITCH_MAX_HZ * 1.15);
  if (voiced.length < 4) return null;
  const center = median(voiced.map(v => v.hz));
  let line;
  // Trim the silence before the learner starts and after they stop, so the line is not padded to the chart edges.
  const timed = all.filter(f => Number.isFinite(Number(f.at)));
  const firstVoiced = timed.findIndex(f => Number.isFinite(Number(f.hz)) && Number(f.hz) >= PITCH_MIN_HZ * 0.85 && Number(f.hz) <= PITCH_MAX_HZ * 1.15);
  let lastVoiced = -1;
  for (let i = timed.length - 1; i >= 0; i--) { const hz = Number(timed[i].hz); if (Number.isFinite(hz) && hz >= PITCH_MIN_HZ * 0.85 && hz <= PITCH_MAX_HZ * 1.15) { lastVoiced = i; break; } }
  const trimmed = firstVoiced >= 0 && lastVoiced >= firstVoiced ? timed.slice(firstVoiced, lastVoiced + 1) : timed;
  if (trimmed.length >= 2 && trimmed.at(-1).at > trimmed[0].at) {
    const start = trimmed[0].at, span = trimmed.at(-1).at - start;
    line = Array.from({length: points}, (_, i) => {
      const t = start + span * i / (points - 1);
      let nearest = voiced[0], gap = Math.abs(voiced[0].at - t);
      for (const v of voiced) { const d = Math.abs(v.at - t); if (d < gap) { gap = d; nearest = v; } }
      return gap <= 200 ? semitones(nearest.hz, center) : 0;
    });
  } else {
    line = resample(voiced.map(v => semitones(v.hz, center)), points);
  }
  return smooth(line, 1).map(v => +v.toFixed(3));
}

// A teaching model for sentence melody, in semitones. It is not a recording: statements and wh-questions fall at
// the end, yes/no questions rise, and a sentence ending in a comma rises slightly. Every sentence has a little
// natural declination.
export function modelContour(text, points = 64) {
  const t = String(text || '').trim();
  const yesNo = /\?\s*$/.test(t) && !/^(who|what|when|where|why|how|which|whose|whom)\b/i.test(t);
  const comma = /,\s*$/.test(t), excited = /!\s*$/.test(t);
  return Array.from({length: points}, (_, i) => {
    const x = i / (points - 1);
    let st = 1.1 - 1.5 * x;                                    // gentle declination
    if (yesNo) st = -0.9 + 4.4 * x * x;                        // final rise
    else if (comma) st = -0.3 + 1.6 * x;
    else st += -1.3 / (1 + Math.exp(-(x - 0.9) * 22));         // final fall
    if (excited) st += 0.6 * (1 - x);
    return +st.toFixed(3);
  });
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
// Shape agreement after each line was normalised to its own median. Direction uses small steps too: the model line
// moves about 0.14 semitones per chart step, so a 0.15 threshold would never count a single move.
export function compareContours(model, learner) {
  if (!Array.isArray(model) || !Array.isArray(learner) || model.length !== learner.length || model.length < 4) return null;
  const a = smooth(model, 1), b = smooth(learner, 1), n = a.length;
  const ma = mean(a), mb = mean(b);
  const spread = arr => {
    const sorted = [...arr].sort((x, y) => x - y);
    return +(percentile(sorted, 0.9) - percentile(sorted, 0.1)).toFixed(1);
  };
  if (a.every((v, i) => Math.abs(v - b[i]) < 1e-9)) return {match: 100, direction: 100, rangeSemitones: spread(b)};
  let cov = 0, va = 0, vb = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; cov += x * y; va += x * x; vb += y * y; }
  const corr = va > 1e-9 && vb > 1e-9 ? cov / Math.sqrt(va * vb) : 0;
  let same = 0, moves = 0;
  for (let i = 1; i < n; i++) {
    const da = a[i] - a[i - 1], db = b[i] - b[i - 1];
    if (Math.abs(da) < 0.04 || Math.abs(db) < 0.04) continue;
    moves++;
    if (Math.sign(da) === Math.sign(db)) same++;
  }
  const direction = moves ? same / moves : 0;
  const match = Math.round(100 * (0.7 * Math.max(0, corr) + 0.3 * direction));
  return {match: clamp(match, 0, 100), direction: Math.round(direction * 100), rangeSemitones: spread(b)};
}

export const pitchFeedback = c => !c ? 'We could not hear a clear pitch. Try a little louder, or move somewhere quieter.'
  : c.match >= 75 ? 'Your voice follows the model melody closely.'
  : c.match >= 50 ? 'Close. Watch where the model line rises and falls.'
  : 'Copy the shape of the model line: fall at the end of a statement or wh-question, and rise at the end of a yes/no question.';

// Starts microphone capture for pitch. Returns null when the browser or permission does not allow it.
// Audio stays in the page; it is not recorded to a file or sent anywhere.
export async function capturePitch({points = 64} = {}) {
  if (!globalThis.navigator?.mediaDevices?.getUserMedia) return null;
  let stream, ctx, raf = 0, stopped = false, frames = [], result = null;
  try {
    // Echo cancellation keeps the model voice (played just before) out of the learner's pitch. Audio stays local.
    stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: false}});
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) { stream.getTracks().forEach(t => t.stop()); return null; }
    ctx = new AC();
    if (ctx.state === 'suspended') await ctx.resume();
    const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
    an.fftSize = 2048;
    src.connect(an);
    const data = new Float32Array(an.fftSize), factor = Math.max(1, Math.round(ctx.sampleRate / 11025));
    let last = 0;
    const loop = now => {
      if (stopped) return;
      if (now - last >= 33) {
        last = now;
        an.getFloatTimeDomainData(data);
        const hz = detectPitch(downsample(data, factor), ctx.sampleRate / factor);
        frames.push({at: now, hz}); // keep unvoiced frames so pauses keep their place in the contour
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  } catch {
    try { stream?.getTracks().forEach(t => t.stop()); } catch {}
    try { ctx?.close?.(); } catch {}
    return null;
  }
  return {
    async stop() {
      if (stopped) return result;
      stopped = true;
      cancelAnimationFrame(raf);
      try { stream?.getTracks().forEach(t => t.stop()); } catch {}
      try { await ctx?.close?.(); } catch {}
      const contour = pitchContour(frames, points), voiced = frames.filter(f => Number.isFinite(f.hz));
      result = {frames: frames.length, contour, voicedMs: voiced.length * 33, medianHz: contour ? +median(voiced.map(f => f.hz)).toFixed(1) : null};
      return result;
    },
  };
}