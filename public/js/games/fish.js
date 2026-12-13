import * as ui from '../ui.js';
import { $, $$, html, fmt } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

// ------------------------------- Sea creatures --------------------------------
// Drawn facing left, about 100 units long, centred on 0,0. `w` is a tail/fin swing from -1 to 1.
const path = (g, d, fill) => { g.fillStyle = fill; g.fill(new Path2D(d)); };
const line = (g, d, color, w) => { g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.stroke(new Path2D(d)); };
function eye(g, x, y, r) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = '#10131c'; g.beginPath(); g.arc(x - r * 0.25, y, r * 0.58, 0, 7); g.fill(); }
function tail(g, x, w, d, color) { g.save(); g.translate(x, 0); g.scale(1 - Math.abs(w) * 0.35, 1 + w * 0.1); path(g, d, color); g.restore(); }

const SEA = {
  minnow: { name: 'Minnow', size: 46, speed: 95, hue: '#bfe3ef', draw(g, w) { tail(g, 30, w, 'M0 0 22-16 16 0 22 16Z', '#8fc3d6'); path(g, 'M-48 0Q-14-24 34 0-14 24-48 0Z', '#d8f0f7'); path(g, 'M-48 0Q-14-24 34 0-10-6-48 0Z', '#6fb1ca'); eye(g, -32, -3, 5); } },
  clown: { name: 'Clownfish', size: 62, speed: 75, hue: '#f0862e', draw(g, w) { tail(g, 30, w, 'M0 0 24-20Q18 0 24 20Z', '#e06d16'); path(g, 'M-10-24Q8-42 26-18ZM-4 24Q8 38 20 18Z', '#e06d16'); path(g, 'M-48 2Q-30-30 4-28 30-22 36 0 30 24 4 28-30 30-48 2Z', '#f5923c'); line(g, 'M-20-25Q-28 0-20 26M8-27Q0 0 8 27', '#fffaf0', 9); eye(g, -34, -6, 5.5); } },
  angel: { name: 'Angelfish', size: 74, speed: 62, hue: '#f7d24a', draw(g, w) { tail(g, 28, w, 'M0 0 20-18 18 18Z', '#e0a92a'); path(g, 'M-12-20Q10-62 40-58 22-34 26-10ZM-12 20Q10 62 40 58 22 34 26 10Z', '#3559b5'); path(g, 'M-46 0Q-10-40 32 0-10 40-46 0Z', '#f7d24a'); line(g, 'M-16-20V20M4-24V24', '#3559b5', 7); eye(g, -30, -4, 5); } },
  puffer: { name: 'Pufferfish', size: 82, speed: 42, hue: '#d9c15b', draw(g, w) { tail(g, 34, w, 'M0 0 18-12 18 12Z', '#b3913a'); for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; line(g, `M${Math.cos(a) * 32} ${Math.sin(a) * 30}L${Math.cos(a) * 43} ${Math.sin(a) * 41}`, '#8f7226', 3.5); } g.fillStyle = '#e2c965'; g.beginPath(); g.ellipse(0, 0, 37, 34, 0, 0, 7); g.fill(); g.fillStyle = '#fff6d8'; g.beginPath(); g.ellipse(-2, 13, 30, 19, 0, 0, 7); g.fill(); path(g, 'M4-8Q18-16 24 0 14 8 4 4Z', '#b3913a'); eye(g, -22, -11, 8.5); line(g, 'M-35 4Q-30 9-25 5', '#7a5c1a', 3); } },
  turtle: { name: 'Sea turtle', size: 108, speed: 36, hue: '#5fae62', draw(g, w) { path(g, `M-22 14Q-34 ${44 + w * 12} -8 ${52 + w * 16} -2 30 2 18ZM26 14Q38 ${32 + w * 8} 50 ${30 + w * 10} 42 16 32 8Z`, '#4b8f55'); path(g, `M-18-12Q-30 ${-42 - w * 12} -4 ${-46 - w * 14} 0-26 6-18Z`, '#3f7a49'); path(g, 'M-34-4Q-54-18-58-2-54 12-34 8Z', '#6fbf74'); eye(g, -50, -4, 4); path(g, 'M-38 6Q-28-34 8-32 40-28 44 6 4 20-38 6Z', '#8a5a2b'); line(g, 'M-20 2-12-18 8-22 22-6 14 8M-12-18-18-26M8-22 12-31M22-6 40-8', '#5e3a17', 3.5); } },
  ray: { name: 'Manta ray', size: 132, speed: 52, hue: '#5b7fd1', draw(g, w) { line(g, `M22 0Q52 ${w * 10} 74 ${w * 18}`, '#2f4a8f', 4); path(g, `M-40-6Q-10-16 0 ${-52 - w * 12} 18-18 26 0 18 18 0 ${52 + w * 12} -10 16-40 6Z`, '#4769bb'); path(g, 'M-38-5Q-6-13 18 0-6 13-38 5Z', '#7f9fe6'); path(g, 'M-38-6-54-13-40 0ZM-38 6-54 13-40 0Z', '#2f4a8f'); eye(g, -28, -10, 4); } },
  shark: { name: 'Shark', size: 190, speed: 70, hue: '#9fb4c4', draw(g, w) { tail(g, 34, w, 'M0 0 24-24Q18 0 22 18L6 6Z', '#48596b'); path(g, 'M-6-15Q4-36 14-34 8-22 14-10Z', '#48596b'); path(g, 'M-50 3Q-38-16-6-17 22-15 38 0 14 15-12 14-34 14-50 3Z', '#6f8598'); path(g, 'M-47 6Q-24 18-12 14 14 15 38 0 10 7-12 6-32 6-47 6Z', '#eef4f6'); path(g, 'M-8 9Q-2 25 10 27 4 16 8 9Z', '#48596b'); eye(g, -32, -3, 3); line(g, 'M-20-5V4M-16-5V4M-12-5V4', '#48596b', 1.8); path(g, 'M-46 6-28 9-31 12-34 9-37 12-40 8Z', '#fff'); } },
  kraken: { name: 'Kraken', size: 210, speed: 34, hue: '#ff6f91', draw(g, w) { for (let i = 0; i < 6; i++) { const y = -17 + i * 7; line(g, `M4 ${y * 0.7}Q${26} ${y + w * 9 * (i % 2 ? 1 : -1)} ${44 - Math.abs(y) * 0.2} ${y * 1.5 - w * 7 * (i % 2 ? 1 : -1)}`, i % 2 ? '#a8264a' : '#c93c62', 5.5); } path(g, 'M-50 0Q-46-26-20-26 10-24 12 0 10 24-20 26-46 26-50 0Z', '#d94a70'); path(g, 'M-50 0Q-46-26-20-26-34-14-34 0-34 14-20 26-46 26-50 0Z', '#ee7a98'); eye(g, -4, -10, 6.5); eye(g, -4, 10, 6.5); line(g, 'M-9-18 2-14M-9 18 2 14', '#5e0f28', 3); } },
};
const WEIGHT = { minnow: 24, clown: 20, angel: 17, puffer: 14, turtle: 10, ray: 8, shark: 5, kraken: 2 };

export default {
  id: 'fish', name: 'Deep Sea Hunter', icon: '🦈', tag: 'NEW',
  desc: 'Aim the harpoon gun and hunt for real. Small fish are easy, the shark pays 40, the kraken pays 150.',
  mount(view, ctx) {
    const F = ctx.config.games.fish;
    const worth = Object.fromEntries(F.species.map((s) => [s.id, s.worth]));
    const { controls, stage, banner } = ui.gameShell(view, this);
    const bet = ui.betControl('fish', ctx, { label: 'Bet per dive' });
    controls.append(bet.el);
    controls.append(html(`<div>
      <div class="info-line">Each harpoon costs <b id="per">0</b></div>
      <button class="btn btn-primary btn-block" id="go" style="margin-top:12px">DIVE</button>
      <p class="muted" style="font-size:.85rem">Click or hold to fire. A dive has ${F.shots} harpoons, and one is only used when it hits a fish. Open water is free.</p>
      <table class="fish-list"><tbody>${F.species.map((s) => `<tr><td><canvas width="108" height="60" data-f="${s.id}"></canvas></td><td>${SEA[s.id].name}</td><td>${s.worth}x</td><td>${(F.rtp / s.worth * 100).toFixed(s.worth > 20 ? 1 : 0)}%</td></tr>`).join('')}</tbody></table>
      <p class="muted" style="font-size:.8rem">x = harpoons' worth it pays. % = chance one hit lands it.</p></div>`));
    $$('canvas[data-f]', controls).forEach((c) => { const g = c.getContext('2d'); g.translate(54, 30); g.scale(0.62, 0.62); SEA[c.dataset.f].draw(g, 0.2); });

    stage.classList.add('sea-stage');
    stage.append(html(`<div class="sea-box"><canvas id="sea"></canvas>
      <div class="sea-hud"><div class="sea-ammo" id="ammo">${'<i class="used"></i>'.repeat(F.shots)}</div><div class="sea-haul"><small>Haul</small><b id="haul">0</b></div></div></div>`));
    const canvas = $('#sea', stage), g = canvas.getContext('2d');
    const go = $('#go', controls), haul = $('#haul', stage);
    let W = 800, H = 500, dpr = 1, alive = true;
    let st = null; // { bet, left } while diving
    let won = 0;
    let fish = [], bolts = [], bubbles = [], floats = [], nets = [];
    let aim = -Math.PI / 2, kick = 0, holding = false, lastShot = 0, pointer = null;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const unit = () => Math.max(0.55, Math.min(1, W / 860)); // everything shrinks a little on phones

    function size() {
      W = canvas.clientWidth || 800; H = Math.max(380, Math.min(620, W * 0.62));
      canvas.style.height = H + 'px';
      dpr = Math.min(2, devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    const ro = new ResizeObserver(size); ro.observe(stage); size();

    const total = Object.values(WEIGHT).reduce((a, b) => a + b, 0);
    function spawn(anywhere = false) {
      let x = Math.random() * total, id = 'minnow';
      for (const k of Object.keys(WEIGHT)) { if (x < WEIGHT[k]) { id = k; break; } x -= WEIGHT[k]; }
      if (id === 'kraken' && fish.some((f) => f.id === id)) id = 'clown';
      const s = SEA[id], dir = Math.random() < 0.5 ? -1 : 1, len = s.size * unit();
      const base = { id, dir, len, x: anywhere ? rnd(0, W) : dir < 0 ? W + len : -len, y: rnd(70 + len * 0.3, H * 0.74), v: s.speed * unit() * rnd(0.75, 1.3), t: rnd(0, 9), amp: rnd(6, 20), flash: 0, dash: 0 };
      if (id === 'minnow') for (let i = 0; i < 3; i++) fish.push({ ...base, x: base.x - dir * i * len * 0.9, y: base.y + (i - 1) * len * 0.55, t: base.t + i });
      else fish.push(base);
      if (id === 'kraken' && !anywhere && st && alive) { sound.whoosh(); say(W / 2, H * 0.3, 'The kraken is here!', '#ff9fb5', 30); }
    }
    for (let i = 0; i < 9; i++) spawn(true);
    function say(x, y, text, color, px = 22) { floats.push({ x, y, text, color, px, t: 0 }); }

    function setHud() {
      const left = st ? st.left : 0;
      $$('#ammo i', stage).forEach((el, i) => el.classList.toggle('used', i >= left));
      go.disabled = !!st; bet.disable(!!st);
      go.textContent = st ? `${left} harpoon${left === 1 ? '' : 's'} left` : 'DIVE';
    }
    const perShot = () => (st ? st.bet : bet.get()) / F.shots;
    const syncPer = () => { const p = perShot(); $('#per', controls).textContent = (p % 1 ? p.toFixed(1) : fmt(p)) + ' ' + ctx.cur; };
    bet.el.addEventListener('change', syncPer); bet.el.addEventListener('input', syncPer); syncPer();

    const gun = () => ({ x: W / 2, y: H - 26 * unit() });
    function fire() {
      const now = performance.now();
      if (!st || !pointer || now - lastShot < 260) return;
      if (bolts.length >= st.left) return; // never more bolts in the water than harpoons left
      lastShot = now;
      const p = gun();
      aim = Math.max(-Math.PI + 0.12, Math.min(-0.12, Math.atan2(pointer.y - p.y, pointer.x - p.x)));
      kick = 1;
      const reach = 62 * unit();
      bolts.push({ x: p.x + Math.cos(aim) * reach, y: p.y + Math.sin(aim) * reach, a: aim, v: 950 * unit() });
      sound.hop();
    }

    async function strike(f) {
      st.left--; setHud();
      const mine = st;
      f.flash = 1;
      nets.push({ x: f.x, y: f.y, r: f.len * 0.62, t: 0 });
      sound.peg();
      f.busy = true; // can't be hit again while the server decides
      let res;
      try { res = await ctx.play('fish', 'shoot', { fish: f.id }); } catch { f.busy = false; return resync(); }
      f.busy = false;
      if (res.hit) {
        f.dead = true;
        const value = res.worth * mine.bet / F.shots;
        won = Math.max(won, res.won);
        if (alive) {
          const r = canvas.getBoundingClientRect(), x = r.left + f.x, y = r.top + f.y, big = res.worth >= 8;
          fx.burst(x, y, { n: Math.min(60, 14 + res.worth), colors: [SEA[f.id].hue, '#ffffff', '#ffe3a1'], speed: 280 + Math.min(400, res.worth * 14), size: 4 });
          fx.burst(x, y, { n: Math.min(24, 3 + Math.round(res.worth / 2)), kind: 'coin', size: 9, speed: 340, angle: -Math.PI / 2, spread: 2, gravity: 900, life: 1.2 });
          fx.ring(x, y, { color: '#ffe3a1', r: f.len, w: big ? 12 : 6 });
          say(f.x, f.y, '+' + (value < 10 && value % 1 ? value.toFixed(1) : fmt(value)), '#ffe3a1', Math.min(52, 22 + res.worth * 0.9));
          if (big) { sound.win(); fx.replay(stage, 'shake', 450); } else sound.gem();
          haul.textContent = fmt(won * mine.bet / F.shots);
          fx.replay(haul, 'slam', 400);
        }
      } else { f.dash = 1; if (alive && res.worth >= 5) say(f.x, f.y - f.len * 0.3, 'Got away', '#cfeaf2', 17); }
      if (res.done) {
        st = null; holding = false; bolts = [];
        setHud();
        haul.textContent = fmt(res.payout);
        ui.showBanner(banner, res, ctx.cur, `${res.caught} caught`);
        ctx.settle(res);
      }
    }
    // After a failed request, ask the server how many harpoons are really left.
    async function resync() {
      const r = await ctx.play('fish', 'state').catch(() => null);
      if (!r) return;
      st = r.state === 'playing' ? { bet: r.bet, left: r.left } : null;
      if (st) { won = r.won; haul.textContent = fmt(won * st.bet / F.shots); }
      setHud(); syncPer();
    }

    // -------------------------------- Drawing ---------------------------------
    function scenery(t) {
      const s = g.createLinearGradient(0, 0, 0, H);
      s.addColorStop(0, '#2aa3bf'); s.addColorStop(0.45, '#0f5f86'); s.addColorStop(1, '#062238');
      g.fillStyle = s; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 5; i++) { // light from the surface
        const x = W * (0.08 + i * 0.22) + Math.sin(t * 0.3 + i * 2) * 26;
        g.fillStyle = `rgba(215,250,255,${0.05 + 0.025 * Math.sin(t * 0.6 + i)})`;
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 50, 0); g.lineTo(x + 150, H); g.lineTo(x - 30, H); g.fill();
      }
      g.fillStyle = '#0a3550'; g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W + 20; x += 20) g.lineTo(x, H * 0.84 - Math.sin(x * 0.011 + 1) * 30 - Math.sin(x * 0.027) * 12);
      g.lineTo(W, H); g.fill();
      for (let i = 0; i < 9; i++) { // swaying weed
        const x = (W * (i + 0.5)) / 9 + ((i * 37) % 30), h = 50 + ((i * 53) % 50), sway = Math.sin(t * 0.9 + i) * 12;
        g.strokeStyle = i % 3 ? '#1d7a5c' : '#b8455f'; g.lineWidth = 7; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, H - 14); g.quadraticCurveTo(x - sway, H - h * 0.6, x + sway, H - h); g.stroke();
      }
      g.fillStyle = '#caa46a'; g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W + 20; x += 20) g.lineTo(x, H - 20 - Math.sin(x * 0.018) * 7);
      g.lineTo(W, H); g.fill();
    }
    function drawGun() {
      const p = gun(), u = unit();
      g.save(); g.translate(p.x, p.y); g.scale(u, u);
      g.save(); g.rotate(aim + Math.PI / 2); g.translate(0, kick * 12);
      g.fillStyle = '#95601b'; g.fillRect(-13, -56, 26, 56);
      g.fillStyle = '#e9b650'; g.fillRect(-13, -56, 10, 56); g.fillStyle = '#ffeab3'; g.fillRect(-17, -62, 34, 10);
      if (st && st.left > bolts.length) { g.fillStyle = '#eef6f9'; g.fillRect(-2.5, -84, 5, 30); g.beginPath(); g.moveTo(0, -98); g.lineTo(9, -80); g.lineTo(-9, -80); g.fill(); }
      g.restore();
      g.fillStyle = '#7d1730'; g.beginPath(); g.arc(0, 4, 30, Math.PI, 0); g.lineTo(44, 30); g.lineTo(-44, 30); g.fill();
      g.fillStyle = '#e9b650'; g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill();
      g.restore();
    }
    let last = performance.now();
    function frame(now) {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const t = now / 1000;
      if (holding) fire();
      kick = Math.max(0, kick - dt * 7);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      scenery(t);
      if (Math.random() < dt * 3) bubbles.push({ x: rnd(0, W), y: H, r: rnd(2, 6), v: rnd(30, 70) });
      g.strokeStyle = 'rgba(210,245,255,.5)'; g.lineWidth = 1.5;
      for (const b of bubbles) { b.y -= b.v * dt; g.beginPath(); g.arc(b.x + Math.sin(b.y * 0.03) * 6, b.y, b.r, 0, 7); g.stroke(); }
      bubbles = bubbles.filter((b) => b.y > -10);

      for (const f of fish) {
        f.dash = Math.max(0, f.dash - dt * 0.8); f.flash = Math.max(0, f.flash - dt * 5);
        f.t += dt * (1 + f.dash * 3);
        f.x += f.dir * f.v * (f.busy ? 0.25 : 1 + f.dash * 3.5) * dt;
        const y = f.y + Math.sin(f.t * 1.3) * f.amp; f.sy = y;
        g.save(); g.translate(f.x, y); g.rotate(Math.cos(f.t * 1.3) * 0.06 * f.dir);
        g.scale((f.dir < 0 ? 1 : -1) * f.len / 100, f.len / 100);
        if (f.flash) g.filter = `brightness(${1 + f.flash * 1.6})`;
        SEA[f.id].draw(g, Math.sin(f.t * 7));
        g.restore();
        if (worth[f.id] >= 5) { // price tag on the big ones
          g.font = '800 13px system-ui, sans-serif'; g.textAlign = 'center';
          g.fillStyle = 'rgba(4,20,33,.6)'; g.beginPath(); g.roundRect(f.x - 22, y + f.len * 0.36, 44, 19, 9); g.fill();
          g.fillStyle = '#ffe3a1'; g.fillText(worth[f.id] + 'x', f.x, y + f.len * 0.36 + 14);
        }
      }
      fish = fish.filter((f) => !f.dead && (f.busy || (f.dir < 0 ? f.x > -f.len * 1.5 : f.x < W + f.len * 1.5)));
      if (fish.length < Math.max(8, Math.round(W / 60))) spawn();

      for (const b of bolts) {
        const steps = 3; // small steps, so a fast bolt can't jump over a small fish
        for (let i = 0; i < steps && !b.done; i++) {
          b.x += (Math.cos(b.a) * b.v * dt) / steps; b.y += (Math.sin(b.a) * b.v * dt) / steps;
          const hit = st && fish.find((f) => !f.busy && !f.dead && Math.abs(b.x - f.x) < f.len * 0.46 && Math.abs(b.y - f.sy) < f.len * 0.26 + 5);
          if (hit) { b.done = true; hit.y = hit.sy - Math.sin(hit.t * 1.3) * hit.amp; strike(hit); }
        }
        if (b.x < -30 || b.x > W + 30 || b.y < -30) b.done = true;
        g.save(); g.translate(b.x, b.y); g.rotate(b.a);
        const tr = g.createLinearGradient(-70, 0, 0, 0); tr.addColorStop(0, 'rgba(255,255,255,0)'); tr.addColorStop(1, 'rgba(255,255,255,.55)');
        g.fillStyle = tr; g.fillRect(-70, -2, 70, 4);
        g.fillStyle = '#f4fbfd'; g.fillRect(-20, -2, 26, 4); g.beginPath(); g.moveTo(16, 0); g.lineTo(2, -7); g.lineTo(2, 7); g.fill();
        g.restore();
      }
      bolts = bolts.filter((b) => !b.done);

      for (const n of nets) { // a net snaps open around whatever was hit
        n.t += dt * 2.6; const k = Math.min(1, n.t), r = n.r * fx.ease.out(k);
        g.save(); g.translate(n.x, n.y); g.globalAlpha = 1 - k; g.strokeStyle = '#eafaff'; g.lineWidth = 2;
        for (let i = 1; i <= 3; i++) { g.beginPath(); g.arc(0, 0, (r * i) / 3, 0, 7); g.stroke(); }
        for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(i * 0.785) * r, Math.sin(i * 0.785) * r); g.stroke(); }
        g.restore();
      }
      nets = nets.filter((n) => n.t < 1);
      drawGun();
      g.textAlign = 'center'; g.lineJoin = 'round';
      for (const f of floats) {
        f.t += dt; const k = f.t / 1.3;
        g.globalAlpha = Math.min(1, (1 - k) * 2.5); g.font = `800 ${f.px * Math.min(1, 0.4 + f.t * 5)}px Georgia, serif`;
        const x = Math.max(60, Math.min(W - 60, f.x)), y = f.y - k * 55;
        g.strokeStyle = 'rgba(3,18,30,.75)'; g.lineWidth = 5; g.strokeText(f.text, x, y); g.fillStyle = f.color; g.fillText(f.text, x, y);
      }
      g.globalAlpha = 1; floats = floats.filter((f) => f.t < 1.3);
      if (!st) { g.font = '700 17px system-ui, sans-serif'; g.fillStyle = 'rgba(234,250,255,.9)'; g.fillText('Press DIVE to load the harpoon gun', W / 2, H - 78 * unit() - 34); }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    // -------------------------------- Controls --------------------------------
    const track = (e) => {
      const r = canvas.getBoundingClientRect();
      pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
      const p = gun();
      aim = Math.max(-Math.PI + 0.12, Math.min(-0.12, Math.atan2(pointer.y - p.y, pointer.x - p.x)));
    };
    canvas.addEventListener('pointermove', track);
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault(); track(e);
      if (!st) { if (!go.disabled) ui.toast('Press DIVE first to load your harpoons.', { icon: '🎯' }); return; }
      try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      holding = true; fire();
    });
    const release = () => { holding = false; };
    canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release); window.addEventListener('blur', release);

    go.addEventListener('click', async () => {
      if (st) return;
      go.disabled = true;
      const res = await ctx.play('fish', 'start', { bet: bet.get() }).catch(() => null);
      if (!res) { go.disabled = false; return; }
      st = { bet: res.bet, left: res.left }; won = 0; haul.textContent = '0';
      sound.whoosh(); setHud(); syncPer();
    });
    setHud();
    resync(); // pick up an unfinished dive
    return () => { alive = false; ro.disconnect(); window.removeEventListener('blur', release); };
  },
};
