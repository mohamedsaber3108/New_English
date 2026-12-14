// Stage 3 daily challenge engine. Deterministic per day (everyone gets the same challenge on the same date), so it
// needs no storage. Pure. The admin chooses which challenge kinds rotate and the XP reward (Control Center > Engines).
export const DEFAULT_CHALLENGE_CONFIG = {kinds: ['speak', 'situation', 'listen', 'words', 'write'], rewardXp: 40, enabled: true};

const SENTENCES = ['Could you tell me where the nearest station is?', 'I have been learning English for three months.', 'Would you mind opening the window, please?', 'The meeting has been moved to Thursday afternoon.', 'I would rather walk than take a taxi.', 'Thank you so much for your help yesterday.', 'Can I pay by card, or is it cash only?', 'If I had more time, I would travel more.', 'She has already finished her report.', 'Let me think about it and get back to you.'];
const WORD_SETS = [['appointment', 'available', 'confirm', 'schedule'], ['delay', 'departure', 'luggage', 'boarding'], ['refund', 'receipt', 'exchange', 'damaged'], ['deadline', 'priority', 'suggest', 'agree'], ['symptom', 'prescription', 'allergic', 'recover'], ['budget', 'invoice', 'quote', 'deposit'], ['neighbour', 'borrow', 'favour', 'grateful']];
const PROMPTS = ['Write three sentences about your perfect weekend.', 'Describe your job or studies to a new friend in four sentences.', 'Write a short message to cancel a dinner politely.', 'Explain how to make your favourite drink, step by step.', 'Write a review of a place you visited recently.', 'Tell a story about a small mistake you made and what you learned.'];
const LISTEN = ['The train to Manchester leaves from platform four at ten past nine.', 'Please remember to bring your ID and a pen to the exam.', 'Our store opens at eight and closes at half past six.', 'The doctor can see you on Tuesday at a quarter to eleven.'];

// A small stable hash of a string (FNV-1a), for picking today's items.
export const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

export function challengeFor(day, config = {}, situations = []) {
  const c = {...DEFAULT_CHALLENGE_CONFIG, ...config};
  if (!c.enabled || !c.kinds.length) return null;
  const h = hash(day), kind = c.kinds[h % c.kinds.length], pick = arr => arr[(h >>> 4) % arr.length];
  const base = {id: `${day}-${kind}`, day, kind, rewardXp: c.rewardXp};
  switch (kind) {
    case 'speak': return {...base, title: 'Say it clearly', desc: 'Score 75 or more on today\'s sentence in the Voice Studio.', target: pick(SENTENCES), passScore: 75, route: 'voice'};
    case 'situation': { const s = situations.length ? pick(situations) : null; return {...base, title: 'Live the scene', desc: s ? `Finish "${s.title}" with at least 2 stars.` : 'Finish any situation with at least 2 stars.', situationId: s?.id || null, minStars: 2, route: 'situations'}; }
    case 'listen': return {...base, title: 'Listen and type', desc: 'Listen to the sentence and type exactly what you hear.', target: pick(LISTEN), passScore: 80, route: 'voice'};
    case 'words': return {...base, title: 'Use today\'s words', desc: 'Use all four words in a situation or in writing.', words: pick(WORD_SETS), route: 'writing'};
    default: return {...base, kind: 'write', title: 'Write it down', desc: pick(PROMPTS), minWords: 30, route: 'writing'};
  }
}
