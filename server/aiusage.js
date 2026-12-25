// AI usage metering helpers (E-8): cost estimate, per-plan daily cap and the "limit reached" message.
// Nothing here touches message text. All settings are environment NAMES documented in .env.example.

// Estimated cost in millionths of a US dollar (1,000,000 = USD 1). Prices per 1,000 tokens come from
//   AI_PRICE_IN_PER_1K_MICRO  and  AI_PRICE_OUT_PER_1K_MICRO  (default 0 -> cost 0: an estimate is never invented).
export function estimateCostMicro(tokensIn, tokensOut, env = process.env) {
  const pin = Math.max(0, Number(env.AI_PRICE_IN_PER_1K_MICRO) || 0), pout = Math.max(0, Number(env.AI_PRICE_OUT_PER_1K_MICRO) || 0);
  return Math.round((Math.max(0, Number(tokensIn) || 0) * pin + Math.max(0, Number(tokensOut) || 0) * pout) / 1000);
}

// Live-AI requests allowed per learner per Cairo day. Per plan:
//   AI_DAILY_CAP_ESSENTIAL, AI_DAILY_CAP_PLUS; each falls back to AI_DAILY_REQUESTS_PER_USER, then to 150 (the old single value).
// No cap number is chosen for real use until 30 days of data with 30+ paying learners exist (PLAN.md E-8).
// limit (step 1.6): the plan catalog's coach.daily; the environment caps then only lower it when they are set.
export function dailyCap(plan, env = process.env, limit = null) {
  const pick = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : null; };
  const fallback = pick(env.AI_DAILY_REQUESTS_PER_USER) ?? 150;
  const own = plan === 'plus' ? pick(env.AI_DAILY_CAP_PLUS) : pick(env.AI_DAILY_CAP_ESSENTIAL);
  if (limit != null) return Math.min(limit, own ?? pick(env.AI_DAILY_REQUESTS_PER_USER) ?? limit);
  return own ?? fallback;
}

// Number of the day's live calls at which a learner counts as "near the limit" (80% of the plan's cap, at least 1).
export const nearLimitAt = cap => Math.max(1, Math.ceil(cap * 0.8));

// ADM-13 kill switch for live AI, stored in the meta table so every instance sees it. Readers cache it for `cacheMs`
// (an instance follows a change within that time). If the state cannot be read, live AI counts as OFF (fail closed:
// no provider spend while the database is unreadable). Turning it off or on is an admin action (step-up, reason, audit).
export const AI_SWITCH_KEY = 'ai_live_off';
export function createAiSwitch({db, repo, cacheMs = 3000, now = () => Date.now()}) {
  let cached = null, at = 0;
  // Pass q inside a transaction (the embedded database has one connection: a second one would wait forever).
  const state = async q => { const v = await repo.meta.get(q || await db(), AI_SWITCH_KEY); return v && v.off ? {off: true, at: v.at || null, by: v.by || null, reason: v.reason || null} : {off: false, at: v?.at || null, by: v?.by || null, reason: v?.reason || null}; };
  return {
    state,
    async isOff() {
      if (cached && now() - at < cacheMs) return cached.off;
      try { cached = await state(); at = now(); return cached.off; } catch { return true; }
    },
    // Runs inside the caller's transaction; call forget() after it commits so this instance reads the new state at once.
    async set(q, {off, by, reason}) { const v = {off: !!off, by, reason, at: new Date(now()).toISOString()}; await repo.meta.set(q, AI_SWITCH_KEY, v); return v; },
    forget() { cached = null; },
  };
}

// Arabic count + noun: 1 ساعة, 2 ساعتين, 3-10 ساعات, 11+ ساعة (same pattern for minutes).
// The text follows «بعد حوالي», so the dual is in the genitive form (ساعتين / دقيقتين), not ساعتان / دقيقتان.
const AR_UNITS = {hour: ['ساعة', 'ساعتين', 'ساعات'], minute: ['دقيقة', 'دقيقتين', 'دقائق'], day: ['يوم', 'يومين', 'أيام']};
export function arCount(n, unit) {
  const [one, two, few] = AR_UNITS[unit];
  if (n === 1) return one;
  if (n === 2) return two;
  return `${n} ${n >= 3 && n <= 10 ? few : one}`;
}

// Plain English + Arabic message saying when the cap resets (midnight, Cairo time).
export function capNotice(msLeft, now = Date.now()) {
  const mins = Math.max(1, Math.ceil(msLeft / 60000)), h = Math.floor(mins / 60), m = mins % 60;
  const en = h ? `${h} h ${m} min` : `${m} min`;
  const ar = h ? `${arCount(h, 'hour')}${m ? ` و${arCount(m, 'minute')}` : ''}` : arCount(m, 'minute');
  return {
    error: `You have reached today's live coach limit. It resets at midnight Cairo time (in about ${en}). Guided practice is still available.`,
    errorAr: `وصلت إلى الحد اليومي للمدرب المباشر. يتجدد عند منتصف الليل بتوقيت القاهرة (بعد حوالي ${ar}). التدريب الموجّه ما زال متاحًا.`,
    notice: `Daily live-AI limit reached. It resets at midnight Cairo time (in about ${en}). The guided scene continued.`,
    noticeAr: `وصلت إلى الحد اليومي للذكاء الاصطناعي المباشر. يتجدد عند منتصف الليل بتوقيت القاهرة (بعد حوالي ${ar}). استمر المشهد الموجّه.`,
    resetsAt: new Date(now + msLeft).toISOString(), resetsInMinutes: mins,
  };
}
