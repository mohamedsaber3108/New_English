# Referral code: a friend subscribes, you get a free week (STATUS 4.8)

Off unless `REFERRALS=on`. Migration `029_referrals.sql` (additive) with `029_referrals.down.sql`.

## Rules (defaults taken, owner may change)

- Every learner has one code (8 characters, no 0, 1, I, O).
- A new learner enters a friend's code in the first 14 days after sign-up, before their first subscription, once, never their own. 10 wrong tries a day, then 429.
- When that learner's first payment is confirmed (online payment, or an admin activating a manual payment), the sender gets 7 days added to their English plan. A sender with no plan gets 7 days of Essential (`source = referral`).
- One reward per referred learner. At most 8 free weeks per sender.
- The sender sees a first name and a date for each friend, never an email.
- The reward runs behind a database savepoint inside the payment transaction. If it fails, the payment still goes through and the reward is skipped.

## API (signed-in learner, 404 when off)

| Call | Answer |
|---|---|
| `GET /api/customer/referral` | `{code, invited, rewarded, daysEarned, rewardDays, maxRewards, friends}` |
| `POST /api/customer/referral/redeem` `{code}` | `{ok, message}` or 400, 404, 409, 429 |

## Hooks (one line each)

`server/customer.js` (`applyVerified`, online payment) and `server/admin.js` (manual activation) call `rewardOnPayment` right after the buyer's entitlement is saved.

## For Claude

The screens (sign-up field "Have a code?", account page "Invite a friend") are client files and are not in this PR.

## Undo

Delete `REFERRALS` from `/etc/usam-language.env` and restart. The migration down file removes the tables; free weeks already given stay as normal entitlement dates.
