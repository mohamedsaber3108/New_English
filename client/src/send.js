// SHC-4: the one gate for optional sends. Every analytics send (the usage events at /api/events, or any later beacon
// or analytics fetch) must go through sendOptional(); tests/consent.test.mjs fails if /api/events, sendBeacon or an
// events fetch appears in any other client file. It returns false and sends nothing unless hasConsent(purpose).
// The request carries X-Consent-Analytics: 1, which the server requires before it stores an event. A beacon cannot set
// that header, so the gate uses fetch with keepalive instead (it still completes when the page closes).
//
// Speech is not analytics: the learner starts it with a voice button. It is kept outside this gate and guarded by
// fromUserGesture() instead, so read-aloud and voice typing start only from a click (or key press) handler.
import {hasConsent} from './consent.js';

export const OPTIONAL_PURPOSES = ['analytics'];

export function sendOptional(purpose, payload) {
  if (!OPTIONAL_PURPOSES.includes(purpose) || !hasConsent(purpose)) return false;
  try {
    fetch('/api/events', {method: 'POST', credentials: 'same-origin', keepalive: true, headers: {'Content-Type': 'application/json', 'X-Consent-Analytics': '1'}, body: JSON.stringify(payload)}).catch(() => {});
    return true;
  } catch { return false; }
}

// True only while the page has transient user activation (inside a click or key handler, or just after). Browsers
// without navigator.userActivation (older Safari and Firefox) are allowed through: there the call sites are the guard,
// and every one of them is an onClick handler.
export const fromUserGesture = () => { const ua = globalThis.navigator?.userActivation; return ua ? ua.isActive === true : true; };
