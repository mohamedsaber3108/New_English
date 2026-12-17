// Password hashing shared by learner accounts, admin accounts and CLI scripts.
// scrypt N=2^17, r=8, p=1, 64-byte key, 16-byte random salt. Stored as "salt:hash" (hex).
import {randomBytes, timingSafeEqual, scrypt as scryptCb} from 'node:crypto';
import {promisify} from 'node:util';

const scryptRaw = promisify(scryptCb);
const PARAMS = {N: 1 << 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024};

// Each scrypt run holds about 128 MiB and a worker thread for a few hundred milliseconds. At most SCRYPT_CONCURRENCY run at
// once (default 4); up to SCRYPT_QUEUE (default 64) wait their turn; more than that is refused with a 503 so a flood of
// hash requests cannot use all memory or block the rest of the server.
const concurrency = () => Math.max(1, Number(process.env.SCRYPT_CONCURRENCY) || 4);
const queueMax = () => { const raw = process.env.SCRYPT_QUEUE, n = Number(raw); return raw !== undefined && raw !== '' && Number.isFinite(n) && n >= 0 ? n : 64; };
const PRIORITY_QUEUE = 16;
let running = 0, priorityWaiting = 0; const waiting = [];
let started = 0;
export const scryptStats = () => ({running, waiting: waiting.length, started});
// priority (administrator sign-in): never refused for a full queue, and goes to the front of the line.
async function scrypt(args, {priority = false} = {}) {
  started++;
  if (running >= concurrency()) {
    // A priority waiter goes to the front, but only 16 may wait at once: administrator sign-in is reachable without an
    // account, so it must not become a way around the cap.
    if (priority ? priorityWaiting >= PRIORITY_QUEUE : waiting.length >= queueMax()) throw Object.assign(new Error('The server is busy. Try again in a moment.'), {status: 503, busy: true});
    if (priority) priorityWaiting++;
    try { await new Promise(resolve => priority ? waiting.unshift(resolve) : waiting.push(resolve)); } finally { if (priority) priorityWaiting--; }
  } else running++;
  try { return await scryptRaw(...args); }
  finally { const next = waiting.shift(); if (next) next(); else running--; }
}

export async function passwordHash(password, opts) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt([password, Buffer.from(salt, 'hex'), 64, PARAMS], opts);
  return `${salt}:${derived.toString('hex')}`;
}

export async function checkPassword(password, stored, opts) {
  const [salt, expected] = String(stored || '').split(':');
  if (!salt || !expected) return false;
  const derived = await scrypt([String(password), Buffer.from(salt, 'hex'), 64, PARAMS], opts);
  const a = Buffer.from(derived.toString('hex')), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// A real hash of a random password, used to spend the same scrypt time when an account does not exist
// (prevents account enumeration through response timing).
let dummy;
export async function dummyCheck(password, opts) {
  dummy ??= await passwordHash(randomBytes(16).toString('hex'), opts);
  await checkPassword(password, dummy, opts);
  return false;
}

export const PASSWORD_MIN = 12, PASSWORD_MAX = 128;
export const validPassword = p => typeof p === 'string' && p.length >= PASSWORD_MIN && p.length <= PASSWORD_MAX;
