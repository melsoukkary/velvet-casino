import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

// The whole scene is drawn in an 800 x 520 space and scaled to fit.
const W = 800, H = 520;
const GOAL = { l: 150, r: 650, t: 92, b: 306 };
const ZONES = [[232, 142], [400, 138], [568, 142], [232, 250], [400, 252], [568, 250]];
const ZONE_NAMES = ['Top left', 'Top middle', 'Top right', 'Bottom left', 'Bottom middle', 'Bottom right'];
const SPOT = [400, 424];
const KIT = { rookie: ['#e9b650', '#8a5917'], pro: ['#e0563a', '#7a2413'], legend: ['#2b2735', '#e9b650'] };
const lerp = (a, b, k) => a + (b - a) * k;

export default {
  id: 'penalty', name: 'Penalty Shootout', icon: '⚽', tag: 'NEW',
  desc: 'Pick your spot and beat the keeper. Every goal raises your multiplier. Cash out before one gets saved.',
  mount(view, ctx) {
    const P = ctx.config.games.penalty;
    const { controls, stage, banner } = ui.gameShell(view, this);
    let mode = localStorage.getItem('vc_penalty_mode');
    if (!Object.keys(P.modes).includes(mode)) mode = 'pro';
    let st = null, busy = false, alive = true;

    const bet = ui.betControl('penalty', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Keeper</span><div class="seg" id="mode">${Object.keys(P.modes).map((m) => `<button type="button" data-m="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div></label>
      <div class="info-line">Chance to score <b id="chance"></b></div>
      <div class="info-line">Multiplier now <b id="cur">1.00x</b></div>
      <div class="info-line" style="margin-bottom:14px">After the next goal <b id="next">–</b></div>
      <button class="btn btn-primary btn-block" id="go">START SHOOTOUT</button>
      <button class="btn btn-green btn-block" id="cash" style="margin-top:8px" hidden>CASH OUT</button>
      <p class="muted" style="font-size:.85rem">Click one of the six targets to shoot. Every spot has the same chance. ${P.goals} goals in a row cashes out on its own.</p></div>`));
    stage.classList.add('pk-stage');
    stage.append(html(`<div class="pk-box"><canvas style="aspect-ratio:${W}/${H}"></canvas>
      ${ZONES.map(([x, y], i) => `<button class="pk-zone" data-z="${i}" aria-label="${ZONE_NAMES[i]}" style="left:${(x / W) * 100}%;top:${(y / H) * 100}%"></button>`).join('')}
      <div class="pk-call" aria-live="polite"></div><div class="pk-ladder"></div></div>`));
    const box = $('.pk-box', stage), canvas = $('canvas', stage), g = canvas.getContext('2d');
    const go = $('#go', controls), cash = $('#cash', controls), call = $('.pk-call', stage);
    const mult = (n) => Math.floor((0.97 / Math.pow(1 - P.modes[mode].save, n)) * 100 + 1e-7) / 100;
    const short = (m) => (m >= 100 ? Math.round(m) : m >= 10 ? m.toFixed(1) : m.toFixed(2)) + 'x';

    // --------------------------------- Scene ----------------------------------
    const ball = { x: SPOT[0], y: SPOT[1], r: 25, spin: 0 };
    const keeper = { k: 0, tx: 400, ty: 200 };
    const net = { x: 400, y: 200, p: 0 };
    let cheer = 0;
    const crowd = Array.from({ length: 190 }, (_, i) => ({ x: (i % 48) * 17 + (Math.floor(i / 48) % 2) * 8, y: 14 + Math.floor(i / 48) * 19, c: ['#e9b650', '#c2334f', '#f3dfd0', '#5fa8c4', '#57c785', '#7d1730'][(i * 7) % 6], o: (i * 37) % 63 / 10 }));
    const size = () => { const d = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth || W; canvas.width = Math.round(w * d); canvas.height = Math.round((w * H / W) * d); };
    const ro = new ResizeObserver(size); ro.observe(canvas); size();

    function limb(pts, w, c) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
    function drawKeeper(t) {
      const { k, tx, ty } = keeper;
      const sway = (1 - k) * Math.sin(t * 2.6) * 9, hop = (1 - k) * Math.abs(Math.sin(t * 5.2)) * 3;
      const [c1, c2] = KIT[mode];
      const base = [400 + sway, GOAL.b - hop];
      // A standing pose blended towards a full-stretch dive at (tx, ty).
      const mixP = (a, f) => [lerp(a[0] + sway, lerp(tx, base[0], f), k), lerp(a[1] - hop, lerp(ty, base[1], f), k) - Math.sin(k * Math.PI) * 16];
      const sh = mixP([400, 196], 0.3), hip = mixP([400, 240], 0.55);
      const dx = sh[0] - hip[0], dy = sh[1] - hip[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
      const hand = (s) => [lerp(400 + sway + s * 50, tx + nx * s * 11, k), lerp(206 - hop, ty + ny * s * 11, k) - Math.sin(k * Math.PI) * 16];
      const foot = (s) => [lerp(400 + sway + s * 23, hip[0] - (dx / len) * 58 + nx * s * 17, k), lerp(GOAL.b, Math.min(GOAL.b + 4, hip[1] - (dy / len) * 58 + ny * s * 17), k)];
      g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(lerp(base[0], (tx + base[0]) / 2, k), GOAL.b + 5, 42 + k * 34, 7, 0, 0, 7); g.fill();
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (const s of [-1, 1]) { const f = foot(s), kn = [(hip[0] + f[0]) / 2 + s * 5, (hip[1] + f[1]) / 2]; limb([hip, kn], 18, c2); limb([kn, f], 12, c1); limb([f, [f[0] + s * 6, f[1]]], 10, '#15121c'); }
      limb([hip, sh], 37, c1); limb([[hip[0] - dx * 0.1, hip[1] - dy * 0.1], hip], 34, c2);
      for (const s of [-1, 1]) { const a = [sh[0] + nx * s * 15, sh[1] + ny * s * 15], h = hand(s), el = [(a[0] + h[0]) / 2 + s * (1 - k) * 7, (a[1] + h[1]) / 2 + (1 - k) * 12]; limb([a, el, h], 13, c1); g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(h[0], h[1], 11, 0, 7); g.fill(); g.strokeStyle = c2; g.lineWidth = 2; g.stroke(); }
      const hd = [sh[0] + (dx / len) * 31, sh[1] + (dy / len) * 31];
      g.fillStyle = '#3a2418'; g.beginPath(); g.arc(hd[0], hd[1] - 2, 17, 0, 7); g.fill();
      g.fillStyle = '#e2b08a'; g.beginPath(); g.arc(hd[0], hd[1] + 2, 14.5, 0, 7); g.fill();
      g.fillStyle = '#1b1722'; for (const s of [-1, 1]) { g.beginPath(); g.arc(hd[0] + s * 5 + (tx - 400) * 0.012, hd[1], 2, 0, 7); g.fill(); }
    }
    function drawBall() {
      const { x, y, r, spin } = ball;
      const ground = lerp(GOAL.b + 4, SPOT[1] + 22, Math.max(0, Math.min(1, (r - 12) / 13)));
      g.fillStyle = 'rgba(0,0,0,.33)'; g.beginPath(); g.ellipse(x, Math.max(y + r * 0.8, ground), r * 1.05, r * 0.26, 0, 0, 7); g.fill();
      g.save(); g.translate(x, y); g.rotate(spin);
      g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = '#fffdf7'; g.fill(); g.clip();
      g.fillStyle = '#1b1722'; g.strokeStyle = '#1b1722'; g.lineWidth = r * 0.09;
      const pent = (cx, cy, s, a) => { g.beginPath(); for (let i = 0; i < 5; i++) { const q = a + (i * 6.283) / 5; g.lineTo(cx + Math.cos(q) * s, cy + Math.sin(q) * s); } g.closePath(); g.fill(); };
      pent(0, 0, r * 0.36, -1.571);
      for (let i = 0; i < 5; i++) { const q = -1.571 + (i * 6.283) / 5; g.beginPath(); g.moveTo(Math.cos(q) * r * 0.36, Math.sin(q) * r * 0.36); g.lineTo(Math.cos(q) * r, Math.sin(q) * r); g.stroke(); pent(Math.cos(q + 0.628) * r * 0.98, Math.sin(q + 0.628) * r * 0.98, r * 0.32, q); }
      g.restore();
      const s = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); s.addColorStop(0, 'rgba(255,255,255,.5)'); s.addColorStop(0.6, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(0,0,0,.4)');
      g.fillStyle = s; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    function draw(now) {
      if (!alive) return;
      const t = now / 1000, u = canvas.width / W;
      g.setTransform(u, 0, 0, u, 0, 0);
      g.fillStyle = '#101a2c'; g.fillRect(0, 0, W, 130);
      cheer = Math.max(0, cheer - 0.008);
      for (const p of crowd) { const y = p.y - Math.abs(Math.sin(t * (2 + cheer * 9) + p.o)) * (1.5 + cheer * 11); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, y, 5, 0, 7); g.fill(); g.beginPath(); g.ellipse(p.x, y + 12, 7.5, 8, 0, 0, 7); g.globalAlpha = 0.75; g.fill(); g.globalAlpha = 1; }
      const shade = g.createLinearGradient(0, 0, 0, 130); shade.addColorStop(0, 'rgba(8,12,24,.75)'); shade.addColorStop(1, 'rgba(8,12,24,.25)'); g.fillStyle = shade; g.fillRect(0, 0, W, 130);
      g.fillStyle = '#7d1730'; g.fillRect(0, 98, W, 50); g.fillStyle = '#e9b650'; g.fillRect(0, 98, W, 3);
      g.fillStyle = 'rgba(255,234,179,.5)'; g.font = '700 20px Georgia, serif'; g.textAlign = 'center'; for (const x of [72, 728]) g.fillText('VELVET', x, 131);
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#2c8a4c' : '#257a42'; const y0 = 148 + Math.pow(i / 8, 1.5) * 372, y1 = 148 + Math.pow((i + 1) / 8, 1.5) * 372; g.fillRect(0, y0, W, y1 - y0 + 1); }
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 4; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(0, GOAL.b); g.lineTo(W, GOAL.b); g.moveTo(86, GOAL.b); g.lineTo(28, 372); g.lineTo(772, 372); g.lineTo(714, GOAL.b); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(SPOT[0], SPOT[1] + 22, 11, 4, 0, 0, 7); g.fill();
      // Net: a grid that bulges where the ball hits it.
      const pull = (x, y) => { const dx = x - net.x, dy = y - net.y, f = net.p * Math.exp(-(dx * dx + dy * dy) / 5200); return [x + dx * f * 0.35, y + dy * f * 0.35 - f * 13]; };
      g.fillStyle = 'rgba(6,18,12,.35)'; g.fillRect(GOAL.l, GOAL.t, GOAL.r - GOAL.l, GOAL.b - GOAL.t);
      g.strokeStyle = 'rgba(255,255,255,.34)'; g.lineWidth = 1.4;
      for (let x = GOAL.l; x <= GOAL.r; x += 20) { g.beginPath(); for (let y = GOAL.t; y <= GOAL.b; y += 10) g.lineTo(...pull(x, y)); g.stroke(); }
      for (let y = GOAL.t; y <= GOAL.b; y += 20) { g.beginPath(); for (let x = GOAL.l; x <= GOAL.r; x += 10) g.lineTo(...pull(x, y)); g.stroke(); }
      const behind = ball.inNet; // a scored ball sits behind the keeper
      if (behind) drawBall();
      g.strokeStyle = '#cfd6dd'; g.lineWidth = 11; g.lineJoin = 'round'; g.beginPath(); g.moveTo(GOAL.l, GOAL.b + 2); g.lineTo(GOAL.l, GOAL.t); g.lineTo(GOAL.r, GOAL.t); g.lineTo(GOAL.r, GOAL.b + 2); g.stroke();
      g.strokeStyle = '#fff'; g.lineWidth = 6; g.stroke();
      drawKeeper(t);
      if (!behind) drawBall();
      requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);

    function say(text, bad = false) { call.textContent = text; call.classList.toggle('bad', bad); fx.replay(call, 'go', 1100); }
    const toScreen = (x, y) => { const r = canvas.getBoundingClientRect(); return [r.left + (x / W) * r.width, r.top + (y / H) * r.height]; };

    function reset(ms = 320) {
      const kx = keeper.k;
      Object.assign(ball, { x: SPOT[0], y: SPOT[1], r: 25, spin: 0, inNet: false });
      return fx.tween(ms, (e) => { keeper.k = kx * (1 - e); ball.y = SPOT[1] - Math.sin(e * Math.PI) * 14; });
    }
    async function shoot(res) {
      const [tx, ty] = ZONES[res.zone], [dx, dy] = ZONES[res.dive];
      const saved = res.state === 'saved';
      sound.boom();
      fx.burst(...toScreen(SPOT[0], SPOT[1] + 20), { n: 14, colors: ['#57c785', '#2c8a4c', '#a7e3bd'], speed: 240, size: 3, angle: -Math.PI / 2, spread: 2.4 });
      Object.assign(keeper, { tx: dx, ty: dy });
      const bend = (tx - 400) * 0.28 || 26;
      const dive = sleep(fx.reduced() ? 0 : 130).then(() => fx.tween(390, (e) => { keeper.k = e; }, fx.ease.out));
      await fx.tween(530, (e, k) => {
        ball.x = lerp(SPOT[0], tx, e) + Math.sin(k * Math.PI) * bend;
        ball.y = lerp(SPOT[1], ty, e) - Math.sin(k * Math.PI) * 46;
        ball.r = lerp(25, 13, e); ball.spin = k * 11 * Math.sign(bend);
      }, (k) => 1 - Math.pow(1 - k, 1.6));
      if (!alive) return;
      if (saved) {
        sound.pop(); say('SAVED!', true); fx.replay(stage, 'shake', 450);
        fx.burst(...toScreen(tx, ty), { n: 26, colors: ['#ffffff', KIT[mode][0]], speed: 380 });
        const side = tx === 400 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(tx - 400);
        await Promise.all([dive, fx.tween(620, (e, k) => { ball.x = tx + side * e * 190; ball.y = lerp(ty, 400, k * k) - Math.sin(k * Math.PI) * 34; ball.r = lerp(13, 21, e); ball.spin += 0.2 * side; }, fx.ease.linear)]);
      } else {
        ball.inNet = true; cheer = 1; sound.cashout(); say('GOAL!');
        Object.assign(net, { x: tx, y: ty });
        fx.burst(...toScreen(tx, ty), { n: 34, speed: 460 });
        fx.burst(...toScreen(400, 60), { n: 46, kind: 'paper', colors: ['#e9b650', '#c2334f', '#ffffff', '#57c785'], speed: 520, spread: 3, angle: -Math.PI / 2, gravity: 420, life: 1.8, size: 5 });
        await Promise.all([dive, fx.tween(800, (e, k) => { net.p = Math.sin(k * Math.PI * 3) * (1 - k) * (k < 0.34 ? 1.6 : 0.5); ball.y = lerp(ty, GOAL.b - 14, Math.max(0, (k - 0.25) / 0.75) ** 2); }, fx.ease.linear)]);
      }
      await sleep(fx.reduced() ? 100 : 220);
    }

    // -------------------------------- Game flow -------------------------------
    function render() {
      const on = !!st;
      bet.disable(on);
      $$('#mode button', controls).forEach((b) => { b.classList.toggle('on', b.dataset.m === mode); b.disabled = on; });
      $('#chance', controls).textContent = Math.round((1 - P.modes[mode].save) * 100) + '%';
      $('#cur', controls).textContent = (on ? st.mult : 1).toFixed(2) + 'x';
      $('#next', controls).textContent = (on ? st.next : mult(1)).toFixed(2) + 'x';
      go.hidden = on; go.disabled = busy;
      cash.hidden = !on; cash.disabled = busy || !on || !st.goals;
      cash.textContent = on && st.goals ? `CASH OUT ${fmt(st.bet * st.mult)}` : 'SCORE TO CASH OUT';
      box.classList.toggle('aim', on && !busy);
      const n = on ? st.goals : -1;
      $('.pk-ladder', stage).innerHTML = Array.from({ length: P.goals }, (_, i) => `<span class="${i < n ? 'past' : i === n ? 'next' : ''}">${short(mult(i + 1))}</span>`).join('');
    }
    function finish(res) {
      st = null;
      ui.showBanner(banner, res, ctx.cur, `${res.goals} goal${res.goals === 1 ? '' : 's'}`);
      ctx.settle(res);
    }
    $('#mode', controls).addEventListener('click', (e) => {
      if (!e.target.dataset.m || st || busy) return;
      mode = e.target.dataset.m; localStorage.setItem('vc_penalty_mode', mode); sound.click(); render();
    });
    go.addEventListener('click', async () => {
      if (busy || st) return;
      busy = true; render();
      const res = await ctx.play('penalty', 'start', { bet: bet.get(), mode }).catch(() => null);
      if (res) { st = res; mode = res.mode; sound.whoosh(); if (keeper.k) await reset(); }
      busy = false; if (alive) render();
    });
    stage.addEventListener('click', async (e) => {
      const z = e.target.closest('.pk-zone');
      if (!z || busy || !st) return;
      busy = true; render();
      const res = await ctx.play('penalty', 'kick', { zone: Number(z.dataset.z) }).catch(() => null);
      if (!res) { busy = false; render(); return; }
      await shoot(res);
      if (res.done) { finish(res); busy = false; if (alive) render(); return; }
      st = res;
      if (!alive) return;
      await reset();
      busy = false; render();
    });
    cash.addEventListener('click', async () => {
      if (busy || !st || !st.goals) return;
      busy = true; render();
      const res = await ctx.play('penalty', 'cashout').catch(() => null);
      busy = false;
      if (res) { sound.cashout(); cheer = 1; finish(res); }
      render();
    });
    render();
    ctx.play('penalty', 'state').then((res) => { if (res.state === 'playing') { st = res; mode = res.mode; render(); } }).catch(() => {});
    return () => { alive = false; ro.disconnect(); };
  },
};
