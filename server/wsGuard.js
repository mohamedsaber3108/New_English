// Guards for the practice-room WebSocket (server/index.js). Pure, so they can be tested without starting the server.
import {ipBucket} from './ratelimit.js';

// A browser always sends Origin on a WebSocket request. It must name this site (same host as the request); a page on
// another site is refused, so it cannot open a socket that carries the learner's cookie. A client without an Origin
// (a script, a test) is allowed here: it carries no browser cookie of another site.
export const wsOriginOk = (origin, host) => {
  if (!origin) return true;
  try { return new URL(origin).host === String(host || ''); } catch { return false; }
};

// The address a socket is counted under. Behind the nginx proxy on this machine the real client is the LAST entry that
// nginx appended to X-Forwarded-For (earlier entries can be forged by the client); a direct connection uses its own address.
export const wsAddress = req => {
  const xf = String(req.headers?.['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean);
  const direct = req.socket?.remoteAddress || 'local';
  return ipBucket(/^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(direct) && xf.length ? xf[xf.length - 1] : direct);
};
