// Stage 3 motion engine (browser side). The Control Center sets the level (full / subtle / off) and switches for the
// ambient background, page transitions, micro-interactions and celebrations. A device that asks for reduced motion
// always gets the calm version, whatever the admin chose.
import React, {useEffect, useRef, useState} from 'react';
import './motion.css';

export const prefersReduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
import {lightDevice} from './device.js';
export {lightDevice};

// Applies the motion settings to <html> and watches the page for .s3-reveal elements (and the existing panels).
export function useMotionEngine(motion) {
  const m = motion || {level: 'full', ambient: true, pageTransitions: true, microInteractions: true, celebrate: true};
  useEffect(() => {
    const html = document.documentElement;
    html.dataset.motion = (prefersReduced() || lightDevice()) && m.level === 'full' ? 'subtle' : m.level;
    html.dataset.transitions = m.pageTransitions ? 'on' : 'off';
    html.dataset.micro = m.microInteractions ? 'on' : 'off';
  }, [m.level, m.pageTransitions, m.microInteractions]);
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(entries => { for (const e of entries) if (e.isIntersecting) { e.target.classList.add('s3-in'); io.unobserve(e.target); } }, {threshold: .08, rootMargin: '0px 0px -40px 0px'});
    const scan = () => document.querySelectorAll('.s3-reveal:not(.s3-in)').forEach(el => io.observe(el));
    scan();
    const mo = new MutationObserver(scan); mo.observe(document.body, {childList: true, subtree: true});
    // ripple on any button press (skipped when micro-interactions are off)
    const ripple = e => {
      if (document.documentElement.dataset.micro === 'off' || document.documentElement.dataset.motion === 'off') return;
      const b = e.target.closest?.('.btn,.s3-btn'); if (!b) return;
      const r = b.getBoundingClientRect(), dot = document.createElement('span');
      dot.className = 's3-ripple-dot'; dot.style.left = (e.clientX - r.left) + 'px'; dot.style.top = (e.clientY - r.top) + 'px';
      b.appendChild(dot); setTimeout(() => dot.remove(), 650);
    };
    document.addEventListener('pointerdown', ripple);
    return () => { io.disconnect(); mo.disconnect(); document.removeEventListener('pointerdown', ripple); };
  }, []);
  return m;
}

// Soft colour blobs plus a light particle field that drifts towards the pointer. Palette colours only.
export function Ambient({on = true}) {
  const canvas = useRef(null);
  useEffect(() => {
    if (!on || prefersReduced() || lightDevice()) return;
    const c = canvas.current; if (!c) return;
    const ctx = c.getContext('2d'); if (!ctx) return;
    let w, h, raf, mouse = {x: -999, y: -999};
    const css = getComputedStyle(document.documentElement), colors = ['--mint', '--gold', '--lilac', '--blue'].map(v => css.getPropertyValue(v).trim() || '#8fd6c2');
    const pts = Array.from({length: 46}, () => ({x: Math.random(), y: Math.random(), r: Math.random() * 1.8 + .6, vx: (Math.random() - .5) * .00025, vy: (Math.random() - .5) * .00025, c: colors[Math.floor(Math.random() * colors.length)]}));
    const size = () => { const dpr = Math.min(2, devicePixelRatio || 1); w = c.width = innerWidth * dpr; h = c.height = innerHeight * dpr; };
    const move = e => { mouse = {x: e.clientX * (w / innerWidth), y: e.clientY * (h / innerHeight)}; };
    const frame = () => {
      if (document.documentElement.dataset.motion === 'off') { ctx.clearRect(0, 0, w, h); raf = requestAnimationFrame(frame); return; }
      ctx.clearRect(0, 0, w, h);
      for (const p of pts) {
        p.x = (p.x + p.vx + 1) % 1; p.y = (p.y + p.vy + 1) % 1;
        let x = p.x * w, y = p.y * h; const dx = mouse.x - x, dy = mouse.y - y, d = Math.hypot(dx, dy);
        if (d < 180) { x += dx * .06; y += dy * .06; }
        ctx.beginPath(); ctx.fillStyle = p.c; ctx.globalAlpha = .55; ctx.arc(x, y, p.r * (devicePixelRatio || 1), 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = .08; ctx.strokeStyle = colors[0];
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const a = pts[i], b = pts[j], dd = Math.hypot((a.x - b.x) * w, (a.y - b.y) * h); if (dd < 120) { ctx.beginPath(); ctx.moveTo(a.x * w, a.y * h); ctx.lineTo(b.x * w, b.y * h); ctx.stroke(); } }
      raf = requestAnimationFrame(frame);
    };
    // Upgrade 19: start drawing only when the browser is idle (after the page is usable), at most 1.5 s later.
    let started = false;
    const start = () => { if (started) return; started = true; size(); frame(); };
    const idle = window.requestIdleCallback ? window.requestIdleCallback(start, {timeout: 1500}) : setTimeout(start, 300);
    addEventListener('resize', size); addEventListener('pointermove', move);
    const vis = () => { if (document.hidden) cancelAnimationFrame(raf); else if (started) frame(); };
    document.addEventListener('visibilitychange', vis);
    return () => { if (window.cancelIdleCallback && window.requestIdleCallback) window.cancelIdleCallback(idle); else clearTimeout(idle); cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('pointermove', move); document.removeEventListener('visibilitychange', vis); };
  }, [on]);
  if (!on) return null;
  return <div className="s3-ambient" aria-hidden="true"><i/><i/><i/><canvas ref={canvas}/></div>;
}

// Animated number.
export function CountUp({value = 0, duration = 1100, suffix = ''}) {
  const [shown, setShown] = useState(0), from = useRef(0);
  useEffect(() => {
    const target = Number(value) || 0;
    if (prefersReduced() || document.documentElement.dataset.motion === 'off') { setShown(target); from.current = target; return; }
    const start = performance.now(), a = from.current; let raf;
    const tick = t => { const k = Math.min(1, (t - start) / duration), e = 1 - Math.pow(1 - k, 3); setShown(Math.round(a + (target - a) * e)); if (k < 1) raf = requestAnimationFrame(tick); else from.current = target; };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown.toLocaleString('en')}{suffix}</>;
}

// Progress ring (0-100).
export function Ring({value = 0, size = 132, stroke = 11, color = 'var(--mint)', label, sub, children}) {
  const r = (size - stroke) / 2, len = 2 * Math.PI * r, [v, setV] = useState(0);
  useEffect(() => { const t = setTimeout(() => setV(Math.max(0, Math.min(100, Number(value) || 0))), 60); return () => clearTimeout(t); }, [value]);
  return <div className="s3-ring" style={{width: size, height: size}} role="img" aria-label={`${label || ''} ${Math.round(value)}%`}>
    <svg width={size} height={size}><circle className="track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke}/><circle className="value" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} stroke={color} strokeDasharray={len} strokeDashoffset={len * (1 - v / 100)}/></svg>
    {children ?? <b><CountUp value={value}/></b>}{sub && <small>{sub}</small>}
  </div>;
}

// Confetti burst (canvas, removed when done). Off when celebrations are off or motion is reduced.
let celebrateOn = true;
export const setCelebrate = on => { celebrateOn = on !== false; };
export function confetti({count = 140, spread = 1} = {}) {
  if (!celebrateOn || prefersReduced() || document.documentElement.dataset.motion === 'off') return;
  const c = document.createElement('canvas'); c.className = 's3-confetti'; document.body.appendChild(c);
  const ctx = c.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const css = getComputedStyle(document.documentElement), colors = ['--mint', '--gold', '--lilac', '--coral', '--blue'].map(v => css.getPropertyValue(v).trim() || '#e2b953');
  const parts = Array.from({length: count}, () => ({x: c.width / 2, y: c.height * .62, vx: (Math.random() - .5) * 26 * dpr * spread, vy: (-Math.random() * 22 - 8) * dpr, s: (Math.random() * 7 + 4) * dpr, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: colors[Math.floor(Math.random() * colors.length)], shape: Math.random() > .5}));
  const start = performance.now();
  const frame = t => {
    ctx.clearRect(0, 0, c.width, c.height);
    for (const p of parts) { p.vy += .55 * dpr; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; if (p.shape) ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); else { ctx.beginPath(); ctx.arc(0, 0, p.s / 2.4, 0, 6.283); ctx.fill(); } ctx.restore(); }
    if (t - start < 2600) requestAnimationFrame(frame); else c.remove();
  };
  requestAnimationFrame(frame);
}
