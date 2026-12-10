'use strict';

// ----------------------------------------------------------------------------
// Live multiplayer card tables: everyone shares one table and plays against the dealer.
//  - Live Blackjack: up to 7 seats, everyone decides at the same time on a timer.
// State changes are pushed to each player individually (hole cards stay private).
// ----------------------------------------------------------------------------

const BJ_SEATS = 7;
const BJ_BET_MS = 12000;
const BJ_ACT_MS = 15000;
const BJ_RESULT_MS = 6000;


function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }

function createTables({ engine, cfg, settle, pushEach, hasClients, userOf, pub, save, manual = false }) {
  // =============================== Blackjack =================================
  const bj = { phase: 'betting', round: 1, endsAt: Date.now() + BJ_BET_MS, seats: new Map(), dealer: [], deck: [], holeShown: false };
  const bjTotal = (cards) => engine.bjTotal(cards).total;
  const isBJ = (cards) => cards.length === 2 && bjTotal(cards) === 21;

  function bjSnapshot() {
    return {
      phase: bj.phase, round: bj.round, remaining: Math.max(0, bj.endsAt - Date.now()), seatsMax: BJ_SEATS,
      dealer: bj.holeShown ? bj.dealer : bj.dealer.map((c, i) => (i === 1 ? null : c)),
      dealerTotal: bj.holeShown ? bjTotal(bj.dealer) : bj.dealer.length ? bjTotal([bj.dealer[0]]) : 0,
      seats: [...bj.seats.values()].map((s) => ({
        username: s.username, avatar: s.avatar, level: s.level, frame: s.frame, color: s.color,
        bet: s.bet, cards: s.cards, total: s.cards.length ? bjTotal(s.cards) : 0, status: s.status, payout: s.payout, outcome: s.outcome,
      })),
    };
  }
  const bjPush = () => pushEach(() => ({ type: 'blackjack', state: bjSnapshot() }));

  function bjDeal() {
    bj.deck = engine.newDeck(6);
    bj.dealer = [bj.deck.pop(), bj.deck.pop()];
    bj.holeShown = false;
    for (const s of bj.seats.values()) {
      s.cards = [bj.deck.pop(), bj.deck.pop()];
      s.status = isBJ(s.cards) ? 'blackjack' : 'playing';
    }
    // Dealer peeks for blackjack: if they have it, nobody gets to act.
    const anyPlaying = [...bj.seats.values()].some((s) => s.status === 'playing');
    if (isBJ(bj.dealer) || !anyPlaying) return bjDealerPlay();
    bj.phase = 'playing';
    bj.endsAt = Date.now() + BJ_ACT_MS;
    bjPush();
  }

  function bjCheckDone() {
    if (bj.phase === 'playing' && ![...bj.seats.values()].some((s) => s.status === 'playing')) bjDealerPlay();
  }

  function bjDealerPlay() {
    for (const s of bj.seats.values()) if (s.status === 'playing') s.status = 'stand';
    bj.phase = 'dealer';
    bj.holeShown = true;
    const needDraw = [...bj.seats.values()].some((s) => s.status === 'stand' || s.status === 'doubled');
    if (needDraw && !isBJ(bj.dealer)) while (bjTotal(bj.dealer) < 17) bj.dealer.push(bj.deck.pop());
    const d = bjTotal(bj.dealer);
    const dealerBJ = isBJ(bj.dealer);
    for (const [key, s] of bj.seats) {
      const p = bjTotal(s.cards);
      let payout = 0, outcome;
      if (s.status === 'bust') outcome = 'bust';
      else if (s.status === 'blackjack') { if (dealerBJ) { payout = s.bet; outcome = 'push'; } else { payout = s.bet * 2.5; outcome = 'blackjack'; } }
      else if (dealerBJ) outcome = 'lose';
      else if (d > 21 || p > d) { payout = s.bet * 2; outcome = 'win'; }
      else if (p === d) { payout = s.bet; outcome = 'push'; }
      else outcome = 'lose';
      s.outcome = outcome;
      const res = settle(key, 'liveblackjack', s.bet, payout, `live: ${p} vs dealer ${dealerBJ ? 'BJ' : d} (${outcome})`, { natural: s.status === 'blackjack' });
      s.payout = res ? res.payout : 0;
      s.settled = true;
    }
    bj.phase = 'result';
    bj.endsAt = Date.now() + BJ_RESULT_MS;
    bjPush();
  }

  function bjTick(now) {
    if (now < bj.endsAt) return;
    if (bj.phase === 'betting') {
      if (!bj.seats.size) { bj.endsAt = now + BJ_BET_MS; if (hasClients()) bjPush(); return; }
      bjDeal();
    } else if (bj.phase === 'playing') bjDealerPlay();
    else if (bj.phase === 'result') {
      bj.phase = 'betting'; bj.round++; bj.seats.clear(); bj.dealer = []; bj.holeShown = false;
      bj.endsAt = now + BJ_BET_MS;
      bjPush();
    }
  }

  const bjSeat = (key) => {
    const s = bj.seats.get(key);
    if (bj.phase !== 'playing' || !s || s.status !== 'playing') throw err("It's not your turn to act.");
    return s;
  };

  const tick = (now) => { bjTick(now); };
  if (!manual) setInterval(() => tick(Date.now()), 200).unref();

  // ================================ Actions ==================================
  const actions = {
    'blackjack/bet'(u, key, b) {
      if (bj.phase !== 'betting') throw err('Betting is closed. Wait for the next hand.');
      if (bj.seats.has(key)) throw err('You already have a seat this hand.');
      if (bj.seats.size >= BJ_SEATS) throw err('The table is full this hand. Try the next one!');
      const bet = engine.takeBet(u, b.bet);
      bj.seats.set(key, { ...pub(u), bet, cards: [], status: 'waiting', payout: null, outcome: null, settled: false });
      save();
      bjPush();
      return { ok: true, balance: u.balance };
    },
    'blackjack/hit'(u, key) {
      const s = bjSeat(key);
      s.cards.push(bj.deck.pop());
      const t = bjTotal(s.cards);
      if (t > 21) s.status = 'bust'; else if (t === 21) s.status = 'stand';
      bjPush(); bjCheckDone();
      return { ok: true };
    },
    'blackjack/stand'(u, key) {
      const s = bjSeat(key);
      s.status = 'stand';
      bjPush(); bjCheckDone();
      return { ok: true };
    },
    'blackjack/double'(u, key) {
      const s = bjSeat(key);
      if (s.cards.length !== 2) throw err('You can only double on your first two cards.');
      const extra = engine.takeBet(u, s.bet);
      s.bet += extra;
      s.cards.push(bj.deck.pop());
      s.status = bjTotal(s.cards) > 21 ? 'bust' : 'doubled';
      save();
      bjPush(); bjCheckDone();
      return { ok: true, balance: u.balance };
    },
  };

  // Shutdown: give back anything not yet settled.
  function refundInFlight() {
    for (const [key, s] of bj.seats) if (!s.settled) { const u = userOf(key); if (u) u.balance += s.bet; }
    bj.seats.clear();
  }

  return { actions, bjSnapshot, refundInFlight, _tick: tick, _bjTick: bjTick };
}

module.exports = createTables;
