import * as ui from '../ui.js';
import { $, $$, html } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

// Performance notes: the pegs and slots are drawn once to an offscreen canvas; balls use a
// pre-rendered sprite (no per-frame shadow blur); the animation loop sleeps when nothing moves;
// clicks are queued and sent at a steady pace so spam-clicking never hits the server's rate limit.
const SEND_GAP_MS = 140; // ≤ 7 requests/second (server allows 8)
const MAX_BALLS = 25;

export default {
  id: 'plinko', name: 'Plinko', icon: '🔻', tag: 'UP TO 170x',
  desc: 'Drop balls through the pegs. Edges pay big.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    const TABLES = ctx.config.games.plinko;
    const ROWS = ctx.config.games.plinkoRows;
    let risk = localStorage.getItem('vc_plinko_risk') || 'medium';
    const balls = [];
    let inPlay = 0; // queued + in flight + falling
    let queue = 0;
    let sending = false;
    let alive = true;
    let auto = 0;
    const flash = new Map(); // slot -> time
    const pegs = []; // pegs lit by a recent hit: { x, y, t }

    const bet = ui.betControl('plinko', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Risk</span><div class="seg" id="risk"><button data-r="low">Low</button><button data-r="medium">Medium</button><button data-r="high">High</button></div></label>
      <button class="btn btn-primary btn-block" id="drop">DROP BALL</button>
      <div class="row" style="margin-top:8px;gap:8px"><button class="btn btn-sm grow" id="auto10">Auto ×10</button><button class="btn btn-sm grow" id="stop" disabled>Stop</button></div>
      <div class="info-line" style="margin-top:8px">Balls in play <b id="inplay">0</b></div>
      <p class="muted" style="font-size:.8rem">Click as fast as you like: extra balls wait in line and drop in order. Risk can be changed when no balls are in play. Space = drop.</p></div>`));
    stage.append(html(`<div style="width:100%;display:flex;flex-direction:column;align-items:center"><canvas class="plinko-canvas"></canvas><div class="pills" id="hist"></div></div>`));

    const canvas = $('canvas:not(.amb)', stage);
    const g = canvas.getContext('2d');
    const board = document.createElement('canvas');
    const bg = board.getContext('2d');
    const sprite = document.createElement('canvas');
    let W = 0, H = 0, s = 0, vs = 0, top = 0, dpr = 1, br = 6;

    const pegX = (row, k) => W / 2 + (k - (row + 2) / 2) * s;
    const pegY = (row) => top + row * vs;
    const slotX = (i) => W / 2 + (i - ROWS / 2) * s;
    const slotY = () => top + ROWS * vs - vs * 0.15;
    const colorFor = (m) => (m >= 10 ? ['#fff0b8', '#f0ae2c', '#8f5a0c'] : m >= 2 ? ['#ffc27a', '#e2701f', '#7d3208'] : m >= 1 ? ['#f0758c', '#b8274a', '#5f0e24'] : ['#9c5270', '#6a1f3c', '#330a1c']);

    function drawSlot(c, i, m, bump) {
      const sw = s * 0.92, sh = Math.max(22, s * 0.7);
      const x = slotX(i) - sw / 2, y = slotY() + bump;
      const box = (yy, hh, fill) => { c.fillStyle = fill; c.beginPath(); c.roundRect ? c.roundRect(x, yy, sw, hh, 7) : c.rect(x, yy, sw, hh); c.fill(); };
      const [hi, mid, lo] = colorFor(m);
      // A lacquered key: dark side below, bright top edge, soft gradient face.
      box(y + 4, sh, lo);
      const face = c.createLinearGradient(0, y, 0, y + sh); face.addColorStop(0, hi); face.addColorStop(0.18, mid); face.addColorStop(1, mid);
      box(y, sh, face);
      c.fillStyle = m >= 2 ? '#2a1200' : '#fff';
      c.fillText(m + (s > 40 ? 'x' : ''), x + sw / 2, y + sh / 2);
    }
    function setFont(c) { c.font = `800 ${Math.max(9, s * 0.27)}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; }

    function buildBoard() {
      board.width = canvas.width; board.height = canvas.height;
      bg.setTransform(dpr, 0, 0, dpr, 0, 0);
      bg.clearRect(0, 0, W, H);
      // Polished brass pegs, each with a shadow and a highlight.
      const pr = Math.max(3, s * 0.115);
      const peg = document.createElement('canvas'), ps = Math.ceil(pr * 4 * dpr);
      peg.width = peg.height = ps;
      const q = peg.getContext('2d'); q.setTransform(dpr, 0, 0, dpr, 0, 0);
      q.fillStyle = 'rgba(0,0,0,.38)'; q.beginPath(); q.ellipse(pr * 2 + pr * 0.35, pr * 2 + pr * 0.85, pr * 1.05, pr * 0.8, 0.4, 0, Math.PI * 2); q.fill();
      const pg = q.createRadialGradient(pr * 1.65, pr * 1.55, 0, pr * 2, pr * 2, pr); pg.addColorStop(0, '#ffffff'); pg.addColorStop(0.35, '#ffe9b8'); pg.addColorStop(0.75, '#d39b3c'); pg.addColorStop(1, '#7a4a10');
      q.fillStyle = pg; q.beginPath(); q.arc(pr * 2, pr * 2, pr, 0, Math.PI * 2); q.fill();
      for (let r = 0; r < ROWS; r++) for (let k = 0; k < r + 3; k++) bg.drawImage(peg, pegX(r, k) - pr * 2, pegY(r) - pr * 2, pr * 4, pr * 4);
      setFont(bg);
      TABLES[risk].forEach((m, i) => drawSlot(bg, i, m, 0));
      // Glowing ball sprite, rendered once.
      br = Math.max(6, s * 0.235);
      const size = Math.ceil((br + 10) * 2 * dpr);
      sprite.width = sprite.height = size;
      const sg = sprite.getContext('2d');
      sg.setTransform(dpr, 0, 0, dpr, 0, 0);
      sg.shadowColor = '#ffb84a'; sg.shadowBlur = 12; sg.fillStyle = '#ffc74f';
      sg.beginPath(); sg.arc(br + 10, br + 10, br, 0, Math.PI * 2); sg.fill();
      sg.shadowBlur = 0;
      const bb = sg.createRadialGradient(br * 0.62 + 10, br * 0.55 + 10, 0, br + 10, br + 10, br); bb.addColorStop(0, '#fffdf0'); bb.addColorStop(0.35, '#ffdf7e'); bb.addColorStop(0.8, '#d8912a'); bb.addColorStop(1, '#7d4a09');
      sg.fillStyle = bb; sg.beginPath(); sg.arc(br + 10, br + 10, br, 0, Math.PI * 2); sg.fill();
    }

    function resize() {
      dpr = Math.min(1.5, devicePixelRatio || 1);
      W = Math.min(720, canvas.parentElement.clientWidth);
      H = W * 0.86;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.height = H + 'px';
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      s = W / (ROWS + 3);
      vs = (H - 80) / (ROWS + 0.5);
      top = 30;
      buildBoard();
      pegs.length = 0;
      for (const b of balls) { b.pts = pathFor(b.res); b.trail.length = 0; }
      kick();
    }

    let lastPeg = 0;
    const pegSound = (now) => { if (now - lastPeg > 35) { lastPeg = now; sound.peg(); } };

    let running = false;
    function kick() { if (!running && alive) { running = true; requestAnimationFrame(draw); } }
    function draw(now) {
      if (!alive) { running = false; return; }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(board, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Slots that were just hit bounce.
      if (flash.size) {
        setFont(g);
        for (const [i, f] of flash) {
          const k = (now - f) / 300;
          if (k >= 1) { flash.delete(i); continue; }
          const sw = s * 0.92, sh = Math.max(22, s * 0.7);
          g.clearRect(slotX(i) - sw / 2 - 1, slotY() - 1, sw + 2, sh + 14);
          drawSlot(g, i, TABLES[risk][i], 6 * (1 - k));
        }
      }
      for (let i = pegs.length - 1; i >= 0; i--) {
        const k = (now - pegs[i].t) / 380;
        if (k >= 1) { pegs.splice(i, 1); continue; }
        g.globalAlpha = (1 - Math.max(0, k)) * 0.9; g.fillStyle = '#ffe9a8';
        g.beginPath(); g.arc(pegs[i].x, pegs[i].y, Math.max(3, s * 0.1) * (1 + Math.max(0, k) * 1.6), 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
      const off = br + 10;
      for (const b of balls) {
        const t = (now - b.start) / b.segMs;
        const i = Math.max(0, Math.min(Math.floor(t), b.pts.length - 2));
        const f = Math.max(0, Math.min(1, t - i));
        const a = b.pts[i], c = b.pts[i + 1];
        const x = a[0] + (c[0] - a[0]) * f;
        const y = a[1] + (c[1] - a[1]) * f * f - Math.sin(Math.PI * f) * vs * 0.35;
        if (i !== b.lastSeg) { b.lastSeg = i; if (i > 0 && i < b.pts.length - 1) { pegSound(now); pegs.push({ x: a[0], y: a[1] + s * 0.3, t: now }); } }
        if (!fx.reduced()) {
          b.trail.push(x, y); if (b.trail.length > 16) b.trail.splice(0, 2);
          g.fillStyle = '#ffb84a';
          for (let j = 0; j < b.trail.length - 2; j += 2) { const q = (j + 2) / b.trail.length; g.globalAlpha = q * 0.3; g.beginPath(); g.arc(b.trail[j], b.trail[j + 1], br * q * 0.9, 0, Math.PI * 2); g.fill(); }
          g.globalAlpha = 1;
        }
        g.drawImage(sprite, x - off, y - off, sprite.width / dpr, sprite.height / dpr);
        if (t >= b.pts.length - 1 && !b.done) { b.done = true; b.onLand(); }
      }
      for (let i = balls.length - 1; i >= 0; i--) if (balls[i].done) balls.splice(i, 1);
      if (balls.length || flash.size || pegs.length) requestAnimationFrame(draw);
      else running = false;
    }

    // Ball path in pixels. Rebuilt on resize so balls in the air stay on the pegs.
    function pathFor(res) {
      const pts = [[W / 2 + (Math.random() - 0.5) * 4, top - vs * 0.8]];
      let rights = 0;
      for (let r = 0; r < ROWS; r++) {
        pts.push([W / 2 + (rights - r / 2) * s, pegY(r) - s * 0.3]);
        rights += res.path[r];
      }
      pts.push([slotX(res.slot), slotY() + 4]);
      return pts;
    }
    function launch(res) {
      balls.push({
        res, trail: [], pts: pathFor(res), start: performance.now(), segMs: 150, lastSeg: -1, done: false,
        onLand: () => {
          flash.set(res.slot, performance.now());
          if (res.multiplier >= 2) {
            const r = canvas.getBoundingClientRect();
            fx.burst(r.left + slotX(res.slot), r.top + slotY(), { n: Math.min(46, 14 + res.multiplier * 2), speed: 420, angle: -Math.PI / 2, spread: 1.8 });
            if (res.multiplier >= 10) fx.ring(r.left + slotX(res.slot), r.top + slotY() + 10, { r: 150, w: 10 });
          }
          ui.pill($('#hist', stage), res.multiplier + 'x', res.multiplier >= 1 ? (res.multiplier >= 2 ? 'y' : 'g') : 'r', 14);
          if (res.multiplier >= 10) ui.showBanner(banner, res, ctx.cur);
          // Many balls land close together: keep the sound/confetti for the notable ones.
          ctx.settle(res, { effects: res.multiplier >= 2 });
          if (res.multiplier >= 1 && res.multiplier < 2) sound.gem();
          inPlay--;
          sync();
        },
      });
      kick();
    }

    function sync() {
      $$('#risk button', controls).forEach((b) => { b.classList.toggle('on', b.dataset.r === risk); b.disabled = inPlay > 0; });
      $('#inplay', controls).textContent = inPlay + (queue ? ` (${queue} waiting)` : '');
      $('#drop', controls).disabled = inPlay >= MAX_BALLS;
      $('#stop', controls).disabled = !auto && !queue;
      $('#auto10', controls).disabled = auto > 0;
    }

    async function pump() {
      if (sending) return;
      sending = true;
      while (queue > 0 && alive) {
        if (auto) auto--;
        queue--;
        const t0 = performance.now();
        const res = await ctx.play('plinko', 'drop', { bet: bet.get(), risk }).catch(() => null);
        if (!res) { // out of money or an error: drop the rest of the line
          inPlay -= 1 + queue; queue = 0; auto = 0; sync(); break;
        }
        sound.click();
        launch(res);
        sync();
        const wait = SEND_GAP_MS - (performance.now() - t0);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      }
      sending = false;
      sync();
    }

    function drop() {
      if (inPlay >= MAX_BALLS) return;
      if (bet.get() * (queue + 1) > ctx.balance()) { if (!queue) ui.toast('Not enough balance for another ball.', { icon: '⚠️', type: 'error' }); return; }
      inPlay++; queue++;
      sync();
      pump();
    }

    $('#risk', controls).addEventListener('click', (e) => {
      if (!e.target.dataset.r || inPlay) return;
      risk = e.target.dataset.r; localStorage.setItem('vc_plinko_risk', risk); sound.click(); buildBoard(); kick(); sync();
    });
    $('#drop', controls).addEventListener('click', drop);
    $('#auto10', controls).addEventListener('click', () => {
      const n = Math.min(10, MAX_BALLS - inPlay, Math.floor(ctx.balance() / Math.max(1, bet.get())));
      if (n <= 0) return ui.toast('Not enough balance for that.', { icon: '⚠️', type: 'error' });
      auto = n; inPlay += n; queue += n; sync(); pump();
    });
    $('#stop', controls).addEventListener('click', () => { inPlay -= queue; queue = 0; auto = 0; sync(); });
    const onKey = (e) => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); drop(); } };
    document.addEventListener('keydown', onKey);

    resize();
    let rt = 0;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(resize, 120); };
    window.addEventListener('resize', onResize);
    sync();
    return () => { alive = false; queue = 0; window.removeEventListener('resize', onResize); document.removeEventListener('keydown', onKey); };
  },
};
