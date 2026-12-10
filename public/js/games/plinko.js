import * as ui from '../ui.js';
import { $, $$, html } from '../ui.js';
import { sound } from '../sound.js';

export default {
  id: 'plinko', name: 'Plinko', icon: '🔻', tag: 'UP TO 170x',
  desc: 'Drop balls through the pegs. Edges pay big.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    const TABLES = ctx.config.games.plinko;
    const ROWS = ctx.config.games.plinkoRows;
    let risk = localStorage.getItem('vc_plinko_risk') || 'medium';
    const balls = [];
    let pending = 0;
    let alive = true;
    const flash = new Map(); // slot -> time

    const bet = ui.betControl('plinko', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Risk</span><div class="seg" id="risk"><button data-r="low">Low</button><button data-r="medium">Medium</button><button data-r="high">High</button></div></label>
      <button class="btn btn-primary btn-block" id="drop">DROP BALL</button>
      <p class="muted" style="font-size:.8rem">You can drop several balls at once. Risk can be changed when no balls are in play.</p></div>`));
    stage.append(html(`<div style="width:100%;display:flex;flex-direction:column;align-items:center"><canvas class="plinko-canvas"></canvas><div class="pills" id="hist"></div></div>`));

    const canvas = $('canvas', stage);
    const g = canvas.getContext('2d');
    let W = 0, H = 0, s = 0, vs = 0, top = 0, dpr = 1;

    function resize() {
      dpr = Math.min(2, devicePixelRatio || 1);
      W = Math.min(720, canvas.parentElement.clientWidth);
      H = W * 0.86;
      canvas.width = W * dpr; canvas.height = H * dpr;
      canvas.style.height = H + 'px';
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      s = W / (ROWS + 3);
      vs = (H - 80) / (ROWS + 0.5);
      top = 30;
    }
    const pegX = (row, k) => W / 2 + (k - (row + 2) / 2) * s;
    const pegY = (row) => top + row * vs;
    const slotX = (i) => W / 2 + (i - ROWS / 2) * s;
    const slotY = () => top + ROWS * vs - vs * 0.15;

    function colorFor(m) {
      if (m >= 10) return '#f59e0b';
      if (m >= 2) return '#d97706';
      if (m >= 1) return '#7c3aed';
      return '#4c1d95';
    }

    function draw(now) {
      g.clearRect(0, 0, W, H);
      // pegs
      g.fillStyle = '#e9ddff';
      for (let r = 0; r < ROWS; r++) for (let k = 0; k < r + 3; k++) {
        g.beginPath(); g.arc(pegX(r, k), pegY(r), Math.max(2.5, s * 0.09), 0, Math.PI * 2); g.fill();
      }
      // slots
      const table = TABLES[risk];
      const sw = s * 0.92, sh = Math.max(22, s * 0.7);
      g.font = `800 ${Math.max(9, s * 0.27)}px system-ui`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      table.forEach((m, i) => {
        const x = slotX(i) - sw / 2;
        const f = flash.get(i);
        const bump = f && now - f < 300 ? 6 * (1 - (now - f) / 300) : 0;
        const y = slotY() + bump;
        g.fillStyle = colorFor(m);
        g.beginPath(); g.roundRect ? g.roundRect(x, y, sw, sh, 6) : g.rect(x, y, sw, sh); g.fill();
        g.fillStyle = m >= 1 ? '#1a0f00' : '#e9ddff';
        if (m >= 1 && m < 2) g.fillStyle = '#fff';
        g.fillText(m + (s > 40 ? 'x' : ''), x + sw / 2, y + sh / 2);
      });
      // balls
      const br = Math.max(5, s * 0.2);
      for (const b of balls) {
        const t = (now - b.start) / b.segMs;
        const i = Math.min(Math.floor(t), b.pts.length - 2);
        const f = Math.min(1, t - i);
        const a = b.pts[i], c = b.pts[i + 1];
        const x = a[0] + (c[0] - a[0]) * f;
        const y = a[1] + (c[1] - a[1]) * f * f - Math.sin(Math.PI * f) * vs * 0.35;
        if (i !== b.lastSeg) { b.lastSeg = i; if (i > 0 && i < b.pts.length - 1) sound.peg(); }
        g.fillStyle = '#ff4fa3';
        g.shadowColor = '#ff4fa3'; g.shadowBlur = 12;
        g.beginPath(); g.arc(x, y, br, 0, Math.PI * 2); g.fill();
        g.shadowBlur = 0;
        if (t >= b.pts.length - 1 && !b.done) { b.done = true; b.onLand(); }
      }
      for (let i = balls.length - 1; i >= 0; i--) if (balls[i].done) balls.splice(i, 1);
      if (alive) requestAnimationFrame(draw);
    }

    function launch(res) {
      const pts = [[W / 2 + (Math.random() - 0.5) * 4, top - vs * 0.8]];
      let rights = 0;
      for (let r = 0; r < ROWS; r++) {
        pts.push([W / 2 + (rights - r / 2) * s, pegY(r) - s * 0.3]);
        rights += res.path[r];
      }
      pts.push([slotX(res.slot), slotY() + 4]);
      balls.push({
        pts, start: performance.now(), segMs: 150, lastSeg: -1, done: false,
        onLand: () => {
          flash.set(res.slot, performance.now());
          ui.pill($('#hist', stage), res.multiplier + 'x', res.multiplier >= 1 ? (res.multiplier >= 2 ? 'y' : 'g') : 'r', 14);
          if (res.multiplier >= 10) ui.showBanner(banner, res, ctx.cur);
          ctx.settle(res, { effects: res.multiplier >= 2 || res.multiplier < 1 });
          if (res.multiplier >= 1 && res.multiplier < 2) sound.gem();
          pending--;
          syncRisk();
        },
      });
    }

    function syncRisk() {
      $$('#risk button', controls).forEach((b) => { b.classList.toggle('on', b.dataset.r === risk); b.disabled = pending > 0; });
    }
    $('#risk', controls).addEventListener('click', (e) => {
      if (!e.target.dataset.r || pending) return;
      risk = e.target.dataset.r; localStorage.setItem('vc_plinko_risk', risk); sound.click(); syncRisk();
    });

    $('#drop', controls).addEventListener('click', async () => {
      if (pending >= 12) return;
      pending++;
      syncRisk();
      const res = await ctx.play('plinko', 'drop', { bet: bet.get(), risk }).catch(() => null);
      if (!res) { pending--; syncRisk(); return; }
      sound.click();
      launch(res);
    });

    resize();
    const onResize = () => resize();
    window.addEventListener('resize', onResize);
    syncRisk();
    requestAnimationFrame(draw);
    return () => { alive = false; window.removeEventListener('resize', onResize); };
  },
};
