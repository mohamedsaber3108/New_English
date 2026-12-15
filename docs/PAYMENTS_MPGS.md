# Online payments: Mastercard Gateway (MPGS) through Bank of Alexandria

Owner decision 2026-12-15: the payment provider is Mastercard, acquired by Bank of Alexandria. The bank issues a merchant
account on the Mastercard Payment Gateway Services (MPGS). This app uses **Hosted Checkout**: the card form is the
gateway's own page, so no card number ever reaches this server.

## Flow

1. The learner picks a plan. `POST /api/customer/orders` creates the order at the price in force (price book) and opens a
   checkout session at the gateway (`INITIATE_CHECKOUT`, operation `PURCHASE`, order id = our reference, amount in EGP).
2. The browser loads the gateway's `checkout.js` and shows the gateway's payment page (`Checkout.showPaymentPage`).
3. After paying, the gateway sends the learner to `GET /api/mpgs/return?ref=...`.
4. The server **reads the order back from the gateway** (Retrieve Order, with the API password). It pays only when the
   gateway order is `CAPTURED` for exactly our amount and currency, and its id is our reference. The address bar and the
   notification body are never trusted.
5. Paid: one month or one year of access, the same rules as Paymob (never pay twice, never pay a refunded order, a later
   failure never downgrades a paid order). A full refund or a chargeback ends the access from this order. A partial
   refund, a dispute, or a capture that is not exactly our amount is never paid or revoked automatically: the order is
   marked for review (server log `mpgs payment needs review`) and an admin decides. A cancel on the gateway page, or a
   cancel or void of an unpaid order, is a failed attempt (nothing charged).
6. Optional gateway notifications: `POST /api/mpgs/webhook` with header `X-Notification-Secret`. The body only names the
   order; the server reads it back again (step 4).

7. Safety net: every 10 minutes the server re-reads MPGS orders still waiting (5 minutes to 48 hours old) and paid
   orders from the last 30 days, at most 40 a run. A learner who pays and closes the tab still gets access.
8. The learner sees the result only after the server has read the order (never from the address), and has a
   «تحقق مرة أخرى» button on a waiting order. One gateway read per order per 5 seconds.

Every check is stored once in `payment_events` (provider `mpgs`), so repeated returns and notifications are safe.
Refunds, late captures and the sweep keep working while new checkouts are switched off (`PAYMENTS_ENABLED=false`).

## Settings (`/etc/usam-language.env`), names only

| Name | Value |
|---|---|
| `PAYMENT_PROVIDER` | `mpgs` |
| `MPGS_MERCHANT_ID` | merchant id from the bank |
| `MPGS_API_PASSWORD` | API password from the merchant portal (secret) |
| `MPGS_GATEWAY_HOST` | the bank's gateway host name, a `*.mastercard.com` host (from the bank's integration guide) |
| `MPGS_API_VERSION` | optional, default `72` |
| `MPGS_MERCHANT_NAME` | optional, shown on the payment page (default `USAM Language`) |
| `MPGS_WEBHOOK_SECRET` | optional, the notification secret from the merchant portal (secret) |
| `PAYMENTS_ENABLED` | `true` only after the sandbox test below passes |
| `SITE_ORIGIN` | must be `https://...` |

Until all of these are set, checkout stays off and learners see "contact us" (manual activation still works).
The CSP opens the gateway host (script, connect, frame, form) only when checkout is on.

## Before going live (hard stop: no live payments before this)

1. From the bank, get a **test merchant** and confirm in writing:
   - the gateway host (must be a `*.mastercard.com` host, or the code refuses it);
   - Hosted Checkout (`INITIATE_CHECKOUT`) is enabled, and the API version (72, or set `MPGS_API_VERSION`);
   - EGP is enabled, and the merchant is set to **PURCHASE (auto-capture)**: this code never captures by hand;
   - 3-D Secure is on; which cards are accepted (Mastercard, Visa, Meeza);
   - whether API calls are limited to registered server IPs (register the server's public IP if so);
   - the notification header name and payload (expected: `X-Notification-Secret`, with `order.id`);
   - who refunds (merchant portal), and whether partial refunds are allowed.
2. Test on a non-public copy of the site (a staging server, or this server with the domain closed to the public):
   test values in the env file, `PAYMENTS_ENABLED=true`, restart.
3. In the merchant portal set the notification URL to `https://<site>/api/mpgs/webhook`; copy its secret to
   `MPGS_WEBHOOK_SECRET`. (Required before go-live.)
4. Run the test matrix with the bank's test cards: paid; declined; cancel on the gateway page; 3-D Secure challenge;
   close the tab before the return page (the sweep or a notification must give access within 10 minutes); come back
   signed out; full refund in the portal (access ends); partial refund (shows as review); gateway down (nothing charged).
   Also check that a broken session shows our error text (checkout.js `data-error` callback on a script added at run time).
5. Owner (and lawyer): update the privacy policy and terms. They name Paymob as the payment processor today; they must
   name the Mastercard Gateway and Bank of Alexandria, and say what is sent (order number and amount; the card details
   are typed on the bank's page). This is legal text, so it is not changed in code without the owner.
6. Switch to the live merchant values and set `PAYMENTS_ENABLED=true`. Make one small real payment and refund it.

**Undo:** set `PAYMENTS_ENABLED=false` and restart. New checkouts stop at once; paid orders, refunds and the sweep keep
working. Admins handle review orders and refunds in the merchant portal, then use the admin Orders screen (manual
activation or refund) for the matching order.

## Tests

`tests/mpgs.test.mjs` runs a fake gateway locally: config gates, the session body and auth, a forged return, capture,
two returns at once (one payment), cancel, wrong amount (review), decline then capture, full refund (access ends), partial
refund (review), checkout off with Paymob keys left over (stays off, refunds still read), unpaid cancel (failed),
notification secret, another learner's order, a bad reference and the gateway down. No bank is called.
