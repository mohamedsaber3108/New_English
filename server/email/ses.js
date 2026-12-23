// Amazon SES v2 transport. No SDK: one signed HTTPS call (AWS Signature V4) to the SES v2 SendEmail API.
// The fetch function and the clock are injectable so tests never touch the network.
import {createHash, createHmac} from 'node:crypto';

const sha256hex = s => createHash('sha256').update(s, 'utf8').digest('hex');
const hmac = (key, s) => createHmac('sha256', key).update(s, 'utf8').digest();

export function signV4({method, host, path, region, service = 'ses', body, accessKeyId, secretAccessKey, sessionToken, now = new Date()}) {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // 20261222T130728Z
  const day = amzDate.slice(0, 8);
  const headers = {'content-type': 'application/json', host, 'x-amz-date': amzDate};
  if (sessionToken) headers['x-amz-security-token'] = sessionToken;
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map(n => `${n}:${headers[n]}\n`).join('');
  const signedHeaders = names.join(';');
  const canonical = [method, path, '', canonicalHeaders, signedHeaders, sha256hex(body)].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonical)].join('\n');
  const kDate = hmac('AWS4' + secretAccessKey, day);
  const kSigning = hmac(hmac(hmac(kDate, region), service), 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(toSign, 'utf8').digest('hex');
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return headers;
}

export function sesTransport({region, accessKeyId, secretAccessKey, sessionToken = '', from, fetchImpl = globalThis.fetch, now = () => new Date(), timeoutMs = 8000}) {
  if (!region || !accessKeyId || !secretAccessKey || !from) throw new Error('SES needs region, access key, secret key and a From address');
  const host = `email.${region}.amazonaws.com`;
  const path = '/v2/email/outbound-emails';
  return {
    name: 'ses',
    async send({to, subject, text, html}) {
      const content = {Subject: {Data: subject, Charset: 'UTF-8'}, Body: {Text: {Data: text, Charset: 'UTF-8'}}};
      if (html) content.Body.Html = {Data: html, Charset: 'UTF-8'};
      const body = JSON.stringify({FromEmailAddress: from, Destination: {ToAddresses: [to]}, Content: {Simple: content}});
      const headers = signV4({method: 'POST', host, path, region, body, accessKeyId, secretAccessKey, sessionToken, now: now()});
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const res = await fetchImpl(`https://${host}${path}`, {method: 'POST', headers, body, signal: ctl.signal});
        if (!res.ok) return {ok: false, status: res.status, error: 'ses_http_' + res.status};
        const data = await res.json().catch(() => ({}));
        return {ok: true, messageId: data.MessageId || ''};
      } catch (e) {
        return {ok: false, error: e?.name === 'AbortError' ? 'ses_timeout' : 'ses_network'};
      } finally { clearTimeout(timer); }
    }
  };
}
