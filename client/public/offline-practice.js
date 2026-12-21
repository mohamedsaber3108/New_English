// C16 offline practice: plays the lesson packs the learner saved while online (Cache Storage bucket
// "usam-language-packs", written by client/src/offline/packs.js). Plain script (the page policy allows scripts from this
// origin only, no inline code, no modules), precached by the service worker with the offline page.
// Privacy: packs hold public course content only. A finished lesson is kept on this device (localStorage
// "usam-offline-done": the lesson name and a score, nothing typed) and is sent once, by the app, the next time the same
// learner is online and signed in. Sign-out deletes it.
// The pure parts (matching, scoring, the queue) are exposed as globalThis.OfflinePractice so Node can test them.
(() => {
  const PACKS_CACHE = 'usam-language-packs';
  const QUEUE_KEY = 'usam-offline-done';
  const QUEUE_MAX = 50;
  const MAX_TURNS = 12;
  const THRESHOLD = 0.34;

  const words = text => String(text || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean).slice(0, 80);
  function close(a, b) { // same word, or one letter off for words of 4+ letters
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }
  // 0..1: how well a reply fits one intent (phrase found whole = 1, else the share of the phrase's words found).
  function intentScore(replyWords, intent) {
    const text = ' ' + replyWords.join(' ') + ' ';
    let best = 0;
    for (const raw of intent.match || []) {
      const p = words(raw);
      if (!p.length) continue;
      if (text.includes(' ' + p.join(' ') + ' ')) return 1;
      const hit = p.filter(w => replyWords.some(r => close(w, r))).length;
      best = Math.max(best, hit / p.length);
    }
    return best;
  }
  function matchIntent(reply, intents) {
    const w = words(reply);
    let best = null, score = 0;
    if (!w.length) return null;
    for (const it of intents || []) { const s = intentScore(w, it); if (s > score) { best = it; score = s; } }
    return best && score >= THRESHOLD ? best : null;
  }

  const startScene = s => ({node: s.start, goals: [], turns: 0, misses: 0, used: [], status: 'ongoing'});
  // One learner turn. Returns {state, say, hint, matched}.
  function sceneTurn(s, state, reply) {
    const st = {...state, goals: [...state.goals], used: [...state.used]};
    if (st.status !== 'ongoing') return {state: st, say: null, hint: null, matched: null};
    const node = s.nodes[st.node], w = words(reply);
    st.turns++;
    for (const v of s.vocabulary || []) if (!st.used.includes(v) && (' ' + w.join(' ') + ' ').includes(' ' + words(v).join(' ') + ' ')) st.used.push(v);
    const it = matchIntent(reply, node.intents);
    let say, hint = null;
    if (it) {
      st.misses = 0;
      if (it.goal && !st.goals.includes(it.goal)) st.goals.push(it.goal);
      const nextId = it.next || st.node, next = s.nodes[nextId];
      st.node = nextId;
      say = it.reply ? it.reply + (it.next ? ' ' + next.say : '') : next.say;
      if (next.end) st.status = next.end === 'fail' ? 'failed' : 'success';
    } else {
      st.misses++;
      say = w.length < 2 ? 'Sorry, could you say that in a full sentence?' : "Sorry, I'm not sure I understood. " + node.say;
      hint = node.hint || null;
    }
    if (st.status === 'ongoing' && st.turns >= MAX_TURNS) st.status = st.goals.length >= Math.ceil(s.goals.length / 2) ? 'success' : 'failed';
    return {state: st, say, hint, matched: it ? (it.label || it.id) : null};
  }
  function sceneResult(s, st) {
    const ratio = st.goals.length / Math.max(1, s.goals.length);
    const score = Math.round(100 * (ratio * 0.8 + Math.min(1, st.used.length / Math.max(1, (s.vocabulary || []).length) * 1.5) * 0.2));
    return {score, stars: score >= 85 ? 3 : score >= 60 ? 2 : score >= 30 ? 1 : 0, goalsMet: st.goals.length, goalsTotal: s.goals.length};
  }

  // ---- the queue of lessons finished offline (read and cleared by the app: client/src/offline/packs.js)
  const randomId = () => 'off-' + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  function queueEntry({ref, title, words: w = [], summary = '', metrics = {}}, now = Date.now()) {
    return {clientId: randomId(), ref: String(ref).toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 40), title: String(title).slice(0, 120),
      words: w.slice(0, 6).map(x => String(x).slice(0, 40)), summary: String(summary).slice(0, 200), metrics: {...metrics, offline: true}, at: new Date(now).toISOString()};
  }
  function readQueue(store) { try { const v = JSON.parse(store.getItem(QUEUE_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
  function pushQueue(store, entry) { const q = [...readQueue(store), entry].slice(-QUEUE_MAX); store.setItem(QUEUE_KEY, JSON.stringify(q)); return q.length; }

  globalThis.OfflinePractice = {words, intentScore, matchIntent, startScene, sceneTurn, sceneResult, queueEntry, readQueue, pushQueue, PACKS_CACHE, QUEUE_KEY, QUEUE_MAX};
  if (typeof document === 'undefined') return;

  // ---------------- page
  const root = document.getElementById('practice');
  if (!root) return;
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn); else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(String(k)));
    return n;
  };
  const speak = text => { try { const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no voice on this device */ } };
  const canSpeak = typeof speechSynthesis !== 'undefined';
  const show = (...kids) => { root.replaceChildren(...kids); const h = root.querySelector('h2, h3'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); } };
  const saved = n => el('p', {class: 'saved', role: 'status'}, `Saved on this device. It is added to your progress the next time you are online and signed in (${n} waiting).`);

  async function loadPacks() {
    if (typeof caches === 'undefined') return [];
    try {
      const c = await caches.open(PACKS_CACHE), out = [];
      for (const req of await c.keys()) {
        if (!/\/packs\/[a-z0-9-]+\.json$/.test(new URL(req.url).pathname) || /index\.json$/.test(req.url)) continue;
        try { const p = await (await c.match(req)).json(); if (p && p.format === 1) out.push(p); } catch { /* skip a broken file */ }
      }
      return out.sort((a, b) => a.id.localeCompare(b.id));
    } catch { return []; }
  }

  function home(packs) {
    if (!packs.length) { root.hidden = true; return; } // nothing saved: the offline page stays as it was
    show(el('h2', {}, 'Practise offline'), el('p', {}, 'Lessons saved on this device. Pick one.'),
      ...packs.map(p => el('section', {class: 'pack', 'aria-label': p.title}, el('h3', {}, p.title),
        p.situations.length ? el('ul', {class: 'list'}, ...p.situations.map(s => el('li', {}, el('button', {type: 'button', on: {click: () => scene(s, packs)}}, `Conversation: ${s.title} (${s.level})`)))) : null,
        p.texts.length ? el('ul', {class: 'list'}, ...p.texts.map(t => el('li', {}, el('button', {type: 'button', on: {click: () => reader(t, packs)}}, `Reading: ${t.title} (${t.level})`)))) : null)));
  }
  const back = packs => el('button', {type: 'button', class: 'link', on: {click: () => { if (canSpeak) speechSynthesis.cancel(); home(packs); }}}, '← All offline lessons');

  function scene(s, packs) {
    let st = startScene(s);
    const log = el('ol', {class: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation'});
    const goals = el('ul', {class: 'goals', 'aria-label': 'Goals'});
    const hintBox = el('p', {class: 'hint', role: 'status'});
    const input = el('input', {type: 'text', id: 'reply', autocomplete: 'off', maxlength: '300', 'aria-label': 'Your reply'});
    const line = (who, text) => { const li = el('li', {class: who}, el('b', {}, who === 'partner' ? s.partner.name + ': ' : 'You: '), text); if (who === 'partner' && canSpeak) li.append(' ', el('button', {type: 'button', class: 'small', 'aria-label': 'Listen', on: {click: () => speak(text)}}, '▶')); log.append(li); li.scrollIntoView?.({block: 'nearest'}); };
    const drawGoals = () => goals.replaceChildren(...s.goals.map(g => el('li', {class: st.goals.includes(g.id) ? 'done' : ''}, (st.goals.includes(g.id) ? '✓ ' : '○ ') + g.label)));
    const form = el('form', {class: 'reply', on: {submit: e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      line('learner', text);
      const r = sceneTurn(s, st, text);
      st = r.state;
      line('partner', r.say);
      if (canSpeak) speak(r.say);
      hintBox.textContent = r.hint ? 'Hint: ' + r.hint : '';
      drawGoals();
      if (st.status !== 'ongoing') finish();
      else input.focus();
    }}}, input, el('button', {type: 'submit'}, 'Send'));
    function finish() {
      const res = sceneResult(s, st);
      const n = pushQueue(localStorage, queueEntry({ref: 'situation-' + s.id, title: s.title, words: (s.vocabulary || []).filter(v => !st.used.includes(v)), summary: `${res.stars} stars · ${res.goalsMet}/${res.goalsTotal} goals · offline`, metrics: {stars: res.stars, score: res.score}}));
      form.replaceWith(el('div', {class: 'result'}, el('h3', {}, `${'★'.repeat(res.stars)}${'☆'.repeat(3 - res.stars)} ${res.score}/100`), el('p', {}, `Goals: ${res.goalsMet} of ${res.goalsTotal}.`), saved(n), el('button', {type: 'button', on: {click: () => scene(s, packs)}}, 'Try again')));
    }
    show(back(packs), el('h2', {}, s.title), el('p', {}, `${s.place}. You are the ${String(s.learnerRole).toLowerCase()}; ${s.partner.name} is the ${String(s.partner.role).toLowerCase()}. Goal: ${s.goal}`), goals, log, hintBox, form);
    drawGoals();
    line('partner', s.nodes[s.start].say);
    input.focus();
  }

  function reader(t, packs) {
    const answers = new Array(t.questions.length).fill(null);
    const result = el('p', {role: 'status'});
    const qs = t.questions.map((q, qi) => el('fieldset', {}, el('legend', {}, q.q), ...q.options.map((o, oi) => el('label', {}, el('input', {type: 'radio', name: 'q' + qi, value: String(oi), on: {change: () => { answers[qi] = oi; }}}), ' ', o))));
    const done = el('button', {type: 'button', on: {click: () => {
      const right = t.questions.filter((q, i) => answers[i] === q.answer).length;
      const n = pushQueue(localStorage, queueEntry({ref: 'reader', title: 'Reader: ' + t.title, words: Object.keys(t.glossary).slice(0, 6), summary: `${right}/${t.questions.length} answers right · offline`, metrics: {right, total: t.questions.length}}));
      result.replaceChildren(`${right} of ${t.questions.length} right. `, saved(n));
      done.disabled = true;
    }}}, 'Check answers');
    show(back(packs), el('h2', {}, t.title),
      el('p', {}, canSpeak ? 'Tap a sentence to hear it.' : 'Read each sentence.'),
      el('ol', {class: 'sentences'}, ...t.sentences.map(x => el('li', {}, canSpeak ? el('button', {type: 'button', class: 'sentence', on: {click: () => speak(x)}}, x) : x))),
      el('h3', {}, 'Words'), el('dl', {class: 'gloss'}, ...Object.entries(t.glossary).flatMap(([w, g]) => [el('dt', {}, w), el('dd', {}, g.en, ' · ', el('span', {lang: 'ar', dir: 'rtl'}, g.ar))])),
      t.questions.length ? el('h3', {}, 'Questions') : null, ...qs, t.questions.length ? done : null, result);
  }

  loadPacks().then(home);
})();
