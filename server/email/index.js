// Email sending. Off by default: EMAIL_PROVIDER must be set to "ses" and the SES settings must be complete.
// Callers use mailer.send(...). It never throws and never logs addresses or keys; it returns {ok, ...}.
import {sesTransport} from './ses.js';

const ADDRESS = /^[^\s<>"',;\r\n]+@[^\s<>"',;\r\n]+\.[^\s<>"',;\r\n]+$/;
export const isEmailAddress = s => typeof s === 'string' && s.length <= 254 && ADDRESS.test(s);

// Returns {ok:true} when the settings are complete, else {ok:false, missing:[...]}.
export function emailConfigStatus(env = process.env) {
  const provider = String(env.EMAIL_PROVIDER || '').toLowerCase();
  if (!provider) return {ok: false, provider: 'off', missing: []};
  if (provider !== 'ses') return {ok: false, provider, missing: ['EMAIL_PROVIDER must be "ses"']};
  const need = {EMAIL_FROM: env.EMAIL_FROM, SES_REGION: env.SES_REGION || env.AWS_REGION, AWS_ACCESS_KEY_ID: env.AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY: env.AWS_SECRET_ACCESS_KEY};
  const missing = Object.keys(need).filter(k => !need[k]);
  if (need.EMAIL_FROM && !isEmailAddress(need.EMAIL_FROM)) missing.push('EMAIL_FROM is not an address');
  return {ok: missing.length === 0, provider, missing};
}

export function createMailer({env = process.env, transport = null, fetchImpl, now} = {}) {
  let t = transport;
  const status = emailConfigStatus(env);
  if (!t && status.ok) {
    t = sesTransport({region: env.SES_REGION || env.AWS_REGION, accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, sessionToken: env.AWS_SESSION_TOKEN || '', from: env.EMAIL_FROM, fetchImpl, now});
  }
  return {
    enabled: !!t,
    status,
    async send({to, subject, text, html = ''}) {
      if (!t) return {ok: false, skipped: true, error: 'email_off'};
      if (!isEmailAddress(to)) return {ok: false, error: 'bad_address'};
      const subj = String(subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
      if (!subj || !String(text || '').trim()) return {ok: false, error: 'empty_message'};
      try { return await t.send({to, subject: subj, text: String(text), html: String(html || '')}); }
      catch { return {ok: false, error: 'transport_error'}; }
    }
  };
}
