// ADM-11: the only way the browser sends a usage event. It sends nothing unless the visitor chose "السماح بالقياس"
// (localStorage 'usam.language.consent' === 'analytics'); the server also refuses events without consent: 'analytics'.
// Not wired to any screen yet: a screen that wants a metric calls track() with a catalog name (server/events.js).
export const CONSENT_KEY = 'usam.language.consent';

export function hasAnalyticsConsent(storage = globalThis.localStorage) {
  try { return storage?.getItem(CONSENT_KEY) === 'analytics'; } catch { return false; }
}

// Returns the request promise when sent, or null when not sent (no consent, or no fetch).
export function track(name, meta = {}, {storage = globalThis.localStorage, fetchFn = globalThis.fetch, path = globalThis.location ? location.pathname + location.hash : '/'} = {}) {
  if (!hasAnalyticsConsent(storage) || typeof fetchFn !== 'function') return null;
  return fetchFn('/api/events', {method: 'POST', headers: {'Content-Type': 'application/json'}, keepalive: true, body: JSON.stringify({name, meta, path, consent: 'analytics'})}).catch(() => null);
}
