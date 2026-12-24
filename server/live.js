'use strict';
const crypto = require('crypto');
const { look } = require('./shop');
const createTables = require('./tables');
const createPoker = require('./poker');
const createHorses = require('./horses');
const createSports = require('./sports');

// Quick reactions players can send in live games (no free text, so nothing to moderate).
const EMOTES = ['👏', '🔥', '😱', '😂', '🚀', '💀', '🍀', '🎉', 'GG', '😎'];
const EMOTE_GAMES = new Set(['livecrash', 'liveroulette', 'duel', 'liveblackjack', 'pokerroom', 'horses', 'sports']);
const EMOTE_COOLDOWN_MS = 1500;

// ----------------------------------------------------------------------------
// Live multiplayer: Server-Sent Events hub + Live Crash, Live Roulette and Coin Flip Duels.
// Everything runs in this one process (fine for a single server instance).
// ----------------------------------------------------------------------------

const CRASH_BET_MS = 8000;
const CRASH_END_MS = 4000;
const ROUL_BET_MS = 15000;
const ROUL_SPIN_MS = 6500;
const ROUL_RESULT_MS = 5000;
const DUEL_EXPIRE_MS = 30 * 60 * 1000;
const MAX_STREAMS_PER_USER = 4;
const MAX_STREAMS = 1000;

function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }

// extraHello(key): more for the first message a page gets (the chat sends its recent messages).
function createLive({ db, engine, cfg, extraHello = () => ({}) }) {
  const clients = new Set(); // { res, key }
  const feed = []; // recent big wins
  const userOf = (key) => db.data.users[key];
  const pub = (u) => ({ username: u.username, avatar: u.avatar, level: u.level || 1, ...look(u) });
  const who = (b) => ({ username: b.username, avatar: b.avatar, level: b.level, frame: b.frame || null, color: b.color || null });
  const lastEmote = new Map();

  // ------------------------------- SSE hub -----------------------------------
  function write(c, obj) { try { c.res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch { /* closed */ } }
  function broadcast(obj) { for (const c of clients) write(c, obj); }
  function sendTo(key, obj) { for (const c of clients) if (c.key === key) write(c, obj); }
  const onlineKeys = () => [...new Set([...clients].map((c) => c.key))];
  function onlineCount() { return onlineKeys().length; }
  function isOnline(key) { for (const c of clients) if (c.key === key) return true; return false; }
  let presenceTimer = null;
  function presenceChanged() {
    if (presenceTimer) return;
    presenceTimer = setTimeout(() => { presenceTimer = null; broadcast({ type: 'presence', online: onlineCount() }); }, 500);
  }

  function addClient(req, res, key) {
    const mine = [...clients].filter((c) => c.key === key);
    if (mine.length >= MAX_STREAMS_PER_USER) { const old = mine[0]; clients.delete(old); try { old.res.end(); } catch { /* ignore */ } }
    if (clients.size >= MAX_STREAMS) throw err('Server is busy, try again soon.', 503);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
    });
    res.write('retry: 3000\n\n');
    const c = { res, key };
    clients.add(c);
    write(c, { type: 'hello', online: onlineCount(), feed, crash: crashSnapshot(), roulette: roulSnapshot(), duels: duelSnapshot(key), blackjack: tables.bjSnapshot(),
      pokerLobby: poker.lobbyFor(key), horses: horses.snapshot(), ...extraHello(key) });
    presenceChanged();
    req.on('close', () => { clients.delete(c); presenceChanged(); });
  }
  setInterval(() => { for (const c of clients) { try { c.res.write(': ping\n\n'); } catch { /* ignore */ } } }, 20000).unref();
  // Banned: tell the player, cash out any poker chips, and close their live connections.
  function kick(key, msg) {
    const u = userOf(key);
    if (u) { try { actions['poker/leave'](u, key, {}); } catch { /* not seated */ } }
    for (const c of [...clients]) {
      if (c.key !== key) continue;
      write(c, msg);
      clients.delete(c);
      try { c.res.end(); } catch { /* ignore */ }
    }
    presenceChanged();
  }

  // Settle a round for a user and push the result to their open tabs.
  function settle(key, game, bet, payout, details, ev = {}) {
    const u = userOf(key);
    if (!u) return null;
    const res = engine.finish(u, game, bet, payout, details, ev);
    db.save();
    sendTo(key, { type: 'settle', game, result: { ...res, balance: u.balance } });
    return res;
  }

  // Called by the engine hook for every finished round (solo or live): big wins go to the live feed.
  function onRound(user, ev) {
    if (ev.payout > ev.bet && (ev.mult >= 10 || ev.payout - ev.bet >= 2500)) {
      const item = { ...pub(user), game: ev.game, mult: Math.floor(ev.mult * 100) / 100, profit: ev.payout - ev.bet, t: Date.now() };
      feed.unshift(item);
      if (feed.length > 15) feed.length = 15;
      broadcast({ type: 'feed', item });
    }
  }

  // ------------------------ Live Blackjack & Hold'em -------------------------
  const tables = createTables({
    engine, cfg, settle, userOf, pub,
    save: () => db.save(),
    hasClients: () => clients.size > 0,
    pushEach: (fn) => { for (const c of clients) write(c, fn(c.key)); },
  });
  const shared = { engine, cfg, settle, userOf, pub, save: () => db.save(), broadcast };
  const poker = createPoker({
    ...shared, sendTo, isOnline, notify: sendTo,
    clientsKeys: () => new Set([...clients].map((c) => c.key)),
  });
  const recovered = poker.recover(db.data.users);
  if (recovered) { console.log(`Returned poker chips to ${recovered} player(s) after a restart.`); db.save(); }
  const horses = createHorses(shared);
  const sports = createSports({ ...shared, db, sendTo, manual: !!process.env.NO_SPORTS_FEED });

  // ------------------------------- Live Crash --------------------------------
  const crash = { phase: 'betting', round: 1, endsAt: Date.now() + CRASH_BET_MS, start: 0, cp: engine.crashPoint(), bets: new Map(), history: [] };
  const crashBetsList = () => [...crash.bets.values()].map((b) => ({ ...who(b), bet: b.bet, cashedAt: b.cashedAt, payout: b.payout }));
  function crashSnapshot() {
    const now = Date.now();
    return {
      phase: crash.phase, round: crash.round, bets: crashBetsList(), history: crash.history,
      remaining: crash.phase === 'betting' ? Math.max(0, crash.endsAt - now) : 0,
      elapsed: crash.phase === 'running' ? now - crash.start : 0,
      crashPoint: crash.phase === 'ended' ? crash.cp : null,
    };
  }
  function crashCashout(key, b, mult) {
    b.cashedAt = mult;
    const res = settle(key, 'livecrash', b.bet, b.bet * mult, `live: cashed ${mult}x`, { crashMult: mult });
    b.payout = res ? res.payout : 0;
    broadcast({ type: 'crash', ev: 'cashout', username: b.username, mult, payout: b.payout });
  }
  function crashTick() {
    const now = Date.now();
    if (crash.phase === 'betting' && now >= crash.endsAt) {
      if (!clients.size && !crash.bets.size) { crash.endsAt = now + CRASH_BET_MS; return; } // idle: nobody watching
      crash.phase = 'running';
      crash.start = now;
      broadcast({ type: 'crash', ev: 'start', round: crash.round });
    } else if (crash.phase === 'running') {
      const elapsed = now - crash.start;
      for (const [key, b] of crash.bets) {
        if (b.cashedAt === null && b.auto && b.auto <= crash.cp && elapsed >= engine.crashTimeFor(b.auto)) crashCashout(key, b, b.auto);
      }
      if (elapsed >= engine.crashTimeFor(crash.cp)) {
        crash.phase = 'ended';
        for (const [key, b] of crash.bets) if (b.cashedAt === null) { b.payout = 0; settle(key, 'livecrash', b.bet, 0, `live: crashed ${crash.cp}x`); }
        crash.history.unshift(crash.cp);
        if (crash.history.length > 20) crash.history.length = 20;
        broadcast({ type: 'crash', ev: 'crashed', crashPoint: crash.cp, bets: crashBetsList() });
        setTimeout(() => {
          crash.phase = 'betting';
          crash.round++;
          crash.endsAt = Date.now() + CRASH_BET_MS;
          crash.cp = engine.crashPoint();
          crash.bets.clear();
          broadcast({ type: 'crash', ev: 'betting', round: crash.round, remaining: CRASH_BET_MS, history: crash.history });
        }, CRASH_END_MS);
      }
    }
  }
  setInterval(crashTick, 50).unref();

  // ------------------------------ Live Roulette ------------------------------
  const roul = { phase: 'betting', round: 1, endsAt: Date.now() + ROUL_BET_MS, number: null, bets: new Map(), history: [] };
  const roulBetsList = () => [...roul.bets.values()].map((b) => ({ ...who(b), total: b.total, payout: b.payout, bets: b.bets }));
  function roulSnapshot() {
    return {
      phase: roul.phase, round: roul.round, bets: roulBetsList(), history: roul.history,
      remaining: Math.max(0, roul.endsAt - Date.now()),
      number: roul.phase === 'betting' ? null : roul.number,
    };
  }
  function roulTick() {
    const now = Date.now();
    if (now < roul.endsAt) return;
    if (roul.phase === 'betting') {
      if (!clients.size && !roul.bets.size) { roul.endsAt = now + ROUL_BET_MS; return; }
      roul.phase = 'spinning';
      roul.number = engine.rInt(37);
      roul.endsAt = now + ROUL_SPIN_MS;
      broadcast({ type: 'roulette', ev: 'spin', number: roul.number, color: engine.rouletteColor(roul.number), remaining: ROUL_SPIN_MS });
    } else if (roul.phase === 'spinning') {
      const n = roul.number;
      for (const [key, b] of roul.bets) {
        const { payout, straightHit } = engine.rouletteEval(b.bets, n);
        const res = settle(key, 'liveroulette', b.total, payout, `live: ${n} ${engine.rouletteColor(n)}`, { straightHit });
        b.payout = res ? res.payout : 0;
      }
      roul.history.unshift(n);
      if (roul.history.length > 20) roul.history.length = 20;
      roul.phase = 'result';
      roul.endsAt = now + ROUL_RESULT_MS;
      broadcast({ type: 'roulette', ev: 'result', number: n, color: engine.rouletteColor(n), bets: roulBetsList(), history: roul.history });
    } else {
      roul.phase = 'betting';
      roul.round++;
      roul.number = null;
      roul.bets.clear();
      roul.endsAt = now + ROUL_BET_MS;
      broadcast({ type: 'roulette', ev: 'betting', round: roul.round, remaining: ROUL_BET_MS });
    }
  }
  setInterval(roulTick, 100).unref();

  // ------------------------------ Coin Flip Duels ----------------------------
  db.data.duels = db.data.duels || [];
  // Private duels (friend challenges) are only listed for the two players involved.
  const duelSnapshot = (forKey) => ({
    open: db.data.duels
      .filter((d) => !d.to || d.creator === forKey || d.to === forKey)
      .map((d) => ({ id: d.id, ...who(d), bet: d.bet, side: d.side, created: d.created, to: d.toName || null })),
    recent: recentDuels,
  });
  const recentDuels = [];
  function duelsChanged() {
    db.save();
    for (const c of clients) write(c, { type: 'duels', ev: 'list', ...duelSnapshot(c.key) });
  }
  function resolveDuel(d, joinerKey) {
    const result = engine.rInt(2) ? 'heads' : 'tails';
    const creatorWins = result === d.side;
    const joiner = joinerKey ? userOf(joinerKey) : null;
    const joinerName = joiner ? joiner.username : 'The House';
    const creatorName = userOf(d.creator)?.username || d.username;
    settle(d.creator, 'duel', d.bet, creatorWins ? d.bet * 1.96 : 0, `duel vs ${joinerName}: ${result}`, { duelWin: creatorWins });
    if (joinerKey) settle(joinerKey, 'duel', d.bet, creatorWins ? 0 : d.bet * 1.96, `duel vs ${creatorName}: ${result}`, { duelWin: !creatorWins });
    const out = {
      id: d.id, result, bet: d.bet,
      creator: { ...who(d), username: creatorName, side: d.side },
      joiner: { ...(joiner ? pub(joiner) : { username: 'The House', avatar: '🏦', level: 0, frame: null, color: null }), username: joinerName, side: d.side === 'heads' ? 'tails' : 'heads' },
      winner: creatorWins ? creatorName : joinerName, t: Date.now(),
    };
    recentDuels.unshift(out);
    if (recentDuels.length > 10) recentDuels.length = 10;
    broadcast({ type: 'duels', ev: 'result', duel: out });
    duelsChanged();
    return out;
  }
  setInterval(() => {
    const now = Date.now();
    const expired = db.data.duels.filter((d) => now - d.created > DUEL_EXPIRE_MS);
    if (!expired.length) return;
    for (const d of expired) {
      const u = userOf(d.creator);
      if (u) { u.balance += d.bet; sendTo(d.creator, { type: 'refund', balance: u.balance, reason: 'Your duel expired and your bet was returned.' }); }
    }
    db.data.duels = db.data.duels.filter((d) => !expired.includes(d));
    duelsChanged();
  }, 60000).unref();

  // ------------------------------ HTTP actions -------------------------------
  const actions = {
    'crash/bet'(u, key, b) {
      if (crash.phase !== 'betting') throw err('Betting is closed for this round. Wait for the next one.');
      if (crash.bets.has(key)) throw err('You already have a bet this round.');
      let auto = null;
      if (b.autoCashout !== undefined && b.autoCashout !== null && b.autoCashout !== '') {
        auto = Math.floor(Number(b.autoCashout) * 100) / 100;
        if (!(auto >= 1.01 && auto <= 10000)) throw err('Auto cash-out must be between 1.01x and 10000x.');
      }
      const bet = engine.takeBet(u, b.bet);
      crash.bets.set(key, { ...pub(u), bet, auto, cashedAt: null, payout: null });
      db.save();
      broadcast({ type: 'crash', ev: 'bet', bets: crashBetsList() });
      return { ok: true, balance: u.balance };
    },
    'crash/cashout'(u, key) {
      const b = crash.bets.get(key);
      if (crash.phase !== 'running' || !b || b.cashedAt !== null) throw err('Nothing to cash out.');
      const elapsed = Date.now() - crash.start;
      if (elapsed >= engine.crashTimeFor(crash.cp)) throw err('Too late. It crashed!');
      crashCashout(key, b, Math.min(engine.crashMultAt(elapsed), crash.cp));
      return { ok: true, balance: u.balance };
    },
    'roulette/bet'(u, key, b) {
      if (roul.phase !== 'betting') throw err('Bets are closed. Wait for the next round.');
      const bets = engine.rouletteValidate(b.bets);
      const total = bets.reduce((a, x) => a + x.amount, 0);
      const cur = roul.bets.get(key);
      if (cur && cur.bets.length + bets.length > 60) throw err('Too many separate bets this round.');
      if ((cur ? cur.total : 0) + total > cfg.maxBet) throw err(`Maximum total bet per round is ${cfg.maxBet.toLocaleString()}.`);
      engine.takeBet(u, total);
      if (cur) { cur.bets.push(...bets); cur.total += total; } else roul.bets.set(key, { ...pub(u), bets, total, payout: null });
      db.save();
      broadcast({ type: 'roulette', ev: 'bets', bets: roulBetsList() });
      return { ok: true, balance: u.balance };
    },
    'duel/create'(u, key, b) {
      const side = b.side === 'tails' ? 'tails' : 'heads';
      if (db.data.duels.filter((d) => d.creator === key).length >= 3) throw err('You can have up to 3 open duels.');
      // Optional: challenge one friend privately.
      let to = null;
      if (b.to !== undefined && b.to !== null && b.to !== '') {
        if (typeof b.to !== 'string') throw err('Invalid player.');
        to = b.to.toLowerCase();
        const target = userOf(to);
        if (!target || !(u.friends || []).includes(to)) throw err('You can only challenge players on your friends list.');
        if (db.data.duels.some((d) => d.creator === key && d.to === to)) throw err(`You already have a challenge waiting for ${target.username}.`);
      }
      const bet = engine.takeBet(u, b.bet);
      const d = { id: crypto.randomBytes(6).toString('hex'), creator: key, ...pub(u), bet, side, created: Date.now() };
      if (to) { d.to = to; d.toName = userOf(to).username; }
      db.data.duels.push(d);
      duelsChanged();
      if (to) sendTo(to, { type: 'invite', game: 'duel', from: pub(u), duel: { id: d.id, bet, side } });
      return { ok: true, balance: u.balance, id: d.id };
    },
    'emote/send'(u, key, b) {
      const i = Number(b.i);
      if (!Number.isInteger(i) || i < 0 || i >= EMOTES.length) throw err('Unknown reaction.');
      if (!EMOTE_GAMES.has(b.game)) throw err('Unknown game.');
      if (Date.now() - (lastEmote.get(key) || 0) < EMOTE_COOLDOWN_MS) throw err('Slow down a little!', 429);
      lastEmote.set(key, Date.now());
      broadcast({ type: 'emote', game: b.game, e: EMOTES[i], from: pub(u) });
      return { ok: true };
    },
    'duel/decline'(u, key, b) {
      const d = db.data.duels.find((x) => x.id === b.id && x.to === key);
      if (!d) throw err('Challenge not found.');
      db.data.duels = db.data.duels.filter((x) => x !== d);
      const c = userOf(d.creator);
      if (c) { c.balance += d.bet; sendTo(d.creator, { type: 'refund', balance: c.balance, reason: `${u.username} declined your duel. Your bet was returned.` }); }
      duelsChanged();
      return { ok: true };
    },
    'duel/join'(u, key, b) {
      const d = db.data.duels.find((x) => x.id === b.id);
      if (!d || (d.to && d.to !== key)) throw err('That duel is no longer open.');
      if (d.creator === key) throw err("You can't join your own duel.");
      engine.takeBet(u, d.bet);
      db.data.duels = db.data.duels.filter((x) => x !== d);
      return { ok: true, duel: resolveDuel(d, key), balance: u.balance };
    },
    'duel/house'(u, key, b) {
      const d = db.data.duels.find((x) => x.id === b.id && x.creator === key);
      if (!d) throw err('Duel not found.');
      db.data.duels = db.data.duels.filter((x) => x !== d);
      return { ok: true, duel: resolveDuel(d, null), balance: u.balance };
    },
    'duel/cancel'(u, key, b) {
      const d = db.data.duels.find((x) => x.id === b.id && x.creator === key);
      if (!d) throw err('Duel not found.');
      db.data.duels = db.data.duels.filter((x) => x !== d);
      u.balance += d.bet;
      duelsChanged();
      return { ok: true, balance: u.balance };
    },
  };

  Object.assign(actions, tables.actions, poker.actions, horses.actions, sports.actions);
  function handle(user, key, action, body) {
    if (!Object.prototype.hasOwnProperty.call(actions, action)) throw err('Unknown action.', 404);
    return actions[action](user, key, body || {});
  }

  // On shutdown/redeploy: refund bets in rounds that haven't finished, so nobody loses VB to a restart.
  function refundInFlight() {
    if (crash.phase !== 'ended') {
      for (const [key, b] of crash.bets) if (b.cashedAt === null) { const u = userOf(key); if (u) u.balance += b.bet; }
    }
    if (roul.phase !== 'result') {
      for (const [key, b] of roul.bets) { const u = userOf(key); if (u) u.balance += b.total; }
    }
    crash.bets.clear();
    roul.bets.clear();
    tables.refundInFlight();
    poker.refundInFlight();
    horses.refundInFlight();
    sports.refundInFlight();
  }

  setInterval(() => { const now = Date.now(); for (const [k, t] of lastEmote) if (now - t > 60000) lastEmote.delete(k); }, 60000).unref();

  return { addClient, handle, onRound, refundInFlight, onlineCount, onlineKeys, isOnline, notify: sendTo, broadcast, kick, EMOTES, sports, poker, horses };
}

module.exports = createLive;
