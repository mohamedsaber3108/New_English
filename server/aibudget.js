// SHC-6 budget reservations: reserve before the provider call, settle or release after it.
//
// Why: the ai_usage row is written after a call returns, so a plain read-then-call check lets parallel calls all pass
// the cap. reserve() runs the cap check and writes a reservation in ONE transaction, under a per-learner advisory lock
// (pg_advisory_xact_lock(hashtext('ai-budget:' || userId)), the same pattern as the CSV export lock), so the next
// caller sees it. A reservation counts as one call against the plan's daily call cap and as its expected cost against
// AI_DAILY_COST_CAP_MICRO.
//
// Where: the meta table (key 'ai-budget:<userId>', a JSON list), no migration. The list is tiny (open calls only) and
// the row is deleted when it empties.
// Crash safety: every reservation expires at reserve time + the provider timeout + GRACE_MS. An expired reservation no
// longer counts and is pruned on the next reserve/settle/release, so a crashed instance cannot use the budget up for
// longer than one timeout. (Clearing all reservations at start would be wrong with several instances: it would drop
// the open calls of the others.)
//
// settle(): the provider's real numbers are already in ai_usage (the OpenAI client writes them through its usage sink
// before chat() returns), so settling removes the reservation and the real cost replaces the expected one.
// release(): the call failed or timed out; nothing was spent, the reservation is removed.
import {randomUUID} from 'node:crypto';
import {dailyCap} from './aiusage.js';

export const GRACE_MS = 5000;
const keyOf = userId => 'ai-budget:' + userId;

export class BudgetError extends Error { constructor(message, detail = {}) { super(message); this.kind = 'budget'; Object.assign(this, detail); } }

export function createBudget({db, repo, now = () => Date.now(), env = process.env}) {
  const locked = async (userId, fn) => (await db()).tx(async q => {
    await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [keyOf(userId)]);
    const t = now();
    const open = ((await repo.meta.get(q, keyOf(userId)))?.items || []).filter(r => r && r.expiresAt > t);
    const save = async items => { if (items.length) await repo.meta.set(q, keyOf(userId), {items}); else await repo.meta.remove(q, keyOf(userId)); };
    return fn(q, open, save, t);
  });
  return {
    // Returns the reservation id, or throws BudgetError (nothing is reserved then).
    reserve: ({userId, day, plan = 'essential', cap: planCap = null, costMicro = 0, ttlMs}) => locked(userId, async (q, open, save, t) => {
      const today = open.filter(r => r.day === day);
      const used = await repo.aiUsage.dayTotal(q, {userId, day});
      const cap = planCap ?? dailyCap(plan, env);
      if (used.calls + today.length + 1 > cap) { await save(open); throw new BudgetError('daily AI budget reached', {cap, calls: used.calls, open: today.length}); }
      const costCap = Math.floor(Number(env.AI_DAILY_COST_CAP_MICRO));
      const pending = today.reduce((s, r) => s + (r.cost || 0), 0);
      if (Number.isFinite(costCap) && costCap > 0 && used.costMicroUsd + pending + costMicro > costCap) { await save(open); throw new BudgetError('daily AI cost budget reached', {costCap, cost: used.costMicroUsd, pending}); }
      const id = randomUUID();
      await save([...open, {id, day, cost: Math.max(0, Math.round(costMicro)), expiresAt: t + Math.max(1, ttlMs) + GRACE_MS}]);
      return id;
    }),
    settle: (userId, id) => locked(userId, async (q, open, save) => { await save(open.filter(r => r.id !== id)); }),
    release: (userId, id) => locked(userId, async (q, open, save) => { await save(open.filter(r => r.id !== id)); }),
    // For tests and the admin view: the open reservations of one learner.
    open: userId => locked(userId, async (q, open) => open),
  };
}
