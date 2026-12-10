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
  await test('achievements grant once with reward', () => {
    const u = fakeUser(100);
    const got = achievements.check(u, { bet: 10, payout: 20, mult: 2 });
    assert.ok(got.some((a) => a.id === 'first_win'));
    assert.strictEqual(achievements.check(u, { bet: 10, payout: 20, mult: 2 }).length, 0);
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
      assert.strictEqual(me.balance, 11000 - me.stats.wagered + me.stats.won + Object.keys(me.achievements).reduce((a, id) => a + achievements.DEFS.find((d) => d.id === id).reward, 0));
      const lb = await call('GET', '/api/leaderboard?type=balance');
      assert.strictEqual(lb.data.rows[0].username, 'Tester_1');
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
      await new Promise((r) => setTimeout(r, 2200)); // wait for debounced save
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
