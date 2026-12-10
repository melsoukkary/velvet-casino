'use strict';

// ----------------------------------------------------------------------------
// Poker Room: real player-vs-player No-Limit Texas Hold'em (2–6 players per table).
// Players buy in with VB, play each other (no house hand, no rake) and cash out
// whatever is in front of them when they leave.
//
// Public tables run all the time; anyone can open a private table and invite friends.
// Every decision is made on the server; hole cards only ever go to their owner
// (and to everyone at a showdown).
// ----------------------------------------------------------------------------

const SEATS = 6;
const ACT_MS = 20000; // time to act
const ACT_OFFLINE_MS = 6000; // shorter when the player has no open tab
const NEXT_HAND_MS = 3500;
const SHOWDOWN_MS = 6000;
const RUNOUT_STEP_MS = 1100;
const OFFLINE_STANDUP_MS = 90000;
const SITOUT_STANDUP_MS = 5 * 60000;
const PRIVATE_IDLE_MS = 3 * 60000;
const MAX_PRIVATE = 30;

const STAKES = {
  micro: { name: 'Micro', sb: 5, bb: 10 },
  low: { name: 'Low', sb: 25, bb: 50 },
  mid: { name: 'Mid', sb: 100, bb: 200 },
  high: { name: 'High Roller', sb: 500, bb: 1000 },
};
const MIN_BUY_BB = 20;
const MAX_BUY_BB = 100;

function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }

function createPoker({ engine, settle, sendTo, clientsKeys, isOnline, userOf, pub, save, notify, manual = false }) {
  const tables = new Map();
  const watching = new Map(); // userKey -> tableId
  const seatOf = new Map(); // userKey -> tableId (one seat at a time)
  let nextId = 1;

  function makeTable(stakes, { priv = false, owner = null } = {}) {
    const S = STAKES[stakes];
    const id = (priv ? 'p' : 't') + nextId++;
    const t = {
      id, stakes, name: priv ? `${owner.username}'s table` : `${S.name} ${S.sb}/${S.bb}`,
      sb: S.sb, bb: S.bb, minBuy: S.bb * MIN_BUY_BB, maxBuy: S.bb * MAX_BUY_BB,
      priv, owner: owner ? owner.username.toLowerCase() : null, allowed: new Set(),
      seats: Array(SEATS).fill(null),
      phase: 'waiting', handNo: 0, button: -1, board: [], deck: [],
      street: null, currentBet: 0, minRaise: S.bb, actor: -1, actEndsAt: 0, nextAt: 0,
      results: null, lastActive: Date.now(), log: [],
    };
    tables.set(id, t);
    return t;
  }
  for (const k of Object.keys(STAKES)) makeTable(k);

  // ------------------------------ Helpers ----------------------------------
  const occupied = (t) => t.seats.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
  const inHand = (t) => occupied(t).filter((i) => t.seats[i].inHand);
  const live = (t) => inHand(t).filter((i) => !t.seats[i].folded); // still contesting the pot
  const canAct = (t) => live(t).filter((i) => !t.seats[i].allIn);
  const nextFrom = (t, from, pred) => { for (let k = 1; k <= SEATS; k++) { const i = (from + k) % SEATS; if (t.seats[i] && pred(t.seats[i], i)) return i; } return -1; };
  const potTotal = (t) => t.seats.reduce((a, s) => a + (s && s.inHand ? s.totalIn : 0), 0);
  const allowedIn = (t, key) => {
    if (!t.priv) return true;
    if (key === t.owner || t.allowed.has(key)) return true;
    const o = userOf(t.owner);
    return !!(o && o.friends && o.friends.includes(key));
  };
  function logLine(t, text) { t.log.push(text); if (t.log.length > 12) t.log.shift(); }

  // Persist chips sitting at a table on the user record, so a crash/restart can refund them.
  function persistSeat(t, s) {
    const u = userOf(s.key);
    if (u) u.pokerSeat = { table: t.id, chips: s.stack + (s.inHand ? s.totalIn : 0) };
  }
  function cashOut(t, i, reason) {
    const s = t.seats[i];
    if (!s) return;
    const u = userOf(s.key);
    if (u) { u.balance += s.stack; delete u.pokerSeat; }
    if (reason) sendTo(s.key, { type: 'refund', balance: u ? u.balance : 0, reason });
    else if (u) sendTo(s.key, { type: 'pokerbalance', balance: u.balance });
    t.seats[i] = null;
    seatOf.delete(s.key);
    logLine(t, `${s.username} left the table`);
  }

  // ----------------------------- Snapshots ---------------------------------
  function seatView(t, s, i, forKey) {
    if (!s) return null;
    const showdown = t.phase === 'showdown' && t.results && t.results.shown.includes(i);
    return {
      username: s.username, avatar: s.avatar, level: s.level, frame: s.frame, color: s.color,
      stack: s.stack, bet: s.betRound, totalIn: !s.inHand ? 0 : t.phase === 'showdown' ? s.paidIn || 0 : s.totalIn,
      inHand: s.inHand, folded: s.folded, allIn: s.allIn, sittingOut: s.sittingOut,
      lastAction: s.lastAction, online: isOnline(s.key),
      cards: !s.inHand || !s.hole.length ? [] : (s.key === forKey || showdown) ? s.hole : [null, null],
      hand: showdown ? s.handName : null,
      won: t.results ? t.results.won[i] || 0 : 0,
    };
  }
  function tableState(t, forKey) {
    const mySeat = t.seats.findIndex((s) => s && s.key === forKey);
    const me = mySeat >= 0 ? t.seats[mySeat] : null;
    let you = null;
    if (me) {
      const toCall = Math.max(0, t.currentBet - me.betRound);
      const myTurn = t.phase === 'playing' && t.actor === mySeat;
      you = {
        seat: mySeat, myTurn, toCall: Math.min(toCall, me.stack), canCheck: toCall === 0,
        minRaiseTo: Math.min(me.stack + me.betRound, Math.max(t.currentBet + t.minRaise, t.bb)),
        maxRaiseTo: me.stack + me.betRound,
        canRaise: myTurn && me.stack > toCall,
        sittingOut: me.sittingOut,
        hand: me.inHand && me.hole.length ? engine.bestHand([...me.hole, ...t.board]).name : null,
      };
    }
    return {
      id: t.id, name: t.name, stakes: t.stakes, sb: t.sb, bb: t.bb, minBuy: t.minBuy, maxBuy: t.maxBuy, priv: t.priv, owner: t.owner,
      phase: t.phase, handNo: t.handNo, street: t.street, board: t.board, pot: potTotal(t), currentBet: t.currentBet,
      button: t.button, actor: t.phase === 'playing' ? t.actor : -1,
      remaining: t.phase === 'playing' ? Math.max(0, t.actEndsAt - Date.now()) : Math.max(0, t.nextAt - Date.now()),
      actMs: ACT_MS,
      seats: t.seats.map((s, i) => seatView(t, s, i, forKey)),
      results: t.phase === 'showdown' && t.results ? { pots: t.results.pots, won: t.results.won, pot: t.results.pots.reduce((a, p) => a + p.amount, 0) } : null,
      log: t.log, you,
    };
  }
  const tableSummary = (t) => ({
    id: t.id, name: t.name, stakes: t.stakes, sb: t.sb, bb: t.bb, minBuy: t.minBuy, maxBuy: t.maxBuy, priv: t.priv,
    players: occupied(t).length, max: SEATS, inHand: t.phase !== 'waiting',
    who: occupied(t).map((i) => ({ username: t.seats[i].username, avatar: t.seats[i].avatar })),
  });
  function lobbyFor(key) {
    return [...tables.values()].filter((t) => allowedIn(t, key)).map(tableSummary);
  }

  // Push the table to everyone watching or seated (each gets their own private view).
  function push(t) {
    const keys = new Set();
    for (const [k, id] of watching) if (id === t.id) keys.add(k);
    for (const s of t.seats) if (s) keys.add(s.key);
    for (const k of keys) sendTo(k, { type: 'poker', table: tableState(t, k) });
    lobbyChanged();
  }
  let lobbyTimer = null;
  function lobbyChanged() {
    if (lobbyTimer) return;
    lobbyTimer = setTimeout(() => {
      lobbyTimer = null;
      for (const k of clientsKeys()) sendTo(k, { type: 'pokerlobby', tables: lobbyFor(k) });
    }, 400);
    if (lobbyTimer.unref) lobbyTimer.unref();
  }

  // ------------------------------ Hand flow --------------------------------
  function eligibleForHand(t) {
    return occupied(t).filter((i) => { const s = t.seats[i]; return !s.sittingOut && s.stack > 0 && !s.leaving; });
  }

  function startHand(t) {
    const players = eligibleForHand(t);
    if (players.length < 2) { t.phase = 'waiting'; push(t); return; }
    t.handNo++;
    t.phase = 'playing';
    t.results = null;
    t.board = [];
    t.deck = engine.newDeck(1);
    for (const i of occupied(t)) {
      const s = t.seats[i];
      Object.assign(s, { inHand: players.includes(i), folded: false, allIn: false, betRound: 0, totalIn: 0, hole: [], acted: false, lastAction: null, handName: null });
    }
    t.button = nextFrom(t, t.button < 0 ? SEATS - 1 : t.button, (s) => s.inHand);
    const headsUp = players.length === 2;
    const sbSeat = headsUp ? t.button : nextFrom(t, t.button, (s) => s.inHand);
    const bbSeat = nextFrom(t, sbSeat, (s) => s.inHand);
    post(t, sbSeat, t.sb, 'SB');
    post(t, bbSeat, t.bb, 'BB');
    for (let r = 0; r < 2; r++) for (const i of players) t.seats[i].hole.push(t.deck.pop());
    for (const i of players) persistSeat(t, t.seats[i]);
    t.street = 'preflop';
    t.currentBet = t.bb;
    t.minRaise = t.bb;
    logLine(t, `Hand #${t.handNo}: blinds ${t.sb}/${t.bb}`);
    save();
    setActor(t, nextFrom(t, bbSeat, (s) => s.inHand && !s.folded && !s.allIn), true);
  }

  function post(t, i, amount, label) {
    const s = t.seats[i];
    const a = Math.min(amount, s.stack);
    s.stack -= a; s.betRound += a; s.totalIn += a;
    if (!s.stack) s.allIn = true;
    s.lastAction = `${label} ${a}`;
  }

  function setActor(t, i, fresh = false) {
    // Nobody (or only one player) can still act: deal out the rest of the board.
    if (i < 0 || roundDone(t)) return endStreet(t);
    t.actor = i;
    const s = t.seats[i];
    t.actEndsAt = Date.now() + (isOnline(s.key) && !s.sittingOut ? ACT_MS : ACT_OFFLINE_MS);
    if (!fresh || true) push(t);
  }

  function roundDone(t) {
    const l = live(t);
    if (l.length <= 1) return true;
    const acting = canAct(t);
    if (!acting.length) return true;
    return acting.every((i) => t.seats[i].acted && t.seats[i].betRound === t.currentBet) &&
      // Everyone left who can act has matched the bet; with one actor left facing no bet, we're done too.
      true;
  }

  function act(t, i, action, amount) {
    const s = t.seats[i];
    const toCall = t.currentBet - s.betRound;
    if (action === 'fold') {
      s.folded = true; s.lastAction = 'Fold';
    } else if (action === 'check') {
      if (toCall > 0) throw err('You need to call or fold.');
      s.lastAction = 'Check';
    } else if (action === 'call') {
      if (toCall <= 0) { s.lastAction = 'Check'; } else {
        const a = Math.min(toCall, s.stack);
        s.stack -= a; s.betRound += a; s.totalIn += a;
        if (!s.stack) s.allIn = true;
        s.lastAction = s.allIn ? `All-in ${s.betRound}` : `Call ${a}`;
      }
    } else if (action === 'raise') {
      let to = Math.floor(Number(amount));
      const max = s.stack + s.betRound;
      if (!Number.isFinite(to)) throw err('Enter a raise amount.');
      if (s.stack <= toCall) throw err("You can only call (all-in) or fold.");
      const minTo = Math.max(t.currentBet + t.minRaise, t.bb);
      if (to >= max) to = max; // all-in
      else if (to < minTo) throw err(`Minimum ${t.currentBet ? 'raise' : 'bet'} is to ${minTo}.`);
      const add = to - s.betRound;
      const increment = to - t.currentBet;
      s.stack -= add; s.betRound = to; s.totalIn += add;
      if (!s.stack) s.allIn = true;
      if (increment >= t.minRaise) t.minRaise = increment;
      t.currentBet = to;
      // Everyone else gets to respond.
      for (const j of canAct(t)) if (j !== i) t.seats[j].acted = false;
      s.lastAction = s.allIn ? `All-in ${to}` : t.street === 'preflop' || toCall > 0 ? `Raise to ${to}` : `Bet ${to}`;
    } else throw err('Unknown action.');
    s.acted = true;
    if (s.key) { const u = userOf(s.key); if (u) persistSeat(t, s); }
    logLine(t, `${s.username}: ${s.lastAction}`);
    if (live(t).length <= 1) return endHand(t);
    setActor(t, nextFrom(t, i, (x) => x.inHand && !x.folded && !x.allIn && (!x.acted || x.betRound < t.currentBet)));
  }

  function endStreet(t) {
    if (live(t).length <= 1) return endHand(t);
    for (const i of inHand(t)) { const s = t.seats[i]; s.betRound = 0; s.acted = false; }
    t.currentBet = 0;
    t.minRaise = t.bb;
    const runout = canAct(t).length <= 1; // all-in: show the remaining cards one street at a time
    const deal = () => {
      if (t.street === 'preflop') { t.board.push(t.deck.pop(), t.deck.pop(), t.deck.pop()); t.street = 'flop'; }
      else if (t.street === 'flop') { t.board.push(t.deck.pop()); t.street = 'turn'; }
      else if (t.street === 'turn') { t.board.push(t.deck.pop()); t.street = 'river'; }
      else return false;
      logLine(t, `${t.street[0].toUpperCase() + t.street.slice(1)}: ${t.board.length} cards`);
      return true;
    };
    if (t.street === 'river') return endHand(t);
    if (runout) {
      t.actor = -1;
      t.phase = 'runout';
      deal();
      t.nextAt = Date.now() + RUNOUT_STEP_MS;
      push(t);
      return;
    }
    deal();
    setActor(t, nextFrom(t, t.button, (x) => x.inHand && !x.folded && !x.allIn), true);
  }

  function endHand(t) {
    t.actor = -1;
    const contenders = live(t);
    const contributors = inHand(t).filter((i) => t.seats[i].totalIn > 0);
    const won = {};
    const pots = [];
    let shown = [];
    if (contenders.length === 1) {
      const w = contenders[0];
      const amount = contributors.reduce((a, i) => a + t.seats[i].totalIn, 0);
      won[w] = amount;
      pots.push({ amount, winners: [w], hand: null });
      logLine(t, `${t.seats[w].username} wins ${amount}`);
    } else {
      // Fill the board if the hand ended early because everyone was all-in.
      while (t.board.length < 5) t.board.push(t.deck.pop());
      const scores = {};
      for (const i of contenders) {
        const h = engine.bestHand([...t.seats[i].hole, ...t.board]);
        scores[i] = h.score; t.seats[i].handName = h.name;
      }
      shown = contenders;
      // Side pots: one layer per distinct contribution level.
      const levels = [...new Set(contributors.map((i) => t.seats[i].totalIn))].sort((a, b) => a - b);
      let prev = 0;
      for (const lv of levels) {
        let amount = 0;
        for (const i of contributors) amount += Math.max(0, Math.min(t.seats[i].totalIn, lv) - prev);
        let eligible = contenders.filter((i) => t.seats[i].totalIn >= lv);
        if (!eligible.length) eligible = contenders;
        prev = lv;
        if (!amount) continue;
        let best = null, winners = [];
        for (const i of eligible) {
          const c = best ? engine.cmpScore(scores[i], best) : 1;
          if (c > 0) { best = scores[i]; winners = [i]; } else if (c === 0) winners.push(i);
        }
        // Merge with the previous pot if it has exactly the same winners (keeps the display simple).
        const share = Math.floor(amount / winners.length);
        let odd = amount - share * winners.length;
        // Odd chips go to the first winner(s) left of the button.
        const order = [...winners].sort((a, b) => ((a - t.button + SEATS) % SEATS) - ((b - t.button + SEATS) % SEATS));
        for (const w of order) { won[w] = (won[w] || 0) + share + (odd > 0 ? 1 : 0); if (odd > 0) odd--; }
        pots.push({ amount, winners, hand: t.seats[winners[0]].handName });
      }
      for (const p of pots) logLine(t, `${p.winners.map((w) => t.seats[w].username).join(' & ')} win${p.winners.length > 1 ? '' : 's'} ${p.amount} (${p.hand})`);
    }
    for (const [i, a] of Object.entries(won)) t.seats[i].stack += a;
    // Record the hand for everyone who put chips in (stats, XP, tasks, achievements).
    for (const i of contributors) {
      const s = t.seats[i];
      const w = won[i] || 0;
      settle(s.key, 'pokerroom', s.totalIn, w, `Poker Room ${t.sb}/${t.bb}: ${w > s.totalIn ? `won ${w - s.totalIn}` : w === s.totalIn ? 'broke even' : `lost ${s.totalIn - w}`}${s.handName ? ` (${s.handName})` : ''}`, { noCredit: true });
    }
    t.results = { won, pots, shown };
    t.phase = 'showdown';
    t.nextAt = Date.now() + (shown.length ? SHOWDOWN_MS : NEXT_HAND_MS);
    // The pot has been paid out: chips now live only in stacks (paidIn is kept for display).
    for (const i of inHand(t)) { const s = t.seats[i]; s.paidIn = s.totalIn; s.totalIn = 0; s.betRound = 0; }
    for (const i of occupied(t)) persistSeat(t, t.seats[i]);
    save();
    push(t);
  }

  function afterHand(t) {
    for (const i of occupied(t)) {
      const s = t.seats[i];
      s.inHand = false; s.hole = []; s.totalIn = 0; s.betRound = 0; s.folded = false; s.allIn = false; s.lastAction = null;
      if (s.leaving) cashOut(t, i);
      else if (s.stack <= 0) cashOut(t, i, 'You ran out of chips at the poker table. Buy in again any time!');
    }
    t.results = null;
    t.street = null;
    t.board = [];
    t.phase = 'waiting';
    save();
    if (eligibleForHand(t).length >= 2) { t.phase = 'next'; t.nextAt = Date.now() + 1200; }
    push(t);
  }

  function timeout(t) {
    const s = t.seats[t.actor];
    if (!s) return;
    s.missed = (s.missed || 0) + 1;
    if (s.missed >= 2 || !isOnline(s.key)) { s.sittingOut = true; s.sitOutSince = Date.now(); }
    act(t, t.actor, t.currentBet - s.betRound > 0 ? 'fold' : 'check');
  }

  // ------------------------------- Ticker ----------------------------------
  function tick(now = Date.now()) {
    for (const t of tables.values()) {
      try {
        if (t.phase === 'playing' && now >= t.actEndsAt) timeout(t);
        else if (t.phase === 'runout' && now >= t.nextAt) endStreet(t);
        else if (t.phase === 'showdown' && now >= t.nextAt) afterHand(t);
        else if ((t.phase === 'waiting' || t.phase === 'next') && (t.phase === 'waiting' || now >= t.nextAt)) {
          // Tidy up seats between hands.
          for (const i of occupied(t)) {
            const s = t.seats[i];
            if (isOnline(s.key)) s.offlineSince = 0; else if (!s.offlineSince) s.offlineSince = now;
            if ((s.offlineSince && now - s.offlineSince > OFFLINE_STANDUP_MS) || (s.sittingOut && now - (s.sitOutSince || now) > SITOUT_STANDUP_MS)) {
              cashOut(t, i, 'You were away from the poker table, so your chips were returned to your balance.');
              push(t);
            }
          }
          if (eligibleForHand(t).length >= 2) {
            if (t.phase === 'waiting') { t.phase = 'next'; t.nextAt = now + NEXT_HAND_MS; push(t); } else startHand(t);
          } else if (t.phase === 'next') { t.phase = 'waiting'; push(t); }
        }
        if (occupied(t).length) t.lastActive = now;
        if (t.priv && !occupied(t).length && now - t.lastActive > PRIVATE_IDLE_MS) { tables.delete(t.id); lobbyChanged(); }
      } catch (e) { console.error('poker tick', e); }
    }
  }
  if (!manual) setInterval(() => tick(), 250).unref();

  // ------------------------------- Actions ---------------------------------
  const tableById = (id) => { const t = tables.get(String(id || '')); if (!t) throw err('That table is closed.', 404); return t; };
  const mine = (key) => { const id = seatOf.get(key); const t = id && tables.get(id); if (!t) throw err("You're not sitting at a table."); return { t, i: t.seats.findIndex((s) => s && s.key === key) }; };

  const actions = {
    'poker/list'(u, key) { return { tables: lobbyFor(key), stakes: STAKES, mySeat: seatOf.get(key) || null }; },
    'poker/watch'(u, key, b) {
      const t = tableById(b.id);
      if (!allowedIn(t, key)) throw err("That's a private table. Ask the owner to invite you.", 403);
      watching.set(key, t.id);
      return { table: tableState(t, key) };
    },
    'poker/unwatch'(u, key) { watching.delete(key); return { ok: true }; },
    'poker/create'(u, key, b) {
      if (!STAKES[b.stakes]) throw err('Pick table stakes.');
      if (seatOf.has(key)) throw err('Leave your current table first.');
      if ([...tables.values()].some((t) => t.priv && t.owner === key)) {
        const old = [...tables.values()].find((t) => t.priv && t.owner === key);
        return { id: old.id, existing: true };
      }
      if ([...tables.values()].filter((t) => t.priv).length >= MAX_PRIVATE) throw err('Too many private tables right now. Try a public table!');
      const t = makeTable(b.stakes, { priv: true, owner: u });
      lobbyChanged();
      return { id: t.id };
    },
    'poker/sit'(u, key, b) {
      const t = tableById(b.id);
      if (!allowedIn(t, key)) throw err("That's a private table. Ask the owner to invite you.", 403);
      if (seatOf.has(key)) throw err(seatOf.get(key) === t.id ? "You're already at this table." : 'Leave your other table first.');
      let seat = Number.isInteger(b.seat) ? b.seat : t.seats.findIndex((s) => !s);
      if (!(seat >= 0 && seat < SEATS) || t.seats[seat]) seat = t.seats.findIndex((s) => !s);
      if (seat < 0) throw err('The table is full.');
      const buyIn = Math.floor(Number(b.buyIn));
      if (!(buyIn >= t.minBuy && buyIn <= t.maxBuy)) throw err(`Buy in between ${t.minBuy.toLocaleString()} and ${t.maxBuy.toLocaleString()}.`);
      if (buyIn > u.balance) throw err('Not enough VB for that buy-in.');
      u.balance -= buyIn;
      t.seats[seat] = {
        key, ...pub(u), stack: buyIn, inHand: false, folded: false, allIn: false, betRound: 0, totalIn: 0, hole: [],
        acted: false, lastAction: null, sittingOut: false, missed: 0, leaving: false, offlineSince: 0,
      };
      seatOf.set(key, t.id);
      watching.set(key, t.id);
      persistSeat(t, t.seats[seat]);
      logLine(t, `${u.username} sat down with ${buyIn}`);
      save();
      push(t);
      return { ok: true, balance: u.balance, table: tableState(t, key) };
    },
    'poker/leave'(u, key) {
      const { t, i } = mine(key);
      const s = t.seats[i];
      if (s.inHand && t.phase !== 'showdown') {
        // Fold now if it's a live hand, and cash out when the hand ends.
        s.leaving = true;
        if (!s.folded && t.phase === 'playing') {
          if (t.actor === i) act(t, i, 'fold');
          else { s.folded = true; s.lastAction = 'Fold'; logLine(t, `${s.username}: Fold`); if (live(t).length <= 1) endHand(t); else push(t); }
        } else push(t);
        return { ok: true, pending: true, balance: u.balance };
      }
      cashOut(t, i);
      save();
      push(t);
      return { ok: true, balance: u.balance };
    },
    'poker/act'(u, key, b) {
      const { t, i } = mine(key);
      if (t.phase !== 'playing' || t.actor !== i) throw err("It's not your turn.");
      const s = t.seats[i];
      s.missed = 0;
      act(t, i, String(b.action || ''), b.amount);
      save();
      return { ok: true };
    },
    'poker/topup'(u, key, b) {
      const { t, i } = mine(key);
      const s = t.seats[i];
      if (s.inHand && t.phase !== 'waiting' && t.phase !== 'next') throw err('You can add chips between hands.');
      const amount = Math.floor(Number(b.amount));
      const room = t.maxBuy - s.stack;
      if (!(amount > 0)) throw err('Enter an amount.');
      if (amount > room) throw err(`You can add up to ${room.toLocaleString()} (table max ${t.maxBuy.toLocaleString()}).`);
      if (amount > u.balance) throw err('Not enough VB.');
      u.balance -= amount; s.stack += amount;
      persistSeat(t, s);
      save(); push(t);
      return { ok: true, balance: u.balance };
    },
    'poker/sitout'(u, key, b) {
      const { t, i } = mine(key);
      const s = t.seats[i];
      s.sittingOut = !!b.out; s.missed = 0; s.sitOutSince = Date.now();
      push(t);
      return { ok: true };
    },
    'poker/invite'(u, key, b) {
      const id = seatOf.get(key) || watching.get(key);
      const t = id && tables.get(id);
      if (!t) throw err('Open a table first.');
      const name = String(b.username || '').toLowerCase();
      if (!(u.friends || []).includes(name)) throw err('You can only invite friends.');
      if (!isOnline(name)) throw err("They're offline right now.");
      if (t.priv) t.allowed.add(name);
      notify(name, { type: 'invite', game: 'pokerroom', table: t.id, tableName: t.name, from: pub(u) });
      return { ok: true };
    },
  };

  // Shutdown: give everyone their chips back (including chips in an unfinished pot).
  function refundInFlight() {
    for (const t of tables.values()) {
      for (const i of occupied(t)) {
        const s = t.seats[i];
        const u = userOf(s.key);
        if (u) { u.balance += s.stack + (s.inHand && t.phase !== 'showdown' ? s.totalIn : 0); delete u.pokerSeat; }
        t.seats[i] = null;
      }
    }
    seatOf.clear();
  }

  // Startup: anyone with chips still recorded at a table (crash/restart) gets them back.
  function recover(users) {
    let n = 0;
    for (const u of Object.values(users)) if (u.pokerSeat) { u.balance += Math.max(0, Math.floor(u.pokerSeat.chips || 0)); delete u.pokerSeat; n++; }
    return n;
  }

  return { actions, lobbyFor, tableState, refundInFlight, recover, STAKES, _tick: tick, _tables: tables };
}

module.exports = createPoker;
