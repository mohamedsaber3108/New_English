// Upgrade 7: a message rule as one learner would see it (sample values; the real run fills each learner's own,
// with the same four placeholders as server/stage3/automation.js fillTemplate).
export const SAMPLE_LEARNER = {name: 'Mona', streak: 5, xp: 320, weekXp: 60};
export const fillPreview = (s, v = SAMPLE_LEARNER) => String(s || '').replace(/\{(name|streak|xp|weekXp)\}/g, (_, k) => String(v[k] ?? ''));
