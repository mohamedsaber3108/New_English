// Email adapter tests. A fake transport and a fake fetch are used: nothing here touches the network.
import {createMailer, emailConfigStatus, isEmailAddress} from '../server/email/index.js';
import {sesTransport, signV4} from '../server/email/ses.js';
import {passwordResetEmail} from '../server/email/templates.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

const FULL = {EMAIL_PROVIDER: 'ses', EMAIL_FROM: 'no-reply@example.com', SES_REGION: 'eu-west-1', AWS_ACCESS_KEY_ID: 'AKIATESTKEY', AWS_SECRET_ACCESS_KEY: 'test-secret-value'};

console.log('-- config');
ok(emailConfigStatus({}).provider === 'off' && !emailConfigStatus({}).ok, 'off by default');
ok(createMailer({env: {}}).enabled === false, 'mailer is disabled by default');
ok(emailConfigStatus({EMAIL_PROVIDER: 'ses'}).missing.length === 4, 'ses without settings lists 4 missing');
ok(emailConfigStatus({...FULL, EMAIL_FROM: 'bad'}).ok === false, 'bad From address is rejected');
ok(emailConfigStatus(FULL).ok === true, 'full settings pass');
ok(emailConfigStatus({...FULL, EMAIL_PROVIDER: 'smtp'}).ok === false, 'unknown provider is rejected');

console.log('-- address checks');
ok(isEmailAddress('a@b.co') && !isEmailAddress('a@b') && !isEmailAddress('a b@c.de') && !isEmailAddress('a@b.co\r\nBcc: x@y.zz'), 'address check blocks spaces and header injection');

console.log('-- mailer with a fake transport');
{
  const sent = [];
  const mailer = createMailer({env: {}, transport: {send: async m => { sent.push(m); return {ok: true, messageId: 'm1'}; }}});
  ok(mailer.enabled, 'enabled with a transport');
  ok((await mailer.send({to: 'bad', subject: 's', text: 't'})).error === 'bad_address', 'bad address is not sent');
  ok((await mailer.send({to: 'a@b.co', subject: '', text: 't'})).error === 'empty_message', 'empty subject is not sent');
  const r = await mailer.send({to: 'a@b.co', subject: 'Hi\r\nBcc: evil@x.zz', text: 'body'});
  ok(r.ok && sent.length === 1 && !/[\r\n]/.test(sent[0].subject), 'new lines are removed from the subject');
  const boom = createMailer({env: {}, transport: {send: async () => { throw new Error('secret detail'); }}});
  const br = await boom.send({to: 'a@b.co', subject: 's', text: 't'});
  ok(br.ok === false && br.error === 'transport_error' && !JSON.stringify(br).includes('secret detail'), 'a transport error never leaks details');
  const off = await createMailer({env: {}}).send({to: 'a@b.co', subject: 's', text: 't'});
  ok(off.ok === false && off.skipped === true, 'disabled mailer skips the send');
}

console.log('-- SES request');
{
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push({url, opts}); return {ok: true, status: 200, json: async () => ({MessageId: 'ses-1'})}; };
  const now = () => new Date('2026-12-22T13:07:28Z');
  const mailer = createMailer({env: FULL, fetchImpl, now});
  ok(mailer.enabled, 'ses mailer is enabled with full settings');
  const r = await mailer.send({to: 'learner@example.com', subject: 'Hello', text: 'Plain', html: '<p>Rich</p>'});
  ok(r.ok && r.messageId === 'ses-1', 'returns the SES message id');
  const c = calls[0];
  ok(c.url === 'https://email.eu-west-1.amazonaws.com/v2/email/outbound-emails' && c.opts.method === 'POST', 'posts to the SES v2 endpoint of the region');
  const body = JSON.parse(c.opts.body);
  ok(body.FromEmailAddress === 'no-reply@example.com' && body.Destination.ToAddresses[0] === 'learner@example.com', 'body has From and To');
  ok(body.Content.Simple.Body.Text.Data === 'Plain' && body.Content.Simple.Body.Html.Data === '<p>Rich</p>', 'body has text and html');
  const h = c.opts.headers;
  ok(h['x-amz-date'] === '20261222T130728Z', 'date header is the signing time');
  ok(/^AWS4-HMAC-SHA256 Credential=AKIATESTKEY\/20261222\/eu-west-1\/ses\/aws4_request, SignedHeaders=content-type;host;x-amz-date, Signature=[0-9a-f]{64}$/.test(h.authorization), 'authorization header has the right shape');
  ok(!JSON.stringify(h).includes('test-secret-value') && !c.opts.body.includes('test-secret-value'), 'the secret key is never sent');
  const a = signV4({method: 'POST', host: 'h', path: '/p', region: 'r', body: '{}', accessKeyId: 'k', secretAccessKey: 's', now: new Date('2026-01-01T00:00:00Z')});
  const b = signV4({method: 'POST', host: 'h', path: '/p', region: 'r', body: '{}', accessKeyId: 'k', secretAccessKey: 's', now: new Date('2026-01-01T00:00:00Z')});
  const d = signV4({method: 'POST', host: 'h', path: '/p', region: 'r', body: '{"x":1}', accessKeyId: 'k', secretAccessKey: 's', now: new Date('2026-01-01T00:00:00Z')});
  ok(a.authorization === b.authorization && a.authorization !== d.authorization, 'signature is stable and depends on the body');
  const tok = signV4({method: 'POST', host: 'h', path: '/p', region: 'r', body: '{}', accessKeyId: 'k', secretAccessKey: 's', sessionToken: 'tok', now: new Date('2026-01-01T00:00:00Z')});
  ok(tok['x-amz-security-token'] === 'tok' && tok.authorization.includes('x-amz-security-token'), 'session token is signed when present');

  const fail = createMailer({env: FULL, fetchImpl: async () => ({ok: false, status: 403, json: async () => ({})})});
  const fr = await fail.send({to: 'a@b.co', subject: 's', text: 't'});
  ok(fr.ok === false && fr.error === 'ses_http_403', 'an SES error is returned as a code');
  const net = createMailer({env: FULL, fetchImpl: async () => { throw new Error('connect ECONNREFUSED 10.0.0.1'); }});
  const nr = await net.send({to: 'a@b.co', subject: 's', text: 't'});
  ok(nr.ok === false && nr.error === 'ses_network' && !JSON.stringify(nr).includes('10.0.0.1'), 'a network error is returned as a code without details');
  let threw = false; try { sesTransport({region: 'r'}); } catch { threw = true; }
  ok(threw, 'ses transport refuses incomplete settings');
}

console.log('-- password reset text');
{
  const en = passwordResetEmail({lang: 'en', name: 'Sara <b>', link: 'https://example.com/reset?t=abc&x=1', minutes: 30});
  const ar = passwordResetEmail({lang: 'ar', name: 'سارة', link: 'https://example.com/reset?t=abc'});
  ok(en.subject === 'Reset your password' && en.text.includes('https://example.com/reset?t=abc&x=1') && en.text.includes('30 minutes'), 'English text has the link and the time');
  ok(/[\u0600-\u06FF]/.test(ar.subject) && ar.html.includes('dir="rtl"') && ar.text.includes('30'), 'Arabic text is right-to-left and complete');
  ok(!en.html.includes('<b>') && en.html.includes('&lt;b&gt;'), 'the name is escaped in html');
  ok(en.html.includes('x=1') && en.html.includes('&amp;') === true, 'the link is escaped in html');
  let bad = 0; for (const l of ['javascript:alert(1)', 'ftp://x/y', '', 'not a url']) { try { passwordResetEmail({link: l}); } catch { bad++; } }
  ok(bad === 4, 'only http and https links are accepted');
  ok(passwordResetEmail({lang: 'xx', link: 'https://a.b/c'}).html.includes('dir="rtl"'), 'unknown language falls back to Arabic');
}

console.log(failures ? `\n${failures} FAILED` : '\nAll email tests passed.');
process.exit(failures ? 1 : 0);
