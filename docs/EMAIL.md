# Email through Amazon SES (K1)

Status: the adapter is built and tested with a fake transport. It is **off** until the owner sets the keys. No route calls it yet.

## Switches (all in `/etc/usam-language.env`)

| Name | Meaning |
|---|---|
| `EMAIL_PROVIDER=ses` | turns the adapter on. Empty or missing means off |
| `EMAIL_FROM` | the sender address. It must be verified in SES |
| `SES_REGION` | for example `eu-west-1` (`AWS_REGION` is the fallback) |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | an IAM user that may only call `ses:SendEmail` |
| `AWS_SESSION_TOKEN` | optional, for temporary keys |

The owner types the keys on the server. They are never written in chat, code or logs.

## Files

- `server/email/index.js`: `createMailer()` and `emailConfigStatus()`. `send()` never throws, never logs addresses, and returns `{ok, error}`.
- `server/email/ses.js`: one signed call (AWS Signature V4) to the SES v2 `SendEmail` API. No new package.
- `server/email/templates.js`: `passwordResetEmail({lang, name, link, minutes})`, Arabic and English.
- `tests/email.test.mjs`: 33 checks with a fake transport and a fake fetch.

## How a route will use it (next step, in `server/customer.js`, not in this PR)

```js
import {createMailer} from './email/index.js';
import {passwordResetEmail} from './email/templates.js';
const mailer = createMailer();
// after a reset token is created and only its hash is stored:
if (mailer.enabled) await mailer.send({to: user.email, ...passwordResetEmail({lang, name: user.name, link})});
```

The route must answer the same text whether the email exists or not, and must use the existing rate limiter.

## SES setup (owner)

1. In the AWS console open SES in your region and verify the sender address or domain.
2. New SES accounts are in the sandbox: they can send only to verified addresses. Ask AWS to move the account out of the sandbox.
3. Create an IAM user with only `ses:SendEmail`, make an access key, and put it in the env file.
4. Set `EMAIL_PROVIDER=ses` and restart: `sudo systemctl restart usam-language`.
5. Undo: delete the `EMAIL_PROVIDER` line and restart.
