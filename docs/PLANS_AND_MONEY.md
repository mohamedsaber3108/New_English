# Plans and money (phase 1)

Everything here is off by default. Off means the site works exactly as before. Turn items on from Go-live, in this order:
`catalog`, `currencies`, `ai`, `allowance`, `topup` (`docs/OWNER_LAST_STEPS.md`).

- **What a plan includes** is data: table `plan_catalog`, one row per saved version. `server/catalog.js` holds the list of
  features and the one access check, `can(user, key)` and `limitOf(user, key)`. The owner edits it in Prices & plans.
- **Fairness:** a paid period keeps the catalog versions it was bought under (`entitlements.catalog_versions`), and
  `limitOf()` takes the better of those and today's. A cut waits for the end of the period; an improvement is immediate.
- **Prices** are typed twice, in EGP (Egypt) and USD. Other currencies are worked out from USD in `server/fx.js`. EGP is
  never converted. A rate that moves more than 10% is refused; after 7 days without a good rate learners see USD.
- **Orders** keep the exact amount in minor units, the currency, the rate, the tax, the country and the catalog version.
  `orders.amount` (whole units) is still written for old readers. `server/fulfil.js` is what a payment gives and a refund takes back.
- **Coach messages** are credits (`coach_credits`): one message, one credit, the soonest to expire first, given back when the
  answer fails. The month is the Cairo month.
- **AI bill:** `AI_MONTHLY_LIMIT_USD` stops live AI for everyone until the next month; guided practice goes on. The limit
  needs the provider's two prices. With a limit and no prices live AI stays stopped, because nothing could be counted.
- **Undo:** `server/db/migrations-down/031_plans_money.down.sql`. It refuses while USD prices, new plans or top-up orders exist.
