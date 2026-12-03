// ADM-11: the only way the browser sends a usage event. track() sends nothing unless the visitor chose "السماح بالقياس"
// (localStorage 'usam.language.consent' === 'analytics'); the server also refuses events without consent: 'analytics'.
// track() is not wired to any screen yet: a screen that wants a metric calls it with a catalog name (server/events.js).
// recordConsent() is wired to the privacy banner (PortalExtras.jsx ConsentBanner).
export const CONSENT_KEY = 'usam.language.consent';

export function hasAnalyticsConsent(storage = globalThis.localStorage) {
  try { return storage?.getItem(CONSENT_KEY) === 'analytics'; } catch { return false; }
}

// The privacy choice itself ('necessary' or 'analytics'), sent once when the visitor picks it, for either choice, so the
// opt-in share counts both. No cookie is sent and the server stores it without a user id.
export function recordConsent(choice, {fetchFn = globalThis.fetch} = {}) {
  if (!['necessary', 'analytics'].includes(choice) || typeof fetchFn !== 'function' || import.meta.env?.VITE_STATIC_PREVIEW === 'true') return null;
  return fetchFn('/api/events', {method: 'POST', headers: {'Content-Type': 'application/json'}, credentials: 'omit', keepalive: true, body: JSON.stringify({name: 'consent', meta: {choice}, path: '/'})}).catch(() => null);
}

// Returns the request promise when sent, or null when not sent (no consent, or no fetch).
export function track(name, meta = {}, {storage = globalThis.localStorage, fetchFn = globalThis.fetch, path = globalThis.location ? location.pathname + location.hash : '/'} = {}) {
  if (!hasAnalyticsConsent(storage) || typeof fetchFn !== 'function') return null;
  return fetchFn('/api/events', {method: 'POST', headers: {'Content-Type': 'application/json'}, keepalive: true, body: JSON.stringify({name, meta, path, consent: 'analytics'})}).catch(() => null);
}
