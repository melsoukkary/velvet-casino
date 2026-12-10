'use strict';

// ----------------------------------------------------------------------------
// Live Horse Racing: one shared race at a time. Everyone bets during the betting window,
// then watches the same race. Bets: Win (1st) and Place (1st or 2nd).
// Odds come from each horse's hidden win chance with a ~6% margin, and the finishing
// order is drawn from exactly those chances (Plackett–Luce), so the odds are honest.
// ----------------------------------------------------------------------------

const BET_MS = 25000;
const RACE_MS = 17000;
const RESULT_MS = 7000;
const FIELD = 8;
const MARGIN = 0.94;
const MAX_SLIPS = 16;

const NAMES = [
  'Velvet Thunder', 'Midnight Comet', 'Lucky Biscuit', 'Neon Gallop', 'Sir Trots-a-Lot', 'Purple Rain Dance', 'Golden Pretzel',
  'Captain Hooves', 'Starlight Express', 'Mister Whiskers', 'Rocket Pony', 'Jelly Bean Jet', 'Moonbeam Dash', 'Thunder Muffin',
  'Silver Sprinkles', 'Royal Noodle', 'Cosmic Carrot', 'Blaze of Glory', 'Turbo Teacup', 'Sunny Side Up', 'Whirlwind Waffle',
  'Pixel Prancer', 'Disco Derby', 'Banana Bolt',
];
const COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];

function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }
const r2 = (x) => Math.floor(x * 100) / 100;

function createHorses({ engine, cfg, settle, broadcast, userOf, pub, save, manual = false }) {
  const rFloat = engine.rFloat;
  const race = { phase: 'betting', round: 0, endsAt: 0, horses: [], bets: new Map(), order: null, script: null, history: [] };

  function newRace() {
    race.round++;
    race.phase = 'betting';
    race.endsAt = Date.now() + BET_MS;
    race.bets = new Map();
    race.order = null;
    race.script = null;
    // Pick 8 names, give each a hidden strength; win chance ∝ strength.
    const pool = [...NAMES];
    const horses = [];
    for (let i = 0; i < FIELD; i++) {
      const name = pool.splice(engine.rInt(pool.length), 1)[0];
      const strength = 0.35 + Math.pow(rFloat(), 1.6) * 2.4;
      horses.push({ n: i + 1, name, color: COLORS[i], strength });
    }
    const total = horses.reduce((a, h) => a + h.strength, 0);
    for (const h of horses) h.p = h.strength / total;
    // Place = finish 1st or 2nd (Harville formula from the same win chances).
    for (const h of horses) {
      let p2 = 0;
      for (const o of horses) if (o !== h) p2 += o.p * (h.p / (1 - o.p));
      h.pPlace = h.p + p2;
      h.win = Math.min(60, Math.max(1.2, r2(MARGIN / h.p)));
      h.place = Math.min(20, Math.max(1.05, r2(MARGIN / h.pPlace)));
      h.form = Array.from({ length: 4 }, () => Math.min(8, 1 + Math.floor(rFloat() * (2 + 8 * (1 - h.p * 3)))));
    }
    race.horses = horses;
    broadcast({ type: 'horses', state: snapshot() });
  }

  // Plackett–Luce: draw the winner by win chance, then 2nd from the rest, and so on.
  function drawOrder() {
    const left = race.horses.map((h) => h.n);
    const order = [];
    while (left.length) {
      const tot = left.reduce((a, n) => a + race.horses[n - 1].p, 0);
      let x = rFloat() * tot, k = 0;
      for (; k < left.length - 1; k++) { x -= race.horses[left[k] - 1].p; if (x < 0) break; }
      order.push(left.splice(k, 1)[0]);
    }
    return order;
  }

  // Race "script": progress checkpoints per horse so every client shows the same race.
  function makeScript(order) {
    const script = {};
    order.forEach((n, rank) => {
      const finish = 0.86 + rank * (0.012 + rFloat() * 0.01); // fraction of RACE_MS when it crosses the line
      const pts = [[0, 0]];
      const steps = 6;
      let prog = 0;
      for (let k = 1; k < steps; k++) {
        const t = (finish * k) / steps;
        // Random pace with a mid-race shuffle, always moving forward.
        const ideal = k / steps;
        prog = Math.max(prog + 0.04, Math.min(0.97, ideal + (rFloat() - 0.5) * 0.16 * Math.sin((Math.PI * k) / steps)));
        pts.push([r2(t), r2(prog)]);
      }
      pts.push([r2(finish), 1]);
      script[n] = pts;
    });
    return script;
  }

  function startRace() {
    race.phase = 'racing';
    race.order = drawOrder();
    race.script = makeScript(race.order);
    race.endsAt = Date.now() + RACE_MS;
    broadcast({ type: 'horses', state: snapshot() });
  }

  function finishRace() {
    race.phase = 'result';
    race.endsAt = Date.now() + RESULT_MS;
    const [first, second] = race.order;
    for (const [key, slips] of race.bets) {
      let stake = 0, payout = 0;
      const parts = [];
      for (const b of slips) {
        const h = race.horses[b.horse - 1];
        stake += b.amount;
        const hit = b.type === 'win' ? b.horse === first : b.horse === first || b.horse === second;
        if (hit) payout += b.amount * b.odds;
        parts.push(`${b.type} #${b.horse} ${h.name}${hit ? ' ✔' : ''}`);
      }
      const res = settle(key, 'horses', stake, payout, `Race ${race.round}: 1st #${first} · ${parts.join(', ')}`.slice(0, 160));
      race.results = race.results || {};
      race.results[key] = res ? res.payout : 0;
    }
    race.history.unshift({ round: race.round, first, name: race.horses[first - 1].name, odds: race.horses[first - 1].win });
    if (race.history.length > 10) race.history.length = 10;
    save();
    broadcast({ type: 'horses', state: snapshot() });
  }

  function betsList() {
    return [...race.bets.entries()].map(([key, slips]) => {
      const u = userOf(key);
      return { ...(u ? pub(u) : { username: '?' }), total: slips.reduce((a, b) => a + b.amount, 0), picks: slips.map((b) => ({ horse: b.horse, type: b.type, amount: b.amount })), payout: race.phase === 'result' && race.results ? race.results[key] ?? 0 : null };
    });
  }

  function snapshot() {
    return {
      phase: race.phase, round: race.round, remaining: Math.max(0, race.endsAt - Date.now()),
      durations: { betting: BET_MS, racing: RACE_MS, result: RESULT_MS },
      horses: race.horses.map((h) => ({ n: h.n, name: h.name, color: h.color, win: h.win, place: h.place, form: h.form })),
      script: race.phase === 'betting' ? null : race.script,
      order: race.phase === 'result' ? race.order : null,
      bets: betsList(), history: race.history,
    };
  }

  function tick(now = Date.now()) {
    if (now < race.endsAt) return;
    if (race.phase === 'betting') {
      if (!race.bets.size) { race.endsAt = now + BET_MS; broadcast({ type: 'horses', state: snapshot() }); return; } // nobody bet: keep the same card open
      startRace();
    } else if (race.phase === 'racing') finishRace();
    else { race.results = null; newRace(); }
  }
  newRace();
  if (!manual) setInterval(() => tick(), 250).unref();

  const actions = {
    'horses/bet'(u, key, b) {
      if (race.phase !== 'betting') throw err('Betting is closed. The next race opens soon!');
      const horse = Number(b.horse);
      const type = b.type === 'place' ? 'place' : 'win';
      if (!(Number.isInteger(horse) && horse >= 1 && horse <= FIELD)) throw err('Pick a horse.');
      const slips = race.bets.get(key) || [];
      if (slips.length >= MAX_SLIPS) throw err('That is enough bets for one race!');
      const total = slips.reduce((a, x) => a + x.amount, 0);
      const amount = Math.floor(Number(b.amount));
      if (Number.isFinite(amount) && total + amount > cfg.maxBet) throw err(`Maximum ${cfg.maxBet.toLocaleString()} per race.`);
      const bet = engine.takeBet(u, amount);
      const h = race.horses[horse - 1];
      slips.push({ horse, type, amount: bet, odds: type === 'win' ? h.win : h.place });
      race.bets.set(key, slips);
      save();
      broadcast({ type: 'horses', state: snapshot() });
      return { ok: true, balance: u.balance };
    },
  };

  function refundInFlight() {
    if (race.phase === 'result') return;
    for (const [key, slips] of race.bets) { const u = userOf(key); if (u) u.balance += slips.reduce((a, b) => a + b.amount, 0); }
    race.bets.clear();
  }

  return { actions, snapshot, refundInFlight, _tick: tick, _race: race, MARGIN };
}

module.exports = createHorses;
