'use strict';

// ----------------------------------------------------------------------------
// Friends: requests by username, accept/decline/cancel/remove, online status,
// and invites to live games. Notifications go out over the live event stream.
// Data lives on each user: friends[], friendReqIn[], friendReqOut[] (lowercase keys).
// ----------------------------------------------------------------------------

const MAX_FRIENDS = 100;
const MAX_PENDING = 50;
const INVITE_COOLDOWN_MS = 20000;
const INVITE_GAMES = new Set(['livecrash', 'liveroulette', 'liveblackjack', 'liveholdem']);

function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }

function ensure(u) {
  if (!Array.isArray(u.friends)) u.friends = [];
  if (!Array.isArray(u.friendReqIn)) u.friendReqIn = [];
  if (!Array.isArray(u.friendReqOut)) u.friendReqOut = [];
  return u;
}

function createFriends({ db, getLive }) {
  const users = () => db.data.users;
  const keyOf = (u) => u.username.toLowerCase();
  const pub = (u) => ({ username: u.username, avatar: u.avatar, level: u.level || 1 });
  const drop = (arr, k) => { const i = arr.indexOf(k); if (i >= 0) arr.splice(i, 1); };
  const add = (arr, k) => { if (!arr.includes(k)) arr.push(k); };
  const lastInvite = new Map();

  function find(name) {
    if (typeof name !== 'string' || !/^[A-Za-z0-9_]{3,16}$/.test(name.trim())) throw err('Enter a valid username (3–16 letters, numbers or underscores).');
    const u = users()[name.trim().toLowerCase()];
    if (!u) throw err('No player with that username.', 404);
    return ensure(u);
  }
  const isOnline = (k) => { const live = getLive(); return live ? live.isOnline(k) : false; };
  function notify(target, ev, from) {
    const live = getLive();
    if (live) live.notify(keyOf(target), { type: 'friends', ev, from: pub(from), requests: target.friendReqIn.length });
  }

  function list(u) {
    ensure(u);
    const resolve = (keys) => keys.map((k) => users()[k]).filter(Boolean);
    return {
      friends: resolve(u.friends)
        .map((f) => ({ ...pub(f), online: isOnline(keyOf(f)) }))
        .sort((a, b) => b.online - a.online || a.username.localeCompare(b.username)),
      incoming: resolve(u.friendReqIn).map(pub),
      outgoing: resolve(u.friendReqOut).map(pub),
    };
  }

  function accept(u, name) {
    ensure(u);
    const t = find(name);
    const me = keyOf(u), tk = keyOf(t);
    if (!u.friendReqIn.includes(tk)) throw err('No friend request from that player.');
    if (u.friends.length >= MAX_FRIENDS) throw err(`You can have up to ${MAX_FRIENDS} friends.`);
    if (t.friends.length >= MAX_FRIENDS) throw err(`${t.username}'s friends list is full.`);
    drop(u.friendReqIn, tk); drop(u.friendReqOut, tk);
    drop(t.friendReqIn, me); drop(t.friendReqOut, me);
    add(u.friends, tk); add(t.friends, me);
    notify(t, 'accepted', u);
    return { status: 'friends', user: pub(t) };
  }

  function request(u, name) {
    ensure(u);
    const t = find(name);
    const me = keyOf(u), tk = keyOf(t);
    if (tk === me) throw err("You can't add yourself.");
    if (u.friends.includes(tk)) throw err(`You're already friends with ${t.username}.`);
    if (u.friendReqIn.includes(tk)) return accept(u, t.username); // they already asked you: just become friends
    if (u.friendReqOut.includes(tk)) throw err(`You already sent ${t.username} a request.`);
    if (u.friends.length >= MAX_FRIENDS) throw err(`You can have up to ${MAX_FRIENDS} friends.`);
    if (u.friendReqOut.length >= MAX_PENDING) throw err('You have too many pending requests. Cancel some first.');
    if (t.friendReqIn.length >= MAX_PENDING) throw err(`${t.username} has too many pending requests right now.`);
    add(u.friendReqOut, tk);
    add(t.friendReqIn, me);
    notify(t, 'request', u);
    return { status: 'sent', user: pub(t) };
  }

  function decline(u, name) {
    ensure(u);
    const t = find(name);
    drop(u.friendReqIn, keyOf(t));
    drop(t.friendReqOut, keyOf(u));
    return { ok: true };
  }

  function cancel(u, name) {
    ensure(u);
    const t = find(name);
    drop(u.friendReqOut, keyOf(t));
    drop(t.friendReqIn, keyOf(u));
    notify(t, 'update', u);
    return { ok: true };
  }

  function remove(u, name) {
    ensure(u);
    const t = find(name);
    if (!u.friends.includes(keyOf(t))) throw err(`${t.username} isn't on your friends list.`);
    drop(u.friends, keyOf(t));
    drop(t.friends, keyOf(u));
    notify(t, 'update', u);
    return { ok: true };
  }

  function invite(u, name, game) {
    ensure(u);
    const t = find(name);
    const me = keyOf(u), tk = keyOf(t);
    if (!u.friends.includes(tk)) throw err('You can only invite friends.');
    if (!INVITE_GAMES.has(game)) throw err('Unknown game.');
    if (!isOnline(tk)) throw err(`${t.username} is offline right now.`);
    const k = `${me}>${tk}`;
    if (Date.now() - (lastInvite.get(k) || 0) < INVITE_COOLDOWN_MS) throw err(`You just invited ${t.username}. Give them a moment.`);
    lastInvite.set(k, Date.now());
    getLive().notify(tk, { type: 'invite', game, from: pub(u) });
    return { ok: true };
  }
  setInterval(() => { const now = Date.now(); for (const [k, t] of lastInvite) if (now - t > INVITE_COOLDOWN_MS) lastInvite.delete(k); }, 60000).unref();

  return { list, request, accept, decline, cancel, remove, invite, ensure, pendingCount: (u) => (u.friendReqIn || []).length };
}

module.exports = createFriends;
module.exports.ensure = ensure;
