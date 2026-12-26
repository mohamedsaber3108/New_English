// Step 1.5: the site-wide AI bill has a ceiling. AI_MONTHLY_LIMIT_USD: when the estimated cost of this Cairo month
// reaches it, live AI stops for everyone until the next month and guided practice goes on. The cost is the estimate in
// ai_usage, which needs the provider's prices (AI_PRICE_IN_PER_1K_MICRO, AI_PRICE_OUT_PER_1K_MICRO): with a limit but no
// prices nothing can be counted, so live AI stays stopped (fail closed) and the panel says why.
import {monthOf} from './credits.js';

export const SPEND_NOTICE = {en: 'The live coach has reached its limit for this month and comes back on the first of next month. Guided practice is still open.',
  ar: 'المدرب المباشر وصل لحده في الشهر ده وبيرجع أول الشهر الجاي. التدريب الموجّه لسه مفتوح.'};
export const monthlyLimitMicro = (env = process.env) => { const n = Number(env.AI_MONTHLY_LIMIT_USD); return Number.isFinite(n) && n > 0 ? Math.round(n * 1e6) : null; };
const priced = env => Number(env.AI_PRICE_IN_PER_1K_MICRO) > 0 && Number(env.AI_PRICE_OUT_PER_1K_MICRO) > 0;

export function createSpendStop({db, env = process.env, now = () => Date.now(), cacheMs = 5000}) {
  let cached = null, at = 0;
  async function state(q) {
    const limitMicro = monthlyLimitMicro(env), {period} = monthOf(now());
    const spentMicro = Number((await (q || await db()).query("SELECT COALESCE(sum(est_cost_micro_usd), 0) AS n FROM ai_usage WHERE day >= $1", [period + '-01'])).rows[0].n);
    const reason = limitMicro == null ? null : !priced(env) ? 'no_prices' : spentMicro >= limitMicro ? 'limit' : null;
    return {month: period, limitUsd: limitMicro == null ? null : limitMicro / 1e6, spentUsd: spentMicro / 1e6, priced: priced(env), reached: !!reason, reason};
  }
  return {
    state,
    async reached() {
      if (monthlyLimitMicro(env) == null) return false;
      if (cached && now() - at < cacheMs) return cached.reached;
      try { cached = await state(); at = now(); return cached.reached; } catch { return true; }
    },
  };
}
