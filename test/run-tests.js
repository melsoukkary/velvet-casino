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

  console.log('RTP simulations (house edge sanity checks)');
  await test('dice ≈ 99%', () => { const r = rtp('dice', 'roll', { bet: 100, target: 50, mode: 'over' }, 200000); assert.ok(r > 0.97 && r < 1.01, r); });
  await test('coinflip ≈ 98%', () => { const r = rtp('coinflip', 'flip', { bet: 100, side: 'heads' }, 200000); assert.ok(r > 0.96 && r < 1.0, r); });
  await test('slots ≈ 96.6%', () => { const r = rtp('slots', 'spin', { bet: 100 }, 400000); console.log('     slots RTP', r.toFixed(4)); assert.ok(r > 0.9 && r < 1.03, r); });
  await test('plinko ≈ 99%', () => { for (const risk of ['low', 'medium', 'high']) { const r = rtp('plinko', 'drop', { bet: 100, risk }, 200000); assert.ok(r > 0.93 && r < 1.06, risk + ' ' + r); } });
  await test('roulette red ≈ 97.3%', () => { const r = rtp('roulette', 'spin', { bets: [{ type: 'red', amount: 100 }] }, 200000); assert.ok(r > 0.95 && r < 1.0, r); });
  await test('baccarat banker ≈ 98.9%', () => { const r = rtp('baccarat', 'deal', { banker: 100 }, 200000); assert.ok(r > 0.97 && r < 1.01, r); });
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
    for (let i = 0; i < 3; i++) done = done.concat(tasks.track(u, { game: 'dice', bet: 10, payout: i === 2 ? 100 : 0, mult: 10 }).tasksCompleted);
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
  await test('live blackjack & hold\'em tables: flow, privacy, money conservation', () => {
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
      // Blackjack: a stands on 17+, b doubles on 10/11, c sits out sometimes
      t.actions['blackjack/bet'](users.a, 'a', { bet: 100 });
      t.actions['blackjack/bet'](users.b, 'b', { bet: 50 });
      if (round % 2) t.actions['blackjack/bet'](users.c, 'c', { bet: 10 });
      assert.throws(() => t.actions['blackjack/bet'](users.a, 'a', { bet: 100 }));
      // Hold'em antes
      t.actions['holdem/bet'](users.a, 'a', { bet: 20 });
      t.actions['holdem/bet'](users.b, 'b', { bet: 40 });
      now += 12500; t._tick(now);
      // Hold'em: privacy, then decisions (before any timeout tick below moves the table on)
      const ha = t.heSnapshot('a'), hb = t.heSnapshot('b');
      assert.strictEqual(ha.phase, 'decide');
      assert.strictEqual(ha.board.length, 3);
      assert.ok(ha.seats.find((s) => s.username === 'A').cards.every(Boolean));
      assert.ok(ha.seats.find((s) => s.username === 'B').cards.every((c) => c === null), "can't see B's cards");
      assert.ok(hb.seats.find((s) => s.username === 'A').cards.every((c) => c === null), "B can't see A's cards");
      assert.ok(ha.dealer.every((c) => c === null));
      t.actions['holdem/call'](users.a, 'a');
      if (round % 3) t.actions['holdem/fold'](users.b, 'b'); // otherwise b times out (= fold)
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
        // c never acts: timeout stands for them
        if (t.bjSnapshot().phase === 'playing') t._bjTick(now + 15500);
      }
      assert.strictEqual(t.bjSnapshot().phase, 'result');
      assert.ok(t.bjSnapshot().dealer.every(Boolean), 'hole card shown at result');
      if (t.heSnapshot('a').phase === 'decide') t._heTick(now + 15500);
      now += 15500;
      const hr = t.heSnapshot('b');
      assert.strictEqual(hr.phase, 'result');
      assert.strictEqual(hr.board.length, 5);
      assert.ok(hr.seats.find((s) => s.username === 'A').cards.every(Boolean), 'called hands shown at showdown');
      now += 8000; t._tick(now);
      assert.strictEqual(t.bjSnapshot().phase, 'betting');
      assert.strictEqual(t.heSnapshot('a').phase, 'betting');
      assert.strictEqual(t.bjSnapshot().seats.length, 0);
    }
    for (const k of ['a', 'b', 'c']) {
      const u = users[k];
      assert.strictEqual(u.balance, 100000 - u.stats.wagered + u.stats.won, `money conserved for ${k}`);
    }
    // Ante needs room to call; refunds on shutdown
    const poor = { ...fakeUser(50), username: 'P' };
    users.p = poor;
    assert.throws(() => t.actions['holdem/bet'](poor, 'p', { bet: 20 }));
    assert.strictEqual(poor.balance, 50);
    t.actions['blackjack/bet'](poor, 'p', { bet: 30 });
    t.refundInFlight();
    assert.strictEqual(poor.balance, 50);
    assert.ok(pushes.some((m) => m.type === 'holdem') && pushes.some((m) => m.type === 'blackjack'));
  });

  console.log('End-to-end API');
  const dataFile = path.join(os.tmpdir(), `velvet-test-${Date.now()}.json`);
  const port = 3900 + Math.floor(Math.random() * 90);
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_FILE: dataFile, HOST: '127.0.0.1' }, stdio: 'pipe' });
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
      for (let tries = 0; tries < 60; tries++) { r = await call('POST', '/api/live/holdem/bet', { bet: 10 }); if (r.status === 200) break; await new Promise((res) => setTimeout(res, 500)); }
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
      assert.strictEqual((await call('POST', '/api/live/holdem/nope', {})).status, 404);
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
