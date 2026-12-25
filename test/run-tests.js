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
    D('sicbo', 'roll', { bets: [{ type: 'small', amount: 37 }, { type: 'total', value: 10, amount: 5 }, { type: 'single', value: 3, amount: 7 }] });
    D('darts', 'throw', { bet: 37, risk: 'medium' });
    D('reddog', 'deal', { bet: 37 }, (u, r) => H(u, 'reddog', r.spread >= 7 ? 'raise' : 'call', {}));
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
    W('sic bo', 'sicbo', 'roll', (i) => ({ bets: [[{ type: 'triple', value: 1 + (i % 6), amount: 100 }], [{ type: 'small', amount: 100 }], [{ type: 'total', value: 4 + (i % 14), amount: 100 }], [{ type: 'single', value: 1 + (i % 6), amount: 100 }], [{ type: 'odd', amount: 100 }, { type: 'anytriple', amount: 10 }]][i % 5] }));
    for (const risk of ['low', 'medium', 'high']) W('darts ' + risk, 'darts', 'throw', { bet: 100, risk });
    W('red dog call', 'reddog', 'deal', { bet: 100 }, (u) => H(u, 'reddog', 'call', {}), 500);
    W('red dog raise', 'reddog', 'deal', { bet: 100 }, (u) => H(u, 'reddog', 'raise', {}), 500);
    W('mines 24', 'mines', 'start', { bet: 100, mines: 24 }, (u) => H(u, 'mines', 'reveal', { tile: [...Array(25).keys()].find((t) => !u.active.mines.revealed.includes(t)) }));
    W('mines 3', 'mines', 'start', { bet: 100, mines: 3 }, (u, r, k) => (k < 10 ? H(u, 'mines', 'reveal', { tile: k }) : H(u, 'mines', 'cashout', {})));
    W('tower hard', 'tower', 'start', { bet: 100, mode: 'hard' }, (u) => H(u, 'tower', 'pick', { col: 0 }));
    W('chicken', 'chicken', 'start', { bet: 100, mode: 'daredevil' }, (u) => H(u, 'chicken', 'step', {}));
    W('pump', 'pump', 'start', { bet: 100, risk: 'extreme' }, (u) => H(u, 'pump', 'pump', {}));
    W('penalty', 'penalty', 'start', { bet: 100, mode: 'legend' }, (u) => H(u, 'penalty', 'kick', { zone: 2 }));
    W('fish', 'fish', 'start', { bet: 100 }, (u) => H(u, 'fish', 'shoot', { fish: 'kraken' }), 50);
    W('hilo', 'hilo', 'start', { bet: 100 }, (u, r, k) => (k < 5 ? H(u, 'hilo', 'guess', { dir: r.card.r > 7 ? 'higher' : 'lower' }) : H(u, 'hilo', 'cashout', {})));
    W('hilo against the odds', 'hilo', 'start', { bet: 100 }, (u, r, k) => (k < 3 ? H(u, 'hilo', 'guess', { dir: 'higher' }) : H(u, 'hilo', 'cashout', {})));
    // A sure guess on an Ace or King pays 0.99x, so these could lose before the fix.
    W('hilo one safe guess', 'hilo', 'start', { bet: 100 }, (u, r, k) => (k < 1 ? H(u, 'hilo', 'guess', { dir: r.card.r <= 7 ? 'higher' : 'lower' }) : H(u, 'hilo', 'cashout', {})), 1000);
    W('hilo skip then guess', 'hilo', 'start', { bet: 100 }, (u, r, k) => (k === 0 ? H(u, 'hilo', 'guess', { dir: 'skip' }) : k === 1 ? H(u, 'hilo', 'guess', { dir: 'higher' }) : H(u, 'hilo', 'cashout', {})), 1000);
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
  await test('sic bo: payouts, 97.2% on every bet, validation', () => {
    const { sicboMult, RTP } = createEngine._test;
    const M = (type, value, dice) => sicboMult({ type, value: value ?? null }, dice);
    assert.strictEqual(M('small', null, [1, 2, 3]), 2);
    assert.strictEqual(M('small', null, [2, 2, 2]), 0, 'triples lose small/big/odd/even');
    assert.strictEqual(M('big', null, [6, 5, 1]), 2);
    assert.strictEqual(M('odd', null, [1, 1, 3]), 2);
    assert.strictEqual(M('even', null, [3, 3, 3]), 0);
    assert.strictEqual(M('anytriple', null, [4, 4, 4]), 35);
    assert.strictEqual(M('triple', 4, [4, 4, 4]), 210);
    assert.strictEqual(M('triple', 5, [4, 4, 4]), 0);
    assert.strictEqual(M('total', 10, [3, 3, 4]), 7.8);
    assert.deepStrictEqual([0, 1, 2, 3].map((n) => M('single', 6, [...Array(n).fill(6), ...Array(3 - n).fill(1)])), [0, 2, 3, 15]);
    assert.ok(Object.values(RTP.sicbo.by).every((v) => v >= 97.2 && v <= 97.5), JSON.stringify(RTP.sicbo));
    const r = rtp('sicbo', 'roll', { bets: [{ type: 'small', amount: 100 }] }, 200000);
    assert.ok(r > 0.96 && r < 0.985, 'small ' + r);
    const t = rtp('sicbo', 'roll', { bets: [{ type: 'total', value: 9, amount: 100 }] }, 200000);
    assert.ok(t > 0.92 && t < 1.02, 'total 9 ' + t);
    const u = fakeUser(1000);
    for (const bad of [undefined, [], [{ type: 'x', amount: 5 }], [{ type: 'total', value: 3, amount: 5 }], [{ type: 'total', value: 18, amount: 5 }], [{ type: 'triple', value: 7, amount: 5 }], [{ type: 'small', amount: 0 }], [{ type: 'small', value: 2, amount: 5 }], Array(41).fill({ type: 'small', amount: 1 })]) {
      assert.throws(() => engine.handle(u, 'sicbo', 'roll', { bets: bad }), JSON.stringify(bad));
    }
    assert.strictEqual(u.balance, 1000, 'bad bets cost nothing');
    const m = engine.handle(u, 'sicbo', 'roll', { bets: [{ type: 'big', amount: 10 }, { type: 'big', amount: 15 }] });
    assert.strictEqual(m.bet, 25, 'the same spot twice is one bet');
    assert.ok(m.dice.length === 3 && m.dice.every((d) => d >= 1 && d <= 6) && m.sum === m.dice[0] + m.dice[1] + m.dice[2]);
  });

  await test('darts: tables add up, RTP per risk, landing spots inside the zone', () => {
    const { DARTS, RTP } = createEngine._test;
    for (const [risk, t] of Object.entries(DARTS.risks)) {
      assert.strictEqual(Object.values(t).reduce((a, [, p]) => a + p, 0), 1000, risk);
      assert.deepStrictEqual(Object.keys(t).sort(), DARTS.zones.map((z) => z.id).sort(), risk);
      const r = rtp('darts', 'throw', { bet: 100, risk }, 200000);
      assert.ok(Math.abs(r - RTP.darts.by[risk] / 100) < (risk === 'high' ? 0.045 : 0.015), `${risk} ${r} vs ${RTP.darts.by[risk]}`);
    }
    const u = fakeUser(1e9);
    const seen = new Set();
    for (let i = 0; i < 3000; i++) {
      const res = engine.handle(u, 'darts', 'throw', { bet: 10, risk: 'low' });
      const z = DARTS.zones.find((x) => x.id === res.zone);
      assert.ok(z.bands.some(([a, b]) => res.r >= a - 0.001 && res.r <= b + 0.001), `${res.zone} at ${res.r}`);
      assert.ok(res.angle >= 0 && res.angle < 360 && res.multiplier === DARTS.risks.low[res.zone][0]);
      seen.add(res.zone);
    }
    assert.strictEqual(seen.size, 6, 'every zone gets hit');
  });

  await test('red dog: spreads, pushes, raise, resume, 97.4% with the best play', () => {
    const { reddogReturn, RTP } = createEngine._test;
    assert.ok(Math.abs(reddogReturn(7) - 0.9740) < 0.0005 && Math.abs(reddogReturn(99) - 0.9243) < 0.0005, reddogReturn(7));
    for (let k = 2; k <= 12; k++) assert.ok(reddogReturn(k) <= reddogReturn(7) + 1e-12, 'raising from 7 is the best play');
    assert.ok(RTP.reddog.rtp >= 97.3 && RTP.reddog.rtp <= 97.5, RTP.reddog.rtp);
    // Simulate the best play: raise on 7+.
    const u = fakeUser(1e12);
    let antes = 0;
    const counts = { push: 0, won: 0, lost: 0, deciding: 0 };
    for (let i = 0; i < 200000; i++) {
      let r = engine.handle(u, 'reddog', 'deal', { bet: 100 });
      antes += 100;
      counts[r.state === 'deciding' ? 'deciding' : r.state]++;
      if (r.state === 'deciding') {
        assert.ok(r.spread >= 1 && r.spread <= 11 && r.pays === ([0, 5, 4, 2][r.spread] || 1), JSON.stringify(r));
        r = engine.handle(u, 'reddog', r.spread >= 7 ? 'raise' : 'call', {});
      }
      assert.ok(r.done);
    }
    const perAnte = 1 + (u.stats.won - u.stats.wagered) / antes; // what a starting bet is worth, raises included
    assert.ok(Math.abs(perAnte - 0.974) < 0.012, 'per starting bet ' + perAnte);
    const perWager = u.stats.won / u.stats.wagered;
    assert.ok(perWager > 0.96 && perWager < 0.995, 'per VB bet ' + perWager);
    assert.ok(counts.push > 0 && counts.deciding > counts.push);
    // Rules: no hand to act on, can't deal twice, raising needs the money.
    const p = fakeUser(150);
    assert.throws(() => engine.handle(p, 'reddog', 'call', {}), /Deal a hand/);
    let d;
    do { d = engine.handle(p, 'reddog', 'deal', { bet: 100 }); if (d.done) p.balance = 150; } while (d.done);
    assert.strictEqual(engine.handle(p, 'reddog', 'state', {}).state, 'deciding', 'a hand in progress comes back after a reload');
    assert.throws(() => engine.handle(p, 'reddog', 'deal', { bet: 10 }), /Finish/);
    assert.throws(() => engine.handle(p, 'reddog', 'raise', {}), /Not enough/);
    assert.strictEqual(p.balance, 50, 'a refused raise takes nothing');
    const end = engine.handle(p, 'reddog', 'call', {});
    assert.ok(end.done && end.cards.length === 3 && end.bet === 100);
  });

  await test('RTP table: every house game listed, numbers match the games', () => {
    const { RTP } = createEngine._test;
    const tasks = require('../server/tasks');
    const live = new Set([...tasks.LIVE_GAMES, 'sports']);
    for (const id of Object.keys(tasks.GAME_NAMES).filter((g) => !live.has(g))) {
      const e = RTP[id];
      assert.ok(e && (e.rtp || e.by), 'RTP for ' + id);
      for (const v of e.by ? Object.values(e.by) : [e.rtp]) assert.ok(v > 85 && v < 100, `${id} ${v}`);
    }
    // Simulations agree with the published figures.
    assert.ok(Math.abs(rtp('plinko', 'drop', { bet: 100, risk: 'low' }, 200000) - RTP.plinko.by.low / 100) < 0.01);
    assert.ok(Math.abs(rtp('wheel', 'spin', { bet: 100, risk: 'low' }, 200000) - RTP.wheel.by.low / 100) < 0.01);
    assert.ok(Math.abs(rtp('keno', 'play', { bet: 100, picks: [1, 2] }, 200000) - RTP.keno.by[2] / 100) < 0.02);
    assert.ok(Math.abs(rtp('scratch', 'buy', { bet: 100 }, 300000) - RTP.scratch.rtp / 100) < 0.025);
    // Rakeback (0.2% at most) stays below every house edge.
    const vip = require('../server/vip');
    const best = Math.max(...vip.TIERS.map((t) => t.rake)) * 100;
    for (const e of Object.values(RTP)) assert.ok(100 - (e.max || e.rtp) > best, JSON.stringify(e));
  });

  await test('chat: cleaning, cooldowns, rain, shares, big wins, admin tools', () => {
    const createChat = require('../server/chat');
    const { clean } = createChat;
    // Kept as typed, apart from invisible and direction-flipping characters and huge accent stacks.
    assert.strictEqual(clean('  hi\n\nthere  <b>x</b> ', 300), 'hi there <b>x</b>');
    assert.strictEqual(clean('ab\u202ecd\u200b', 300), 'abcd');
    assert.strictEqual(clean('👩‍💻 ok 🏳️‍🌈', 300), '👩‍💻 ok 🏳️‍🌈', 'emoji joiners stay');
    assert.strictEqual(clean('e\u0301\u0301\u0301\u0301\u0301\u0301', 300), 'e\u0301\u0301\u0301');
    assert.throws(() => clean('   ', 300), /Type a message/);
    assert.throws(() => clean('x'.repeat(301), 300), /up to 300/);
    assert.strictEqual(clean('😀'.repeat(300), 300).length, 600, 'length counts characters, not code units');

    const mk = (name, extra = {}) => ({ username: name, avatar: '🦊', level: 3, balance: 10000, cosmetics: {}, stats: { giftsSent: 0 }, history: [], friends: [], ...extra });
    const users = { ann: mk('Ann'), bob: mk('Bob'), cat: mk('Cat'), dan: mk('Dan'), boss: mk('Boss') };
    const db = { data: { users }, save() {} };
    const online = new Set(['ann', 'bob', 'cat', 'boss']);
    const sent = [], direct = [], logged = [];
    const fakeLive = { broadcast: (m) => sent.push(m), notify: (k, m) => direct.push([k, m]), isOnline: (k) => online.has(k), onlineKeys: () => [...online] };
    const days = {};
    const chat = createChat({
      db, cfg: { currencyName: 'VB', currencyShort: 'VB', admins: ['boss'] }, getLive: () => fakeLive,
      gameIds: new Set(['dice', 'darts']), isAdmin: (u) => u.username === 'Boss', banInfo: (u) => u.ban || null,
      giftDay: (u) => (days[u.username] = days[u.username] || { sent: 0, received: 0 }), log: (e) => logged.push(e),
    });
    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;
    try {
      const say = (u, text) => { now += 1000; return chat.send(u, { text }); };
      const m = say(users.ann, 'hello @bob and @nobody_x');
      assert.strictEqual(m.m.from.username, 'Ann');
      assert.ok(sent.some((x) => x.type === 'chat' && x.ev === 'msg' && x.m.text === 'hello @bob and @nobody_x'));
      assert.deepStrictEqual(direct.filter(([, x]) => x.type === 'mention').map(([k]) => k), ['bob'], 'only real, online players get pinged');
      // Cooldowns: too soon, too many, the same line twice.
      assert.throws(() => chat.send(users.ann, { text: 'again' }), /Slow down/);
      now += 1000;
      assert.throws(() => chat.send(users.ann, { text: 'hello @bob and @nobody_x' }), /just sent that/);
      for (let i = 0; i < 7; i++) say(users.ann, 'line ' + i); // 8 in 10 seconds is the most
      assert.throws(() => say(users.ann, 'one too many'), /too fast/);
      now += 11000;
      say(users.ann, 'back again');
      // Rain: Bob and Cat chatted and are online; Dan chatted but is offline; Ann is the one paying.
      say(users.bob, 'hi');
      say(users.cat, 'yo');
      users.dan.history = [];
      now += 1000;
      chat.send(users.dan, { text: 'offline soon' });
      assert.throws(() => chat.rain(users.ann, { amount: 499 }), /smallest rain/);
      assert.throws(() => chat.rain(users.ann, { amount: 1e9 }), /Not enough/);
      now += 1000;
      const r = chat.rain(users.ann, { amount: 1001 });
      assert.deepStrictEqual([r.n, r.each, r.cost], [2, 500, 1000], 'split evenly, the odd 1 VB stays with Ann');
      assert.deepStrictEqual([users.ann.balance, users.bob.balance, users.cat.balance, users.dan.balance], [9000, 10500, 10500, 10000]);
      assert.ok(direct.some(([k, x]) => k === 'cat' && x.type === 'gift' && x.rain && x.amount === 500));
      assert.strictEqual(days.Ann.sent, 1000);
      assert.strictEqual(users.bob.history[0].game, 'gift');
      now += 2000;
      assert.throws(() => chat.rain(users.ann, { amount: 1000 }), /once a minute/);
      now += 61000;
      online.delete('bob'); online.delete('cat');
      assert.throws(() => chat.rain(users.ann, { amount: 1000 }), /Nobody else is chatting/);
      online.add('bob'); online.add('cat');
      // Shares come from real history only, once each.
      users.ann.history.unshift({ t: 123, game: 'darts', bet: 100, payout: 2000 }, { t: 124, game: 'gift', bet: 0, payout: 0 });
      assert.throws(() => chat.share(users.ann, { t: 999 }), /no longer in your history/);
      assert.throws(() => chat.share(users.ann, { t: 124 }), /no longer in your history/, 'gifts are not rounds');
      now += 1000;
      chat.share(users.ann, { t: 123 });
      now += 20000;
      assert.throws(() => chat.share(users.ann, { t: 123 }), /already shared/);
      // Huge wins get a line, at most every 15 s overall and every 2 minutes per player.
      const before = sent.length;
      chat.onRound(users.cat, { game: 'dice', bet: 100, payout: 15000, mult: 150 });
      chat.onRound(users.bob, { game: 'dice', bet: 100, payout: 15000, mult: 150 });
      now += 16000;
      chat.onRound(users.cat, { game: 'dice', bet: 100, payout: 15000, mult: 150 });
      chat.onRound(users.bob, { game: 'dice', bet: 50, payout: 9000, mult: 180 });
      chat.onRound(users.bob, { game: 'dice', bet: 1e6, payout: 2e6, mult: 2 });
      chat.onRound(users.bob, { game: 'dice', bet: 10000, payout: 250000, mult: 25 });
      assert.deepStrictEqual(sent.slice(before).filter((x) => x.ev === 'msg').map((x) => [x.m.k, x.m.from.username]), [['big', 'Cat'], ['big', 'Bob']]);
      chat.lotteryWin({ username: 'Dan', amount: 50000, round: 4 });
      assert.strictEqual(sent[sent.length - 1].m.k, 'lotto');
      // Reports reach the admin; mutes stop messages; admins can't be muted.
      const target = chat.view(users.bob).msgs.find((x) => x.from.username === 'Ann' && x.k === 'msg');
      assert.throws(() => chat.report(users.ann, { id: target.id }), /own message/);
      chat.report(users.bob, { id: target.id });
      assert.throws(() => chat.report(users.bob, { id: target.id }), /already reported/);
      chat.report(users.cat, { id: target.id });
      assert.deepStrictEqual(chat.reports().reports[0].by, ['Bob', 'Cat']);
      assert.ok(direct.some(([k, x]) => k === 'boss' && x.ev === 'reports' && x.n === 1));
      assert.strictEqual(chat.hello('boss').chat.reports, 1);
      assert.strictEqual(chat.hello('bob').chat.reports, undefined, 'only admins see the report count');
      assert.throws(() => chat.admin.mute(users.boss, { username: 'boss', duration: '1h' }), /admin/);
      assert.throws(() => chat.admin.mute(users.boss, { username: 'ann', duration: '5y' }), /how long/);
      chat.admin.mute(users.boss, { username: 'ann', duration: '10m', wipe: true });
      assert.ok(!chat.view(users.bob).msgs.some((x) => x.from && x.from.username === 'Ann'), 'wiped');
      assert.strictEqual(chat.reports().reports.length, 0, 'their reports went with them');
      now += 2000;
      assert.throws(() => chat.send(users.ann, { text: 'let me talk' }), (e) => e.status === 403 && e.extra.muted.until > now);
      assert.throws(() => chat.rain(users.ann, { amount: 1000 }), /muted/);
      now += 11 * 60000;
      chat.send(users.ann, { text: 'the mute ran out' });
      chat.admin.mute(users.boss, { username: 'ann', duration: 'perm' });
      assert.strictEqual(chat.muteInfo(users.ann).until, null);
      chat.admin.unmute(users.boss, { username: 'ann' });
      assert.throws(() => chat.admin.unmute(users.boss, { username: 'ann' }), /isn't muted/);
      // Pin, delete, clear, the size cap, the online list.
      chat.admin.pin(users.boss, { text: '  Welcome to Frostfall!\n' });
      assert.strictEqual(chat.view(users.bob).pin.text, 'Welcome to Frostfall!');
      chat.admin.pin(users.boss, { text: '' });
      assert.strictEqual(chat.view(users.bob).pin, null);
      const del = chat.view(users.bob).msgs[0];
      chat.admin.delete(users.boss, { id: del.id });
      assert.throws(() => chat.admin.delete(users.boss, { id: del.id }), /already gone/);
      assert.ok(sent.some((x) => x.ev === 'del' && x.ids.includes(del.id)));
      for (let i = 0; i < 200; i++) { now += 1000; chat.send(users.cat, { text: 'spam ' + i }); now += 10000; }
      assert.strictEqual(db.data.chat.msgs.length, 150, 'only the newest 150 are kept');
      assert.strictEqual(chat.hello('bob').chat.msgs.length, 80);
      users.bob.friends = ['cat'];
      users.cat.history.unshift({ t: now - 1000, game: 'darts', bet: 1, payout: 0 });
      const list = chat.online(users.bob).players;
      assert.deepStrictEqual(list.map((p) => p.username).slice(0, 2), ['Bob', 'Cat'], 'you first, then friends');
      assert.strictEqual(list.find((p) => p.username === 'Cat').playing, 'darts');
      assert.ok(!('muted' in list[0]) && 'muted' in chat.online(users.boss).players[0], 'only admins see mutes');
      chat.admin.clear(users.boss);
      assert.strictEqual(chat.view(users.bob).msgs.length, 0);
      assert.ok(logged.some((e) => e.action === 'chat mute') && logged.some((e) => e.action === 'chat clear'));
    } finally { Date.now = realNow; }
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
  await test('tasks: progress, completion, claim, bonus, pass XP', () => {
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
    assert.deepStrictEqual([0, 1, 2].map((i) => tasks.claim(u, 'daily', i).xp), [50, 100, 150], 'pass XP is half the VB reward');
    assert.strictEqual(u.balance, 600, 'rounds no longer pay level-up VB');
    assert.strictEqual(u.level, 1, 'tasks leave the tier to the Season Pass');
    assert.throws(() => tasks.claim(u, 'daily', 0));
    assert.deepStrictEqual(tasks.claim(u, 'daily', 'bonus'), { reward: 600, xp: 300, kind: 'task' });
    const v = tasks.view(u);
    assert.strictEqual(v.weekly.length, 3);
    assert.ok(v.daily.every((t) => t.xp > 0) && v.weekly.every((t) => t.xp >= 750) && v.quick.every((t) => t.xp === 40), JSON.stringify(v.weekly));
    assert.ok(v.weekly.every((t) => t.reward <= 3000) && v.daily.every((t) => t.reward <= 600), 'Season 2 amounts');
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
      assert.ok(r.reward >= 100 && r.reward <= (n % 10 === 0 ? 950 : 200) && r.xp === 40 && r.kind === 'quick', 'quick reward ' + JSON.stringify(r));
      if (n % 10 === 0) assert.ok(r.reward >= 850, 'streak bonus on claim ' + n);
      paid += r.reward;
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

  await test('lottery: growing pot, weighted draw, missed deadline, banned players, rollover, free tickets', () => {
    const createLottery = require('../server/lottery');
    const H = 3600000;
    let now = 10 * H + 5;
    const users = {};
    for (const k of ['a', 'b', 'c']) users[k] = { ...fakeUser(50000), username: k.toUpperCase(), avatar: 'x' };
    const db = { data: { users } };
    const msgs = [];
    const lcfg = { currencyName: 'VB', lotterySeed: 100000, lotteryTicketPrice: 1000, lotteryEveryMs: H };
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
    assert.strictEqual(lot.view(users.a).prize, 180000, 'seed + every ticket sold');
    assert.strictEqual(lot.tick(), null, 'not due yet');
    // Server asleep past several deadlines: one draw, then a fresh deadline in the future.
    now += 5 * H;
    lot = make();
    const win = lot.tick((n) => { assert.strictEqual(n, 80); return 29; });
    assert.strictEqual(win.username, 'A', 'ticket 29 is the last of A\'s 30');
    assert.strictEqual(win.amount, 180000);
    assert.strictEqual(users.a.balance, 200000);
    assert.strictEqual(lot.tick(), null, 'only pays once');
    const v = lot.view(users.b);
    assert.ok(v.sold === 0 && v.mine === 0 && v.round === 2 && v.remaining > 0 && v.remaining <= H && v.lastMine.count === 50 && v.prize === 100000);
    assert.strictEqual(lot.takeNotice(users.a).amount, 180000);
    assert.strictEqual(lot.takeNotice(users.a), null);
    assert.ok(msgs.some((m) => m.type === 'lotterydraw' && m.win.username === 'A'));
    // Banned tickets are skipped (their price stays in the pot).
    lot.buy(users.a, 5); lot.buy(users.c, 1); users.a.ban = true; now += H;
    const cWin = lot.tick((n) => { assert.strictEqual(n, 1); return 0; });
    assert.ok(cWin.username === 'C' && cWin.amount === 106000, JSON.stringify(cWin));
    // No valid tickets: nobody wins and the whole pot rolls over.
    lot.buy(users.a, 2); now += H;
    assert.strictEqual(lot.tick(), null);
    assert.strictEqual(lot.view(users.c).round, 4);
    assert.strictEqual(lot.view(users.c).prize, 102000, 'rolled over');
    // Free tickets are entries but don't grow the pot or cost anything.
    const cBal = users.c.balance;
    assert.strictEqual(lot.grant(users.c, 3), 3);
    const fv = lot.view(users.c);
    assert.ok(fv.mine === 3 && fv.free === 3 && fv.prize === 102000 && users.c.balance === cBal, JSON.stringify(fv));
    now += H;
    assert.strictEqual(lot.tick(() => 0).amount, 102000);
    assert.strictEqual(users.c.stats.lotterySpent, 1000, 'free tickets are not spending');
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

  await test('VIP rakeback: a slice of every bet, tier-up bonus, never beats the house edge', () => {
    const vip = require('../server/vip');
    const u = fakeUser(0);
    u.stats.wagered = 0;
    vip.ensure(u);
    assert.strictEqual(vip.view(u).tier.id, 'bronze');
    u.stats.wagered = 20000;
    for (let i = 0; i < 20; i++) vip.onRound(u, { game: 'dice', bet: 1000, payout: i % 2 ? 1980 : 0 });
    assert.ok(Math.abs(u.cashback - 10) < 1e-9, '0.05% of 20,000 wagered, wins and losses alike: ' + u.cashback);
    for (const game of ['pokerroom', 'duel', 'sports']) vip.onRound(u, { game, bet: 1e6, payout: 0 });
    assert.ok(Math.abs(u.cashback - 10) < 1e-9, 'nothing from PvP games or the Sportsbook');
    u.stats.wagered = 300000; // jumps two tiers: both bonuses paid
    const out = vip.onRound(u, { game: 'slots', bet: 100, payout: 0 });
    assert.strictEqual(out.vipUp.id, 'gold');
    assert.strictEqual(out.vipUp.bonus, 4000);
    assert.strictEqual(u.balance, 4000);
    assert.strictEqual(vip.claim(u), 10);
    assert.strictEqual(u.balance, 4010);
    assert.throws(() => vip.claim(u));
    // The best rate is below the smallest house edge (blackjack ≈ 0.4%, video poker ≈ 0.46%, the rest 1% or more),
    // so rakeback can never make betting pay. Season 1's cashback on losses could (12% of a lost coin flip > its 2% edge).
    assert.ok(Math.max(...vip.TIERS.map((t) => t.rake)) <= 0.002);
    const old = fakeUser(0); old.stats.wagered = 1500000;
    assert.strictEqual(vip.view(old).tier.id, 'platinum');
    assert.deepStrictEqual(vip.onRound(old, { game: 'dice', bet: 10, payout: 10 }), {}, 'existing players get no back-pay');
  });

  await test('new season: archive, titles, reset what should reset, keep the rest, only once', () => {
    const createSeason = require('../server/season');
    const shop = require('../server/shop');
    const mk = (name, balance, rounds, extra = {}) => ({
      ...fakeUser(balance), username: name, avatar: '🦊', createdAt: 1, level: 7, xp: 30, passHash: 'h', salt: 's',
      stats: { ...fakeUser().stats, rounds, wagered: rounds * 100, won: rounds * 90, biggestWin: rounds * 3, jackpotWon: 5, lotteryWon: 7 },
      friends: ['x'], cosmetics: { owned: ['frame_gold'], frame: 'frame_gold', color: null }, achievements: { first_win: 1 },
      daily: { last: '2026-12-20', streak: 5 }, bonusWheel: { last: 123 }, cashback: 55, vipTier: 3, tasks: { day: 'x' },
      active: { mines: {} }, pokerSeat: { table: 't', chips: 999 }, lotteryNotice: { amount: 1 }, gifts: { day: 'x', sent: 5 }, ...extra,
    });
    const users = { a: mk('A', 900000, 50), b: mk('B', 5000000, 10), c: mk('C', 20000, 0), d: mk('D', 7000000, 99, { ban: { until: null } }) };
    for (let i = 0; i < 12; i++) users['p' + i] = mk('P' + i, 1000 + i, 1);
    const db = { data: { users, sessions: { s1: { u: 'a' } }, duels: [{ id: 1 }], sportsBets: [{ id: 2 }], jackpot: { pool: 1, wins: [] },
      lottery: { round: 9, tickets: { a: 3 }, wins: [{ username: 'A', avatar: '🦊', amount: 1e6, round: 8, t: 5, count: 1, sold: 2 }] } } };
    const cfg = { startingBalance: 10000, currencyShort: 'VB', season: { id: 2, name: 'Frostfall', endsAt: Date.now() + 1e9 } };
    const season = createSeason({ db, cfg, shop, isBanned: (u) => !!u.ban });
    assert.ok(season.needsStart());
    const entry = season.start(1000);
    // Hall of Fame: ranked by final balance, banned players and players who never played left out.
    assert.deepStrictEqual(entry.top.slice(0, 3).map((r) => r.username), ['B', 'A', 'P11']);
    assert.strictEqual(entry.players, 14);
    assert.strictEqual(entry.top.length, 10);
    assert.strictEqual(entry.lottery[0].amount, 1e6);
    assert.ok(!entry.top.some((r) => r.username === 'D') && !entry.biggestWins.some((r) => r.username === 'D'));
    assert.deepStrictEqual(db.data.seasons.map((s) => s.id), [1]);
    const p = users.b.past[0];
    assert.ok(p.season === 1 && p.balance === 5000000 && p.level === 7 && p.rank === 1 && p.of === 14 && p.rounds === 10, JSON.stringify(p));
    // Titles: top three, top ten, everyone who played. The best one is put on.
    assert.ok(['title_s1_champ', 'title_s1_top10', 'title_s1_vet'].every((t) => users.b.cosmetics.owned.includes(t)));
    assert.strictEqual(users.b.cosmetics.title, 'title_s1_champ');
    assert.strictEqual(users.a.cosmetics.title, 'title_s1_second');
    assert.strictEqual(users.p11.cosmetics.title, 'title_s1_third');
    assert.strictEqual(users.p9.cosmetics.title, 'title_s1_top10');
    assert.strictEqual(users.p0.cosmetics.title, 'title_s1_vet');
    assert.ok(users.c.past[0].rank === null && !users.c.cosmetics.title && !users.d.cosmetics.title);
    // Reset for everyone...
    for (const u of Object.values(users)) {
      assert.strictEqual(u.balance, 10000, u.username);
      assert.ok(u.stats.rounds === 0 && u.stats.wagered === 0 && u.stats.won === 0 && u.stats.jackpotWon === 0 && !u.stats.lotteryWon && u.stats.biggestWin === 0);
      assert.ok(u.level === 1 && u.pass.xp === 0 && u.pass.season === 2 && !u.pass.gold);
      assert.ok(u.cashback === 0 && u.vipTier === 0 && u.tasks === null && Object.keys(u.active).length === 0 && u.gifts === null);
      assert.ok(!u.pokerSeat && !u.lotteryNotice, 'old poker chips and lottery notices are gone');
      assert.ok(u.history.length === 1 && u.history[0].game === 'season');
      // ...but the account, friends, cosmetics, achievements, streak and wheel timer stay.
      assert.ok(u.passHash === 'h' && u.friends[0] === 'x' && u.cosmetics.frame === 'frame_gold' && u.cosmetics.owned.includes('frame_gold'));
      assert.ok(u.achievements.first_win && u.daily.streak === 5 && u.bonusWheel.last === 123);
    }
    assert.ok(users.d.ban, 'bans stay');
    assert.ok(db.data.sessions.s1, 'everyone stays signed in');
    assert.ok(db.data.duels.length === 0 && db.data.sportsBets.length === 0 && !db.data.lottery && !db.data.jackpot);
    assert.deepStrictEqual(db.data.season, { id: 2, name: 'Frostfall', startedAt: 1000, endsAt: cfg.season.endsAt });
    // Only once.
    users.b.balance = 777;
    assert.ok(!season.needsStart());
    assert.strictEqual(season.start(2000), null);
    assert.strictEqual(users.b.balance, 777);
    assert.strictEqual(users.b.past.length, 1);
    // The welcome message is for returning players, once.
    assert.strictEqual(season.info(users.b).welcome, true);
    season.seen(users.b);
    assert.strictEqual(season.info(users.b).welcome, false);
    assert.strictEqual(season.info({ username: 'new' }).welcome, false);
    // A brand-new database just starts in the new season.
    const empty = { data: { users: {}, sessions: {} } };
    assert.strictEqual(createSeason({ db: empty, cfg, shop }).start(5), null);
    assert.strictEqual(empty.data.season.id, 2);
  });

  await test('season pass: XP caps, tiers, claims, Gold Pass, bonus tiers, season end', () => {
    const createSeason = require('../server/season');
    const shop = require('../server/shop');
    let now = Date.parse('2027-01-10T12:00:00Z');
    const granted = [];
    const cfg = { startingBalance: 10000, currencyShort: 'VB', season: { id: 2, name: 'Frostfall', endsAt: Date.parse('2027-03-01T00:00:00Z') } };
    const s = createSeason({ db: { data: { users: {}, season: { id: 2 } } }, cfg, shop, getLottery: () => ({ grant: (u, n) => granted.push(n) }), clock: () => now });
    const u = { ...fakeUser(0), username: 'T', avatar: '🦊', level: 1, xp: 0 };
    s.ensure(u);
    assert.ok(u.level === 1 && s.ready(u) === 1, 'tier 1 is ready straight away');
    // Rounds: 10 XP for 10+ VB, 2 for less, at most 1,000 a day.
    assert.strictEqual(s.onRound(u, { bet: 10 }).xpGained, 10);
    assert.strictEqual(s.onRound(u, { bet: 5 }).xpGained, 2);
    assert.strictEqual(s.onRound(u, { bet: 0 }).xpGained, 0);
    for (let i = 0; i < 200; i++) s.onRound(u, { bet: 1e6 });
    assert.strictEqual(u.pass.xp, 1000, 'round XP stops at 1,000 a day, whatever the bet');
    assert.strictEqual(u.level, 2);
    // Quick Quests are capped too; tasks aren't.
    for (let i = 0; i < 30; i++) s.addXp(u, 40, 'quick');
    assert.strictEqual(u.pass.xp, 1600);
    assert.deepStrictEqual(s.addXp(u, 2500, 'task').tierUp, { tier: 5, from: 2 });
    now += 864e5; // a new day: the caps start again
    assert.strictEqual(s.onRound(u, { bet: 10 }).xpGained, 10);
    // Claims: only tiers reached, only once, gold only with the Gold Pass.
    assert.throws(() => s.claim(u, 'free', 6), /Reach tier 6/);
    assert.throws(() => s.claim(u, 'gold', 1), /Gold Pass/);
    assert.throws(() => s.claim(u, 'free', 0));
    assert.throws(() => s.claim(u, 'bad', 1));
    assert.strictEqual(s.claim(u, 'free', 1).vb, 500);
    assert.strictEqual(u.balance, 500);
    assert.throws(() => s.claim(u, 'free', 1), /Already/);
    const all = s.claimAll(u); // free 2–5: a ticket, a title, 750 VB, an avatar
    assert.ok(all.tiers === 4 && all.vb === 750 && all.tickets === 1, JSON.stringify(all));
    assert.deepStrictEqual(granted, [1]);
    assert.ok(u.cosmetics.owned.includes('title_snowbound') && shop.ownedAvatars(u).includes('❄️'));
    assert.strictEqual(u.history[0].game, 'pass');
    assert.throws(() => s.claimAll(u), /Nothing to claim/);
    // Gold Pass: 25,000, and every gold reward already reached becomes ready.
    assert.throws(() => s.buyGold(u), /costs/);
    u.balance = 30000;
    s.buyGold(u);
    assert.strictEqual(u.balance, 5000);
    assert.throws(() => s.buyGold(u), /already/);
    assert.strictEqual(s.ready(u), 5);
    assert.strictEqual(s.claimAll(u).vb, 2500);
    assert.deepStrictEqual(granted, [1, 2]);
    assert.ok(u.cosmetics.owned.includes('frame_icicle') && shop.ownedAvatars(u).includes('⛄'));
    // Extra Bonus Wheel spins: tier 6 has one on each track.
    s.addXp(u, 1000, 'task');
    s.claimAll(u);
    assert.strictEqual(u.bonusWheel.extra, 2);
    // Tier 50, then bonus tiers.
    s.addXp(u, 49000 - u.pass.xp, 'task');
    assert.strictEqual(u.level, 50);
    assert.strictEqual(s.addXp(u, 2500, 'task').tierUp.bonus, 2);
    const fin = s.claimAll(u);
    assert.ok(fin.items.some((i) => i.id === 'title_legend') && fin.items.some((i) => i.id === 'frame_frostcrown'));
    assert.strictEqual(u.pass.bonus, 2);
    assert.strictEqual(s.summary(u).ready, 0);
    // After the season: no more XP and no Gold Pass, but rewards reached can still be claimed.
    now = cfg.season.endsAt + 1;
    assert.strictEqual(s.addXp(u, 5000, 'task').xpGained, 0);
    assert.strictEqual(s.view(u).season.ended, true);
    const late = { ...fakeUser(30000), username: 'L', avatar: '🦊' };
    assert.throws(() => s.buyGold(late), /over/);
    assert.strictEqual(s.claim(late, 'free', 1).vb, 500);
    // Every cosmetic on the pass exists in the shop as a pass item, and none can be bought.
    for (const t of s.TRACK) for (const r of [...t.free, ...t.gold]) if (r.type === 'item') assert.ok(shop.ITEMS.find((i) => i.id === r.id && i.pass === 2), r.id);
    const buyer = { ...fakeUser(1e9), level: 50, cosmetics: null };
    assert.throws(() => shop.buy(buyer, 'frame_aurora'), /Season Pass/);
    assert.throws(() => shop.buy(buyer, 'title_s1_champ'), /past season/);
    assert.strictEqual(shop.buy(buyer, 'title_lucky').slot, 'title');
    assert.strictEqual(shop.look(buyer).title, 'Lucky Charm');
    assert.strictEqual(s.TRACK.length, 50);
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
      assert.strictEqual(a.data.xp, 100, 'the daily reward also gives Season Pass XP');
      assert.ok(a.data.user.pass.xp === 100 && a.data.user.level === 1 && a.data.user.xp === 100 && a.data.user.xpToNext === 1000, JSON.stringify(a.data.user.pass));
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
      // Rounds no longer pay level-up VB: only results and achievements move the balance.
      assert.strictEqual(me.balance, 11000 - me.stats.wagered + me.stats.won + Object.keys(me.achievements).reduce((a, id) => a + achievements.DEFS.find((d) => d.id === id).reward, 0));
      assert.strictEqual(me.pass.xp, 100 + 10 * me.stats.rounds, '10 XP for every round of 10+ VB');
      const lb = await call('GET', '/api/leaderboard?type=balance');
      assert.strictEqual(lb.data.rows[0].username, 'Tester_1');
      const tiers = await call('GET', '/api/leaderboard?type=level');
      assert.strictEqual(tiers.data.rows[0].value, me.level, 'the tier board shows Season Pass tiers');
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
      assert.ok(t.data.daily.every((x) => x.text && x.reward > 0 && x.xp > 0));
      assert.ok(t.data.dailyBonus.xp > 0 && t.data.weeklyBonus.xp > 0);
    });
    await test('season pass over HTTP: view, claims, Gold Pass, hall', async () => {
      const cfgRes = (await call('GET', '/api/config')).data;
      assert.strictEqual(cfgRes.season.name, 'Frostfall');
      const aurora = cfgRes.shop.find((i) => i.id === 'frame_aurora');
      assert.ok(aurora.pass && aurora.passTier === 20 && aurora.passTrack === 'gold', JSON.stringify(aurora));
      const p = (await call('GET', '/api/pass')).data.pass;
      assert.ok(p.tiers.length === 50 && p.tier === 1 && p.ready === 1 && !p.gold && p.season.id === 2 && !p.season.ended, JSON.stringify({ ...p, tiers: undefined }));
      assert.ok(p.tiers[0].free[0].name === '500 VB' && p.tiers[19].gold[0].name === 'Aurora' && p.today.roundCap === 1000);
      const me = (await call('GET', '/api/me')).data.user;
      assert.ok(me.season.name === 'Frostfall' && me.welcome === false && me.pass.ready === 1, 'a brand-new player gets no welcome-back message');
      assert.strictEqual((await call('POST', '/api/pass/claim', { track: 'gold', tier: 1 })).status, 400, 'no Gold Pass yet');
      assert.strictEqual((await call('POST', '/api/pass/claim', { track: 'free', tier: 2 })).status, 400, 'tier 2 not reached');
      assert.strictEqual((await call('POST', '/api/pass/claim', { track: 'free', tier: 'x' })).status, 400);
      const c = await call('POST', '/api/pass/claim', { track: 'free', tier: 1 });
      assert.strictEqual(c.status, 200, JSON.stringify(c.data));
      assert.ok(c.data.got.vb === 500 && c.data.user.balance === me.balance + 500 + (c.data.unlocked || []).reduce((a, x) => a + x.reward, 0));
      assert.ok(c.data.pass.tiers[0].freeClaimed && c.data.user.pass.ready === 0);
      assert.strictEqual((await call('POST', '/api/pass/claim', { track: 'free', tier: 1 })).status, 400, 'only once');
      assert.strictEqual((await call('POST', '/api/pass/claim', { all: true })).status, 400, 'nothing else ready');
      const g = await call('POST', '/api/pass/gold');
      assert.ok(g.status === 400 && /25,000/.test(g.data.error), 'Gold Pass needs 25,000 VB: ' + JSON.stringify(g.data));
      assert.deepStrictEqual((await call('GET', '/api/season/hall')).data.seasons, [], 'a brand-new site has no past seasons');
      assert.strictEqual((await call('POST', '/api/season/seen')).data.ok, true);
      assert.strictEqual((await call('GET', '/api/history')).data.history[0].game, 'pass');
    });
    await test('sic bo, darts, red dog, favorites and RTP over HTTP', async () => {
      const g = async (game, action, body) => { const r = await call('POST', `/api/game/${game}/${action}`, body); assert.strictEqual(r.status, 200, `${game}/${action}: ${JSON.stringify(r.data)}`); return r.data; };
      const s = await g('sicbo', 'roll', { bets: [{ type: 'big', amount: 5 }, { type: 'total', value: 11, amount: 5 }] });
      assert.ok(s.done && s.dice.length === 3 && Array.isArray(s.hits) && s.bet === 10);
      assert.strictEqual((await call('POST', '/api/game/sicbo/roll', { bets: [{ type: 'total', value: 2, amount: 5 }] })).status, 400);
      const d = await g('darts', 'throw', { bet: 10, risk: 'low' });
      assert.ok(d.done && d.zone && typeof d.r === 'number' && typeof d.angle === 'number');
      let r = await g('reddog', 'deal', { bet: 10 });
      if (r.state === 'deciding') {
        assert.strictEqual((await g('reddog', 'state', {})).state, 'deciding');
        r = await g('reddog', 'call', {});
      }
      assert.ok(r.done && r.cards.length >= 2);
      const cfgRes = (await call('GET', '/api/config')).data;
      assert.ok(cfgRes.games.rtp.sicbo.min >= 97 && cfgRes.games.darts.risks.high && cfgRes.games.rtp.reddog.best, 'the client gets the tables and RTPs');
      let me = (await call('GET', '/api/me')).data.user;
      assert.ok(me.recent[0] === 'reddog' && me.recent.includes('darts') && me.recent.includes('sicbo') && me.recent.length <= 8, JSON.stringify(me.recent));
      assert.deepStrictEqual((await call('POST', '/api/prefs/fav', { id: 'darts', on: true })).data.favs, ['darts']);
      assert.deepStrictEqual((await call('POST', '/api/prefs/fav', { id: 'sicbo', on: true })).data.favs, ['sicbo', 'darts']);
      assert.deepStrictEqual((await call('POST', '/api/prefs/fav', { id: 'darts', on: false })).data.favs, ['sicbo']);
      assert.strictEqual((await call('POST', '/api/prefs/fav', { id: 'nope', on: true })).status, 400);
      me = (await call('GET', '/api/me')).data.user;
      assert.deepStrictEqual(me.favs, ['sicbo']);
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
    await test('live chat over HTTP: messages, mentions, rain, shares, reports, admin tools', async () => {
      const A = cookie; // Tester_1 is an admin on this test server
      const as = async (who, ...args) => { cookie = who; return call(...args); };
      const login = async (name) => { cookie = ''; const r = await call('POST', '/api/login', { username: name, password: 'password123' }); assert.strictEqual(r.status, 200, JSON.stringify(r.data)); return cookie; };
      const C = await login('Friend_C');
      const D = await login('Friend_D');
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const ctrls = [];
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
        ctrls.push(ctrl);
        return events;
      };
      const evD = await listen(D);
      const evA = await listen(A);
      await wait(300);
      try {
        const hello = evD.find((e) => e.type === 'hello');
        assert.ok(hello && hello.chat && Array.isArray(hello.chat.msgs), 'recent chat comes with the first live message');
        const typed = 'hey @Friend_D <img src=x onerror=alert(1)> 😀';
        const s1 = await as(C, 'POST', '/api/chat/send', { text: typed });
        assert.strictEqual(s1.status, 200, JSON.stringify(s1.data));
        assert.strictEqual(s1.data.m.text, typed, 'kept exactly as typed (pages show it as plain text)');
        assert.strictEqual((await as(C, 'POST', '/api/chat/send', { text: 'too quick' })).status, 429);
        assert.strictEqual((await as(C, 'POST', '/api/chat/send', { text: '   ' })).status, 400);
        await wait(400);
        assert.ok(evD.some((e) => e.type === 'chat' && e.ev === 'msg' && e.m.id === s1.data.m.id));
        assert.ok(evD.some((e) => e.type === 'mention' && e.m.id === s1.data.m.id), 'Friend_D was pinged');
        // Rain from C lands on D, who has chatted and is online.
        await wait(700);
        assert.strictEqual((await as(D, 'POST', '/api/chat/send', { text: 'hi C' })).status, 200);
        const before = (await as(D, 'GET', '/api/me')).data.user.balance;
        const rn = await as(C, 'POST', '/api/chat/rain', { amount: 600 });
        assert.strictEqual(rn.status, 200, JSON.stringify(rn.data));
        assert.deepStrictEqual([rn.data.n, rn.data.each], [1, 600]);
        assert.strictEqual((await as(D, 'GET', '/api/me')).data.user.balance, before + 600);
        assert.strictEqual((await as(C, 'POST', '/api/chat/rain', { amount: 600 })).status, 429, 'one rain a minute');
        await wait(300);
        assert.ok(evD.some((e) => e.type === 'gift' && e.rain && e.amount === 600));
        // Share a real round, once.
        await wait(1000);
        assert.strictEqual((await as(C, 'POST', '/api/game/dice/roll', { bet: 10, target: 50, mode: 'over' })).status, 200);
        const h = (await as(C, 'GET', '/api/history')).data.history.find((x) => x.game === 'dice');
        assert.strictEqual((await as(C, 'POST', '/api/chat/share', { t: h.t })).status, 200);
        assert.strictEqual((await as(C, 'POST', '/api/chat/share', { t: h.t })).status, 400);
        assert.strictEqual((await as(C, 'POST', '/api/chat/share', { t: 12345 })).status, 400);
        // Reports, then the admin tools (players get a plain 404 from those).
        assert.strictEqual((await as(D, 'POST', '/api/chat/report', { id: s1.data.m.id })).status, 200);
        assert.strictEqual((await as(D, 'GET', '/api/chat/reports')).status, 404);
        assert.ok((await as(A, 'GET', '/api/chat/reports')).data.reports.some((r) => r.id === s1.data.m.id && r.by.includes('Friend_D')));
        for (const a of ['mute', 'delete', 'clear', 'pin']) assert.strictEqual((await as(D, 'POST', `/api/chat/${a}`, { username: 'friend_c', duration: '1h', id: s1.data.m.id, text: 'x' })).status, 404, a);
        assert.strictEqual((await as(A, 'POST', '/api/chat/mute', { username: 'friend_c', duration: '10m' })).status, 200);
        await wait(1000);
        const muted = await as(C, 'POST', '/api/chat/send', { text: 'am I muted?' });
        assert.strictEqual(muted.status, 403);
        assert.ok(muted.data.muted && muted.data.muted.until > Date.now());
        assert.ok((await as(C, 'GET', '/api/me')).data.user.chatMute);
        assert.strictEqual((await as(A, 'POST', '/api/chat/unmute', { username: 'friend_c' })).status, 200);
        assert.strictEqual((await as(C, 'POST', '/api/chat/send', { text: 'free again' })).status, 200);
        assert.strictEqual((await as(A, 'POST', '/api/chat/pin', { text: 'Be nice!' })).data.pin.text, 'Be nice!');
        assert.strictEqual((await as(A, 'POST', '/api/chat/delete', { id: s1.data.m.id })).status, 200);
        const view = (await as(D, 'GET', '/api/chat')).data;
        assert.ok(!view.msgs.some((m) => m.id === s1.data.m.id) && view.pin.text === 'Be nice!' && view.muted === null);
        assert.ok(view.msgs.some((m) => m.k === 'win' && m.game === 'dice') && view.msgs.some((m) => m.k === 'rain' && m.each === 600));
        const on = (await as(D, 'GET', '/api/chat/online')).data;
        assert.ok(on.players[0].username === 'Friend_D' && on.players[0].me && on.players.some((p) => p.username === 'Tester_1') && !('muted' in on.players[0]));
        await wait(300);
        assert.ok(evA.some((e) => e.type === 'chat' && e.ev === 'reports'), 'the admin heard about the report');
        assert.ok(evD.some((e) => e.type === 'chat' && e.ev === 'del') && evD.some((e) => e.type === 'chat' && e.ev === 'pin'));
        assert.strictEqual((await as(A, 'POST', '/api/chat/clear')).status, 200);
        assert.strictEqual((await as(D, 'GET', '/api/chat')).data.msgs.length, 0);
        assert.ok((await as(A, 'GET', '/api/admin/log')).data.log.some((e) => e.action === 'chat mute' && e.user === 'Friend_C'));
      } finally {
        ctrls.forEach((c) => c.abort());
        cookie = A;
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
      assert.strictEqual((await call('POST', '/api/shop/buy', { id: 'frame_prism' })).status, 400); // tier-locked
      assert.ok(/Season Pass/.test((await call('POST', '/api/shop/buy', { id: 'frame_aurora' })).data.error), 'pass rewards are not for sale');
      assert.strictEqual((await call('POST', '/api/shop/buy', { id: 'title_s1_champ' })).status, 400, 'hall titles are not for sale');
      assert.strictEqual((await call('POST', '/api/shop/equip', { slot: 'title', id: 'title_lucky' })).status, 400, 'titles must be owned');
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
      assert.ok(w.data.prize >= 100 && w.data.prize <= 7500 && w.data.user.bonusWheel.available === false && w.data.user.bonusWheel.extra === 0);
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
      assert.ok(l.lottery.prize === 50000 && l.lottery.seed === 50000 && l.lottery.price === 500 && l.lottery.mine === 0 && l.lottery.free === 0 && l.notice === null, JSON.stringify(l.lottery));
      assert.strictEqual((await call('POST', '/api/lottery/buy', { count: 1e9 })).status, 400);
      assert.strictEqual((await call('POST', '/api/lottery/buy', { count: -1 })).status, 400);
      const n = Math.min(2, Math.floor(me.balance / 500));
      assert.ok(n >= 1, 'test player can afford a ticket: ' + me.balance);
      const b = await call('POST', '/api/lottery/buy', { count: n });
      assert.strictEqual(b.status, 200, JSON.stringify(b.data));
      assert.strictEqual(b.data.user.balance, me.balance - n * 500);
      assert.strictEqual(b.data.user.net, me.net - n * 500, 'tickets count in the net result');
      assert.ok(b.data.lottery.mine === n && b.data.lottery.sold >= n);
      assert.strictEqual(b.data.lottery.prize, 50000 + b.data.lottery.sold * 500, 'every ticket grows the pot');
      assert.strictEqual((await call('GET', '/api/config')).data.maxBet, Number.MAX_SAFE_INTEGER, 'no bet limit');
      // Any bet is allowed if you have it: only the balance stops it.
      for (const big of [10000001, 5e12, Number.MAX_SAFE_INTEGER]) {
        assert.ok(/Not enough/.test((await call('POST', '/api/game/dice/roll', { bet: big, target: 50, mode: 'over' })).data.error), big + ' is allowed if you have it');
      }
    });
    await test('VIP + rakeback over HTTP', async () => {
      const me = (await call('GET', '/api/me')).data.user;
      assert.ok(me.vip && me.vip.tier.id === 'bronze' && me.vip.tier.rake === 0.0005 && me.vip.tiers.length === 5 && typeof me.vip.cashback === 'number', JSON.stringify(me.vip));
      assert.strictEqual(me.isAdmin, true, 'tester_1 is the admin in tests');
      // 2,400 wagered on safe bets: at least 1.2 VB of rakeback, win or lose.
      for (let i = 0; i < 8; i++) {
        const r = await call('POST', '/api/game/dice/roll', { bet: 300, target: 98, mode: 'under' });
        assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      }
      const v = (await call('GET', '/api/me')).data.user.vip;
      assert.ok(v.cashback >= 1, JSON.stringify(v));
      const c = await call('POST', '/api/cashback');
      assert.strictEqual(c.status, 200, JSON.stringify(c.data));
      assert.strictEqual(c.data.amount, v.cashback);
      assert.strictEqual(c.data.user.stats.cashbackClaimed >= c.data.amount, true);
      assert.strictEqual(c.data.user.vip.cashback, 0);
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
      assert.strictEqual((await call('GET', '/api/admin/stats')).status, 404, 'non-admin gets no dashboard');
      assert.strictEqual((await call('POST', '/api/admin/ban', { username: 'tester_1', duration: '1d' })).status, 404);
      assert.strictEqual((await call('GET', '/api/me')).data.user.isAdmin, false);
      cookie = adminCookie;
      const st = await call('GET', '/api/admin/stats');
      assert.strictEqual(st.status, 200);
      for (const k of ['players', 'online', 'banned', 'activeToday', 'newThisWeek', 'rounds', 'wagered', 'circulation', 'chatReports']) assert.ok(Number.isFinite(st.data[k]), k + ': ' + st.data[k]);
      assert.ok(st.data.players >= 2 && st.data.rounds > 0 && st.data.activeToday >= 1, JSON.stringify(st.data));
      assert.ok(Array.isArray(st.data.topGames) && st.data.topGames.length <= 8 && st.data.topGames.every((g, i, a) => g.rounds > 0 && (!i || a[i - 1].rounds >= g.rounds)));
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

  console.log('New season at boot (file mode)');
  await test('the update resets every player once, keeps a backup first, and welcomes them back', async () => {
    const file = path.join(os.tmpdir(), `velvet-season-${Date.now()}.json`);
    const backupFile = file.replace(/\.json$/, '') + '.backup-season1.json';
    const port3 = port + 2;
    let jar = '';
    const req = async (method, p, body) => {
      const r = await fetch(`http://127.0.0.1:${port3}${p}`, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'velvet', Cookie: jar }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
      const sc = r.headers.get('set-cookie');
      if (sc) jar = sc.split(';')[0];
      return { status: r.status, data: await r.json().catch(() => ({})) };
    };
    const boot = async () => {
      const env = { ...process.env, PORT: String(port3), DATA_FILE: file, HOST: '127.0.0.1', NO_SPORTS_FEED: '1' };
      delete env.UPSTASH_REDIS_REST_URL; delete env.UPSTASH_REDIS_REST_TOKEN;
      const p = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env, stdio: 'pipe' });
      let out = '';
      await new Promise((res, rej) => { p.stdout.on('data', (d) => { out += d; if (/running/.test(out)) res(); }); p.on('exit', () => rej(new Error('server exited: ' + out))); setTimeout(() => rej(new Error('start timeout')), 8000); });
      return { p, log: () => out };
    };
    const stop = async (s) => { await new Promise((r) => setTimeout(r, 900)); s.p.kill(); await new Promise((r) => setTimeout(r, 300)); };
    let s = null;
    try {
      // Season 1 as the live site has it now: players with big balances and no season saved yet.
      s = await boot();
      assert.strictEqual((await req('POST', '/api/register', { username: 'Old_Timer', password: 'password123', birthYear: 2008, acceptTerms: true })).status, 200);
      await req('POST', '/api/game/dice/roll', { bet: 10, target: 50, mode: 'over' });
      assert.strictEqual((await req('POST', '/api/shop/buy', { id: 'name_mint' })).status, 200);
      await stop(s);
      const old = JSON.parse(fs.readFileSync(file, 'utf8'));
      delete old.season;
      Object.assign(old.users.old_timer, { balance: 4321000, level: 12, cashback: 77, vipTier: 2, pass: undefined });
      old.users.old_timer.stats.wagered = 999999;
      fs.writeFileSync(file, JSON.stringify(old));
      // The update goes live.
      s = await boot();
      assert.ok(/Saved a copy of Season 1/.test(s.log()) && /has started\. 1 player/.test(s.log()), s.log());
      assert.strictEqual(JSON.parse(fs.readFileSync(backupFile, 'utf8')).users.old_timer.balance, 4321000, 'the backup holds the old data');
      const me = (await req('GET', '/api/me')).data.user;
      assert.ok(me, 'still signed in after the reset');
      assert.ok(me.balance === 10000 && me.stats.wagered === 0 && me.level === 1 && me.vip.tier.id === 'bronze' && me.vip.cashback === 0, JSON.stringify(me.vip));
      assert.ok(me.welcome === true && me.season.name === 'Frostfall', 'returning players get the welcome message');
      assert.ok(me.past[0].balance === 4321000 && me.past[0].rank === 1 && me.past[0].level === 12, JSON.stringify(me.past));
      assert.ok(me.cosmetics.owned.includes('name_mint') && me.cosmetics.color === 'name_mint', 'cosmetics stay');
      assert.strictEqual(me.cosmetics.title, 'title_s1_champ');
      const pl = (await req('GET', '/api/player?u=old_timer')).data.player;
      assert.ok(pl.title === 'Season 1 Champion' && pl.past[0].rank === 1, JSON.stringify(pl));
      const hall = (await req('GET', '/api/season/hall')).data.seasons;
      assert.ok(hall.length === 1 && hall[0].top[0].username === 'Old_Timer' && hall[0].top[0].balance === 4321000 && hall[0].top[0].title === null, JSON.stringify(hall));
      assert.strictEqual((await req('GET', '/api/history')).data.history[0].game, 'season');
      await req('POST', '/api/season/seen');
      assert.strictEqual((await req('GET', '/api/me')).data.user.welcome, false, 'only once');
      await req('POST', '/api/game/dice/roll', { bet: 10, target: 50, mode: 'over' });
      const after = (await req('GET', '/api/me')).data.user.balance;
      await stop(s);
      // Restarting (or a second deploy) doesn't reset again or touch the backup.
      s = await boot();
      assert.ok(!/has started/.test(s.log()), s.log());
      const again = (await req('GET', '/api/me')).data.user;
      assert.ok(again.balance === after && again.past.length === 1 && again.stats.rounds === 1, JSON.stringify(again.stats));
      assert.strictEqual(JSON.parse(fs.readFileSync(backupFile, 'utf8')).users.old_timer.balance, 4321000);
    } finally {
      if (s) s.p.kill();
      setTimeout(() => { for (const f of [file, backupFile]) try { fs.unlinkSync(f); } catch { /* ignore */ } }, 600);
    }
  });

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
        const [cmd, key, val, flag] = JSON.parse(b);
        let result = null;
        if (cmd === 'SET' && !(flag === 'NX' && key in kv)) { kv[key] = val; result = 'OK'; } else if (cmd === 'GET') result = kv[key] ?? null;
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
    // Season 1 data already in the database, like the live site.
    kv['velvet-casino-db'] = JSON.stringify({ users: { old_cloud: { ...fakeUser(9e9), username: 'Old_Cloud', avatar: '🦊', createdAt: 1, passHash: 'x', salt: 'y', stats: { ...fakeUser().stats, rounds: 3 } } }, sessions: {} });
    try {
      let p = await startServer();
      const backup = kv['velvet-casino-db:backup:season1'];
      assert.ok(backup && JSON.parse(backup).users.old_cloud.balance === 9e9, 'a copy of Season 1 was saved before the reset');
      const reset = JSON.parse(kv['velvet-casino-db']);
      assert.ok(reset.season.id === 2 && reset.users.old_cloud.balance === 10000 && reset.seasons[0].top[0].username === 'Old_Cloud', 'the reset was written straight away');
      assert.strictEqual((await post('/api/register', { username: 'cloud_user', password: 'password123', birthYear: 2008, acceptTerms: true })).status, 200);
      await new Promise((r) => setTimeout(r, 5000)); // wait for debounced save
      p.kill();
      assert.ok(kv['velvet-casino-db'], 'data was written to Upstash');
      assert.strictEqual(auth, 'Bearer test-token');
      p = await startServer();
      const r = await post('/api/login', { username: 'cloud_user', password: 'password123' });
      p.kill();
      assert.strictEqual(r.status, 200, 'account still exists after restart');
      assert.strictEqual(kv['velvet-casino-db:backup:season1'], backup, 'the backup is never overwritten');
    } finally { mock.close(); }
  });
  console.log(`\n${passed} tests passed${process.exitCode ? ', some FAILED' : ''}.`);
})();
