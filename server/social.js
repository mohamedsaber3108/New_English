// C14: friends and seven-day duels. A friend code is random and shareable, so no email address is needed to add
// someone. A duel is an XP race over seven days: scores are summed from server-recorded learning activities, never
// written by the browser. Names shown to other learners are first name plus an initial, never an email or phone.
import {randomInt, randomUUID} from 'node:crypto';
import {learnerDay} from './learning.js';

const DAY = 86400000;
export const DUEL_DAYS = 7;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0 or 1: codes are read aloud and typed by hand
export const newCode = (pick = randomInt) => Array.from({length: 8}, () => ALPHABET[pick(ALPHABET.length)]).join('');
export const cleanCode = code => String(code || '').toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 8);
export const shortName = name => {
  const p = String(name || '').replace(/[<>\u0000-\u001f\u007f]/g, '').trim().split(/\s+/).filter(Boolean);
  const first = (p[0] || 'Learner').includes('@') ? 'Learner' : p[0]; // never show an email used as a name
  return (first.slice(0, 16) + (p[1] && !p[1].includes('@') ? ' ' + p[1][0].toUpperCase() + '.' : '')).trim();
};
// Monday of the current Cairo week, matching the league's week (server/stage3/service.js).
export function weekWindow(now = Date.now()) {
  const d = new Date(learnerDay(now) + 'T12:00:00Z'), dow = (d.getUTCDay() + 6) % 7;
  const start = new Date(d.getTime() - dow * DAY).toISOString().slice(0, 10);
  return {start, end: new Date(Date.parse(start + 'T12:00:00Z') + 7 * DAY).toISOString().slice(0, 10)};
}
const bad = (status, message) => Object.assign(Error(message), {status});

export function createSocial(repo) {
  const S = repo.social;

  async function ensureCode(db, userId) {
    const existing = await S.code(db, userId);
    if (existing) return existing;
    for (let i = 0; i < 6; i++) {
      const code = await db.tx(q => S.insertCode(q, userId, newCode()));
      if (code) return code;
    }
    throw bad(503, 'Could not make a friend code. Try again.');
  }
  async function rotateCode(db, userId) {
    for (let i = 0; i < 6; i++) {
      const code = await db.tx(q => S.rotateCode(q, userId, newCode()));
      if (code) return code;
    }
    throw bad(503, 'Could not make a friend code. Try again.');
  }

  // The code's owner asked to be friends. A reverse pending request means both want it, so it is accepted at once.
  async function requestFriend(db, userId, rawCode) {
    const code = cleanCode(rawCode);
    if (code.length !== 8) throw bad(400, 'Enter the 8-character friend code.');
    const target = await S.userByCode(db, code);
    if (!target) throw bad(404, 'No learner has that code.');
    if (target.id === userId) throw bad(400, 'That is your own code. Share it with a friend.');
    return db.tx(async t => {
      let pair = await S.pair(t, userId, target.id);
      if (!pair) {
        const created = await S.insertRequest(t, userId, target.id);
        if (!created) pair = await S.pair(t, userId, target.id); // a concurrent request won the race
        else return {status: 'pending', name: shortName(target.name)};
      }
      if (!pair) throw bad(503, 'Could not send the request. Try again.');
      if (pair.status === 'accepted') throw bad(409, 'You are already friends.');
      if (pair.status === 'pending') {
        if (pair.requesterId === userId) return {status: 'pending', already: true, name: shortName(target.name)};
        const accepted = await S.respond(t, pair.id, userId, 'accepted');
        if (!accepted) throw bad(409, 'The request changed. Try again.');
        return {status: 'accepted', name: shortName(target.name)};
      }
      // A decline is a no for a week; it does not become an open invitation to keep asking.
      if (pair.respondedAt && Date.parse(pair.respondedAt) > Date.now() - 7 * DAY) throw bad(429, 'This learner declined recently. Try again later.');
      await S.reopenRequest(t, pair.id, userId, target.id);
      return {status: 'pending', name: shortName(target.name)};
    });
  }

  async function respond(db, userId, requestId, accept) {
    const id = Number(requestId);
    if (!Number.isInteger(id) || id <= 0) throw bad(400, 'Invalid request.');
    const row = await S.respond(db, id, userId, accept ? 'accepted' : 'declined');
    if (!row) throw bad(404, 'That request is no longer waiting.');
    return {status: row.status};
  }

  async function duelView(db, userId, d, now = Date.now()) {
    const otherId = d.challengerId === userId ? d.opponentId : d.opponentId === userId ? d.challengerId : null;
    if (!otherId) throw bad(404, 'Duel not found.');
    const name = shortName(await S.userName(db, otherId));
    const xp = await S.xpForUsers(db, [userId, otherId], new Date(d.startsAt).toISOString(), new Date(d.endsAt).toISOString());
    const me = xp[userId] || 0, them = xp[otherId] || 0, active = now < d.endsAt;
    return {id: d.id, opponent: {id: otherId, name}, startsAt: d.startsAt, endsAt: d.endsAt, me, them, active,
      winner: active ? null : me === them ? 'draw' : me > them ? 'me' : 'them'};
  }

  // Locks the accepted friendship row, so two concurrent challenge clicks cannot create two active duels.
  async function challenge(db, userId, friendId, now = Date.now()) {
    if (typeof friendId !== 'string' || !friendId || friendId.length > 64) throw bad(400, 'Choose a friend.');
    const duel = await db.tx(async t => {
      const pair = await S.pairForUpdate(t, userId, friendId);
      if (!pair || pair.status !== 'accepted' || (pair.requesterId !== userId && pair.addresseeId !== userId)) throw bad(404, 'That learner is not your friend yet.');
      if (await S.activeDuel(t, userId, friendId, now)) throw bad(409, 'You already have a duel running with this friend.');
      const d = {id: randomUUID(), challengerId: userId, opponentId: friendId, startsAt: now, endsAt: now + DUEL_DAYS * DAY};
      await S.createDuel(t, d);
      return d;
    });
    return duelView(db, userId, duel, now);
  }

  async function status(db, userId, now = Date.now()) {
    const code = await ensureCode(db, userId), week = weekWindow(now);
    const [friends, incoming, outgoing, duels] = await Promise.all([S.friends(db, userId), S.incoming(db, userId), S.outgoing(db, userId), S.duelsFor(db, userId, 8)]);
    const xp = await S.xpForDays(db, friends.map(f => f.id), week.start, week.end);
    return {
      code,
      weekStart: week.start,
      friends: friends.map(f => ({id: f.id, name: shortName(f.name), weekXp: xp[f.id] || 0})),
      incoming: incoming.map(r => ({id: r.id, name: shortName(r.name)})),
      outgoing: outgoing.map(r => ({id: r.id, name: shortName(r.name)})),
      duels: await Promise.all(duels.map(d => duelView(db, userId, d, now))),
    };
  }

  async function removeFriend(db, userId, friendId, now = Date.now()) {
    if (typeof friendId !== 'string' || !friendId) throw bad(400, 'Choose a friend.');
    return db.tx(async t => {
      const ok = await S.remove(t, userId, friendId);
      if (!ok) throw bad(404, 'That learner is not your friend.');
      await S.cancelDuels(t, userId, friendId, now);
      return {ok: true};
    });
  }
  async function cancelRequest(db, userId, requestId) {
    const id = Number(requestId);
    if (!Number.isInteger(id) || id <= 0) throw bad(400, 'Invalid request.');
    if (!await S.cancelRequest(db, id, userId)) throw bad(404, 'That request is no longer waiting.');
    return {ok: true};
  }

  return {ensureCode, rotateCode, requestFriend, respond, challenge, status, duelView, removeFriend, cancelRequest};
}