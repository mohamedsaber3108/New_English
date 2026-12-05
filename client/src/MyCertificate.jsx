// FEA-15: the learner's "My certificate" panel on the Progress page (only when /api/health says certificates: true).
// Issues the certificate from the latest placement result, then opens its print page ("Save as PDF").
import React, {useState} from 'react';
import {CERTIFICATE_TEXT as T} from './certificateText.js';

const Both = ({t, as: Tag = 'span'}) => <Tag><span lang="en" dir="ltr">{t.en}</span> <span lang="ar" dir="rtl">{t.ar}</span></Tag>;

export default function MyCertificate() {
  const [shareName, setShareName] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState(null), [cert, setCert] = useState(null);
  const get = async () => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fetch('/api/customer/certificates', {method: 'POST', headers: {'Content-Type': 'application/json'}, credentials: 'same-origin', body: JSON.stringify({shareName})});
      const d = await r.json().catch(() => ({}));
      if (r.ok) setCert(d);
      else setMsg(r.status === 409 ? T.noResult : T.failed);
    } catch { setMsg(T.failed); }
    setBusy(false);
  };
  return <section className="my-certificate" aria-labelledby="my-certificate-title">
    <h2 id="my-certificate-title"><Both t={T.myCertificate}/></h2>
    <Both as="p" t={T.intro}/>
    <label className="my-certificate-share"><input type="checkbox" checked={shareName} onChange={e => setShareName(e.target.checked)}/> <Both t={T.shareName}/></label>
    <Both as="p" t={T.privacy}/>
    <button type="button" onClick={get} aria-disabled={busy ? 'true' : 'false'} className="my-certificate-get"><Both t={T.get}/></button>
    {cert && <p><a href={cert.printUrl} target="_blank" rel="noopener" className="my-certificate-open" data-number={cert.certificate.number}><Both t={T.open}/></a></p>}
    {msg && <div role="status" className="my-certificate-msg"><Both as="p" t={msg}/></div>}
  </section>;
}
