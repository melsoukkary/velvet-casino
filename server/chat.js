'use strict';
const crypto = require('crypto');
const { look } = require('./shop');
const vip = require('./vip');

// ----------------------------------------------------------------------------
// Live chat: one public room for every player, on every page.
// Players type whatever they like: there is no word filter (the owner's choice). What it does have:
//  - a short cooldown and a length cap, so nobody can flood the room;
//  - shared rounds, taken from the player's own history so they're always real;
//  - Rain: share your VB evenly with everyone who's been chatting;
//  - @mentions, which ping the player named;
//  - admin tools: delete, clear, mute, pin a message, and a list of reported messages.
// Saved in db.data.chat = { msgs, pin, reports }. A mute is saved on the player (u.chatMute).
// ----------------------------------------------------------------------------

const KEEP = 150;            // messages kept
const SEND = 80;             // messages a page gets when it connects
const MAX_LEN = 300;
const PIN_LEN = 200;
const MIN_GAP_MS = 900;      // about one message a second at most...
const BURST_MAX = 8;         // ...and no more than 8 in 10 seconds
const BURST_MS = 10000;
const SAME_MS = 15000;       // the same message twice in a row, this soon, is refused
const MENTIONS_MAX = 5;
const RAIN_MIN = 500;
const RAIN_PLAYERS = 25;
const RAIN_WINDOW_MS = 15 * 60 * 1000;
const RAIN_GAP_MS = 60 * 1000;
const SHARE_GAP_MS = 10 * 1000;
const BIG_GAP_MS = 15 * 1000;          // the room announces a huge win at most every 15 s...
const BIG_SAME_MS = 2 * 60 * 1000;     // ...and the same player's at most every 2 minutes
const REPORTS_MAX = 50;
const PLAYING_MS = 3 * 60 * 1000;
const MUTES = { '10m': 10 * 60e3, '1h': 3600e3, '24h': 86400e3, '7d': 7 * 86400e3, perm: null };

function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }

// Invisible characters and characters that flip the direction of text can hide or disguise what a
// message says, so they're dropped. Joiners used inside emoji are kept.
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
// Accent marks stacked many times over ("zalgo" text) spill over the messages around them.
const MARK = '\u0300-\u036f\u0483-\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f';
const STACKED = new RegExp(`([${MARK}]{3})[${MARK}]+`, 'g');
function clean(s, max) {
  if (typeof s !== 'string') throw err('Type a message first.');
  const text = s.replace(/[\r\n\t]+/g, ' ').replace(INVISIBLE, '').replace(STACKED, '$1').replace(/ {2,}/g, ' ').trim();
  if (!text) throw err('Type a message first.');
  if ([...text].length > max) throw err(`Messages can be up to ${max} characters.`);
  return text;
}

function left(until) {
  const m = Math.max(1, Math.ceil((until - Date.now()) / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} hour${h === 1 ? '' : 's'}` : `${Math.round(h / 24)} days`;
}

function createChat({ db, cfg, getLive, isAdmin, banInfo, gameIds, giftDay, log = () => {} }) {
  const C = () => {
    const c = db.data.chat || (db.data.chat = {});
    if (!Array.isArray(c.msgs)) c.msgs = [];
    if (!Array.isArray(c.reports)) c.reports = [];
    if (c.pin === undefined) c.pin = null;
    return c;
  };
  const keyOf = (u) => u.username.toLowerCase();
  const userBy = (name) => { const k = String(name || '').trim().toLowerCase(); return /^[a-z0-9_]{3,16}$/.test(k) ? db.data.users[k] || null : null; };
  const live = () => getLive();
  const broadcast = (m) => { const l = live(); if (l) l.broadcast(m); };
  const sendTo = (key, m) => { const l = live(); if (l) l.notify(key, m); };
  const isOnline = (key) => { const l = live(); return !!(l && l.isOnline(key)); };
  const who = (u) => ({ username: u.username, avatar: u.avatar, tier: u.level || 1, ...look(u), vip: vip.badge(u), ...(isAdmin(u) ? { admin: true } : {}) });
  const newId = () => crypto.randomBytes(6).toString('hex');
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const pace = new Map(); // key -> { last, text, times, share, rain }
  let lastBig = 0;
  const lastBigBy = new Map();

  function muteInfo(u) {
    const m = u && u.chatMute;
    if (!m) return null;
    if (m.until !== null && m.until <= Date.now()) { delete u.chatMute; return null; }
    return { until: m.until, by: m.by, at: m.at };
  }
  function canChat(u) {
    const m = muteInfo(u);
    if (m) throw Object.assign(err(m.until === null ? 'You are muted in chat.' : `You are muted in chat for ${left(m.until)}.`, 403), { extra: { muted: m } });
  }
  // The cooldowns, shared by messages, shared rounds and rain.
  function slow(u, text) {
    const k = keyOf(u);
    const now = Date.now();
    const p = pace.get(k) || { last: 0, text: '', times: [], share: 0, rain: 0 };
    if (now - p.last < MIN_GAP_MS) throw err('Slow down a little.', 429);
    p.times = p.times.filter((t) => now - t < BURST_MS);
    if (p.times.length >= BURST_MAX) throw err("You're sending messages too fast. Wait a few seconds.", 429);
    if (text && text === p.text && now - p.last < SAME_MS) throw err('You just sent that.', 429);
    p.last = now;
    p.times.push(now);
    if (text) p.text = text;
    pace.set(k, p);
    return p;
  }
  setInterval(() => { const now = Date.now(); for (const [k, p] of pace) if (now - Math.max(p.last, p.rain) > RAIN_GAP_MS * 2) pace.delete(k); }, 5 * 60 * 1000).unref();

  function post(m) {
    const c = C();
    c.msgs.push(m);
    if (c.msgs.length > KEEP) c.msgs.splice(0, c.msgs.length - KEEP);
    db.save();
    broadcast({ type: 'chat', ev: 'msg', m });
    return m;
  }
  function remove(ids) {
    const c = C();
    const set = new Set(ids);
    c.msgs = c.msgs.filter((m) => !set.has(m.id));
    c.reports = c.reports.filter((r) => !set.has(r.id));
    if (ids.length) broadcast({ type: 'chat', ev: 'del', ids });
    tellAdmins();
  }
  function tellAdmins() {
    for (const k of cfg.admins || []) if (isOnline(k)) sendTo(k, { type: 'chat', ev: 'reports', n: C().reports.length });
  }

  // --------------------------------- Players ---------------------------------
  function send(u, body) {
    canChat(u);
    const text = clean(body.text, MAX_LEN);
    slow(u, text);
    const m = post({ id: newId(), t: Date.now(), k: 'msg', from: who(u), text });
    // @mentions ping the players named (only those online; nobody else is told).
    const names = new Set();
    for (const [, n] of text.matchAll(/@([A-Za-z0-9_]{3,16})/g)) { names.add(n.toLowerCase()); if (names.size >= MENTIONS_MAX) break; }
    for (const k of names) if (k !== keyOf(u) && db.data.users[k] && isOnline(k)) sendTo(k, { type: 'mention', m });
    return { ok: true, m };
  }

  // Share one of your own rounds. It's read from your history, so a shared win is always real.
  function share(u, body) {
    canChat(u);
    const at = Number(body.t);
    const h = (u.history || []).find((x) => x.t === at && gameIds.has(x.game) && x.bet > 0);
    if (!h) throw err('That round is no longer in your history.');
    if (C().msgs.some((m) => m.k === 'win' && m.at === at && m.from.username === u.username)) throw err('You already shared that round.');
    const p = pace.get(keyOf(u));
    if (p && Date.now() - p.share < SHARE_GAP_MS) throw err('You just shared a round. Give it a few seconds.', 429);
    slow(u, null).share = Date.now();
    post({ id: newId(), t: Date.now(), k: 'win', from: who(u), game: h.game, bet: h.bet, payout: h.payout, at });
    return { ok: true };
  }

  // Rain: split VB evenly between everyone who chatted in the last 15 minutes and is still online.
  function rainTargets(u) {
    const me = keyOf(u);
    const since = Date.now() - RAIN_WINDOW_MS;
    const msgs = C().msgs;
    const seen = new Set();
    const out = [];
    for (let i = msgs.length - 1; i >= 0 && out.length < RAIN_PLAYERS; i--) {
      const m = msgs[i];
      if (m.t < since) break;
      if (m.k !== 'msg' || !m.from) continue;
      const k = m.from.username.toLowerCase();
      if (k === me || seen.has(k)) continue;
      seen.add(k);
      const p = db.data.users[k];
      if (p && !banInfo(p) && !muteInfo(p) && isOnline(k)) out.push(p);
    }
    return out;
  }
  function rain(u, body) {
    canChat(u);
    const amount = Math.floor(Number(body.amount));
    if (!Number.isFinite(amount) || amount < RAIN_MIN) throw err(`The smallest rain is ${fmt(RAIN_MIN)} ${cfg.currencyShort}.`);
    if (amount > u.balance) throw err(`Not enough ${cfg.currencyName}.`);
    const p = pace.get(keyOf(u));
    if (p && Date.now() - p.rain < RAIN_GAP_MS) throw err('You can make it rain once a minute.', 429);
    const to = rainTargets(u);
    if (!to.length) throw err('Nobody else is chatting right now. Rain goes to players who sent a message in the last 15 minutes and are still online.');
    const each = Math.floor(amount / to.length);
    slow(u, null).rain = Date.now();
    const cost = each * to.length;
    const now = Date.now();
    const addHistory = (x, details) => { x.history.unshift({ t: now, game: 'gift', bet: 0, payout: 0, details }); if (x.history.length > 100) x.history.length = 100; };
    u.balance -= cost;
    u.stats.giftsSent = (u.stats.giftsSent || 0) + cost;
    giftDay(u).sent += cost;
    addHistory(u, `Rain: sent ${fmt(each)} each to ${to.length} player${to.length === 1 ? '' : 's'}`);
    for (const x of to) {
      x.balance += each;
      giftDay(x).received += each;
      addHistory(x, `Caught ${fmt(each)} from ${u.username}'s rain`);
      sendTo(keyOf(x), { type: 'gift', rain: true, amount: each, balance: x.balance, from: who(u) });
    }
    post({ id: newId(), t: now, k: 'rain', from: who(u), amount: cost, each, n: to.length, to: to.map((x) => x.username) });
    return { ok: true, cost, each, n: to.length };
  }

  function report(u, body) {
    const c = C();
    const m = c.msgs.find((x) => x.id === body.id);
    if (!m || (m.k !== 'msg' && m.k !== 'win')) throw err('That message is gone.');
    if (m.from.username === u.username) throw err("You can't report your own message.");
    let r = c.reports.find((x) => x.id === m.id);
    if (r && r.by.includes(u.username)) throw err('You already reported that message.');
    if (!r) {
      r = { id: m.id, t: Date.now(), m, by: [] };
      c.reports.unshift(r);
      if (c.reports.length > REPORTS_MAX) c.reports.length = REPORTS_MAX;
    }
    r.by.push(u.username);
    db.save();
    tellAdmins();
    return { ok: true };
  }

  // Who's online, and what they played in the last few minutes. Friends come first.
  function online(viewer) {
    const l = live();
    const friends = new Set(viewer.friends || []);
    const admin = isAdmin(viewer);
    const now = Date.now();
    const rows = (l ? l.onlineKeys() : []).map((k) => db.data.users[k]).filter((p) => p && !banInfo(p)).map((p) => {
      const h = (p.history || []).find((x) => gameIds.has(x.game));
      return {
        ...who(p),
        playing: h && now - h.t < PLAYING_MS ? h.game : null,
        friend: friends.has(keyOf(p)),
        me: p === viewer,
        ...(admin ? { muted: !!muteInfo(p) } : {}),
      };
    });
    rows.sort((a, b) => b.me - a.me || b.friend - a.friend || b.tier - a.tier || a.username.localeCompare(b.username));
    return { players: rows.slice(0, 100), total: rows.length };
  }

  // What a page gets when it connects (over the live stream) or asks (GET /api/chat).
  function hello(key) {
    const c = C();
    const u = db.data.users[key];
    return { chat: { msgs: c.msgs.slice(-SEND), pin: c.pin, ...(u && isAdmin(u) ? { reports: c.reports.length } : {}) } };
  }
  function view(u) { return { ...hello(keyOf(u)).chat, muted: muteInfo(u), rainMin: RAIN_MIN, maxLen: MAX_LEN }; }

  // ---------------------------------- Room -----------------------------------
  // A huge win gets a line in the room (rounds played with the owner's switch on never do).
  function onRound(u, ev) {
    if (!(ev.payout > ev.bet)) return;
    const profit = ev.payout - ev.bet;
    if (!((ev.mult >= 100 && ev.bet >= 100) || (ev.mult >= 20 && profit >= 100000))) return;
    const now = Date.now();
    if (now - lastBig < BIG_GAP_MS || now - (lastBigBy.get(keyOf(u)) || 0) < BIG_SAME_MS) return;
    lastBig = now;
    lastBigBy.set(keyOf(u), now);
    post({ id: newId(), t: now, k: 'big', from: who(u), game: ev.game, mult: Math.floor(ev.mult * 100) / 100, profit: Math.floor(profit) });
  }
  function lotteryWin(win) {
    const u = win && db.data.users[String(win.username).toLowerCase()];
    if (u) post({ id: newId(), t: Date.now(), k: 'lotto', from: who(u), amount: win.amount, round: win.round });
  }

  // ---------------------------------- Admin ----------------------------------
  const admin = {
    delete(a, body) {
      const m = C().msgs.find((x) => x.id === body.id);
      if (!m) throw err('That message is already gone.');
      remove([m.id]);
      db.save();
      log({ action: 'chat delete', by: a.username, user: m.from ? m.from.username : '', reason: m.text ? m.text.slice(0, 80) : m.k });
      return { ok: true };
    },
    clear(a) {
      const c = C();
      c.msgs = [];
      c.reports = [];
      db.save();
      broadcast({ type: 'chat', ev: 'clear' });
      tellAdmins();
      log({ action: 'chat clear', by: a.username });
      return { ok: true };
    },
    mute(a, body) {
      const u = userBy(body.username);
      if (!u) throw err('No player with that username.', 404);
      if (isAdmin(u)) throw err("You can't mute an admin.");
      if (!Object.prototype.hasOwnProperty.call(MUTES, body.duration)) throw err('Pick how long.');
      const len = MUTES[body.duration];
      u.chatMute = { by: a.username, at: Date.now(), until: len === null ? null : Date.now() + len };
      if (body.wipe === true) remove(C().msgs.filter((m) => m.from && m.from.username === u.username).map((m) => m.id));
      db.save();
      sendTo(keyOf(u), { type: 'chat', ev: 'muted', muted: muteInfo(u) });
      log({ action: 'chat mute', by: a.username, user: u.username, duration: body.duration });
      return { ok: true, muted: muteInfo(u) };
    },
    unmute(a, body) {
      const u = userBy(body.username);
      if (!u) throw err('No player with that username.', 404);
      if (!muteInfo(u)) throw err(`${u.username} isn't muted.`);
      delete u.chatMute;
      db.save();
      sendTo(keyOf(u), { type: 'chat', ev: 'muted', muted: null });
      log({ action: 'chat unmute', by: a.username, user: u.username });
      return { ok: true };
    },
    pin(a, body) {
      const c = C();
      const raw = typeof body.text === 'string' ? body.text.trim() : '';
      c.pin = raw ? { text: clean(raw, PIN_LEN), by: a.username, t: Date.now() } : null;
      db.save();
      broadcast({ type: 'chat', ev: 'pin', pin: c.pin });
      log({ action: c.pin ? 'chat pin' : 'chat unpin', by: a.username });
      return { ok: true, pin: c.pin };
    },
    dismiss(a, body) {
      const c = C();
      c.reports = c.reports.filter((r) => r.id !== body.id);
      db.save();
      tellAdmins();
      return { ok: true, reports: c.reports };
    },
  };
  const reports = () => ({ reports: C().reports });

  return { send, share, rain, report, online, hello, view, onRound, lotteryWin, muteInfo, admin, reports, MUTES, RAIN_MIN, MAX_LEN };
}

module.exports = createChat;
module.exports.clean = clean;
