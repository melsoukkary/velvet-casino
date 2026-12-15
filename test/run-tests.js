'use strict';
// Zero-dependency tests: unit checks, RTP simulations, and an end-to-end API run.
// Usage: npm test
const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn } = require('child_process');
const createEngine = require('../server/games');
const achievements = require('../server/achievements');
const { pokerEval, bjTotal, minesMult } = createEngine._test;

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log('  ✔', name); } catch (e) { console.error('  ✘', name, '\n   ', e.message); process.exitCode = 1; }
};
const C = (s) => s.split(' ').map((x) => ({ r: { A: 1, J: 11, Q: 12, K: 13, T: 10 }[x[0]] || Number(x[0]), s: 'shdc'.indexOf(x[1]) }));

function fakeUser(balance = 1e12) {
  return { balance, stats: { rounds: 0, wagered: 0, won: 0, wins: 0, losses: 0, biggestWin: 0, bestMultiplier: 0, perGame: {} }, history: [], achievements: {}, daily: { streak: 0 }, active: {} };
}
const cfg = { minBet: 1, maxBet: 1e9, currencyName: 'VB' };
const engine = createEngine(cfg, { check: () => [] });

function rtp(game, action, body, n) {
  const u = fakeUser();
  for (let i = 0; i < n; i++) engine.handle(u, game, action, body);
  return u.stats.won / u.stats.wagered;
}

(async () => {
  console.log('Unit tests');
  await test('poker hand evaluation', () => {
    assert.strictEqual(pokerEval(C('As Ks Qs Js Ts')).name, 'Royal Flush');
    assert.strictEqual(pokerEval(C('9h Kh Qh Jh Th')).name, 'Straight Flush');
    assert.strictEqual(pokerEval(C('As 2d 3c 4h 5s')).name, 'Straight');
    assert.strictEqual(pokerEval(C('Ah Kd Qc Js Th')).name, 'Straight');
    assert.strictEqual(pokerEval(C('Qh Kd Ac 2s 3h')).name, null);
    assert.strictEqual(pokerEval(C('7h 7d 7c 7s 3h')).name, 'Four of a Kind');
    assert.strictEqual(pokerEval(C('7h 7d 7c 3s 3h')).name, 'Full House');
    assert.strictEqual(pokerEval(C('2h 7h 9h Jh 4h')).name, 'Flush');
    assert.strictEqual(pokerEval(C('2h 2d 9h 9s 4h')).name, 'Two Pair');
    assert.strictEqual(pokerEval(C('Jh Jd 9h 3s 4h')).name, 'Jacks or Better');
    assert.strictEqual(pokerEval(C('Th Td 9h 3s 4h')).name, null);
  });
  await test('blackjack totals (soft aces)', () => {
    assert.deepStrictEqual(bjTotal(C('As Ks')), { total: 21, soft: true });
    assert.strictEqual(bjTotal(C('As As 9s')).total, 21);
    assert.strictEqual(bjTotal(C('As 9s 5s')).total, 15);
    assert.strictEqual(bjTotal(C('Ks Qs 5s')).total, 25);
  });
  await test('mines multiplier', () => {
    assert.strictEqual(minesMult(0, 3), 1);
    assert.strictEqual(minesMult(1, 1), Math.floor(0.99 * 25 / 24 * 100) / 100);
    assert.ok(minesMult(22, 3) > 1000);
  });

  await test('net result matches the real balance change in every solo game', () => {
    const D = (game, start, body, next) => {
      const u = fakeUser(1e9); const from = u.balance;
      for (let i = 0; i < 400; i++) {
        let r = engine.handle(u, game, start, body);
        for (let k = 0; k < 60 && !r.done; k++) r = next(u, r, k);
        assert.ok(r.done, game + ' round ended');
      }
      assert.strictEqual(u.balance - from, u.stats.won - u.stats.wagered, game);
      const p = u.stats.perGame[game];
      assert.ok(p.rounds === 400 && p.won === u.stats.won && p.wagered === u.stats.wagered, game + ' per-game totals');
    };
    const H = (...a) => engine.handle(...a);
    const tryAll = (u, game, list) => { for (const [a, b] of list) { try { return H(u, game, a, b); } catch { /* not allowed now */ } } throw new Error(game + ' stuck'); };
    D('dice', 'roll', { bet: 37, target: 50, mode: 'over' });
    D('coinflip', 'flip', { bet: 37, side: 'heads' });
    D('roulette', 'spin', { bets: [{ type: 'red', amount: 37 }, { type: 'straight', value: 7, amount: 5 }] });
    D('keno', 'play', { bet: 37, picks: [1, 2, 3, 4] });
    D('limbo', 'play', { bet: 37, target: 2.37 });
    D('wheel', 'spin', { bet: 37, risk: 'medium' });
    D('slots', 'spin', { bet: 37 });
    D('plinko', 'drop', { bet: 37, risk: 'high' });
    D('scratch', 'buy', { bet: 37 });
    D('baccarat', 'deal', { player: 37, tie: 5, banker: 11 });
    D('dragontiger', 'deal', { dragon: 37, tie: 5 });
    D('mines', 'start', { bet: 37, mines: 3 }, (u, r, k) => (k < 3 ? H(u, 'mines', 'reveal', { tile: k }) : H(u, 'mines', 'cashout', {})));
    D('chicken', 'start', { bet: 37, mode: 'easy' }, (u, r, k) => H(u, 'chicken', k < 2 ? 'step' : 'cashout', {}));
    D('pump', 'start', { bet: 37, risk: 'low' }, (u, r, k) => H(u, 'pump', k < 2 ? 'pump' : 'cashout', {}));
    D('penalty', 'start', { bet: 37, mode: 'rookie' }, (u, r, k) => (k < 2 ? H(u, 'penalty', 'kick', { zone: 1 }) : H(u, 'penalty', 'cashout', {})));
    D('fish', 'start', { bet: 37 }, (u) => H(u, 'fish', 'shoot', { fish: 'minnow' }));
    D('poker', 'deal', { bet: 37 }, (u) => H(u, 'poker', 'draw', { hold: [true, true, false, false, false], holds: [0, 1] }));
    D('hilo', 'start', { bet: 37 }, (u, r, k) => tryAll(u, 'hilo', k < 2 ? [['guess', { dir: 'higher', guess: 'higher' }]] : [['cashout', {}], ['guess', { dir: 'lower', guess: 'lower' }]]));
    D('tower', 'start', { bet: 37, mode: 'easy' }, (u, r, k) => tryAll(u, 'tower', k < 2 ? [['pick', { tile: 0, col: 0 }]] : [['cashout', {}]]));
    const realNow = Date.now; let skip = 0; // jump the clock so crash rounds end at once
    Date.now = () => realNow() + skip;
    try { D('crash', 'start', { bet: 37, autoCashout: 1.5 }, (u) => { skip += 1e7; return H(u, 'crash', 'cashout', {}); }); } finally { Date.now = realNow; }
    // Doubles and splits take extra bets mid-hand.
    D('blackjack', 'deal', { bet: 37 }, (u, r, k) => tryAll(u, 'blackjack', k % 2 ? [['stand', {}]] : [['split', {}], ['double', {}], ['stand', {}]]));
  });

  await test("owner's always-win switch: every solo round wins, and only for momoney", () => {
    const H = (...a) => engine.handle(...a);
    const owner = () => Object.assign(fakeUser(1e9), { username: 'MoMoney', alwaysWin: true });
    const W = (label, game, start, body, next, rounds = 300) => {
      const u = owner();
      for (let i = 0; i < rounds; i++) {
        const before = u.balance;
        let r = H(u, game, start, typeof body === 'function' ? body(i) : body);
        for (let k = 0; k < 60 && !r.done; k++) r = next(u, r, k);
        assert.ok(r.done, label + ' round ended');
        assert.ok(u.balance > before, `${label}: round ${i} lost (${before} -> ${u.balance})`);
      }
    };
    W('dice', 'dice', 'roll', (i) => ({ bet: 100, target: 2 + (i % 96), mode: i % 2 ? 'over' : 'under' }));
    W('dice 98 over', 'dice', 'roll', { bet: 100, target: 98, mode: 'over' });
    W('coinflip', 'coinflip', 'flip', (i) => ({ bet: 100, side: i % 2 ? 'heads' : 'tails' }));
    W('roulette straight', 'roulette', 'spin', (i) => ({ bets: [{ type: 'straight', value: i % 37, amount: 100 }] }));
    W('roulette mixed', 'roulette', 'spin', { bets: [{ type: 'red', amount: 100 }, { type: 'dozen', value: 3, amount: 50 }] });
    W('keno 1', 'keno', 'play', (i) => ({ bet: 100, picks: [1 + (i % 40)] }));
    W('keno 10', 'keno', 'play', { bet: 100, picks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] });
    W('limbo', 'limbo', 'play', (i) => ({ bet: 100, target: [1.01, 2, 50, 1000, 1000000][i % 5] }));
    for (const risk of ['low', 'medium', 'high']) W('wheel ' + risk, 'wheel', 'spin', { bet: 100, risk });
    W('slots', 'slots', 'spin', { bet: 100 });
    for (const risk of ['low', 'medium', 'high']) W('plinko ' + risk, 'plinko', 'drop', { bet: 100, risk });
    W('scratch', 'scratch', 'buy', { bet: 100 });
    W('baccarat', 'baccarat', 'deal', (i) => [{ player: 100 }, { banker: 100 }, { tie: 100 }][i % 3]);
    W('dragon tiger', 'dragontiger', 'deal', (i) => [{ dragon: 100 }, { tiger: 100 }, { tie: 100 }][i % 3]);
    W('mines 24', 'mines', 'start', { bet: 100, mines: 24 }, (u) => H(u, 'mines', 'reveal', { tile: [...Array(25).keys()].find((t) => !u.active.mines.revealed.includes(t)) }));
    W('mines 3', 'mines', 'start', { bet: 100, mines: 3 }, (u, r, k) => (k < 10 ? H(u, 'mines', 'reveal', { tile: k }) : H(u, 'mines', 'cashout', {})));
    W('tower hard', 'tower', 'start', { bet: 100, mode: 'hard' }, (u) => H(u, 'tower', 'pick', { col: 0 }));
    W('chicken', 'chicken', 'start', { bet: 100, mode: 'daredevil' }, (u) => H(u, 'chicken', 'step', {}));
    W('pump', 'pump', 'start', { bet: 100, risk: 'extreme' }, (u) => H(u, 'pump', 'pump', {}));
    W('penalty', 'penalty', 'start', { bet: 100, mode: 'legend' }, (u) => H(u, 'penalty', 'kick', { zone: 2 }));
    W('fish', 'fish', 'start', { bet: 100 }, (u) => H(u, 'fish', 'shoot', { fish: 'kraken' }), 50);
    W('hilo', 'hilo', 'start', { bet: 100 }, (u, r, k) => (k < 5 ? H(u, 'hilo', 'guess', { dir: r.card.r > 7 ? 'higher' : 'lower' }) : H(u, 'hilo', 'cashout', {})));
    W('hilo against the odds', 'hilo', 'start', { bet: 100 }, (u, r, k) => (k < 3 ? H(u, 'hilo', 'guess', { dir: 'higher' }) : H(u, 'hilo', 'cashout', {})));
    W('poker hold all', 'poker', 'deal', { bet: 100 }, (u) => H(u, 'poker', 'draw', { holds: [true, true, true, true, true] }));
    W('poker hold none', 'poker', 'deal', { bet: 100 }, (u) => H(u, 'poker', 'draw', { holds: [] }));
    const tryAll = (u, game, list) => { for (const [a, b] of list) { try { return H(u, game, a, b); } catch { /* not allowed now */ } } throw new Error(game + ' stuck'); };
    W('blackjack stand', 'blackjack', 'deal', { bet: 100 }, (u) => H(u, 'blackjack', 'stand', {}), 500);
    W('blackjack hit to 21', 'blackjack', 'deal', { bet: 100 }, (u) => H(u, 'blackjack', 'hit', {}), 500);
    W('blackjack split/double', 'blackjack', 'deal', { bet: 100 }, (u, r, k) => tryAll(u, 'blackjack', k % 2 ? [['hit', {}]] : [['split', {}], ['double', {}], ['stand', {}]]), 500);
    const realNow = Date.now; let skip = 0;
    Date.now = () => realNow() + skip;
    try {
      W('crash never cashed', 'crash', 'start', { bet: 100 }, (u) => { skip += 1e9; return H(u, 'crash', 'status', {}); });
      W('crash high auto', 'crash', 'start', { bet: 100, autoCashout: 5000 }, (u) => { skip += 1e9; return H(u, 'crash', 'status', {}); }, 50);
      W('crash quick cash-out', 'crash', 'start', { bet: 100 }, (u) => { skip += 1000; return H(u, 'crash', 'cashout', {}); });
    } finally { Date.now = realNow; }
    // Anyone else with the flag set plays normal games.
    const other = Object.assign(fakeUser(1e9), { username: 'someone', alwaysWin: true });
    let losses = 0;
    for (let i = 0; i < 200; i++) if (!H(other, 'coinflip', 'flip', { bet: 100, side: 'heads' }).win) losses++;
    assert.ok(losses > 50, 'other accounts are not affected');
    // Switch off: normal games for the owner too.
    const off = Object.assign(owner(), { alwaysWin: false });
    losses = 0;
    for (let i = 0; i < 200; i++) if (!H(off, 'coinflip', 'flip', { bet: 100, side: 'heads' }).win) losses++;
    assert.ok(losses > 50, 'switch off plays fair');
  });

  console.log('RTP simulations (house edge sanity checks)');
  await test('dice ≈ 99%', () => { const r = rtp('dice', 'roll', { bet: 100, target: 50, mode: 'over' }, 200000); assert.ok(r > 0.97 && r < 1.01, r); });
  await test('coinflip ≈ 98%', () => { const r = rtp('coinflip', 'flip', { bet: 100, side: 'heads' }, 200000); assert.ok(r > 0.96 && r < 1.0, r); });
  await test('slots ≈ 96.6%', () => { const r = rtp('slots', 'spin', { bet: 100 }, 400000); console.log('     slots RTP', r.toFixed(4)); assert.ok(r > 0.9 && r < 1.03, r); });
  await test('plinko ≈ 99%', () => { for (const risk of ['low', 'medium', 'high']) { const r = rtp('plinko', 'drop', { bet: 100, risk }, 200000); assert.ok(r > 0.93 && r < 1.06, risk + ' ' + r); } });
  await test('roulette red ≈ 97.3%', () => { const r = rtp('roulette', 'spin', { bets: [{ type: 'red', amount: 100 }] }, 200000); assert.ok(r > 0.95 && r < 1.0, r); });
  await test('baccarat banker ≈ 98.9%', () => { const r = rtp('baccarat', 'deal', { banker: 100 }, 200000); assert.ok(r > 0.97 && r < 1.01, r); });
  await test('deep sea hunter: 97% on every fish, 20 paid shots per dive', () => {
    const { FISH } = createEngine._test;
    for (const { id, worth } of FISH.species.slice(0, 6)) {
      const u = fakeUser(); let back = 0, bets = 0;
      for (let n = 0; n < 12000; n++) {
        let r = engine.handle(u, 'fish', 'start', { bet: 1000 });
        for (let k = 0; k < FISH.shots; k++) { assert.strictEqual(r.state, 'playing'); r = engine.handle(u, 'fish', 'shoot', { fish: id }); }
        assert.strictEqual(r.state, 'finished'); assert.ok(r.done); assert.ok(!u.active.fish);
        back += r.payout; bets += r.bet;
      }
      assert.ok(Math.abs(back / bets - 0.97) < 0.06, id + ' x' + worth + ' ' + back / bets);
    }
    const u = fakeUser();
    assert.throws(() => engine.handle(u, 'fish', 'shoot', { fish: 'shark' }));
    engine.handle(u, 'fish', 'start', { bet: 100 });
    assert.throws(() => engine.handle(u, 'fish', 'start', { bet: 100 }));
    assert.throws(() => engine.handle(u, 'fish', 'shoot', { fish: 'whale' }));
    assert.strictEqual(engine.handle(u, 'fish', 'state', {}).left, FISH.shots, 'a bad shot costs nothing');
  });
  await test('penalty shootout: RTP per mode, keeper dives to the right place', () => {
    const { PENALTY, penaltyMult } = createEngine._test;
    for (const mode of Object.keys(PENALTY.modes)) {
      const u = fakeUser(); let back = 0, bets = 0;
      for (let n = 0; n < 60000; n++) {
        let r = engine.handle(u, 'penalty', 'start', { bet: 1000, mode });
        for (let k = 0; k < 2 && r.state === 'playing'; k++) {
          const zone = (n + k) % 6;
          r = engine.handle(u, 'penalty', 'kick', { zone });
          assert.strictEqual(r.dive === zone, r.state === 'saved');
          assert.ok(r.dive >= 0 && r.dive <= 5);
        }
        if (r.state === 'playing') r = engine.handle(u, 'penalty', 'cashout', {});
        assert.ok(r.done && !u.active.penalty);
        back += r.payout; bets += r.bet;
      }
      assert.ok(Math.abs(back / bets - 0.97) < 0.03, mode + ' ' + back / bets);
    }
    assert.ok(penaltyMult(1, 'rookie') > 1);
    const u = fakeUser();
    assert.throws(() => engine.handle(u, 'penalty', 'cashout', {}));
    engine.handle(u, 'penalty', 'start', { bet: 100, mode: '__proto__' });
    assert.throws(() => engine.handle(u, 'penalty', 'cashout', {}), 'no cash out before a goal');
    for (const zone of [-1, 6, 'x', null, 2.5]) if (zone !== null && zone !== 2.5) assert.throws(() => engine.handle(u, 'penalty', 'kick', { zone }));
  });
  await test('blackjack basic flow + money conservation', () => {
    const u = fakeUser(1e6);
    for (let i = 0; i < 20000; i++) {
      let s = engine.handle(u, 'blackjack', 'deal', { bet: 10 });
      while (s.state === 'playing') {
        const h = s.hands[s.idx];
        s = engine.handle(u, 'blackjack', s.canSplit && i % 3 === 0 ? 'split' : h.total < 12 && s.canDouble ? 'double' : h.total < 17 ? 'hit' : 'stand', {});
      }
    }
    assert.strictEqual(u.balance, 1e6 - u.stats.wagered + u.stats.won);
    const r = u.stats.won / u.stats.wagered;
    assert.ok(r > 0.9 && r < 1.05, r);
  });
  await test('crash instant/auto cashout logic', () => {
    const u = fakeUser(1e6);
    let wins = 0;
    for (let i = 0; i < 20000; i++) {
      const s = engine.handle(u, 'crash', 'start', { bet: 10, autoCashout: 2 });
      if (s.state === 'running') {
        u.active.crash.start -= 1e9; // fast-forward time
        const r = engine.handle(u, 'crash', 'status', {});
        if (r.state === 'cashed') { wins++; assert.strictEqual(r.cashedAt, 2); }
      }
    }
    const p = wins / 20000;
    assert.ok(p > 0.47 && p < 0.52, 'P(>=2x) ' + p);
  });
  await test('mines full round + rejects bad input', () => {
    const u = fakeUser(1000);
    engine.handle(u, 'mines', 'start', { bet: 100, mines: 24 });
    assert.throws(() => engine.handle(u, 'mines', 'start', { bet: 100, mines: 3 }));
    assert.throws(() => engine.handle(u, 'mines', 'cashout', {}));
    const safe = [...Array(25).keys()].find((i) => !u.active.mines.mines.includes(i));
    const r = engine.handle(u, 'mines', 'reveal', { tile: safe });
    assert.strictEqual(r.state, 'cashed');
    assert.ok(r.payout > 2000);
    assert.throws(() => engine.handle(u, 'dice', 'roll', { bet: -5, target: 50 }));
    assert.throws(() => engine.handle(u, 'dice', 'roll', { bet: 1.5, target: 50 }));
    assert.throws(() => engine.handle(u, 'dice', 'roll', { bet: 1e15, target: 50 }));
    assert.throws(() => engine.handle(u, 'dice', '__proto__', {}));
  });
  await test('keno ≈ 97% (exact paytable maths + simulation)', () => {
    const { KENO } = createEngine._test;
    const Cn = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1); return r; };
    for (let k = 1; k <= 10; k++) {
      let r = 0;
      KENO[k].forEach((m, h) => (r += (m * Cn(10, h) * Cn(30, k - h)) / Cn(40, k)));
      assert.ok(r > 0.95 && r < 0.99, `picks ${k}: ${r}`);
    }
    const r = rtp('keno', 'play', { bet: 100, picks: [1, 2, 3, 4, 5] }, 100000);
    assert.ok(r > 0.9 && r < 1.05, r);
  });
  await test('limbo ≈ 99%', () => { const r = rtp('limbo', 'play', { bet: 100, target: 2 }, 200000); assert.ok(r > 0.96 && r < 1.02, r); });
  await test('wheel RTP per risk', () => {
    const { WHEEL } = createEngine._test;
    for (const k of ['low', 'medium', 'high']) { assert.strictEqual(WHEEL[k].length, 30); const r = WHEEL[k].reduce((a, b) => a + b, 0) / 30; assert.ok(r > 0.95 && r < 0.99, k + ' ' + r); }
  });
  await test('hi-lo and tower full rounds', () => {
    const u = fakeUser(1e7);
    for (let i = 0; i < 20000; i++) {
      let s = engine.handle(u, 'hilo', 'start', { bet: 1000 });
      for (let g = 0; g < 3 && s.state === 'playing'; g++) s = engine.handle(u, 'hilo', 'guess', { dir: s.card.r <= 7 ? 'higher' : 'lower' });
      if (s.state === 'playing') engine.handle(u, 'hilo', 'cashout', {});
    }
    const hiloRtp = u.stats.perGame.hilo.won / u.stats.perGame.hilo.wagered;
    assert.ok(hiloRtp > 0.93 && hiloRtp < 1.03, 'hilo ' + hiloRtp);
    for (let i = 0; i < 20000; i++) {
      let s = engine.handle(u, 'tower', 'start', { bet: 10, mode: 'medium' });
      for (let l = 0; l < 2 && s.state === 'playing'; l++) s = engine.handle(u, 'tower', 'pick', { col: l % 3 });
      if (s.state === 'playing') engine.handle(u, 'tower', 'cashout', {});
    }
    const towerRtp = u.stats.perGame.tower.won / u.stats.perGame.tower.wagered;
    assert.ok(towerRtp > 0.95 && towerRtp < 1.03, 'tower ' + towerRtp);
    assert.strictEqual(u.balance, 1e7 - u.stats.wagered + u.stats.won);
  });
  await test('tasks + XP: progress, completion, claim, bonus', () => {
    const tasks = require('../server/tasks');
    const u = { ...fakeUser(0), xp: 0, level: 1, tasks: null };
    tasks.ensure(u);
    u.tasks.daily = [
      { kind: 'rounds', target: 3, progress: 0, reward: 100, claimed: false, done: false, text: '' },
      { kind: 'wins', target: 1, progress: 0, reward: 200, claimed: false, done: false, text: '' },
      { kind: 'bigwin', threshold: 50, target: 1, progress: 0, reward: 300, claimed: false, done: false, text: '' },
    ];
    let done = [];
    for (let i = 0; i < 3; i++) done = done.concat(tasks.track(u, { game: 'dice', bet: 10, payout: i === 2 ? 100 : 0, mult: 10 }).tasksCompleted.filter((x) => !x.quick));
    assert.strictEqual(done.length, 3);
    assert.throws(() => tasks.claim(u, 'daily', 'bonus'));
    for (let i = 0; i < 3; i++) tasks.claim(u, 'daily', i);
    assert.strictEqual(u.balance, 600 + (u.level > 1 ? 500 : 0));
    assert.throws(() => tasks.claim(u, 'daily', 0));
    assert.strictEqual(tasks.claim(u, 'daily', 'bonus'), 1000);
    const v = tasks.view(u);
    assert.strictEqual(v.weekly.length, 3);
    // XP: 100 XP to reach level 2 (+500 VB)
    const u2 = { ...fakeUser(0), xp: 0, level: 1, tasks: null };
    for (let i = 0; i < 10; i++) tasks.track(u2, { game: 'dice', bet: 0, payout: 0, mult: 0 });
    assert.strictEqual(u2.level, 2);
    assert.strictEqual(u2.balance, 500);
  });
  await test('achievements grant once with reward', () => {
    const u = fakeUser(100);
    const got = achievements.check(u, { bet: 10, payout: 20, mult: 2 });
    assert.ok(got.some((a) => a.id === 'first_win'));
    assert.strictEqual(achievements.check(u, { bet: 10, payout: 20, mult: 2 }).length, 0);
  });
  await test("hold'em 7-card evaluator + comparisons", () => {
    const { bestHand, cmpScore } = createEngine._test;
    assert.strictEqual(bestHand(C('As Ks Qs Js Ts 2d 3c')).name, 'Royal Flush');
    assert.strictEqual(bestHand(C('9h Kh Qh Jh Th 2d 3c')).name, 'Straight Flush');
    assert.strictEqual(bestHand(C('As 2d 3c 4h 5s Kd Kc')).name, 'Straight');
    assert.strictEqual(bestHand(C('7h 7d 7c 3s 3h 3d 2c')).name, 'Full House');
    assert.strictEqual(bestHand(C('2h 7h 9h Jh 4h 4d 4c')).name, 'Flush');
    assert.strictEqual(bestHand(C('2h 2d 9h 9s 4h 4d Ac')).name, 'Two Pair');
    assert.strictEqual(bestHand(C('2h 5d 9h Js 4h 8d Ac')).name, 'High Card');
    // Kickers decide equal pairs; wheel straight is the lowest straight.
    const a = bestHand(C('Ah Ad Kh 9s 4c 3d 2c')).score, b = bestHand(C('As Ac Qh 9d 4h 3s 2d')).score;
    assert.ok(cmpScore(a, b) > 0);
    assert.ok(cmpScore(bestHand(C('As 2d 3c 4h 5s 9d Jc')).score, bestHand(C('2s 3d 4c 5h 6s 9h Jd')).score) < 0);
    assert.strictEqual(cmpScore(bestHand(C('As Kd 7c 7h 2s 3d 9c')).score, bestHand(C('Ac Kh 7d 7s 2h 3c 9d')).score), 0);
  });
  await test('chicken, pump, scratch & dragon tiger RTP', () => {
    const u = fakeUser(1e9);
    for (const mode of ['easy', 'medium', 'hard', 'daredevil']) {
      const start = { w: u.stats.wagered, p: u.stats.won };
      for (let i = 0; i < 40000; i++) {
        let s = engine.handle(u, 'chicken', 'start', { bet: 1000, mode });
        for (let l = 0; l < 3 && s.state === 'playing'; l++) s = engine.handle(u, 'chicken', 'step', {});
        if (s.state === 'playing') engine.handle(u, 'chicken', 'cashout', {});
      }
      const r = (u.stats.won - start.p) / (u.stats.wagered - start.w);
      assert.ok(r > 0.95 && r < 1.03, `chicken ${mode} ${r}`);
    }
    for (const risk of ['low', 'medium', 'high', 'extreme']) {
      const start = { w: u.stats.wagered, p: u.stats.won };
      for (let i = 0; i < 40000; i++) {
        let s = engine.handle(u, 'pump', 'start', { bet: 1000, risk });
        for (let l = 0; l < 2 && s.state === 'playing'; l++) s = engine.handle(u, 'pump', 'pump', {});
        if (s.state === 'playing') engine.handle(u, 'pump', 'cashout', {});
      }
      const r = (u.stats.won - start.p) / (u.stats.wagered - start.w);
      assert.ok(r > 0.95 && r < 1.03, `pump ${risk} ${r}`);
    }
    const { SCRATCH_PRIZES } = createEngine._test;
    const exact = SCRATCH_PRIZES.reduce((a, p) => a + p.p * p.mult, 0);
    assert.ok(exact > 0.94 && exact < 0.98, 'scratch exact ' + exact);
    const card = engine.handle(fakeUser(), 'scratch', 'buy', { bet: 10 });
    assert.strictEqual(card.cells.length, 9);
    if (card.prize) assert.strictEqual(card.cells.filter((c) => c === card.prize.sym).length, 3);
    for (const sym of new Set(card.cells)) if (!card.prize || sym !== card.prize.sym) assert.ok(card.cells.filter((c) => c === sym).length <= 2);
    const sr = rtp('scratch', 'buy', { bet: 100 }, 200000);
    assert.ok(sr > 0.85 && sr < 1.07, 'scratch sim ' + sr);
    const dr = rtp('dragontiger', 'deal', { dragon: 100 }, 200000);
    assert.ok(dr > 0.94 && dr < 0.985, 'dragon ' + dr);
    assert.throws(() => engine.handle(fakeUser(), 'dragontiger', 'deal', {}));
  });
  await test('quick quests are unlimited with a streak bonus', () => {
    const tasks = require('../server/tasks');
    const u = { ...fakeUser(0), xp: 0, level: 1, tasks: null };
    tasks.ensure(u);
    let paid = 0;
    for (let n = 1; n <= 45; n++) {
      u.tasks.quick[0].done = true;
      const r = tasks.claim(u, 'quick', 0);
      assert.ok(r >= 500, 'quick reward ' + r);
      if (n % 10 === 0) assert.ok(r >= 3000, 'streak bonus on claim ' + n);
      paid += r;
    }
    assert.strictEqual(u.balance, paid);
    assert.strictEqual(tasks.view(u).quickClaims, 45);
  });

  await test('progressive jackpot: grows, pays the pool, resets', () => {
    const createJackpot = require('../server/jackpot');
    const db = { data: {} };
    const wins = [];
    const jp = createJackpot({ db, onWin: (w) => wins.push(w) });
    const u = { ...fakeUser(0), username: 'J' };
    assert.strictEqual(jp.onRound(u, { game: 'dice', bet: 5 }, () => 0), 0, 'bets under 10 never win or grow it');
    assert.strictEqual(jp.info().pool, 25000);
    for (let i = 0; i < 100; i++) jp.onRound(u, { game: 'dice', bet: 1000 }, () => 0.99);
    assert.strictEqual(jp.info().pool, 25000 + 100 * 10);
    assert.strictEqual(u.balance, 0);
    const won = jp.onRound(u, { game: 'slots', bet: 1000 }, () => 0);
    assert.strictEqual(won, 26010);
    assert.strictEqual(u.balance, 26010);
    assert.strictEqual(u.stats.jackpotWon, 26010, 'jackpots count in the net result');
    assert.strictEqual(jp.info().pool, 25000);
    assert.strictEqual(wins.length, 1);
    assert.strictEqual(jp.info().wins[0].username, 'J');
    // Chance is proportional to the bet: 100 VB → 1 in 4,000.
    assert.strictEqual(jp.onRound(u, { game: 'dice', bet: 100 }, () => 1 / 4000 + 1e-9), 0);
    const off = createJackpot({ db: { data: {} }, noWins: true });
    assert.strictEqual(off.onRound(u, { game: 'dice', bet: 1000 }, () => 0), 0);
  });

  await test('lottery: tickets, weighted draw, missed deadline, banned players', () => {
    const createLottery = require('../server/lottery');
    const H = 3600000;
    let now = 10 * H + 5;
    const users = {};
    for (const k of ['a', 'b', 'c']) users[k] = { ...fakeUser(50000), username: k.toUpperCase(), avatar: 'x' };
    const db = { data: { users } };
    const msgs = [];
    const lcfg = { currencyName: 'VB', lotteryPrize: 1000000, lotteryTicketPrice: 1000, lotteryEveryMs: H };
    const make = () => createLottery({ db, cfg: lcfg, manual: true, clock: () => now, broadcast: (m) => msgs.push(m), isBanned: (u) => !!u.ban });
    let lot = make();
    for (const bad of [0, -3, 1.5, 'x', NaN, Infinity, undefined]) assert.throws(() => lot.buy(users.a, bad));
    assert.throws(() => lot.buy(users.a, 51), /Not enough/);
    assert.strictEqual(users.a.balance, 50000, 'failed purchases cost nothing');
    lot.buy(users.a, 10); lot.buy(users.a, 20); lot.buy(users.b, 50);
    assert.strictEqual(users.a.balance, 20000);
    assert.strictEqual(users.b.balance, 0, 'can go all in');
    assert.strictEqual(users.a.history.length, 1, 'purchases in a row share a row');
    assert.strictEqual(users.a.history[0].bet, 30000);
    assert.strictEqual(lot.view(users.a).sold, 80);
    assert.strictEqual(lot.tick(), null, 'not due yet');
    // Server asleep past several deadlines: one draw, then a fresh deadline in the future.
    now += 5 * H;
    lot = make();
    const win = lot.tick((n) => { assert.strictEqual(n, 80); return 29; });
    assert.strictEqual(win.username, 'A', 'ticket 29 is the last of A\'s 30');
    assert.strictEqual(users.a.balance, 1020000);
    assert.strictEqual(lot.tick(), null, 'only pays once');
    const v = lot.view(users.b);
    assert.ok(v.sold === 0 && v.mine === 0 && v.round === 2 && v.remaining > 0 && v.remaining <= H && v.lastMine.count === 50);
    assert.strictEqual(lot.takeNotice(users.a).amount, 1000000);
    assert.strictEqual(lot.takeNotice(users.a), null);
    assert.ok(msgs.some((m) => m.type === 'lotterydraw' && m.win.username === 'A'));
    // Banned tickets are skipped; an empty draw just rolls over.
    lot.buy(users.a, 5); lot.buy(users.c, 1); users.a.ban = true; now += H;
    assert.strictEqual(lot.tick((n) => { assert.strictEqual(n, 1); return 0; }).username, 'C');
    now += H;
    assert.strictEqual(lot.tick(), null);
    assert.strictEqual(lot.view(users.c).round, 4);
    // The real schedule: weekly, always closing at 00:00 UTC on a Monday (Sunday evening in the US).
    const real = require('../server/config');
    // The first one is at least half a week away.
    for (const [day, end] of [['2026-12-13T23:59:59Z', '21'], ['2026-12-14T00:00:00Z', '21'], ['2026-12-16T12:00:00Z', '21'], ['2026-12-18T12:00:00Z', '28']]) {
      const at = Date.parse(day);
      const ends = new Date(at + createLottery({ db: { data: { users } }, cfg: real, manual: true, clock: () => at }).view(users.c).remaining);
      assert.strictEqual(ends.toISOString(), `2026-12-${end}T00:00:00.000Z`);
    }
    // Wins follow ticket counts.
    users.a.ban = null; users.a.balance = users.b.balance = 1e9;
    let aWins = 0;
    for (let i = 0; i < 4000; i++) { lot.buy(users.a, 3); lot.buy(users.b, 1); now += H; if (lot.tick().username === 'A') aWins++; }
    assert.ok(Math.abs(aWins / 4000 - 0.75) < 0.04, 'A won ' + aWins / 4000);
  });

  await test('VIP tiers: cashback on losses, tier-up bonus, PvP excluded', () => {
    const vip = require('../server/vip');
    const u = fakeUser(0);
    u.stats.wagered = 0;
    vip.ensure(u);
    assert.strictEqual(vip.view(u).tier.id, 'bronze');
    u.stats.wagered = 1000;
    vip.onRound(u, { game: 'dice', bet: 1000, payout: 0 });
    assert.strictEqual(vip.view(u).cashback, 30, '3% of a 1,000 loss');
    vip.onRound(u, { game: 'dice', bet: 1000, payout: 1500 });
    vip.onRound(u, { game: 'pokerroom', bet: 1000, payout: 0 });
    vip.onRound(u, { game: 'duel', bet: 1000, payout: 0 });
    assert.strictEqual(vip.view(u).cashback, 30, 'no cashback on wins or PvP');
    u.stats.wagered = 120000; // jumps two tiers: both bonuses paid
    const out = vip.onRound(u, { game: 'slots', bet: 100, payout: 0 });
    assert.strictEqual(out.vipUp.id, 'gold');
    assert.strictEqual(out.vipUp.bonus, 12500);
    assert.strictEqual(u.balance, 12500);
    assert.strictEqual(vip.claim(u), 33);
    assert.strictEqual(u.balance, 12533);
    assert.throws(() => vip.claim(u));
    const old = fakeUser(0); old.stats.wagered = 600000;
    assert.strictEqual(vip.view(old).tier.id, 'platinum');
    assert.deepStrictEqual(vip.onRound(old, { game: 'dice', bet: 10, payout: 10 }), {}, 'existing players get no back-pay');
  });

  await test('live blackjack table: flow, privacy, money conservation', () => {
    const createTables = require('../server/tables');
    const users = {};
    const pushes = [];
    const settle = (key, game, bet, payout, details, ev) => engine.finish(users[key], game, bet, payout, details, ev);
    const t = createTables({
      engine, cfg: { maxBet: 1e6 }, settle, manual: true, hasClients: () => true, save: () => {},
      userOf: (k) => users[k], pub: (u) => ({ username: u.username, avatar: '🙂', level: 1 }),
      pushEach: (fn) => { pushes.push(fn('a'), fn('b')); },
    });
    for (const k of ['a', 'b', 'c']) users[k] = { ...fakeUser(100000), username: k.toUpperCase() };
    let now = Date.now();
    for (let round = 0; round < 300; round++) {
      t.actions['blackjack/bet'](users.a, 'a', { bet: 100 });
      t.actions['blackjack/bet'](users.b, 'b', { bet: 50 });
      if (round % 2) t.actions['blackjack/bet'](users.c, 'c', { bet: 10 });
      assert.throws(() => t.actions['blackjack/bet'](users.a, 'a', { bet: 100 }));
      now += 12500; t._tick(now);
      const bs = t.bjSnapshot();
      if (bs.phase === 'playing') {
        assert.strictEqual(bs.dealer[1], null, 'hole card hidden');
        for (let i = 0; i < 10 && t.bjSnapshot().phase === 'playing'; i++) {
          for (const k of ['a', 'b']) {
            const s = t.bjSnapshot().seats.find((x) => x.username === k.toUpperCase());
            if (!s || s.status !== 'playing') continue;
            if (k === 'b' && s.cards.length === 2 && (s.total === 10 || s.total === 11)) t.actions['blackjack/double'](users.b, 'b');
            else if (s.total < 17) t.actions['blackjack/hit'](users[k], k);
            else t.actions['blackjack/stand'](users[k], k);
          }
        }
        if (t.bjSnapshot().phase === 'playing') t._bjTick(now + 15500);
      }
      now += 15500;
      assert.strictEqual(t.bjSnapshot().phase, 'result');
      assert.ok(t.bjSnapshot().dealer.every(Boolean), 'hole card shown at result');
      now += 8000; t._tick(now);
      assert.strictEqual(t.bjSnapshot().phase, 'betting');
      assert.strictEqual(t.bjSnapshot().seats.length, 0);
    }
    for (const k of ['a', 'b', 'c']) {
      const u = users[k];
      assert.strictEqual(u.balance, 100000 - u.stats.wagered + u.stats.won, `money conserved for ${k}`);
    }
    const poor = { ...fakeUser(50), username: 'P' };
    users.p = poor;
    t.actions['blackjack/bet'](poor, 'p', { bet: 30 });
    t.refundInFlight();
    assert.strictEqual(poor.balance, 50);
    assert.ok(pushes.some((m) => m.type === 'blackjack'));
  });

  await test('poker room (PvP): rules, privacy, side pots, chips conserved over 1500 random hands', () => {
    const createPoker = require('../server/poker');
    const users = {};
    const keys = ['a', 'b', 'c', 'd', 'e'];
    for (const k of keys) users[k] = { ...fakeUser(100000), username: k.toUpperCase(), friends: [] };
    const online = new Set(keys);
    const sent = [];
    const p = createPoker({
      engine, manual: true, save() {}, notify() {},
      settle: (key, game, bet, payout, details, ev) => engine.finish(users[key], game, bet, payout, details, ev),
      sendTo: (k, m) => sent.push([k, m]), clientsKeys: () => new Set(keys), isOnline: (k) => online.has(k),
      userOf: (k) => users[k], pub: (u) => ({ username: u.username, avatar: '🙂', level: 1 }),
    });
    const T = [...p._tables.values()][0];
    const total = () => keys.reduce((a, k) => a + users[k].balance, 0) + T.seats.reduce((a, s) => a + (s ? s.stack + (s.inHand ? s.totalIn : 0) : 0), 0);
    const START = total();
    // Buy-in limits
    assert.throws(() => p.actions['poker/sit'](users.a, 'a', { id: T.id, buyIn: T.minBuy - 1 }));
    assert.throws(() => p.actions['poker/sit'](users.a, 'a', { id: T.id, buyIn: T.maxBuy + 1 }));
    for (const k of keys.slice(0, 4)) p.actions['poker/sit'](users[k], k, { id: T.id, buyIn: T.minBuy + Math.floor(Math.random() * (T.maxBuy - T.minBuy)) });
    assert.throws(() => p.actions['poker/sit'](users.a, 'a', { id: T.id, buyIn: T.minBuy }), 'already seated');
    let now = Date.now(), hands = 0, sidepots = 0, privacyChecked = false;
    for (let step = 0; step < 200000 && hands < 1500; step++) {
      now += 300;
      p._tick(now);
      if (T.phase === 'playing') {
        const s = T.seats[T.actor];
        const st = p.tableState(T, s.key);
        if (!privacyChecked) {
          const other = st.seats.find((x, i) => x && i !== T.actor && x.inHand);
          if (other) { assert.ok(other.cards.every((c) => c === null), "can't see other hole cards"); assert.ok(st.seats[T.actor].cards.every(Boolean)); privacyChecked = true; }
        }
        const other = keys.find((k) => k !== s.key && T.seats.some((x) => x && x.key === k));
        if (other) assert.throws(() => p.actions['poker/act'](users[other], other, { action: 'call' }), 'only the actor can act');
        const y = st.you;
        const r = Math.random();
        if (r < 0.15) p.actions['poker/act'](users[s.key], s.key, { action: 'fold' });
        else if (r < 0.65) p.actions['poker/act'](users[s.key], s.key, { action: y.canCheck ? 'check' : 'call' });
        else if (y.canRaise) p.actions['poker/act'](users[s.key], s.key, { action: 'raise', amount: r > 0.93 ? y.maxRaiseTo : y.minRaiseTo + Math.floor(Math.random() * 50) });
        else p.actions['poker/act'](users[s.key], s.key, { action: 'call' });
      }
      if (T.phase === 'showdown' && !T._counted) { T._counted = true; hands++; if (T.results.pots.length > 1) sidepots++; }
      if (T.phase !== 'showdown') T._counted = false;
      if (total() !== START) throw new Error(`chips not conserved at step ${step}`);
      for (const k of keys) {
        const seated = T.seats.some((x) => x && x.key === k);
        if (!seated && Math.random() < 0.02 && users[k].balance > T.maxBuy) { try { p.actions['poker/sit'](users[k], k, { id: T.id, buyIn: T.minBuy }); } catch { /* table full */ } }
        if (seated && Math.random() < 0.002) p.actions['poker/leave'](users[k], k);
      }
      if (Math.random() < 0.01) { const k = keys[Math.floor(Math.random() * 5)]; if (online.has(k)) online.delete(k); else online.add(k); }
    }
    assert.ok(hands >= 1500, 'hands played ' + hands);
    assert.ok(sidepots > 0, 'side pots happened');
    assert.ok(privacyChecked);
    p.refundInFlight();
    assert.strictEqual(keys.reduce((a, k) => a + users[k].balance, 0), START, 'all chips returned');
    const net = keys.reduce((a, k) => a + (users[k].stats.perGame.pokerroom?.wagered || 0) - (users[k].stats.perGame.pokerroom?.won || 0), 0);
    assert.strictEqual(net, 0, 'no rake: wagered == won across players');
    // Private tables are only visible to the owner's friends.
    users.f = { ...fakeUser(100000), username: 'F', friends: ['b'] };
    const priv = p.actions['poker/create'](users.f, 'f', { stakes: 'low' });
    assert.ok(p.lobbyFor('f').some((t) => t.id === priv.id) && p.lobbyFor('b').some((t) => t.id === priv.id));
    assert.ok(!p.lobbyFor('e').some((t) => t.id === priv.id));
    assert.throws(() => p.actions['poker/watch'](users.e, 'e', { id: priv.id }));
  });

  await test('horse racing: odds, settlement, conservation', () => {
    const createHorses = require('../server/horses');
    const users = { a: { ...fakeUser(1e9), username: 'A' } };
    const msgs = [];
    const h = createHorses({
      engine, cfg: { maxBet: 1e7 }, manual: true, save() {}, broadcast: (m) => msgs.push(m),
      settle: (key, game, bet, payout, details, ev) => engine.finish(users[key], game, bet, payout, details, ev),
      userOf: (k) => users[k], pub: (u) => ({ username: u.username }),
    });
    let now = Date.now();
    const wins = new Array(9).fill(0);
    for (let race = 0; race < 3000; race++) {
      const s = h.snapshot();
      assert.strictEqual(s.phase, 'betting');
      assert.strictEqual(s.horses.length, 8);
      assert.strictEqual(s.script, null, 'no spoilers while betting');
      const pick = 1 + (race % 8);
      h.actions['horses/bet'](users.a, 'a', { horse: pick, type: race % 2 ? 'place' : 'win', amount: 100 });
      now += 26000; h._tick(now);
      assert.strictEqual(h.snapshot().phase, 'racing');
      assert.throws(() => h.actions['horses/bet'](users.a, 'a', { horse: 1, amount: 100 }));
      now += 18000; h._tick(now);
      const r = h.snapshot();
      assert.strictEqual(r.phase, 'result');
      assert.strictEqual(new Set(r.order).size, 8);
      wins[r.order[0]]++;
      now += 8000; h._tick(now);
    }
    const u = users.a;
    const rtpH = u.stats.won / u.stats.wagered;
    assert.ok(rtpH > 0.8 && rtpH < 1.1, 'horses RTP ' + rtpH);
    assert.strictEqual(u.balance, 1e9 - u.stats.wagered + u.stats.won);
    assert.throws(() => h.actions['horses/bet'](u, 'a', { horse: 9, amount: 10 }));
    h.actions['horses/bet'](u, 'a', { horse: 1, amount: 50 });
    const before = u.balance;
    h.refundInFlight();
    assert.strictEqual(u.balance, before + 50);
  });

  await test('sportsbook: real-feed parsing, odds, parlays, settlement, refunds', async () => {
    const createSports = require('../server/sports');
    const users = { a: { ...fakeUser(10000), username: 'A' } };
    const db = { data: { sportsBets: [], users } };
    const sent = [];
    const day = (d) => new Date(Date.now() + d * 864e5).toISOString();
    const team = (id, name, abbr, score, winner) => ({ homeAway: id, score: String(score), winner, team: { displayName: name, shortDisplayName: name.split(' ').pop(), abbreviation: abbr, color: '112233' }, records: [{ summary: '10-5' }] });
    const ev = (id, state, completed, scores, ml) => ({
      id, date: day(1), status: { type: { state, completed, name: completed ? 'STATUS_FINAL' : 'STATUS_SCHEDULED', shortDetail: completed ? 'Final' : '7:00 PM' } },
      competitions: [{ competitors: [team('home', 'Home City Hawks', 'HCH', scores[0], scores[0] > scores[1]), team('away', 'Away Town Bears', 'ATB', scores[1], scores[1] > scores[0])],
        odds: ml ? [{ moneyline: { home: { close: { odds: ml[0] } }, away: { close: { odds: ml[1] } } } }] : [] }],
    });
    let feed = { g1: ev('g1', 'pre', false, [0, 0], ['-150', '+130']), g2: ev('g2', 'pre', false, [0, 0], null) };
    const fetchImpl = async (url) => ({
      ok: true,
      json: async () => {
        if (/summary\?event=/.test(url)) { const id = url.split('event=')[1]; return { header: { competitions: [feed[id].competitions[0] && { ...feed[id].competitions[0], status: feed[id].status }] } }; }
        return /football\/nfl/.test(url) ? { events: Object.values(feed) } : { events: [] };
      },
    });
    const s = createSports({ engine, cfg: { maxBet: 1e6 }, db, settle: (key, game, bet, payout, details, e) => engine.finish(users[key], game, bet, payout, details, e), sendTo: (k, m) => sent.push(m), save() {}, userOf: (k) => users[k], fetchImpl, manual: true });
    assert.strictEqual(s.americanToDecimal(-150), 1.66);
    assert.strictEqual(s.americanToDecimal(130), 2.3);
    await s.refresh();
    const nfl = s.actions['sports/list']().leagues.find((l) => l.id === 'nfl');
    assert.ok(nfl && nfl.games.length === 2);
    const g1 = nfl.games.find((g) => g.id === 'g1'), g2 = nfl.games.find((g) => g.id === 'g2');
    assert.strictEqual(g1.odds.home, 1.66);
    assert.ok(g2.odds.home > 1 && g2.odds.away > 1, 'estimated odds when the feed has none');
    assert.ok(g1.open);
    // Odds changed → 409; duplicate game in a parlay → error.
    assert.throws(() => s.actions['sports/bet'](users.a, 'a', { legs: [{ game: 'g1', pick: 'home', odds: 1.9 }], stake: 100 }), (e) => e.status === 409);
    assert.throws(() => s.actions['sports/bet'](users.a, 'a', { legs: [{ game: 'g1', pick: 'home' }, { game: 'g1', pick: 'away' }], stake: 100 }));
    assert.throws(() => s.actions['sports/bet'](users.a, 'a', { legs: [{ game: 'g1', pick: 'draw' }], stake: 100 }), 'no draw in NFL');
    s.actions['sports/bet'](users.a, 'a', { legs: [{ game: 'g1', pick: 'home', odds: 1.66 }], stake: 1000 });
    s.actions['sports/bet'](users.a, 'a', { legs: [{ game: 'g1', pick: 'away' }], stake: 1000 });
    s.actions['sports/bet'](users.a, 'a', { legs: [{ game: 'g1', pick: 'home' }, { game: 'g2', pick: 'home' }], stake: 500 });
    assert.strictEqual(users.a.balance, 10000 - 2500);
    // g1 finishes 24-17 home; g2 is postponed.
    feed.g1 = ev('g1', 'post', true, [24, 17], ['-150', '+130']);
    feed.g2 = { ...ev('g2', 'post', false, [0, 0], null) };
    feed.g2.status.type.name = 'STATUS_POSTPONED';
    await s.refresh();
    await s.settleAll();
    const mine = s.actions['sports/mine'](users.a, 'a').bets;
    const byPick = (p, n) => mine.find((b) => b.legs.length === n && b.legs[0].pick === p);
    assert.strictEqual(byPick('home', 1).status, 'won');
    assert.strictEqual(byPick('home', 1).payout, 1660);
    assert.strictEqual(byPick('away', 1).status, 'lost');
    const parlay = mine.find((b) => b.legs.length === 2);
    assert.strictEqual(parlay.status, 'won', 'void leg drops out of the parlay');
    assert.strictEqual(parlay.payout, Math.floor(500 * 1.66));
    assert.strictEqual(users.a.balance, 10000 - 2500 + 1660 + Math.floor(500 * 1.66));
    assert.ok(sent.some((m) => m.type === 'sportsbet'));
    // Started games can't be bet on.
    assert.throws(() => s.actions['sports/bet'](users.a, 'a', { legs: [{ game: 'g1', pick: 'home' }], stake: 10 }));
  });

  console.log('End-to-end API');
  const dataFile = path.join(os.tmpdir(), `velvet-test-${Date.now()}.json`);
  const port = 3900 + Math.floor(Math.random() * 90);
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_FILE: dataFile, HOST: '127.0.0.1', NO_SPORTS_FEED: '1', NO_JACKPOT_WINS: '1', ADMIN_USERS: 'tester_1' }, stdio: 'pipe' });
  await new Promise((res, rej) => { proc.stdout.on('data', (d) => /running/.test(d) && res()); proc.on('exit', rej); setTimeout(() => rej(new Error('server start timeout')), 8000); });
  const base = `http://127.0.0.1:${port}`;
  let cookie = '';
  const call = async (method, p, body, headers = {}) => {
    const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'velvet', Cookie: cookie, ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: r.status, data: await r.json().catch(() => ({})) };
  };
  try {
    await test('static + security headers', async () => {
      const r = await fetch(base + '/');
      assert.strictEqual(r.status, 200);
      assert.ok(r.headers.get('content-security-policy'));
      assert.strictEqual((await fetch(base + '/js/app.js')).headers.get('content-type'), 'text/javascript; charset=utf-8');
      assert.strictEqual((await fetch(base + '/..%2fserver.js')).status, 403);
    });
    await test('register rejects under-13 and missing consent', async () => {
      const y = new Date().getFullYear();
      assert.strictEqual((await call('POST', '/api/register', { username: 'kid_test', password: 'password123', birthYear: y - 10, acceptTerms: true })).status, 403);
      assert.strictEqual((await call('POST', '/api/register', { username: 'kid_test', password: 'password123', birthYear: y - 16, acceptTerms: false })).status, 400);
    });
    await test('register, me, CSRF guard', async () => {
      const r = await call('POST', '/api/register', { username: 'Tester_1', password: 'password123', birthYear: 2008, acceptTerms: true });
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      assert.strictEqual(r.data.user.balance, 10000);
      assert.ok(/HttpOnly/.test(cookie) || cookie.startsWith('sid='));
      assert.strictEqual((await call('GET', '/api/me')).data.user.username, 'Tester_1');
      assert.strictEqual((await call('POST', '/api/daily', {}, { 'X-Requested-With': '' })).status, 403);
      assert.strictEqual((await call('POST', '/api/register', { username: 'tester_1', password: 'password123', birthYear: 2008, acceptTerms: true })).status, 409);
    });
    await test('daily reward once per day', async () => {
      const a = await call('POST', '/api/daily');
      assert.strictEqual(a.data.reward, 1000);
      assert.strictEqual((await call('POST', '/api/daily')).status, 400);
    });
    await test('every game action works over HTTP', async () => {
      const g = async (game, action, body) => { const r = await call('POST', `/api/game/${game}/${action}`, body); assert.strictEqual(r.status, 200, `${game}/${action}: ${JSON.stringify(r.data)}`); return r.data; };
      await g('dice', 'roll', { bet: 10, target: 50, mode: 'under' });
      await g('coinflip', 'flip', { bet: 10, side: 'tails' });
      await g('slots', 'spin', { bet: 10 });
      await g('plinko', 'drop', { bet: 10, risk: 'high' });
      await g('roulette', 'spin', { bets: [{ type: 'straight', value: 17, amount: 5 }, { type: 'dozen', value: 2, amount: 5 }, { type: 'black', amount: 5 }] });
      await g('baccarat', 'deal', { player: 10, tie: 5 });
      let p = await g('poker', 'deal', { bet: 10 });
      assert.strictEqual(p.hand.length, 5);
      p = await g('poker', 'draw', { holds: [true, false, true, false, false] });
      assert.strictEqual(p.done, true);
      let b = await g('blackjack', 'deal', { bet: 10 });
      while (b.state === 'playing') b = await g('blackjack', 'stand', {});
      assert.strictEqual(b.done, true);
      let m = await g('mines', 'start', { bet: 10, mines: 3 });
      m = await g('mines', 'reveal', { tile: 0 });
      if (m.state === 'playing') m = await g('mines', 'cashout', {});
      assert.ok(m.done);
      let c = await g('crash', 'start', { bet: 10 });
      if (c.state === 'running') c = await g('crash', 'cashout', {});
      assert.ok(c.done);
    });
    await test('history, stats & leaderboard', async () => {
      const h = await call('GET', '/api/history');
      assert.ok(h.data.history.length >= 10);
      const me = (await call('GET', '/api/me')).data.user;
      assert.ok(me.stats.rounds >= 10);
      const levelRewards = Array.from({ length: me.level - 1 }, (_, i) => Math.min(5000, 250 * (i + 2))).reduce((a, b) => a + b, 0);
      assert.strictEqual(me.balance, 11000 - me.stats.wagered + me.stats.won + levelRewards + Object.keys(me.achievements).reduce((a, id) => a + achievements.DEFS.find((d) => d.id === id).reward, 0));
      const lb = await call('GET', '/api/leaderboard?type=balance');
      assert.strictEqual(lb.data.rows[0].username, 'Tester_1');
    });
    await test('new solo games over HTTP', async () => {
      const g = async (game, action, body) => { const r = await call('POST', `/api/game/${game}/${action}`, body); assert.strictEqual(r.status, 200, `${game}/${action}: ${JSON.stringify(r.data)}`); return r.data; };
      const k = await g('keno', 'play', { bet: 10, picks: [3, 7, 11, 22, 40] });
      assert.strictEqual(k.drawn.length, 10);
      assert.strictEqual((await call('POST', '/api/game/keno/play', { bet: 10, picks: [1, 1] })).status, 400);
      await g('limbo', 'play', { bet: 10, target: 1.5 });
      await g('wheel', 'spin', { bet: 10, risk: 'high' });
      let h = await g('hilo', 'start', { bet: 10 });
      h = await g('hilo', 'guess', { dir: 'skip' });
      h = await g('hilo', 'guess', { dir: h.card.r <= 7 ? 'higher' : 'lower' });
      if (h.state === 'playing') h = await g('hilo', 'cashout', {});
      assert.ok(h.done);
      let t = await g('tower', 'start', { bet: 10, mode: 'easy' });
      t = await g('tower', 'pick', { col: 0 });
      if (t.state === 'playing') t = await g('tower', 'cashout', {});
      assert.ok(t.done);
    });
    await test('tasks endpoint', async () => {
      const t = await call('GET', '/api/tasks');
      assert.strictEqual(t.status, 200);
      assert.strictEqual(t.data.daily.length, 3);
      assert.ok(t.data.daily.every((x) => x.text && x.reward > 0));
      assert.ok(t.data.level >= 1);
    });
    await test('live: SSE stream, duel between two players, crash bet', async () => {
      const cookieA = cookie;
      // second player
      cookie = '';
      assert.strictEqual((await call('POST', '/api/register', { username: 'Player_B', password: 'password123', birthYear: 2007, acceptTerms: true })).status, 200);
      const cookieB = cookie;
      // open an event stream for A
      const events = [];
      const ctrl = new AbortController();
      const stream = await fetch(base + '/api/live/stream', { headers: { Cookie: cookieA }, signal: ctrl.signal });
      assert.strictEqual(stream.headers.get('content-type'), 'text/event-stream; charset=utf-8');
      (async () => {
        const reader = stream.body.getReader();
        let buf = '';
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += Buffer.from(value).toString();
            let i;
            while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2); const line = chunk.split('\n').find((l) => l.startsWith('data: ')); if (line) events.push(JSON.parse(line.slice(6))); }
          }
        } catch { /* aborted */ }
      })();
      await new Promise((r) => setTimeout(r, 300));
      assert.strictEqual(events[0].type, 'hello');
      // A creates a duel, B joins it
      cookie = cookieA;
      const before = (await call('GET', '/api/me')).data.user.balance;
      assert.strictEqual((await call('POST', '/api/live/duel/create', { bet: 100, side: 'heads' })).status, 200);
      const list = (await call('GET', '/api/me')) && events.filter((e) => e.type === 'duels' && e.ev === 'list').pop();
      const id = list.open[0].id;
      assert.strictEqual((await call('POST', '/api/live/duel/join', { id })).status, 400); // can't join own
      cookie = cookieB;
      const bBefore = (await call('GET', '/api/me')).data.user.balance;
      const j = await call('POST', '/api/live/duel/join', { id });
      assert.strictEqual(j.status, 200, JSON.stringify(j.data));
      await new Promise((r) => setTimeout(r, 300));
      const settleA = events.find((e) => e.type === 'settle' && e.game === 'duel');
      assert.ok(settleA, 'A received a settle event');
      cookie = cookieA;
      const after = (await call('GET', '/api/me')).data.user.balance;
      cookie = cookieB;
      const bAfter = (await call('GET', '/api/me')).data.user.balance;
      // Pot of 200 pays 196 to the winner (plus any achievement/level rewards).
      assert.ok(after - before === 96 || after - before === -100 || after - before > 96, `A delta ${after - before}`);
      assert.ok(bAfter - bBefore === 96 || bAfter - bBefore === -100 || bAfter - bBefore > 96, `B delta ${bAfter - bBefore}`);
      // Live crash: bet during the betting phase and get settled when the round ends.
      cookie = cookieA;
      let placed = false;
      for (let tries = 0; tries < 60 && !placed; tries++) {
        const r = await call('POST', '/api/live/crash/bet', { bet: 10, autoCashout: 1.01 });
        if (r.status === 200) placed = true; else await new Promise((res) => setTimeout(res, 500));
      }
      assert.ok(placed, 'placed a live crash bet');
      for (let w = 0; w < 60 && !events.some((e) => e.type === 'settle' && e.game === 'livecrash'); w++) await new Promise((r) => setTimeout(r, 500));
      assert.ok(events.some((e) => e.type === 'settle' && e.game === 'livecrash'), 'live crash round settled');
      // Live roulette accepts bets during its betting window.
      let rb = null;
      for (let tries = 0; tries < 60; tries++) { rb = await call('POST', '/api/live/roulette/bet', { bets: [{ type: 'red', amount: 10 }] }); if (rb.status === 200) break; await new Promise((res) => setTimeout(res, 500)); }
      assert.strictEqual(rb.status, 200, JSON.stringify(rb.data));
      ctrl.abort();
    });
    await test('friends: requests, invites, private duels', async () => {
      const savedCookie = cookie;
      const as = async (who, ...args) => { cookie = who; return call(...args); };
      const reg = async (name) => { cookie = ''; const r = await call('POST', '/api/register', { username: name, password: 'password123', birthYear: 2006, acceptTerms: true }); assert.strictEqual(r.status, 200, JSON.stringify(r.data)); return cookie; };
      const C = await reg('Friend_C');
      const D = await reg('Friend_D');
      const E = await reg('Stranger_E');
      const streams = [];
      const listen = async (who) => {
        const events = [];
        const ctrl = new AbortController();
        const s = await fetch(base + '/api/live/stream', { headers: { Cookie: who }, signal: ctrl.signal });
        (async () => {
          const reader = s.body.getReader();
          let buf = '';
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              buf += Buffer.from(value).toString();
              let i;
              while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2); const line = chunk.split('\n').find((l) => l.startsWith('data: ')); if (line) events.push(JSON.parse(line.slice(6))); }
            }
          } catch { /* aborted */ }
        })();
        streams.push(ctrl);
        return events;
      };
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const evD = await listen(D);
      const evE = await listen(E);
      await wait(300);
      try {
        // Requests
        assert.strictEqual((await as(C, 'POST', '/api/friends/request', { username: 'friend_c' })).status, 400); // self
        assert.strictEqual((await as(C, 'POST', '/api/friends/request', { username: 'nobody_here' })).status, 404);
        const r1 = await as(C, 'POST', '/api/friends/request', { username: 'friend_d' });
        assert.strictEqual(r1.status, 200, JSON.stringify(r1.data));
        assert.strictEqual(r1.data.status, 'sent');
        assert.deepStrictEqual(r1.data.outgoing.map((f) => f.username), ['Friend_D']);
        assert.strictEqual((await as(C, 'POST', '/api/friends/request', { username: 'Friend_D' })).status, 400); // duplicate
        await wait(200);
        assert.ok(evD.some((e) => e.type === 'friends' && e.ev === 'request' && e.from.username === 'Friend_C'), 'D notified of request');
        assert.strictEqual((await as(D, 'GET', '/api/me')).data.user.friendRequests, 1);
        // Private duel before being friends is refused
        assert.strictEqual((await as(C, 'POST', '/api/live/duel/create', { bet: 50, side: 'heads', to: 'Friend_D' })).status, 400);
        // Accept
        const a = await as(D, 'POST', '/api/friends/accept', { username: 'Friend_C' });
        assert.strictEqual(a.status, 200, JSON.stringify(a.data));
        assert.deepStrictEqual(a.data.friends.map((f) => f.username), ['Friend_C']);
        assert.strictEqual(a.data.incoming.length, 0);
        const lc = (await as(C, 'GET', '/api/friends')).data;
        assert.strictEqual(lc.friends.length, 1);
        assert.strictEqual(lc.friends[0].online, true); // D has a stream open
        assert.strictEqual(lc.outgoing.length, 0);
        // Invites
        assert.strictEqual((await as(C, 'POST', '/api/friends/invite', { username: 'Friend_D', game: 'livecrash' })).status, 200);
        await wait(200);
        assert.ok(evD.some((e) => e.type === 'invite' && e.game === 'livecrash' && e.from.username === 'Friend_C'), 'D got the invite');
        assert.strictEqual((await as(C, 'POST', '/api/friends/invite', { username: 'Friend_D', game: 'livecrash' })).status, 400); // cooldown
        assert.strictEqual((await as(C, 'POST', '/api/friends/invite', { username: 'Stranger_E', game: 'livecrash' })).status, 400); // not a friend
        assert.strictEqual((await as(D, 'POST', '/api/friends/invite', { username: 'Friend_C', game: 'livecrash' })).status, 400); // C offline (no stream)
        // Private duel: hidden from strangers, can be declined (refund) or accepted
        const cStart = (await as(C, 'GET', '/api/me')).data.user.balance;
        const pd = await as(C, 'POST', '/api/live/duel/create', { bet: 50, side: 'heads', to: 'Friend_D' });
        assert.strictEqual(pd.status, 200, JSON.stringify(pd.data));
        await wait(200);
        assert.ok(evD.some((e) => e.type === 'invite' && e.game === 'duel' && e.duel.id === pd.data.id), 'D got the challenge');
        const dList = evD.filter((e) => e.type === 'duels' && e.ev === 'list').pop();
        assert.ok(dList.open.some((d) => d.id === pd.data.id && d.to === 'Friend_D'), 'D sees the challenge');
        const eList = evE.filter((e) => e.type === 'duels' && e.ev === 'list').pop();
        assert.ok(!eList.open.some((d) => d.id === pd.data.id), 'stranger does not see it');
        assert.strictEqual((await as(E, 'POST', '/api/live/duel/join', { id: pd.data.id })).status, 400);
        assert.strictEqual((await as(E, 'POST', '/api/live/duel/decline', { id: pd.data.id })).status, 400);
        assert.strictEqual((await as(D, 'POST', '/api/live/duel/decline', { id: pd.data.id })).status, 200);
        assert.strictEqual((await as(C, 'GET', '/api/me')).data.user.balance, cStart, 'C refunded after decline');
        const pd2 = await as(C, 'POST', '/api/live/duel/create', { bet: 50, side: 'tails', to: 'friend_d' });
        assert.strictEqual(pd2.status, 200);
        const j = await as(D, 'POST', '/api/live/duel/join', { id: pd2.data.id });
        assert.strictEqual(j.status, 200, JSON.stringify(j.data));
        assert.ok(['Friend_C', 'Friend_D'].includes(j.data.duel.winner));
        // Remove
        assert.strictEqual((await as(C, 'POST', '/api/friends/remove', { username: 'Friend_D' })).status, 200);
        assert.strictEqual((await as(D, 'GET', '/api/friends')).data.friends.length, 0);
        // Decline + cancel paths
        await as(E, 'POST', '/api/friends/request', { username: 'Friend_C' });
        assert.strictEqual((await as(C, 'POST', '/api/friends/decline', { username: 'Stranger_E' })).data.incoming.length, 0);
        assert.strictEqual((await as(E, 'GET', '/api/friends')).data.outgoing.length, 0);
        await as(E, 'POST', '/api/friends/request', { username: 'Friend_D' });
        assert.strictEqual((await as(E, 'POST', '/api/friends/cancel', { username: 'Friend_D' })).data.outgoing.length, 0);
        assert.strictEqual((await as(D, 'GET', '/api/me')).data.user.friendRequests, 0);
        // Mutual requests become a friendship automatically
        await as(E, 'POST', '/api/friends/request', { username: 'Friend_D' });
        const mutual = await as(D, 'POST', '/api/friends/request', { username: 'Stranger_E' });
        assert.strictEqual(mutual.data.status, 'friends');
      } finally {
        streams.forEach((c) => c.abort());
        cookie = savedCookie;
      }
    });
    await test('chicken, pump, scratch, dragon tiger over HTTP', async () => {
      const g = async (game, action, body) => { const r = await call('POST', `/api/game/${game}/${action}`, body); assert.strictEqual(r.status, 200, `${game}/${action}: ${JSON.stringify(r.data)}`); return r.data; };
      let c = await g('chicken', 'start', { bet: 10, mode: 'easy' });
      assert.strictEqual(c.lane, 0);
      assert.strictEqual((await call('POST', '/api/game/chicken/cashout', {})).status, 400);
      c = await g('chicken', 'step', {});
      if (c.state === 'playing') c = await g('chicken', 'cashout', {});
      assert.ok(c.done);
      let p = await g('pump', 'start', { bet: 10, risk: 'low' });
      p = await g('pump', 'pump', {});
      if (p.state === 'playing') p = await g('pump', 'cashout', {});
      assert.ok(p.done);
      const s = await g('scratch', 'buy', { bet: 10 });
      assert.strictEqual(s.cells.length, 9);
    let fi = await g('fish', 'start', { bet: 20 });
    assert.strictEqual(fi.left, 20);
    while (fi.state === 'playing') { fi = await g('fish', 'shoot', { fish: 'minnow' }); await new Promise((r) => setTimeout(r, 140)); }
    assert.ok(fi.done && fi.left === 0);
    let pk = await g('penalty', 'start', { bet: 10, mode: 'rookie' });
    pk = await g('penalty', 'kick', { zone: 2 });
    if (pk.state === 'playing') pk = await g('penalty', 'cashout', {});
    assert.ok(pk.done);
      const d = await g('dragontiger', 'deal', { dragon: 10, tie: 5 });
      assert.ok(['dragon', 'tiger', 'tie'].includes(d.winner));
    });
    await test('shop, public profiles, emotes, live card tables over HTTP', async () => {
      const cfgRes = (await call('GET', '/api/config')).data;
      assert.ok(cfgRes.shop.length >= 20 && cfgRes.emotes.length >= 5);
      const before = (await call('GET', '/api/me')).data.user.balance;
      const b = await call('POST', '/api/shop/buy', { id: 'name_mint' });
      assert.strictEqual(b.status, 200, JSON.stringify(b.data));
      assert.strictEqual(b.data.user.balance, before - 3000 + (b.data.unlocked || []).reduce((a, x) => a + x.reward, 0));
      assert.strictEqual(b.data.shop.color, 'name_mint');
      assert.strictEqual((await call('POST', '/api/shop/buy', { id: 'name_mint' })).status, 400);
      assert.strictEqual((await call('POST', '/api/shop/buy', { id: 'frame_prism' })).status, 400); // level-locked
      assert.strictEqual((await call('POST', '/api/shop/equip', { slot: 'frame', id: 'frame_gold' })).status, 400); // not owned
      assert.strictEqual((await call('POST', '/api/shop/equip', { slot: 'color', id: null })).data.shop.color, null);
      assert.strictEqual((await call('POST', '/api/shop/equip', { slot: 'color', id: 'name_mint' })).status, 200);
      const pl = await call('GET', '/api/player?u=player_b');
      assert.strictEqual(pl.status, 200);
      assert.strictEqual(pl.data.player.username, 'Player_B');
      assert.strictEqual(pl.data.player.relation, 'none');
      assert.strictEqual((await call('GET', '/api/player?u=tester_1')).data.player.relation, 'self');
      assert.strictEqual((await call('GET', '/api/player?u=no_one_xyz')).status, 404);
      const lb = await call('GET', '/api/leaderboard?type=balance');
      assert.strictEqual(lb.data.rows.find((r) => r.username === 'Tester_1').color, 'name_mint');
      assert.strictEqual((await call('POST', '/api/live/emote/send', { game: 'liveblackjack', i: 1 })).status, 200);
      assert.notStrictEqual((await call('POST', '/api/live/emote/send', { game: 'liveblackjack', i: 1 })).status, 200); // cooldown
      assert.strictEqual((await call('POST', '/api/live/emote/send', { game: 'slots', i: 1 })).status, 400);
      // Live tables accept a seat during betting
      let r = null;
      for (let tries = 0; tries < 60; tries++) { r = await call('POST', '/api/live/blackjack/bet', { bet: 10 }); if (r.status === 200) break; await new Promise((res) => setTimeout(res, 500)); }
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      assert.strictEqual((await call('POST', '/api/live/holdem/bet', {})).status, 404, "old vs-dealer hold'em is gone");
    });
    await test('gifts, bonus wheel, quick quests over HTTP', async () => {
      const me = (await call('GET', '/api/me')).data.user;
      assert.strictEqual((await call('POST', '/api/gift', { username: 'tester_1', amount: 100 })).status, 400, 'not to yourself');
      assert.strictEqual((await call('POST', '/api/gift', { username: 'no_one_xyz', amount: 100 })).status, 404);
      assert.strictEqual((await call('POST', '/api/gift', { username: 'player_b', amount: 0 })).status, 400, 'minimum');
      assert.strictEqual((await call('POST', '/api/gift', { username: 'player_b', amount: 1e12 })).status, 400, 'balance');
      const g = await call('POST', '/api/gift', { username: 'player_b', amount: 250 });
      assert.strictEqual(g.status, 200, JSON.stringify(g.data));
      const after = me.balance - 250 + (g.data.unlocked || []).reduce((a, x) => a + x.reward, 0);
      assert.strictEqual(g.data.user.balance, after);
      assert.strictEqual(g.data.user.gifts.sentToday, 250);
      // No daily cap or level requirement: a second, bigger gift goes straight through.
      const half = Math.floor(after / 2);
      const big = await call('POST', '/api/gift', { username: 'player_b', amount: half });
      assert.strictEqual(big.status, 200, 'no cap: ' + JSON.stringify(big.data));
      assert.strictEqual(big.data.user.gifts.sentToday, 250 + half);
      assert.strictEqual((await call('GET', '/api/jackpot')).status, 404, 'the Progressive Jackpot is gone');
      const w = await call('POST', '/api/bonus-wheel');
      assert.strictEqual(w.status, 200, JSON.stringify(w.data));
      assert.ok(w.data.prize >= 250 && w.data.user.bonusWheel.available === false);
      assert.strictEqual((await call('POST', '/api/bonus-wheel')).status, 400, 'cooldown');
      const t = (await call('GET', '/api/tasks')).data;
      const quick = t.quick || (t.tasks && t.tasks.quick);
      assert.ok(Array.isArray(quick) && quick.length === 3, 'three quick quests');
    });
    await test('Crash checks and cash-outs never hit "Too many requests"', async () => {
      const start = await call('POST', '/api/game/crash/start', { bet: 10 });
      assert.strictEqual(start.status, 200, JSON.stringify(start.data));
      // 15 seconds of checking at 4 a second, sent as fast as possible.
      for (let i = 0; i < 60; i++) {
        const r = await call('POST', '/api/game/crash/status');
        assert.strictEqual(r.status, 200, `check ${i}: ${JSON.stringify(r.data)}`);
      }
      if (start.data.state === 'running') {
        const c = await call('POST', '/api/game/crash/cashout');
        assert.ok(c.status === 200 || /No round/.test(c.data.error), JSON.stringify(c.data));
      }
    });
    await test("always-win switch: hidden from other accounts, works for momoney", async () => {
      // tester_1 is an admin but not momoney: no switch.
      assert.strictEqual((await call('POST', '/api/prefs/coin', { on: true })).status, 404);
      assert.ok(!('alwaysWin' in (await call('GET', '/api/me')).data.user));
      const keep = cookie;
      cookie = '';
      const reg = await call('POST', '/api/register', { username: 'momoney', password: 'password123', birthYear: 2000, acceptTerms: true });
      assert.strictEqual(reg.status, 200, JSON.stringify(reg.data));
      assert.strictEqual(reg.data.user.alwaysWin, false);
      assert.strictEqual((await call('POST', '/api/prefs/coin', { on: true })).data.on, true);
      assert.strictEqual((await call('GET', '/api/me')).data.user.alwaysWin, true);
      for (let i = 0; i < 25; i++) {
        const r = await call('POST', '/api/game/coinflip/flip', { bet: 10, side: 'heads' });
        assert.ok(r.data.win, 'flip ' + i);
      }
      assert.strictEqual((await call('POST', '/api/prefs/coin', { on: false })).data.on, false);
      cookie = keep;
    });
    await test('poker room, horse racing and sportsbook over HTTP', async () => {
      const list = (await call('POST', '/api/live/poker/list')).data;
      assert.ok(list.tables.length >= 4);
      const tb = list.tables[0];
      const before = (await call('GET', '/api/me')).data.user.balance;
      const s = await call('POST', '/api/live/poker/sit', { id: tb.id, buyIn: tb.minBuy });
      assert.strictEqual(s.status, 200, JSON.stringify(s.data));
      assert.strictEqual(s.data.balance, before - tb.minBuy);
      assert.strictEqual(s.data.table.you.seat >= 0, true);
      const l = await call('POST', '/api/live/poker/leave');
      assert.strictEqual(l.data.balance, before, 'chips returned when leaving');
      const c = await call('POST', '/api/live/poker/create', { stakes: 'micro' });
      assert.strictEqual(c.status, 200);
      assert.ok((await call('POST', '/api/live/poker/list')).data.tables.some((x) => x.id === c.data.id && x.priv));
      const hs = await call('POST', '/api/live/horses/bet', { horse: 3, type: 'place', amount: 10 });
      assert.strictEqual(hs.status, 200, JSON.stringify(hs.data));
      assert.strictEqual((await call('POST', '/api/live/horses/bet', { horse: 99, amount: 10 })).status, 400);
      const sp = await call('POST', '/api/live/sports/list');
      assert.strictEqual(sp.status, 200);
      assert.ok(Array.isArray(sp.data.leagues));
      assert.strictEqual((await call('POST', '/api/live/sports/bet', { legs: [{ game: 'nope', pick: 'home' }], stake: 10 })).status, 400);
      assert.deepStrictEqual((await call('POST', '/api/live/sports/mine')).data.bets, []);
    });
    await test('lottery and big bets over HTTP', async () => {
      const me = (await call('GET', '/api/me')).data.user;
      const l = (await call('GET', '/api/lottery')).data;
      assert.ok(l.lottery.prize === 1000000 && l.lottery.price === 1000 && l.lottery.mine === 0 && l.notice === null);
      assert.strictEqual((await call('POST', '/api/lottery/buy', { count: 1e9 })).status, 400);
      assert.strictEqual((await call('POST', '/api/lottery/buy', { count: -1 })).status, 400);
      const n = Math.min(2, Math.floor(me.balance / 1000));
      assert.ok(n >= 1, 'test player can afford a ticket: ' + me.balance);
      const b = await call('POST', '/api/lottery/buy', { count: n });
      assert.strictEqual(b.status, 200, JSON.stringify(b.data));
      assert.strictEqual(b.data.user.balance, me.balance - n * 1000);
      assert.strictEqual(b.data.user.net, me.net - n * 1000, 'tickets count in the net result');
      assert.ok(b.data.lottery.mine === n && b.data.lottery.sold >= n);
      assert.strictEqual((await call('GET', '/api/config')).data.maxBet, 10000000);
      const over = await call('POST', '/api/game/dice/roll', { bet: 10000001, target: 50, mode: 'over' });
      assert.ok(over.status === 400 && /Maximum bet/.test(over.data.error));
      assert.ok(/Not enough/.test((await call('POST', '/api/game/dice/roll', { bet: 9000000, target: 50, mode: 'over' })).data.error), '9M is allowed if you have it');
    });
    await test('VIP + cashback over HTTP', async () => {
      const me = (await call('GET', '/api/me')).data.user;
      assert.ok(me.vip && me.vip.tier.id && typeof me.vip.cashback === 'number', JSON.stringify(me.vip));
      assert.strictEqual(me.isAdmin, true, 'tester_1 is the admin in tests');
      for (let i = 0; i < 6; i++) await call('POST', '/api/game/dice/roll', { bet: 50, target: 98, mode: 'over' });
      const v = (await call('GET', '/api/me')).data.user.vip;
      if (v.cashback >= 1) {
        const c = await call('POST', '/api/cashback');
        assert.strictEqual(c.status, 200, JSON.stringify(c.data));
        assert.strictEqual(c.data.amount, v.cashback);
        assert.strictEqual(c.data.user.stats.cashbackClaimed >= c.data.amount, true);
        assert.strictEqual(c.data.user.vip.cashback, 0);
      }
      assert.strictEqual((await call('POST', '/api/cashback')).status, 400, 'nothing left to claim');
      const lb = (await call('GET', '/api/leaderboard?type=balance')).data;
      assert.ok(lb.rows[0].vip && lb.rows[0].vip.icon);
    });
    await test('admin panel: only admins, ban blocks + kicks, unban restores', async () => {
      const adminCookie = cookie;
      cookie = '';
      assert.strictEqual((await call('POST', '/api/login', { username: 'player_b', password: 'password123' })).status, 200);
      const bCookie = cookie;
      assert.strictEqual((await call('GET', '/api/admin/users')).status, 404, 'non-admin sees nothing');
      assert.strictEqual((await call('POST', '/api/admin/ban', { username: 'tester_1', duration: '1d' })).status, 404);
      assert.strictEqual((await call('GET', '/api/me')).data.user.isAdmin, false);
      cookie = adminCookie;
      const list = (await call('GET', '/api/admin/users?q=player')).data;
      assert.ok(list.rows.some((r) => r.username === 'Player_B') && list.totals.players >= 2, JSON.stringify(list.totals));
      assert.strictEqual((await call('POST', '/api/admin/ban', { username: 'tester_1', duration: '1d' })).status, 400, 'not yourself');
      assert.strictEqual((await call('POST', '/api/admin/ban', { username: 'player_b', duration: 'forever' })).status, 400, 'bad length');
      const b = await call('POST', '/api/admin/ban', { username: 'player_b', duration: '1d', reason: 'testing' });
      assert.strictEqual(b.status, 200, JSON.stringify(b.data));
      assert.strictEqual(b.data.user.ban.reason, 'testing');
      assert.ok((await call('GET', '/api/admin/users?filter=banned')).data.rows.every((r) => r.ban));
      assert.strictEqual((await call('POST', '/api/gift', { username: 'player_b', amount: 10 })).status, 400, 'no gifts to banned players');
      assert.ok(!(await call('GET', '/api/leaderboard?type=balance')).data.rows.some((r) => r.username === 'Player_B'), 'hidden from leaderboard');
      cookie = bCookie;
      assert.strictEqual((await call('GET', '/api/me')).status, 401, 'signed out by the ban');
      cookie = '';
      const lg = await call('POST', '/api/login', { username: 'player_b', password: 'password123' });
      assert.strictEqual(lg.status, 403);
      assert.strictEqual(lg.data.banned.reason, 'testing');
      assert.ok(lg.data.banned.until > Date.now());
      cookie = adminCookie;
      assert.strictEqual((await call('POST', '/api/admin/unban', { username: 'player_b' })).status, 200);
      assert.strictEqual((await call('POST', '/api/admin/unban', { username: 'player_b' })).status, 400, 'already unbanned');
      const log = (await call('GET', '/api/admin/log')).data.log;
      assert.deepStrictEqual(log.slice(0, 2).map((x) => x.action), ['unban', 'ban']);
      cookie = '';
      assert.strictEqual((await call('POST', '/api/login', { username: 'player_b', password: 'password123' })).status, 200, 'can log in again');
      cookie = adminCookie;
    });
    await test('logout and login with wrong/right password', async () => {
      await call('POST', '/api/logout');
      assert.strictEqual((await call('GET', '/api/me')).status, 401);
      assert.strictEqual((await call('POST', '/api/login', { username: 'tester_1', password: 'wrongpass1' })).status, 401);
      assert.strictEqual((await call('POST', '/api/login', { username: 'tester_1', password: 'password123' })).status, 200);
    });
  } finally {
    proc.kill();
    setTimeout(() => { try { fs.unlinkSync(dataFile); } catch { /* ignore */ } }, 600);
  }

  console.log('Upstash storage mode (mock Upstash server)');
  await test('data survives a server restart via Upstash', async () => {
    const http = require('http');
    const kv = {};
    let auth = null;
    const mock = http.createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        auth = req.headers.authorization;
        const [cmd, key, val] = JSON.parse(b);
        let result = null;
        if (cmd === 'SET') { kv[key] = val; result = 'OK'; } else if (cmd === 'GET') result = kv[key] ?? null;
        res.end(JSON.stringify({ result }));
      });
    });
    await new Promise((r) => mock.listen(0, '127.0.0.1', r));
    const env = { ...process.env, PORT: String(port + 1), HOST: '127.0.0.1', UPSTASH_REDIS_REST_URL: `http://127.0.0.1:${mock.address().port}`, UPSTASH_REDIS_REST_TOKEN: 'test-token' };
    const startServer = async () => {
      const p = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env, stdio: 'pipe' });
      await new Promise((res, rej) => { p.stdout.on('data', (d) => /running/.test(d) && res()); setTimeout(() => rej(new Error('start timeout')), 8000); });
      return p;
    };
    const base2 = `http://127.0.0.1:${port + 1}`;
    const post = (p, body) => fetch(base2 + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'velvet' }, body: JSON.stringify(body) });
    try {
      let p = await startServer();
      assert.strictEqual((await post('/api/register', { username: 'cloud_user', password: 'password123', birthYear: 2008, acceptTerms: true })).status, 200);
      await new Promise((r) => setTimeout(r, 5000)); // wait for debounced save
      p.kill();
      assert.ok(kv['velvet-casino-db'], 'data was written to Upstash');
      assert.strictEqual(auth, 'Bearer test-token');
      p = await startServer();
      const r = await post('/api/login', { username: 'cloud_user', password: 'password123' });
      p.kill();
      assert.strictEqual(r.status, 200, 'account still exists after restart');
    } finally { mock.close(); }
  });
  console.log(`\n${passed} tests passed${process.exitCode ? ', some FAILED' : ''}.`);
})();
