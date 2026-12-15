'use strict';
const crypto = require('crypto');

// ---------------------------------------------------------------------------
// All game outcomes are decided here, on the server, with crypto-secure RNG.
// The browser only animates results; it never decides them.
// ---------------------------------------------------------------------------

class GameError extends Error {
  constructor(msg) { super(msg); this.status = 400; this.expose = true; }
}

const rInt = (n) => crypto.randomInt(n); // integer in [0, n)
const rFloat = () => crypto.randomBytes(6).readUIntBE(0, 6) / 2 ** 48; // [0, 1)

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Cards are { r: 1..13 (A..K), s: 0..3 (♠ ♥ ♦ ♣) }
function newDeck(decks = 1) {
  const d = [];
  for (let k = 0; k < decks; k++) for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) d.push({ r, s });
  return shuffle(d);
}

// The owner's private "always win" switch. Only the account named here can have it on
// (server.js lets only that account change it). Live multiplayer games never look at it.
const LUCK_USER = 'momoney';
const lucky = (u) => u.alwaysWin === true && String(u.username || '').toLowerCase() === LUCK_USER;
// Re-runs a random outcome until score(outcome) > 0 (a win); keeps the best one if none is found.
function bestOf(make, score, tries = 5000) {
  let best = null, bestScore = -Infinity;
  for (let i = 0; i < tries; i++) {
    const o = make();
    const sc = score(o);
    if (sc > 0) return o;
    if (sc > bestScore) { bestScore = sc; best = o; }
  }
  return best;
}

const int = (v) => (typeof v === 'number' || typeof v === 'string') && /^\d+$/.test(String(v)) ? Number(v) : NaN;
const round2 = (n) => Math.floor(n * 100) / 100;

// ------------------------------- Roulette data -------------------------------
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const rouletteColor = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

const ROULETTE_OUTSIDE = ['red', 'black', 'odd', 'even', 'low', 'high'];
function rouletteValidate(list) {
  if (!Array.isArray(list) || list.length === 0 || list.length > 60) throw new GameError('Place at least one bet.');
  return list.map((x) => {
    const type = String(x && x.type);
    const amount = int(x.amount);
    const value = x.value === undefined || x.value === null ? null : int(x.value);
    if (!Number.isFinite(amount) || amount < 1) throw new GameError('Invalid chip amount.');
    const ok =
      (type === 'straight' && value >= 0 && value <= 36) ||
      (['dozen', 'column'].includes(type) && value >= 1 && value <= 3) ||
      ROULETTE_OUTSIDE.includes(type);
    if (!ok) throw new GameError('Invalid roulette bet.');
    return { type, value: ROULETTE_OUTSIDE.includes(type) ? null : value, amount };
  });
}
function rouletteEval(bets, n) {
  const color = rouletteColor(n);
  let payout = 0, straightHit = false;
  for (const x of bets) {
    let m = 0;
    switch (x.type) {
      case 'straight': if (n === x.value) { m = 36; straightHit = true; } break;
      case 'red': if (color === 'red') m = 2; break;
      case 'black': if (color === 'black') m = 2; break;
      case 'odd': if (n && n % 2 === 1) m = 2; break;
      case 'even': if (n && n % 2 === 0) m = 2; break;
      case 'low': if (n >= 1 && n <= 18) m = 2; break;
      case 'high': if (n >= 19) m = 2; break;
      case 'dozen': if (n && Math.ceil(n / 12) === x.value) m = 3; break;
      case 'column': if (n && ((n - 1) % 3) + 1 === x.value) m = 3; break;
    }
    payout += x.amount * m;
  }
  return { payout, straightHit };
}

// ------------------------------ Deep Sea Hunter ------------------------------
// One dive = 20 harpoons, so a harpoon costs bet / 20. A fish worth N pays N harpoons and is
// caught with chance 0.97 / N, so every fish is equally fair (97%) whichever one you aim at.
const FISH = {
  shots: 20, rtp: 0.97,
  species: [['minnow', 1.5], ['clown', 2], ['angel', 3], ['puffer', 5], ['turtle', 8], ['ray', 15], ['shark', 40], ['kraken', 150]].map(([id, worth]) => ({ id, worth })),
};

// ------------------------------ Penalty Shootout -----------------------------
// Six spots to aim at. `save` = keeper's chance to stop a shot. Multiplier = 0.97 / chance of getting this far.
const PENALTY = { goals: 10, modes: { rookie: { save: 1 / 6 }, pro: { save: 1 / 3 }, legend: { save: 1 / 2 } } };
const penaltyMult = (n, mode) => (n ? round2(0.97 / Math.pow(1 - PENALTY.modes[mode].save, n)) : 1);

// ---------------------------------- Keno data --------------------------------
// KENO[picks][hits] = multiplier. 40 numbers, 10 drawn. RTP 96–98.5% for every pick count.
const KENO = {
  1: [0, 3.9],
  2: [0, 1.8, 4.9],
  3: [0, 0, 2.8, 49],
  4: [0, 0, 1.7, 9.8, 98],
  5: [0, 0, 1.4, 3.9, 13.7, 382],
  6: [0, 0, 0, 2.9, 8.8, 177, 697],
  7: [0, 0, 0, 2, 6.9, 29, 392, 784],
  8: [0, 0, 0, 2, 3.9, 10.8, 66, 392, 883],
  9: [0, 0, 0, 2, 2.5, 4.9, 14.7, 98, 490, 980],
  10: [0, 0, 0, 1.6, 2, 3.9, 6.9, 26, 98, 490, 980],
};

// ---------------------------------- Wheel data -------------------------------
// 30 segments each. RTP: low 96%, medium 98.3%, high 98%.
const seg = (pairs) => pairs.flatMap(([m, n]) => Array(n).fill(m));
const spread = (arr) => { // interleave so equal values aren't bunched together
  const out = []; const buckets = {};
  for (const m of arr) (buckets[m] = buckets[m] || []).push(m);
  const keys = Object.keys(buckets).sort((a, b) => buckets[b].length - buckets[a].length);
  while (out.length < arr.length) for (const k of keys) if (buckets[k].length) out.push(Number(buckets[k].pop()));
  return out;
};
const WHEEL = {
  low: spread(seg([[1.5, 12], [1.2, 9], [0, 9]])),
  medium: spread(seg([[0, 16], [1.5, 3], [2, 9], [3, 1], [4, 1]])),
  high: [29.4, ...Array(29).fill(0)],
};

// ---------------------------------- Tower data -------------------------------
const TOWER_LEVELS = 8;
const TOWER = { easy: { tiles: 4, bombs: 1 }, medium: { tiles: 3, bombs: 1 }, hard: { tiles: 2, bombs: 1 } };

// --------------------------------- Slots data --------------------------------
// RTP with these weights/pays is about 96.6%.
const SLOT_SYMBOLS = [
  { id: 'cherry', w: 30, pay3: 10 },
  { id: 'lemon', w: 25, pay3: 12 },
  { id: 'orange', w: 20, pay3: 20 },
  { id: 'grape', w: 15, pay3: 40 },
  { id: 'bell', w: 8, pay3: 100 },
  { id: 'diamond', w: 5, pay3: 200 },
  { id: 'seven', w: 3, pay3: 500 },
];
const SLOT_TOTAL_W = SLOT_SYMBOLS.reduce((a, s) => a + s.w, 0);
function slotPick() {
  let x = rInt(SLOT_TOTAL_W);
  for (const s of SLOT_SYMBOLS) { if (x < s.w) return s.id; x -= s.w; }
  return SLOT_SYMBOLS[0].id;
}

// --------------------------------- Plinko data -------------------------------
const PLINKO_ROWS = 12;
const PLINKO = {
  low: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10],
  medium: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
  high: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170],
};

// ---------------------------------- Crash ------------------------------------
const CRASH_K = 0.00008; // multiplier = e^(K * ms): 2x at ~8.7s, 10x at ~29s
const crashMultAt = (ms) => round2(Math.exp(CRASH_K * Math.max(0, ms)));
const crashTimeFor = (m) => Math.log(m) / CRASH_K;
// House edge ~1%: P(result >= m) = 0.99 / m. Used by Crash, Live Crash and Limbo.
const crashPoint = () => Math.min(1000000, Math.max(1, Math.floor(99 / (1 - rFloat())) / 100));

// ---------------------------------- Mines ------------------------------------
function minesMult(gems, mines) {
  let m = 0.99;
  for (let i = 0; i < gems; i++) m *= (25 - i) / (25 - mines - i);
  return gems === 0 ? 1 : round2(m);
}

// ------------------------------- Chicken Dash --------------------------------
// Cross lanes one at a time. Each lane has a fixed chance of a car. Multiplier = 0.99 / P(survive).
const CHICKEN = {
  easy: { lanes: 24, hit: 0.04 },
  medium: { lanes: 20, hit: 0.12 },
  hard: { lanes: 16, hit: 0.2 },
  daredevil: { lanes: 12, hit: 0.35 },
};
const chickenMult = (lane, mode) => (lane ? round2(0.99 / Math.pow(1 - CHICKEN[mode].hit, lane)) : 1);

// ------------------------------- Balloon Pump --------------------------------
// 25 "air slots", some of them pop the balloon. Same maths as Mines, revealed in order.
const PUMP = { low: 1, medium: 3, high: 5, extreme: 10 };

// ------------------------------- Scratch cards -------------------------------
// Prize decided first, then a 3x3 card is built that shows it. RTP 96%.
const SCRATCH_PRIZES = [
  { sym: '💎', mult: 100, p: 0.002 },
  { sym: '7️⃣', mult: 20, p: 0.01 },
  { sym: '🍒', mult: 5, p: 0.05 },
  { sym: '🍋', mult: 2, p: 0.1 },
  { sym: '⭐', mult: 1, p: 0.11 },
];
const SCRATCH_SYMS = SCRATCH_PRIZES.map((x) => x.sym);

// -------------------------------- Blackjack ----------------------------------
function bjTotal(cards) {
  let t = 0, aces = 0;
  for (const c of cards) {
    if (c.r === 1) { aces++; t += 11; } else t += Math.min(c.r, 10);
  }
  while (t > 21 && aces) { t -= 10; aces--; }
  return { total: t, soft: aces > 0 };
}
const bjVal = (c) => Math.min(c.r, 10);

// --------------------------------- Baccarat ----------------------------------
const bacVal = (c) => (c.r >= 10 ? 0 : c.r);
const bacTotal = (cards) => cards.reduce((a, c) => a + bacVal(c), 0) % 10;

// ------------------------------ Video poker ----------------------------------
const POKER_PAYS = [
  ['Royal Flush', 800], ['Straight Flush', 50], ['Four of a Kind', 25], ['Full House', 9],
  ['Flush', 6], ['Straight', 4], ['Three of a Kind', 3], ['Two Pair', 2], ['Jacks or Better', 1],
];
function pokerEval(hand) {
  const counts = {};
  for (const c of hand) counts[c.r] = (counts[c.r] || 0) + 1;
  const groups = Object.entries(counts).map(([r, n]) => ({ r: Number(r), n })).sort((a, b) => b.n - a.n);
  const flush = hand.every((c) => c.s === hand[0].s);
  const ranks = hand.map((c) => c.r).sort((a, b) => a - b);
  const unique = new Set(ranks).size === 5;
  const broadway = ranks.join(',') === '1,10,11,12,13';
  const straight = unique && (ranks[4] - ranks[0] === 4 || broadway);
  let name = null;
  if (straight && flush && broadway) name = 'Royal Flush';
  else if (straight && flush) name = 'Straight Flush';
  else if (groups[0].n === 4) name = 'Four of a Kind';
  else if (groups[0].n === 3 && groups[1].n === 2) name = 'Full House';
  else if (flush) name = 'Flush';
  else if (straight) name = 'Straight';
  else if (groups[0].n === 3) name = 'Three of a Kind';
  else if (groups[0].n === 2 && groups[1].n === 2) name = 'Two Pair';
  else if (groups[0].n === 2 && [1, 11, 12, 13].includes(groups[0].r)) name = 'Jacks or Better';
  const mult = name ? POKER_PAYS.find((p) => p[0] === name)[1] : 0;
  return { name, mult };
}

// ------------------------- Hold'em hand ranking (7 cards) --------------------
// Score = [category, tiebreakers...] compared left to right. Aces high (14), A-2-3-4-5 is a 5-high straight.
const HOLDEM_NAMES = ['High Card', 'Pair', 'Two Pair', 'Three of a Kind', 'Straight', 'Flush', 'Full House', 'Four of a Kind', 'Straight Flush', 'Royal Flush'];
function rank5(cards) {
  const v = cards.map((c) => (c.r === 1 ? 14 : c.r)).sort((a, b) => b - a);
  const flush = cards.every((c) => c.s === cards[0].s);
  const uniq = [...new Set(v)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (v[0] - v[4] === 4) straightHigh = v[0];
    else if (v.join() === '14,5,4,3,2') straightHigh = 5;
  }
  const counts = {};
  for (const x of v) counts[x] = (counts[x] || 0) + 1;
  const groups = Object.entries(counts).map(([r, n]) => [n, Number(r)]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const byGroup = groups.map((g) => g[1]);
  if (straightHigh && flush) return [straightHigh === 14 ? 9 : 8, straightHigh];
  if (groups[0][0] === 4) return [7, ...byGroup];
  if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...byGroup];
  if (flush) return [5, ...v];
  if (straightHigh) return [4, straightHigh];
  if (groups[0][0] === 3) return [3, ...byGroup];
  if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...byGroup];
  if (groups[0][0] === 2) return [1, ...byGroup];
  return [0, ...v];
}
const cmpScore = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
// Best 5-card hand from 5–7 cards. With fewer than 5 cards (e.g. pre-flop) it only
// reports a pair or high card, which is all that's possible.
function bestHand(cards) {
  const n = cards.length;
  if (n < 5) {
    const ranks = cards.map((c) => (c.r === 1 ? 14 : c.r)).sort((a, b) => b - a);
    const pair = ranks.find((r, i) => ranks.indexOf(r) !== i);
    return pair ? { score: [1, pair], name: 'Pair', cards } : { score: [0, ...ranks], name: 'High Card', cards };
  }
  let best = null, bestCards = null;
  const skip = n - 5; // how many cards to leave out (0, 1 or 2)
  const consider = (five) => { const s = rank5(five); if (!best || cmpScore(s, best) > 0) { best = s; bestCards = five; } };
  if (skip === 0) consider(cards);
  else if (skip === 1) for (let a = 0; a < n; a++) consider(cards.filter((_, i) => i !== a));
  else for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) consider(cards.filter((_, i) => i !== a && i !== b));
  return { score: best, name: HOLDEM_NAMES[best[0]], cards: bestCards };
}

// =============================================================================

// hooks.onFinish(user, event) runs after every finished round (XP, tasks, live feed) and may return extra fields.
function createEngine(cfg, achievements, hooks = {}) {
  function takeBet(user, amount) {
    const bet = int(amount);
    if (!Number.isFinite(bet) || bet < cfg.minBet) throw new GameError(`Minimum bet is ${cfg.minBet}.`);
    if (bet > cfg.maxBet) throw new GameError(`Maximum bet is ${cfg.maxBet.toLocaleString()}.`);
    if (bet > user.balance) throw new GameError(`Not enough ${cfg.currencyName}.`);
    user.balance -= bet;
    return bet;
  }

  function checkFunds(user, amount) {
    if (amount > user.balance) throw new GameError(`Not enough ${cfg.currencyName}.`);
  }

  // Settle a finished round: pay out, update stats/history, check achievements.
  function finish(user, game, bet, payout, details, ev = {}) {
    // Epsilon guards float error, e.g. 100 * 1.13 = 112.99999999999999.
    payout = Math.max(0, Math.floor(payout + 1e-7));
    // Player-vs-player poker keeps winnings at the table (chips), so it only records the round.
    if (!ev.noCredit) user.balance += payout;
    const s = user.stats;
    const profit = payout - bet;
    const mult = bet > 0 ? payout / bet : 0;
    s.rounds++;
    s.wagered += bet;
    s.won += payout;
    if (profit > 0) s.wins++; else if (profit < 0) s.losses++;
    if (profit > s.biggestWin) s.biggestWin = profit;
    if (mult > s.bestMultiplier) s.bestMultiplier = round2(mult);
    const g = (s.perGame[game] = s.perGame[game] || { rounds: 0, wagered: 0, won: 0 });
    g.rounds++; g.wagered += bet; g.won += payout;
    user.history.unshift({ t: Date.now(), game, bet, payout, details });
    if (user.history.length > 100) user.history.length = 100;
    const event = { game, bet, payout, mult, profit, ...ev };
    const extra = hooks.onFinish ? hooks.onFinish(user, event) || {} : {};
    const unlocked = achievements.check(user, event);
    return { done: true, bet, payout, profit, mult: round2(mult), unlocked, ...extra };
  }

  const H = {};

  // --------------------------------- Dice ------------------------------------
  H.dice = {
    roll(u, b) {
      const target = Math.round(Number(b.target) * 100) / 100;
      const mode = b.mode === 'under' ? 'under' : 'over';
      if (!(target >= 2 && target <= 98)) throw new GameError('Target must be between 2 and 98.');
      const chance = mode === 'under' ? target : 100 - target;
      const mult = Math.floor((99 / chance) * 10000) / 10000;
      const bet = takeBet(u, b.bet);
      const wins = (r) => (mode === 'under' ? r < target : r >= target);
      const rollOnce = () => rInt(10000) / 100; // 0.00 .. 99.99
      const roll = lucky(u) ? bestOf(rollOnce, (r) => (wins(r) ? 1 : -1)) : rollOnce();
      const win = wins(roll);
      return { roll, win, ...finish(u, 'dice', bet, win ? bet * mult : 0, `${mode} ${target} → ${roll.toFixed(2)}`) };
    },
  };

  // ------------------------------- Coin flip ---------------------------------
  H.coinflip = {
    flip(u, b) {
      const side = b.side === 'tails' ? 'tails' : 'heads';
      const bet = takeBet(u, b.bet);
      const result = lucky(u) ? side : rInt(2) ? 'heads' : 'tails';
      const win = result === side;
      u.stats.coinStreak = win ? (u.stats.coinStreak || 0) + 1 : 0;
      return { result, win, ...finish(u, 'coinflip', bet, win ? bet * 1.96 : 0, `${side} → ${result}`, { coinStreak: u.stats.coinStreak }) };
    },
  };

  // -------------------------------- Roulette ---------------------------------
  H.roulette = {
    spin(u, b) {
      const bets = rouletteValidate(b.bets);
      const total = bets.reduce((a, x) => a + x.amount, 0);
      const bet = takeBet(u, total);
      let n = rInt(37);
      if (lucky(u)) { // a random number among those that pay more than the stake (or the best one)
        const pay = (x) => rouletteEval(bets, x).payout;
        const all = [...Array(37).keys()];
        const good = all.filter((x) => pay(x) > bet);
        n = good.length ? good[rInt(good.length)] : all.reduce((a, x) => (pay(x) > pay(a) ? x : a), n);
      }
      const color = rouletteColor(n);
      const { payout, straightHit } = rouletteEval(bets, n);
      return { number: n, color, ...finish(u, 'roulette', bet, payout, `${n} ${color}`, { straightHit }) };
    },
  };

  // ---------------------------------- Keno -----------------------------------
  H.keno = {
    play(u, b) {
      if (!Array.isArray(b.picks)) throw new GameError('Pick between 1 and 10 numbers.');
      const picks = [...new Set(b.picks.map(int))];
      if (picks.length < 1 || picks.length > 10 || picks.length !== b.picks.length || picks.some((n) => !(n >= 1 && n <= 40))) {
        throw new GameError('Pick between 1 and 10 different numbers from 1 to 40.');
      }
      const bet = takeBet(u, b.bet);
      const drawOnce = () => shuffle([...Array(40).keys()].map((i) => i + 1)).slice(0, 10);
      const hitsIn = (d) => picks.filter((n) => d.includes(n)).length;
      const drawn = lucky(u) ? bestOf(drawOnce, (d) => (KENO[picks.length][hitsIn(d)] || 0) - 1) : drawOnce();
      const hits = hitsIn(drawn);
      const mult = KENO[picks.length][hits] || 0;
      return { drawn, hits, multiplier: mult, ...finish(u, 'keno', bet, bet * mult, `${hits}/${picks.length} hits`) };
    },
  };

  // ---------------------------------- Limbo ----------------------------------
  H.limbo = {
    play(u, b) {
      const target = round2(Number(b.target));
      if (!(target >= 1.01 && target <= 1000000)) throw new GameError('Target must be between 1.01x and 1,000,000x.');
      const bet = takeBet(u, b.bet);
      let result = crashPoint();
      if (lucky(u)) {
        result = bestOf(crashPoint, (r) => (r >= target ? 1 : -1), 500);
        if (result < target) result = target; // very high targets: land right on it
      }
      const win = result >= target;
      return { result, win, ...finish(u, 'limbo', bet, win ? bet * target : 0, `target ${target}x → ${result}x`) };
    },
  };

  // ---------------------------------- Wheel ----------------------------------
  H.wheel = {
    spin(u, b) {
      const risk = WHEEL[b.risk] ? b.risk : 'medium';
      const bet = takeBet(u, b.bet);
      const winning = WHEEL[risk].map((m, i) => (m > 1 ? i : -1)).filter((i) => i >= 0);
      const segment = lucky(u) ? winning[rInt(winning.length)] : rInt(WHEEL[risk].length);
      const mult = WHEEL[risk][segment];
      return { segment, multiplier: mult, ...finish(u, 'wheel', bet, bet * mult, `${risk} → ${mult}x`) };
    },
  };

  // ---------------------------------- Hi-Lo ----------------------------------
  // Each guess is "higher or same" / "lower or same" on a fresh random card (infinite deck). Fair odds × 0.99.
  const hiloP = (r, dir) => (dir === 'higher' ? (14 - r) / 13 : r / 13);
  function hiloView(s) {
    return {
      state: 'playing', bet: s.bet, card: s.card, history: s.history, mult: round2(s.mult),
      higher: round2(Math.min(s.mult * (0.99 / hiloP(s.card.r, 'higher')), 1e9)),
      lower: round2(Math.min(s.mult * (0.99 / hiloP(s.card.r, 'lower')), 1e9)),
    };
  }
  const drawCard = () => ({ r: rInt(13) + 1, s: rInt(4) });
  H.hilo = {
    start(u, b) {
      if (u.active.hilo) throw new GameError('Finish your current round first.');
      const bet = takeBet(u, b.bet);
      u.active.hilo = { bet, card: drawCard(), history: [], mult: 1, guesses: 0 };
      return hiloView(u.active.hilo);
    },
    guess(u, b) {
      const s = u.active.hilo;
      if (!s) throw new GameError('Start a round first.');
      const dir = b.dir === 'lower' ? 'lower' : b.dir === 'skip' ? 'skip' : 'higher';
      const prev = s.card;
      const next = lucky(u) && dir !== 'skip'
        ? bestOf(drawCard, (c) => ((dir === 'higher' ? c.r >= prev.r : c.r <= prev.r) ? 1 : -1))
        : drawCard();
      s.history.push({ card: prev, dir });
      if (s.history.length > 30) s.history.shift();
      s.card = next;
      if (dir === 'skip') return hiloView(s);
      const ok = dir === 'higher' ? next.r >= prev.r : next.r <= prev.r;
      if (!ok) {
        delete u.active.hilo;
        return { state: 'bust', card: next, history: s.history, ...finish(u, 'hilo', s.bet, 0, `bust after ${s.guesses} guesses`) };
      }
      s.mult *= 0.99 / hiloP(prev.r, dir);
      s.guesses++;
      return hiloView(s);
    },
    cashout(u) {
      const s = u.active.hilo;
      if (!s) throw new GameError('No round running.');
      if (!s.guesses) throw new GameError('Make at least one correct guess first.');
      delete u.active.hilo;
      return { state: 'cashed', card: s.card, history: s.history, ...finish(u, 'hilo', s.bet, s.bet * round2(s.mult), `${s.guesses} correct guesses`) };
    },
    state(u) { return u.active.hilo ? hiloView(u.active.hilo) : { state: 'idle' }; },
  };

  // ---------------------------------- Tower ----------------------------------
  const towerMult = (level, mode) => {
    if (!level) return 1;
    const { tiles, bombs } = TOWER[mode];
    return round2(0.99 * Math.pow(tiles / (tiles - bombs), level));
  };
  function towerView(s) {
    return { state: 'playing', bet: s.bet, mode: s.mode, picks: s.picks, level: s.picks.length, mult: towerMult(s.picks.length, s.mode), next: towerMult(s.picks.length + 1, s.mode) };
  }
  function towerCashout(u, s) {
    delete u.active.tower;
    return { state: 'cashed', bombs: s.bombs, picks: s.picks, ...finish(u, 'tower', s.bet, s.bet * towerMult(s.picks.length, s.mode), `${s.mode}, level ${s.picks.length}`) };
  }
  H.tower = {
    start(u, b) {
      if (u.active.tower) throw new GameError('Finish your current climb first.');
      const mode = TOWER[b.mode] ? b.mode : 'medium';
      const bet = takeBet(u, b.bet);
      const { tiles, bombs } = TOWER[mode];
      // bombs[level] = list of bomb columns on that level
      const layout = Array.from({ length: TOWER_LEVELS }, () => shuffle([...Array(tiles).keys()]).slice(0, bombs));
      u.active.tower = { bet, mode, bombs: layout, picks: [] };
      return towerView(u.active.tower);
    },
    pick(u, b) {
      const s = u.active.tower;
      if (!s) throw new GameError('Start a climb first.');
      const col = int(b.col);
      if (!(col >= 0 && col < TOWER[s.mode].tiles)) throw new GameError('Invalid tile.');
      const level = s.picks.length;
      if (lucky(u) && s.bombs[level].includes(col)) {
        const { tiles, bombs } = TOWER[s.mode];
        s.bombs[level] = shuffle([...Array(tiles).keys()].filter((c) => c !== col)).slice(0, bombs);
      }
      s.picks.push(col);
      if (s.bombs[level].includes(col)) {
        delete u.active.tower;
        return { state: 'bust', bombs: s.bombs, picks: s.picks, ...finish(u, 'tower', s.bet, 0, `${s.mode}, fell at level ${level + 1}`) };
      }
      if (s.picks.length === TOWER_LEVELS) return towerCashout(u, s);
      return towerView(s);
    },
    cashout(u) {
      const s = u.active.tower;
      if (!s) throw new GameError('No climb running.');
      if (!s.picks.length) throw new GameError('Climb at least one level first.');
      return towerCashout(u, s);
    },
    state(u) { return u.active.tower ? towerView(u.active.tower) : { state: 'idle' }; },
  };

  // ------------------------------ Chicken Dash -------------------------------
  const chickenView = (s) => ({ state: 'playing', bet: s.bet, mode: s.mode, lane: s.lane, mult: chickenMult(s.lane, s.mode), next: chickenMult(s.lane + 1, s.mode) });
  function chickenCashout(u, s) {
    delete u.active.chicken;
    return { state: 'cashed', lane: s.lane, ...finish(u, 'chicken', s.bet, s.bet * chickenMult(s.lane, s.mode), `${s.mode}, crossed ${s.lane} lanes`) };
  }
  H.chicken = {
    start(u, b) {
      if (u.active.chicken) throw new GameError('Finish your current run first.');
      const mode = CHICKEN[b.mode] ? b.mode : 'medium';
      const bet = takeBet(u, b.bet);
      u.active.chicken = { bet, mode, lane: 0 };
      return chickenView(u.active.chicken);
    },
    step(u) {
      const s = u.active.chicken;
      if (!s) throw new GameError('Start a run first.');
      if (!lucky(u) && rInt(10000) < CHICKEN[s.mode].hit * 10000) {
        delete u.active.chicken;
        return { state: 'hit', lane: s.lane + 1, ...finish(u, 'chicken', s.bet, 0, `${s.mode}, hit in lane ${s.lane + 1}`) };
      }
      s.lane++;
      if (s.lane === CHICKEN[s.mode].lanes) return chickenCashout(u, s);
      return chickenView(s);
    },
    cashout(u) {
      const s = u.active.chicken;
      if (!s) throw new GameError('No run in progress.');
      if (!s.lane) throw new GameError('Cross at least one lane first.');
      return chickenCashout(u, s);
    },
    state(u) { return u.active.chicken ? chickenView(u.active.chicken) : { state: 'idle' }; },
  };

  // ------------------------------- Balloon Pump ------------------------------
  const pumpView = (s) => ({ state: 'playing', bet: s.bet, risk: s.risk, pumps: s.pumps, max: 25 - PUMP[s.risk], mult: minesMult(s.pumps, PUMP[s.risk]), next: minesMult(s.pumps + 1, PUMP[s.risk]) });
  function pumpCashout(u, s) {
    delete u.active.pump;
    return { state: 'cashed', pumps: s.pumps, ...finish(u, 'pump', s.bet, s.bet * minesMult(s.pumps, PUMP[s.risk]), `${s.risk}, ${s.pumps} pumps`) };
  }
  H.pump = {
    start(u, b) {
      if (u.active.pump) throw new GameError('Finish your current balloon first.');
      const risk = PUMP[b.risk] ? b.risk : 'medium';
      const bet = takeBet(u, b.bet);
      const slots = shuffle([...Array(25).keys()].map((i) => i < PUMP[risk]));
      u.active.pump = { bet, risk, slots, pumps: 0 };
      return pumpView(u.active.pump);
    },
    pump(u) {
      const s = u.active.pump;
      if (!s) throw new GameError('Start a balloon first.');
      if (lucky(u) && s.slots[s.pumps]) { // swap the pop with a safe slot further on
        const j = s.slots.findIndex((x, i) => i > s.pumps && !x);
        if (j > 0) [s.slots[s.pumps], s.slots[j]] = [s.slots[j], s.slots[s.pumps]];
      }
      if (s.slots[s.pumps]) {
        delete u.active.pump;
        return { state: 'popped', pumps: s.pumps + 1, ...finish(u, 'pump', s.bet, 0, `${s.risk}, popped on pump ${s.pumps + 1}`) };
      }
      s.pumps++;
      if (s.pumps === 25 - PUMP[s.risk]) return pumpCashout(u, s);
      return pumpView(s);
    },
    cashout(u) {
      const s = u.active.pump;
      if (!s) throw new GameError('No balloon in progress.');
      if (!s.pumps) throw new GameError('Pump at least once first.');
      return pumpCashout(u, s);
    },
    state(u) { return u.active.pump ? pumpView(u.active.pump) : { state: 'idle' }; },
  };

  // ------------------------------- Scratch card ------------------------------
  H.scratch = {
    buy(u, b) {
      const bet = takeBet(u, b.bet);
      const drawPrize = () => {
        let x = rFloat();
        for (const p of SCRATCH_PRIZES) { if (x < p.p) return p; x -= p.p; }
        return null;
      };
      const prize = lucky(u) ? bestOf(drawPrize, (p) => (p ? p.mult - 1 : -1)) : drawPrize();
      // Build 9 cells: the prize symbol exactly 3 times (if any), every other symbol at most twice.
      const cells = [];
      if (prize) cells.push(prize.sym, prize.sym, prize.sym);
      const others = shuffle(SCRATCH_SYMS.filter((s) => !prize || s !== prize.sym).flatMap((s) => [s, s]));
      while (cells.length < 9) cells.push(others.pop());
      shuffle(cells);
      return { cells, prize: prize ? { sym: prize.sym, mult: prize.mult } : null, ...finish(u, 'scratch', bet, prize ? bet * prize.mult : 0, prize ? `3× ${prize.sym} (${prize.mult}x)` : 'No match') };
    },
  };

  // ------------------------------- Dragon Tiger ------------------------------
  // One card each (infinite deck), highest wins. Dragon/Tiger pay 1:1 (half back on a tie). Tie pays 11:1.
  H.dragontiger = {
    deal(u, b) {
      const bets = { dragon: int(b.dragon || 0), tiger: int(b.tiger || 0), tie: int(b.tie || 0) };
      if (Object.values(bets).some((v) => !Number.isFinite(v))) throw new GameError('Invalid bet amount.');
      const total = bets.dragon + bets.tiger + bets.tie;
      if (!total) throw new GameError('Place a bet on Dragon, Tiger or Tie.');
      const bet = takeBet(u, total);
      const dealOnce = () => {
        const D = { r: rInt(13) + 1, s: rInt(4) };
        const T = { r: rInt(13) + 1, s: rInt(4) };
        const winner = D.r > T.r ? 'dragon' : T.r > D.r ? 'tiger' : 'tie';
        const payout = winner === 'tie' ? bets.tie * 12 + (bets.dragon + bets.tiger) / 2 : bets[winner] * 2;
        return { D, T, winner, payout };
      };
      const { D, T, winner, payout } = lucky(u) ? bestOf(dealOnce, (o) => o.payout - bet, 500) : dealOnce();
      return { dragon: D, tiger: T, winner, ...finish(u, 'dragontiger', bet, payout, `D ${D.r} – T ${T.r}: ${winner}`) };
    },
  };

  // ----------------------------- Deep Sea Hunter -----------------------------
  const fishView = (s) => ({ state: 'playing', bet: s.bet, left: s.left, won: s.won, caught: s.caught });
  H.fish = {
    start(u, b) {
      if (u.active.fish) throw new GameError('Finish your current dive first.');
      const bet = takeBet(u, b.bet);
      u.active.fish = { bet, left: FISH.shots, won: 0, caught: 0 };
      return fishView(u.active.fish);
    },
    // Only harpoons that reach a fish are sent here; a shot into open water is free.
    shoot(u, b) {
      const s = u.active.fish;
      if (!s) throw new GameError('Start a dive first.');
      const f = FISH.species.find((x) => x.id === b.fish);
      if (!f) throw new GameError('Unknown fish.');
      const hit = lucky(u) || rInt(1000000) < (FISH.rtp / f.worth) * 1000000;
      s.left--;
      if (hit) { s.won += f.worth; s.caught++; }
      const res = { hit, fish: f.id, worth: f.worth, left: s.left, won: s.won, caught: s.caught };
      if (s.left > 0) return { state: 'playing', ...res };
      delete u.active.fish;
      return { state: 'finished', ...res, ...finish(u, 'fish', s.bet, (s.bet * s.won) / FISH.shots, `${s.caught} fish caught`) };
    },
    state(u) { return u.active.fish ? fishView(u.active.fish) : { state: 'idle' }; },
  };

  // ----------------------------- Penalty Shootout ----------------------------
  const penaltyView = (s) => ({ state: 'playing', bet: s.bet, mode: s.mode, goals: s.goals, mult: penaltyMult(s.goals, s.mode), next: penaltyMult(s.goals + 1, s.mode) });
  function penaltyCashout(u, s) {
    delete u.active.penalty;
    return { state: 'cashed', goals: s.goals, ...finish(u, 'penalty', s.bet, s.bet * penaltyMult(s.goals, s.mode), `${s.mode}, ${s.goals} goal${s.goals === 1 ? '' : 's'}`) };
  }
  H.penalty = {
    start(u, b) {
      if (u.active.penalty) throw new GameError('Finish your current shootout first.');
      const mode = Object.prototype.hasOwnProperty.call(PENALTY.modes, b.mode) ? b.mode : 'pro';
      const bet = takeBet(u, b.bet);
      u.active.penalty = { bet, mode, goals: 0 };
      return penaltyView(u.active.penalty);
    },
    kick(u, b) {
      const s = u.active.penalty;
      if (!s) throw new GameError('Start a shootout first.');
      const zone = int(b.zone);
      if (!(zone >= 0 && zone <= 5)) throw new GameError('Pick a spot in the goal.');
      const saved = !lucky(u) && rInt(1000000) < PENALTY.modes[s.mode].save * 1000000;
      // Where the keeper dives: onto the ball, or to one of the five other spots.
      const dive = saved ? zone : (zone + 1 + rInt(5)) % 6;
      if (saved) {
        delete u.active.penalty;
        return { state: 'saved', zone, dive, goals: s.goals, ...finish(u, 'penalty', s.bet, 0, `${s.mode}, saved after ${s.goals} goal${s.goals === 1 ? '' : 's'}`) };
      }
      s.goals++;
      if (s.goals === PENALTY.goals) return { zone, dive, ...penaltyCashout(u, s) };
      return { zone, dive, ...penaltyView(s) };
    },
    cashout(u) {
      const s = u.active.penalty;
      if (!s) throw new GameError('No shootout in progress.');
      if (!s.goals) throw new GameError('Score at least once first.');
      return penaltyCashout(u, s);
    },
    state(u) { return u.active.penalty ? penaltyView(u.active.penalty) : { state: 'idle' }; },
  };

  // --------------------------------- Slots -----------------------------------
  H.slots = {
    spin(u, b) {
      const bet = takeBet(u, b.bet);
      const spinOnce = () => {
        const reels = [slotPick(), slotPick(), slotPick()];
        if (reels[0] === reels[1] && reels[1] === reels[2]) return { reels, mult: SLOT_SYMBOLS.find((s) => s.id === reels[0]).pay3, line: `3× ${reels[0]}` };
        if (reels.filter((r) => r === 'cherry').length === 2) return { reels, mult: 1.5, line: '2× cherry' };
        return { reels, mult: 0, line: null };
      };
      const { reels, mult, line } = lucky(u) ? bestOf(spinOnce, (o) => o.mult - 1) : spinOnce();
      const jackpot = mult === 500;
      return { reels, line, ...finish(u, 'slots', bet, bet * mult, reels.join(' | '), { jackpot }) };
    },
  };

  // --------------------------------- Plinko ----------------------------------
  H.plinko = {
    drop(u, b) {
      const risk = PLINKO[b.risk] ? b.risk : 'medium';
      const bet = takeBet(u, b.bet);
      const dropOnce = () => Array.from({ length: PLINKO_ROWS }, () => rInt(2));
      const slotOf = (p) => p.reduce((a, x) => a + x, 0);
      const path = lucky(u) ? bestOf(dropOnce, (p) => PLINKO[risk][slotOf(p)] - 1) : dropOnce();
      const slot = slotOf(path);
      const mult = PLINKO[risk][slot];
      const plinkoEdge = slot === 0 || slot === PLINKO_ROWS;
      return { path, slot, multiplier: mult, ...finish(u, 'plinko', bet, bet * mult, `${risk} risk → ${mult}x`, { plinkoEdge }) };
    },
  };

  // --------------------------------- Crash -----------------------------------
  function crashSettle(u, s, cashedAt) {
    delete u.active.crash;
    const payout = cashedAt ? s.bet * cashedAt : 0;
    const res = finish(u, 'crash', s.bet, payout, cashedAt ? `cashed ${cashedAt}x (crash ${s.cp}x)` : `crashed ${s.cp}x`, { crashMult: cashedAt || 0 });
    return { state: cashedAt ? 'cashed' : 'crashed', crashPoint: s.cp, cashedAt: cashedAt || null, ...res };
  }
  function crashResolve(u, wantCashout) {
    const s = u.active.crash;
    if (!s) return { state: 'idle' };
    const elapsed = Date.now() - s.start;
    if (s.auto && s.auto <= s.cp && elapsed >= crashTimeFor(s.auto)) return crashSettle(u, s, s.auto);
    // With the owner's switch on, reaching the crash point cashes out instead of crashing.
    if (elapsed >= crashTimeFor(s.cp)) return crashSettle(u, s, lucky(u) ? s.cp : null);
    const mult = Math.min(crashMultAt(elapsed), s.cp);
    if (wantCashout) return crashSettle(u, s, mult);
    return { state: 'running', elapsed, mult, bet: s.bet, auto: s.auto };
  }
  H.crash = {
    start(u, b) {
      if (u.active.crash) throw new GameError('A round is already running.');
      let auto = null;
      if (b.autoCashout !== undefined && b.autoCashout !== null && b.autoCashout !== '') {
        auto = round2(Number(b.autoCashout));
        if (!(auto >= 1.01 && auto <= 10000)) throw new GameError('Auto cash-out must be between 1.01x and 10000x.');
      }
      const bet = takeBet(u, b.bet);
      let cp = Math.min(10000, crashPoint());
      // Switch on: the rocket always gets past 1.2x and past the auto cash-out.
      if (lucky(u)) cp = Math.min(10000, Math.max(cp, auto || 0, round2(1.2 + rFloat())));
      u.active.crash = { bet, cp, auto, start: Date.now() };
      return crashResolve(u, false);
    },
    status(u) { return crashResolve(u, false); },
    cashout(u) {
      if (!u.active.crash) throw new GameError('No round running.');
      return crashResolve(u, true);
    },
    state(u) { return crashResolve(u, false); },
  };

  // --------------------------------- Mines -----------------------------------
  function minesView(s) {
    const gems = s.revealed.length;
    return { state: 'playing', bet: s.bet, mineCount: s.mines.length, revealed: s.revealed, mult: minesMult(gems, s.mines.length), next: minesMult(gems + 1, s.mines.length) };
  }
  function minesCashout(u, s) {
    delete u.active.mines;
    const mult = minesMult(s.revealed.length, s.mines.length);
    return { state: 'cashed', mines: s.mines, revealed: s.revealed, ...finish(u, 'mines', s.bet, s.bet * mult, `${s.mines.length} mines, ${s.revealed.length} gems`, { minesGems: s.revealed.length }) };
  }
  H.mines = {
    start(u, b) {
      if (u.active.mines) throw new GameError('Finish your current round first.');
      const count = int(b.mines);
      if (!(count >= 1 && count <= 24)) throw new GameError('Choose between 1 and 24 mines.');
      const bet = takeBet(u, b.bet);
      const mines = shuffle([...Array(25).keys()]).slice(0, count);
      u.active.mines = { bet, mines, revealed: [] };
      return minesView(u.active.mines);
    },
    reveal(u, b) {
      const s = u.active.mines;
      if (!s) throw new GameError('Start a round first.');
      const tile = int(b.tile);
      if (!(tile >= 0 && tile <= 24) || s.revealed.includes(tile)) throw new GameError('Invalid tile.');
      if (lucky(u) && s.mines.includes(tile)) { // move this mine to a safe tile nobody has opened
        const safe = shuffle([...Array(25).keys()].filter((t) => t !== tile && !s.mines.includes(t) && !s.revealed.includes(t)));
        if (safe.length) s.mines[s.mines.indexOf(tile)] = safe[0];
      }
      if (s.mines.includes(tile)) {
        delete u.active.mines;
        return { state: 'bust', hit: tile, mines: s.mines, revealed: s.revealed, ...finish(u, 'mines', s.bet, 0, `${s.mines.length} mines, boom after ${s.revealed.length}`) };
      }
      s.revealed.push(tile);
      if (s.revealed.length === 25 - s.mines.length) return minesCashout(u, s);
      return minesView(s);
    },
    cashout(u) {
      const s = u.active.mines;
      if (!s) throw new GameError('No round running.');
      if (!s.revealed.length) throw new GameError('Reveal at least one tile first.');
      return minesCashout(u, s);
    },
    state(u) { return u.active.mines ? minesView(u.active.mines) : { state: 'idle' }; },
  };

  // ------------------------------- Blackjack ---------------------------------
  function bjView(u, s, finished) {
    const dealerCards = finished ? s.dealer : [s.dealer[0], null];
    const hand = s.hands[s.idx];
    return {
      state: finished ? 'finished' : 'playing',
      idx: s.idx,
      hands: s.hands.map((h) => ({ cards: h.cards, total: bjTotal(h.cards).total, bet: h.bet, done: h.done, result: h.result || null })),
      dealer: dealerCards,
      dealerTotal: finished ? bjTotal(s.dealer).total : bjTotal([s.dealer[0]]).total,
      canDouble: !finished && hand && hand.cards.length === 2 && u.balance >= hand.bet,
      canSplit: !finished && s.hands.length === 1 && hand.cards.length === 2 && bjVal(hand.cards[0]) === bjVal(hand.cards[1]) && u.balance >= hand.bet,
    };
  }
  // Next card for a hand. Switch on: a card that doesn't bust it (taken from the deck as normal).
  function bjDraw(u, s, cards) {
    if (lucky(u)) {
      for (let i = s.deck.length - 1; i >= 0; i--) {
        if (bjTotal([...cards, s.deck[i]]).total <= 21) return s.deck.splice(i, 1)[0];
      }
    }
    return s.deck.pop();
  }
  // Switch on: pick the dealer's hidden card and draws (from the deck) so the dealer busts
  // or stands below every hand still in play. The hidden card was never shown, so nothing looks changed.
  function bjRigDealer(s) {
    const live = s.hands.map((h) => bjTotal(h.cards).total).filter((t) => t <= 21);
    if (!live.length) return;
    const need = Math.min(...live);
    s.deck.unshift(s.dealer.pop());
    let budget = 20000;
    const find = (cards, used) => {
      if (--budget < 0) return null;
      const t = bjTotal(cards).total;
      if (cards.length >= 2 && t >= 17) return t > 21 || t < need ? used : null;
      for (const v of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])) {
        let i = s.deck.length - 1;
        while (i >= 0 && (used.includes(i) || bjVal(s.deck[i]) !== v)) i--;
        if (i < 0) continue;
        const next = [...cards, s.deck[i]];
        if (next.length === 2 && bjTotal(next).total === 21) continue; // no dealer blackjack
        const r = find(next, [...used, i]);
        if (r) return r;
      }
      return null;
    };
    const picks = find([s.dealer[0]], []);
    if (!picks) { s.dealer.push(s.deck.shift()); return; } // not found: put the hidden card back
    s.dealer.push(...picks.map((i) => s.deck[i]));
    for (const i of [...picks].sort((a, b) => b - a)) s.deck.splice(i, 1);
  }
  function bjSettle(u, s) {
    delete u.active.blackjack;
    const live = s.hands.some((h) => bjTotal(h.cards).total <= 21);
    const naturalPossible = s.hands.length === 1 && s.hands[0].cards.length === 2;
    const playerNatural = naturalPossible && bjTotal(s.hands[0].cards).total === 21;
    if (lucky(u) && !playerNatural) bjRigDealer(s);
    const dealerNatural = s.dealer.length === 2 && bjTotal(s.dealer).total === 21;
    if (live && !playerNatural && !dealerNatural) {
      while (bjTotal(s.dealer).total < 17) s.dealer.push(s.deck.pop());
    }
    const d = bjTotal(s.dealer).total;
    let payout = 0, bet = 0;
    for (const h of s.hands) {
      const p = bjTotal(h.cards).total;
      bet += h.bet;
      if (playerNatural && dealerNatural) { h.result = 'push'; payout += h.bet; }
      else if (playerNatural) { h.result = 'blackjack'; payout += h.bet * 2.5; }
      else if (dealerNatural) h.result = 'lose';
      else if (p > 21) h.result = 'bust';
      else if (d > 21 || p > d) { h.result = 'win'; payout += h.bet * 2; }
      else if (p === d) { h.result = 'push'; payout += h.bet; }
      else h.result = 'lose';
      h.done = true;
    }
    const view = bjView(u, s, true);
    const summary = s.hands.map((h) => `${bjTotal(h.cards).total} ${h.result}`).join(', ') + ` vs ${d}`;
    return { ...view, ...finish(u, 'blackjack', bet, payout, summary, { natural: playerNatural }) };
  }
  function bjAdvance(u, s) {
    while (s.idx < s.hands.length) {
      const h = s.hands[s.idx];
      if (!h.done && bjTotal(h.cards).total >= 21) h.done = true;
      if (!h.done) break;
      s.idx++;
    }
    if (s.idx >= s.hands.length) { s.idx = s.hands.length - 1; return bjSettle(u, s); }
    return bjView(u, s, false);
  }
  function bjCurrent(u) {
    const s = u.active.blackjack;
    if (!s) throw new GameError('Deal a hand first.');
    return { s, h: s.hands[s.idx] };
  }
  H.blackjack = {
    deal(u, b) {
      if (u.active.blackjack) throw new GameError('Finish your current hand first.');
      const bet = takeBet(u, b.bet);
      let deck, p, d;
      do {
        deck = newDeck(6);
        p = [deck.pop()]; d = [deck.pop()];
        p.push(deck.pop()); d.push(deck.pop());
      } while (lucky(u) && bjTotal(d).total === 21); // switch on: the dealer never starts with blackjack
      const s = (u.active.blackjack = { deck, hands: [{ cards: p, bet, done: false }], dealer: d, idx: 0 });
      if (bjTotal(p).total === 21 || bjTotal(d).total === 21) return bjSettle(u, s);
      return bjView(u, s, false);
    },
    hit(u) {
      const { s, h } = bjCurrent(u);
      h.cards.push(bjDraw(u, s, h.cards));
      if (bjTotal(h.cards).total >= 21) h.done = true;
      return bjAdvance(u, s);
    },
    stand(u) {
      const { s, h } = bjCurrent(u);
      h.done = true;
      return bjAdvance(u, s);
    },
    double(u) {
      const { s, h } = bjCurrent(u);
      if (h.cards.length !== 2) throw new GameError('You can only double on your first two cards.');
      checkFunds(u, h.bet);
      u.balance -= h.bet;
      h.bet *= 2;
      h.cards.push(bjDraw(u, s, h.cards));
      h.done = true;
      return bjAdvance(u, s);
    },
    split(u) {
      const { s, h } = bjCurrent(u);
      if (s.hands.length !== 1 || h.cards.length !== 2 || bjVal(h.cards[0]) !== bjVal(h.cards[1])) throw new GameError('You can only split a matching pair.');
      checkFunds(u, h.bet);
      u.balance -= h.bet;
      const aces = h.cards[0].r === 1;
      s.hands = [
        { cards: [h.cards[0], bjDraw(u, s, [h.cards[0]])], bet: h.bet, done: aces },
        { cards: [h.cards[1], bjDraw(u, s, [h.cards[1]])], bet: h.bet, done: aces },
      ];
      s.idx = 0;
      return bjAdvance(u, s);
    },
    state(u) { return u.active.blackjack ? bjView(u, u.active.blackjack, false) : { state: 'idle' }; },
  };

  // -------------------------------- Baccarat ---------------------------------
  H.baccarat = {
    deal(u, b) {
      const amt = (k) => { const v = b[k] === undefined || b[k] === '' ? 0 : int(b[k]); if (!Number.isFinite(v)) throw new GameError('Invalid bet.'); return v; };
      const bets = { player: amt('player'), banker: amt('banker'), tie: amt('tie') };
      const total = bets.player + bets.banker + bets.tie;
      if (total < 1) throw new GameError('Place a bet on Player, Banker or Tie.');
      const bet = takeBet(u, total);
      const dealOnce = () => {
        const deck = newDeck(8);
        const P = [deck.pop()], B = [deck.pop()];
        P.push(deck.pop()); B.push(deck.pop());
        let pt = bacTotal(P), bt = bacTotal(B);
        if (pt < 8 && bt < 8) {
          let p3 = null;
          if (pt <= 5) { p3 = deck.pop(); P.push(p3); pt = bacTotal(P); }
          let bankerDraws;
          if (!p3) bankerDraws = bt <= 5;
          else {
            const v = bacVal(p3);
            bankerDraws = bt <= 2 || (bt === 3 && v !== 8) || (bt === 4 && v >= 2 && v <= 7) || (bt === 5 && v >= 4 && v <= 7) || (bt === 6 && (v === 6 || v === 7));
          }
          if (bankerDraws) { B.push(deck.pop()); bt = bacTotal(B); }
        }
        const winner = pt > bt ? 'player' : bt > pt ? 'banker' : 'tie';
        const payout = winner === 'player' ? bets.player * 2 : winner === 'banker' ? bets.banker * 1.95 : bets.tie * 9 + bets.player + bets.banker;
        return { P, B, pt, bt, winner, payout };
      };
      const { P, B, pt, bt, winner, payout } = lucky(u) ? bestOf(dealOnce, (o) => o.payout - bet, 500) : dealOnce();
      return { player: P, banker: B, playerTotal: pt, bankerTotal: bt, winner, ...finish(u, 'baccarat', bet, payout, `P ${pt} – B ${bt}: ${winner}`) };
    },
  };

  // ----------------------------- Video poker ---------------------------------
  H.poker = {
    deal(u, b) {
      if (u.active.poker) throw new GameError('Finish your current hand first.');
      const bet = takeBet(u, b.bet);
      const dealOnce = () => { const deck = newDeck(1); return { deck, hand: [deck.pop(), deck.pop(), deck.pop(), deck.pop(), deck.pop()] }; };
      // Switch on: the dealt hand already pays (two pair or better), so holding it always wins.
      const { deck, hand } = lucky(u) ? bestOf(dealOnce, (o) => pokerEval(o.hand).mult - 1) : dealOnce();
      u.active.poker = { bet, deck, hand };
      return { state: 'dealt', hand, bet, hint: pokerEval(hand).name };
    },
    draw(u, b) {
      const s = u.active.poker;
      if (!s) throw new GameError('Deal a hand first.');
      const holds = Array.isArray(b.holds) ? b.holds.slice(0, 5).map(Boolean) : [];
      if (lucky(u)) {
        const drawOnce = () => { const d = shuffle([...s.deck]); return s.hand.map((c, i) => (holds[i] ? c : d.pop())); };
        s.hand = bestOf(drawOnce, (h) => pokerEval(h).mult - 1);
      } else s.hand = s.hand.map((c, i) => (holds[i] ? c : s.deck.pop()));
      delete u.active.poker;
      const { name, mult } = pokerEval(s.hand);
      return { state: 'finished', hand: s.hand, handName: name, ...finish(u, 'poker', s.bet, s.bet * mult, name || 'No win', { royal: name === 'Royal Flush' }) };
    },
    state(u) { const s = u.active.poker; return s ? { state: 'dealt', hand: s.hand, bet: s.bet, hint: pokerEval(s.hand).name } : { state: 'idle' }; },
  };

  function handle(user, game, action, body) {
    const g = H[game];
    if (!g || !Object.prototype.hasOwnProperty.call(g, action)) throw Object.assign(new Error('Unknown game action.'), { status: 404, expose: true });
    user.active = user.active || {};
    const res = g[action](user, body || {});
    return { ...res, balance: user.balance };
  }

  const info = {
    slots: SLOT_SYMBOLS.map(({ id, pay3 }) => ({ id, pay3 })),
    plinko: PLINKO,
    plinkoRows: PLINKO_ROWS,
    crashK: CRASH_K,
    pokerPays: POKER_PAYS,
    keno: KENO,
    wheel: WHEEL,
    tower: { levels: TOWER_LEVELS, modes: TOWER },
    chicken: CHICKEN,
    pump: PUMP,
    scratch: SCRATCH_PRIZES.map(({ sym, mult }) => ({ sym, mult })),
    fish: FISH,
    penalty: PENALTY,
  };

  return {
    handle, info, GameError, takeBet, finish,
    // shared helpers for live multiplayer games
    rInt, rFloat, crashPoint, crashMultAt, crashTimeFor, rouletteValidate, rouletteEval, rouletteColor,
    newDeck, bjTotal, bestHand, cmpScore,
  };
}

module.exports = createEngine;
module.exports.GameError = GameError;
module.exports.LUCK_USER = LUCK_USER;
module.exports._test = { FISH, PENALTY, penaltyMult, pokerEval, bjTotal, minesMult, bacTotal, KENO, WHEEL, CHICKEN, PUMP, SCRATCH_PRIZES, bestHand, cmpScore, newDeck };
