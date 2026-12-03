// ADM-19 win-back list and draft (GET /api/admin/winback, users.read). Who: learners idle 2-3 months (last learning
// activity 60-90 Cairo days ago) with learning activity on at least MIN_ACTIVE_DAYS different days in total (the last
// active day counts as one), a verified email, learning reminders on, an explicit yes to offers and news (the account
// choice «العروض والأخبار», off by default), and an active account (deleted accounts have no row). A fixed share is held out (no
// message, to measure the effect). The admin edits one draft text; a second administrator approves it.
// SENDING IS OFF: there is no send route and nothing here contacts anyone. Small counts are hidden as in the KPIs.
import {createHash} from 'node:crypto';
import {learnerDay} from './learning.js';

export const IDLE_FROM_DAYS = 60, IDLE_TO_DAYS = 90, MIN_ACTIVE_DAYS = 2, HOLDOUT_PERCENT = 10, SUPPRESS_BELOW = 5;
export const SENDING_ENABLED = false; // default taken, owner may change only with a reviewed send PR (none exists)
export const DRAFT_KEY = 'winback_draft', DRAFT_MIN = 20, DRAFT_MAX = 1000;

const small = n => n > 0 && n < SUPPRESS_BELOW;
export const count = n => small(n) ? {value: null, suppressed: true} : {value: n, suppressed: false};
const hidden = {value: null, suppressed: true};

// Holdout: a stable 10% of learners by a hash of the id (the same learner is always in or out), so a later send can
// be compared with learners who got nothing.
export const inHoldout = id => createHash('sha256').update('winback-holdout-v1:' + id).digest().readUInt16BE(0) % 100 < HOLDOUT_PERCENT;

// The one wording of the rule, shown on the screen and in the docs; it says exactly what repo.winbackCandidates checks.
export const RULE = `Last learning activity ${IDLE_FROM_DAYS}-${IDLE_TO_DAYS} days ago (Cairo days, legacy imports left out), learning activity on at least ${MIN_ACTIVE_DAYS} different days in total (the last active day counts as one), email verified, learning reminders on, and an explicit yes to offers and news (the account choice «العروض والأخبار», off by default), account active. ${HOLDOUT_PERCENT}% are held out by a stable hash of the id.`;
export const LIST_LIMIT = 500;

// NOTE for any future send PR: this list is a snapshot for planning. A send must re-check EVERY rule above for each
// learner at send time (still idle, email still verified, reminders still on, the offers-and-news choice still a yes,
// account still active and not deleted, not in the holdout) and send only the approved draft whose hash it re-reads
// under the draft lock. A learner who said no, or never said yes, to offers and news must never be sent anything.
export async function winbackReport({db, repo, now = Date.now()}) {
  const d = await db();
  const win = {fromDay: learnerDay(now - IDLE_TO_DAYS * 86400000), toDay: learnerDay(now - IDLE_FROM_DAYS * 86400000), minDays: MIN_ACTIVE_DAYS};
  // counts come from SQL COUNT over every candidate; the list below is capped at LIST_LIMIT rows
  const all = await repo.winbackCounts(d, {...win, holdoutPercent: HOLDOUT_PERCENT}), optedOut = all.optedOut;
  const rows = await repo.winbackCandidates(d, {...win, limit: LIST_LIMIT});
  const eligible = count(all.eligible), withFlag = rows.map(r => ({...r, holdout: inHoldout(r.id)}));
  const nHold = all.holdout, nContact = all.eligible - all.holdout;
  // holdout and contactable are hidden together when either is 1-4 (one gives the other away)
  const splitHidden = eligible.suppressed || small(nHold) || small(nContact);
  const draft = await repo.meta.get(d, DRAFT_KEY);
  return {
    generatedAt: new Date(now).toISOString(), timezone: 'Africa/Cairo', window: {from: win.fromDay, to: win.toDay}, rule: RULE,
    sendingEnabled: SENDING_ENABLED, holdoutPercent: HOLDOUT_PERCENT, suppressBelow: SUPPRESS_BELOW,
    counts: {eligible, holdout: splitHidden ? hidden : count(nHold), contactable: splitHidden ? hidden : count(nContact), optedOut: count(optedOut)},
    // the list only when the group is not small; then the holdout flag only when the split is not hidden
    items: eligible.suppressed ? [] : withFlag.map(r => ({id: r.id, lastDay: r.lastDay, activities: r.activities, holdout: splitHidden ? null : r.holdout})),
    listTruncated: !eligible.suppressed && all.eligible > rows.length, listLimit: LIST_LIMIT,
    draft: draft ? {...draft, hash: draftHash(draft.text), approved: !!draft.approvedAt} : null,
  };
}

// Validates a draft from the console. Plain text only; throws {status: 400}.
export function parseDraft(body = {}) {
  const text = String(body.text ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n/g, '\n').trim();
  if (text.length < DRAFT_MIN || text.length > DRAFT_MAX) throw Object.assign(Error(`The draft must be ${DRAFT_MIN}-${DRAFT_MAX} characters.`), {status: 400});
  if (/<[a-z!/]/i.test(text)) throw Object.assign(Error('The draft is plain text: no HTML.'), {status: 400});
  return text;
}
export const draftHash = text => createHash('sha256').update(text).digest('hex').slice(0, 16);
