// Shared rate limiter.
//   consume(key, limit, windowMs) -> {allowed, remaining, retryAfterMs}
// Backends:
//   memory (default): per-process fixed window. Fine for one instance; resets on restart.
//   redis  (REDIS_URL): atomic INCR + PEXPIRE fixed window, shared by every app instance and
//          surviving restarts. If Redis becomes unreachable the limiter falls back to the in-process window of
//          that instance and reports it via status(). The limit STILL APPLIES (login, password reset, webhook and
//          every other route): it is never "unlimited". shortcut: the fallback is per instance, so N instances
//          allow up to N times the limit until Redis returns; make it stricter only if that matters.
import {createClient} from 'redis';
import {isIPv6} from 'node:net';

// The key a client address is counted under. An IPv4 address is its own bucket; an IPv4-mapped IPv6 address counts as
// that IPv4 address; any other IPv6 address counts as its /64 (the first four groups), because one customer normally
// holds a whole /64 and could otherwise get a fresh key for every request.
export function ipBucket(ip) {
  let s = String(ip || 'local').trim().split('%')[0].toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (mapped) return mapped[1];
  if (!isIPv6(s) || s.includes('.')) return s.slice(0, 64);
  const [head, tail = ''] = s.split('::'), h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const groups = s.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  if (groups.length !== 8) return s.slice(0, 64);
  return groups.slice(0, 4).map(g => g.padStart(4, '0')).join(':') + '::/64';
}

// RATE_LIMIT_PREFIX namespaces keys (e.g. per environment: staging vs production sharing one Redis, or isolated test runs).
export function createRateLimiter({redisUrl = process.env.REDIS_URL, prefix = (process.env.RATE_LIMIT_PREFIX || 'usam') + ':rl:'} = {}) {
  const mem = new Map();
  let client, connecting, degraded = false;

  function memConsume(key, limit, windowMs) {
    const now = Date.now();
    let v = mem.get(key);
    if (!v || now >= v.reset) { v = {n: 0, reset: now + windowMs}; mem.set(key, v); }
    v.n++;
    if (mem.size > 50000) for (const [k, x] of mem) if (now >= x.reset) mem.delete(k);
    return {allowed: v.n <= limit, remaining: Math.max(0, limit - v.n), retryAfterMs: Math.max(0, v.reset - now)};
  }

  const CONNECT_WAIT_MS = Number(process.env.RATELIMIT_CONNECT_WAIT_MS || 1000);
  const COOLDOWN_MS = 5000;
  let coolUntil = 0;

  async function connect() {
    if (!redisUrl) return null;
    if (client?.isReady) return client;
    // While Redis is known-down, skip straight to memory instead of making every request wait.
    if (Date.now() < coolUntil) return null;
    if (!client) {
      client = createClient({url: redisUrl, socket: {connectTimeout: 2000, reconnectStrategy: r => Math.min(r * 200, 3000)}});
      client.on('error', () => { degraded = true; });
      client.on('ready', () => { degraded = false; coolUntil = 0; });
      // connect() never settles while reconnectStrategy keeps retrying, so never await it unbounded.
      connecting = client.connect().catch(() => { degraded = true; }).finally(() => { connecting = null; });
    }
    await Promise.race([connecting ?? Promise.resolve(), new Promise(r => setTimeout(r, CONNECT_WAIT_MS))]);
    if (client.isReady) return client;
    degraded = true;
    coolUntil = Date.now() + COOLDOWN_MS;
    return null;
  }

  async function consume(key, limit, windowMs) {
    const c = redisUrl ? await connect() : null;
    if (!c) return memConsume(key, limit, windowMs);
    try {
      const k = prefix + key;
      const n = await c.incr(k);
      if (n === 1) await c.pExpire(k, windowMs);
      let ttl = await c.pTTL(k);
      if (ttl < 0) { await c.pExpire(k, windowMs); ttl = windowMs; } // self-heal a key lost its expiry
      return {allowed: n <= limit, remaining: Math.max(0, limit - n), retryAfterMs: ttl};
    } catch {
      degraded = true;
      return memConsume(key, limit, windowMs);
    }
  }

  // Gives one hit back (a call that failed must not count). The window itself stays.
  async function refund(key) {
    const c = redisUrl ? await connect() : null;
    if (c) { try { if (Number(await c.get(prefix + key)) > 0) await c.decr(prefix + key); return; } catch { degraded = true; } }
    const v = mem.get(key); if (v?.n > 0) v.n--;
  }

  // Read the current count for a key without incrementing it. `allowed` = another hit would still fit.
  async function peek(key, limit, windowMs) {
    const c = redisUrl ? await connect() : null;
    if (c) {
      try {
        const n = Number(await c.get(prefix + key)) || 0;
        const ttl = await c.pTTL(prefix + key);
        return {allowed: n < limit, remaining: Math.max(0, limit - n), retryAfterMs: ttl > 0 ? ttl : 0};
      } catch { degraded = true; }
    }
    const v = mem.get(key), now = Date.now();
    const n = v && now < v.reset ? v.n : 0;
    return {allowed: n < limit, remaining: Math.max(0, limit - n), retryAfterMs: v && now < v.reset ? v.reset - now : 0};
  }

  // Express middleware factory.
  function middleware({limit, windowMs, key = req => req.ip || 'local', name = 'rl', message = 'Please slow down and try again.'}) {
    return async (req, res, next) => {
      const r = await consume(`${name}:${key(req)}`, limit, windowMs);
      res.setHeader('RateLimit-Remaining', String(r.remaining));
      if (!r.allowed) {
        res.setHeader('Retry-After', String(Math.ceil(r.retryAfterMs / 1000)));
        return res.status(429).json({error: message});
      }
      next();
    };
  }

  const status = () => ({backend: redisUrl ? 'redis' : 'memory', degraded: redisUrl ? degraded || !client?.isReady : false});
  async function close() {
    if (!client) return;
    try { client.removeAllListeners(); client.on('error', () => {}); } catch {}
    try { await Promise.race([client.disconnect(), new Promise(r => setTimeout(r, 500))]); } catch {}
  }
  return {consume, refund, peek, middleware, status, close};
}
