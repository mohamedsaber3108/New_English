// What a paid order gives, and what a refund takes back. One place for every payment route (gateway, Paymob, manual).
import {boughtUnder} from './catalog.js';
import {grantTopup, revokeTopup} from './credits.js';

// Inside the caller's transaction, with the order and user rows locked. Returns the end of what was bought (epoch ms).
export async function fulfil(q, repo, o, u, source, now = Date.now()) {
  if (o.productKind === 'topup') return grantTopup(q, u.id, o, now);
  if (o.productKind && o.productKind !== 'plan') throw Error('unknown product kind');
  const prior = u.entitlements?.[o.language], d = new Date(prior?.expiresAt > now ? prior.expiresAt : now);
  d.setUTCMonth(d.getUTCMonth() + (o.term === 'yearly' ? 12 : 1));
  await repo.entitlements.set(q, u.id, o.language, {plan: o.plan, expiresAt: d.getTime(), orderReference: o.reference, source, catalogVersions: boughtUnder(prior, o.catalogVersion, d.getTime(), now)});
  return d.getTime();
}
export const takeBack = (q, repo, o) => o.productKind === 'topup' ? revokeTopup(q, o.reference) : repo.entitlements.removeIfOrder(q, o.userId, o.language, o.reference);
