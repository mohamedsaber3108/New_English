// FEA-13: pronunciation lab v1 (see client/src/pronunciationLab.js). Listen (normal or slow), record, waveform, play
// back, and optional browser speech recognition after a notice and a press. It shows NO score number.
import {hasConsent, askConsent} from './voice/consentGate.jsx';
import {englishUtterance} from './voice/naturalVoice.js';
import React, {useEffect, useRef, useState} from 'react';
import {LESSON, TEXT, SLOW_RATE, NORMAL_RATE, MAX_RECORD_MS, compareWords} from './pronunciationLab.js';
import './lab.css';

// Recognition errors shown as "not available" (anything else, such as no-speech, is "did not catch the words").
const UNAVAILABLE_ERRORS = ['not-allowed', 'service-not-allowed', 'network', 'audio-capture', 'aborted', 'language-not-supported'];

// One text in English, then Arabic (right to left, Arabic language).
const Both = ({t, as: Tag = 'span', className}) => <Tag className={className}><span lang="en" dir="ltr">{t.en}</span> <span lang="ar" dir="rtl">{t.ar}</span></Tag>;

function drawWave(canvas, samples) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height, step = Math.max(1, Math.floor(samples.length / w));
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = getComputedStyle(canvas).color || '#8fd6c2';
  for (let x = 0; x < w; x++) {
    let lo = 1, hi = -1;
    for (let i = x * step; i < Math.min(samples.length, (x + 1) * step); i++) { const v = samples[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi < lo) continue;
    ctx.fillRect(x, (1 - hi) * h / 2, 1, Math.max(1, (hi - lo) * h / 2));
  }
}

export default function PronunciationLab() {
  const [index, setIndex] = useState(0), [mic, setMic] = useState('idle'), [audioUrl, setAudioUrl] = useState(null), [drawn, setDrawn] = useState(false);
  const [recog, setRecog] = useState(null);
  const recorder = useRef(null), canvas = useRef(null), timer = useRef(null), discard = useRef(false), recogniser = useRef(null);
  const target = LESSON.targets[index];
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const canRecord = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder !== 'undefined';
  const Recognition = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

  // a new sentence, or leaving the lab, stops a running speech recognition (abort) and drops what it would say
  const stopRecognition = () => { const r = recogniser.current; recogniser.current = null; try { r?.abort(); } catch {} };
  useEffect(() => { stopRecognition(); setAudioUrl(null); setDrawn(false); setRecog(null); }, [index]);
  useEffect(() => () => { clearTimeout(timer.current); stopRecognition(); try { recorder.current?.stop(); } catch {} }, []);

  const speak = rate => {
    if (!canSpeak) return;
    window.speechSynthesis.cancel();
    const u = englishUtterance(target.text, {rate});
    window.speechSynthesis.speak(u);
  };
  const record = async () => {
    if (!canRecord) { setMic('unavailable'); return; }
    let stream;
    // only a refused permission is "denied"; no device, a busy device or any other error is "busy"; both can retry
    try { stream = await navigator.mediaDevices.getUserMedia({audio: true}); } catch (e) { setMic(e?.name === 'NotAllowedError' ? 'denied' : 'busy'); return; }
    const chunks = [], r = new MediaRecorder(stream);
    recorder.current = r;
    discard.current = false;
    r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    r.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      if (discard.current) { setMic('idle'); return; } // stopped by "Next sentence": the take is dropped
      const blob = new Blob(chunks, {type: r.mimeType || 'audio/webm'});
      setAudioUrl(old => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(blob); });
      setMic('ready');
      try {
        const ac = new (window.AudioContext || window.webkitAudioContext)();
        const buf = await ac.decodeAudioData(await blob.arrayBuffer());
        if (canvas.current) { drawWave(canvas.current, buf.getChannelData(0)); setDrawn(true); }
        ac.close();
      } catch { setDrawn(false); }
    };
    r.start();
    setMic('recording');
    timer.current = setTimeout(() => { if (r.state === 'recording') r.stop(); }, MAX_RECORD_MS);
  };
  const stop = () => { clearTimeout(timer.current); if (recorder.current?.state === 'recording') recorder.current.stop(); };
  const tryRecognition = () => {
    if (recog?.listening) return; // aria-disabled while listening: the button keeps focus but does nothing
    if (!Recognition) { setRecog({unavailable: true}); return; }
    if (!hasConsent('speech')) { askConsent('speech'); return; }
    const r = new Recognition();
    recogniser.current = r;
    r.lang = 'en-US'; r.interimResults = false; r.maxAlternatives = 1;
    let done = false;
    const mine = () => recogniser.current === r; // a recogniser stopped by Next or unmount says nothing more
    r.onresult = e => { if (!mine()) return; done = true; setRecog(compareWords(target.text, e.results?.[0]?.[0]?.transcript || '')); };
    // permission refused, no network, no microphone, stopped by the browser, or the language not supported:
    // recognition is not available; no speech: "did not catch the words"
    r.onerror = e => { if (!mine()) return; done = true; setRecog(UNAVAILABLE_ERRORS.includes(e?.error) ? {unavailable: true} : compareWords(target.text, '')); };
    r.onend = () => { if (!mine()) return; recogniser.current = null; if (!done) setRecog(compareWords(target.text, '')); };
    setRecog({listening: true});
    try { r.start(); } catch { recogniser.current = null; setRecog({unavailable: true}); }
  };

  const nextSentence = () => { if (recorder.current?.state === 'recording') { discard.current = true; stop(); } setIndex(i => (i + 1) % LESSON.targets.length); };
  const micMessage = mic === 'denied' ? TEXT.micDenied : mic === 'busy' ? TEXT.micBusy : mic === 'unavailable' || !canRecord ? TEXT.micUnavailable : null;
  const recording = mic === 'recording';
  return <section className="pron-lab" aria-labelledby="pron-lab-title">
    <h2 id="pron-lab-title"><Both t={TEXT.title}/></h2>
    <Both as="p" t={TEXT.intro}/>
    <ol className="pron-lab-steps">{TEXT.steps.map((s, i) => <li key={i}><Both t={s}/></li>)}</ol>
    <div className="pron-lab-lesson">
      <h3><Both t={LESSON.title}/></h3>
      <Both as="p" t={LESSON.focus}/>
      <p className="pron-lab-target" lang="en" dir="ltr" data-target={target.id}>{target.text}</p>
      <Both as="p" className="pron-lab-tip" t={target.tip}/>
      {!canSpeak && <Both as="p" className="pron-lab-note" t={TEXT.noVoice}/>}
      <div className="pron-lab-actions">
        <button type="button" onClick={() => speak(NORMAL_RATE)} disabled={!canSpeak}><Both t={TEXT.listen}/></button>
        <button type="button" onClick={() => speak(SLOW_RATE)} disabled={!canSpeak} data-rate="slow"><Both t={TEXT.listenSlow}/></button>
        {/* one toggle button, so keyboard focus stays on it between Record and Stop; it stays enabled after a refusal so the learner can retry */}
        <button type="button" onClick={recording ? stop : record} disabled={!canRecord} className="pron-lab-record" data-state={recording ? 'recording' : 'idle'}><Both t={recording ? TEXT.stop : TEXT.record}/></button>
        {audioUrl && <button type="button" onClick={() => new Audio(audioUrl).play().catch(() => {})} className="pron-lab-play"><Both t={TEXT.playMine}/></button>}
      </div>
      {micMessage && <div role="status" className="pron-lab-mic"><Both as="p" t={micMessage}/></div>}
      <Both as="p" className="pron-lab-privacy" t={TEXT.privacy}/>
      <figure className="pron-lab-wave" hidden={!audioUrl}>
        <canvas ref={canvas} width="480" height="72" data-drawn={drawn ? 'true' : 'false'} aria-hidden="true"/>
        <figcaption><Both t={TEXT.waveform}/></figcaption>
      </figure>
      <div className="pron-lab-recognition">
        {Recognition ? <><Both as="p" t={TEXT.recognitionNotice}/><button type="button" className="pron-lab-recog" onClick={tryRecognition} aria-disabled={recog?.listening ? 'true' : 'false'}><Both t={TEXT.recognitionStart}/></button></> : <Both as="p" t={TEXT.recognitionUnavailable}/>}
        {recog?.listening && <div role="status" className="pron-lab-listening"><Both as="p" t={TEXT.listening}/></div>}
        {recog?.unavailable && <div role="status" className="pron-lab-unavailable"><Both as="p" t={TEXT.recognitionUnavailable}/></div>}
        {recog?.heard && <div role="status" className="pron-lab-result">
          {recog.tryAgain.length === 0 ? <Both as="p" t={TEXT.allHeard}/> : recog.heard.length === 0 ? <Both as="p" t={TEXT.noneHeard}/> : null}
          {recog.heard.length > 0 && <><Both as="h4" t={TEXT.heard}/><ul lang="en" dir="ltr">{recog.heard.map(w => <li key={w}>{w}</li>)}</ul></>}
          {recog.tryAgain.length > 0 && <><Both as="h4" t={TEXT.tryAgain}/><ul lang="en" dir="ltr">{recog.tryAgain.map(w => <li key={w}>{w}</li>)}</ul></>}
          <Both as="p" className="pron-lab-note" t={TEXT.disclaimer}/>
        </div>}
      </div>
      <button type="button" className="pron-lab-next" onClick={nextSentence}><Both t={TEXT.next}/></button>
    </div>
  </section>;
}
