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

// The admission check for a new room socket: Origin first, then the per-address count. It closes the socket itself and
// returns false when it refuses; when it admits, the count drops again as soon as the socket closes.
// Origin is compared with the Host the browser used (host and port): a site on a non-default port works the same way.
// shortcut: the count is per process; with several app instances the cap is per instance.
export function createRoomGuard({max = 100} = {}) {
  const held = new Map();
  return {
    held: () => new Map(held),
    admit(ws, req) {
      if (!wsOriginOk(req.headers?.origin, req.headers?.host)) { ws.close(1008, 'Wrong origin'); return false; }
      const addr = wsAddress(req), n = held.get(addr) || 0;
      if (n >= max) { ws.close(1013, 'Too many connections'); return false; }
      held.set(addr, n + 1);
      ws.once('close', () => { const m = (held.get(addr) || 1) - 1; if (m <= 0) held.delete(addr); else held.set(addr, m); });
      return true;
    }
  };
}
