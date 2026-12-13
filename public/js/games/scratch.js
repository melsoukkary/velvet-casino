import * as ui from '../ui.js';
import { $, html, esc } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';
import { symbol } from '../sprites.js';

export default {
  id: 'scratch', name: 'Scratch Cards', icon: '🎟️', tag: 'UP TO 100x',
  desc: 'Buy a card and scratch it off. Find three matching symbols to win.',
  mount(view, ctx) {
    const PRIZES = ctx.config.games.scratch;
    const { controls, stage, banner } = ui.gameShell(view, this);
    let res = null; // card waiting to be revealed
    let revealed = true;

    const bet = ui.betControl('scratch', ctx, { label: 'Card price' });
    controls.append(bet.el);
    controls.append(html(`<div>
      <button class="btn btn-primary btn-block" id="buy">BUY CARD</button>
      <button class="btn btn-block" id="all" style="margin-top:8px" disabled>Reveal all</button>
      <h3 style="margin-top:18px">Prizes</h3>
      <table class="paytable">${PRIZES.map((p) => `<tr data-s="${esc(p.sym)}"><td>${symbol(p.sym).repeat(3)}</td><td>${p.mult}x</td></tr>`).join('')}</table>
      <p class="muted" style="font-size:.8rem">Drag across the silver coating to scratch. Each card can only win once.</p></div>`));
    stage.append(html(`<div class="scratch-card" id="card">
      <div class="scratch-title">Velvet Scratch</div>
      <div class="scratch-area"><div class="scratch-grid" id="grid">${'<div class="sc-cell">?</div>'.repeat(9)}</div><canvas id="coat"></canvas></div>
      <div class="scratch-foot muted" id="hint">Buy a card to start</div></div>`));

    const buy = $('#buy', controls);
    const all = $('#all', controls);
    const grid = $('#grid', stage);
    const canvas = $('#coat', stage);
    const g = canvas.getContext('2d');
    const hint = $('#hint', stage);

    function coat() {
      // Layout size, not getBoundingClientRect: the card is still scaled and tilted by its deal animation here.
      const r = { width: canvas.offsetWidth, height: canvas.offsetHeight };
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.globalCompositeOperation = 'source-over';
      const grad = g.createLinearGradient(0, 0, r.width, r.height);
      [[0, '#8f99a8'], [0.2, '#eef2f7'], [0.38, '#a3adbb'], [0.55, '#f7f9fc'], [0.75, '#98a2b1'], [1, '#dfe5ec']].forEach(([o, c]) => grad.addColorStop(o, c));
      g.fillStyle = grad;
      g.fillRect(0, 0, r.width, r.height);
      g.fillStyle = 'rgba(80,80,90,.35)';
      g.font = '800 15px system-ui';
      g.textAlign = 'center';
      for (let y = 30; y < r.height; y += 46) for (let x = (y / 46) % 2 ? 40 : 80; x < r.width; x += 120) g.fillText('SCRATCH ✦', x, y);
      // Cover the new card instantly. Fading the coating in would show the prizes for a moment.
      canvas.style.transition = 'none';
      canvas.style.opacity = 1;
      void canvas.offsetWidth;
      canvas.style.transition = '';
      canvas.style.pointerEvents = 'auto';
    }

    let drawing = false, last = null, strokes = 0;
    function scratchAt(x, y) {
      g.globalCompositeOperation = 'destination-out';
      g.lineWidth = 38; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath();
      if (last) g.moveTo(last.x, last.y); else g.moveTo(x - 0.1, y);
      g.lineTo(x, y);
      g.stroke();
      last = { x, y };
      const r = canvas.getBoundingClientRect();
      fx.burst(r.left + x, r.top + y, { n: 3, kind: 'dot', colors: ['#d1d5db', '#9ca3af', '#e5e7eb'], speed: 150, size: 2.6, gravity: 900, life: 0.5 });
      if (++strokes % 6 === 0) { sound.scratch(); checkCleared(); }
    }
    function checkCleared() {
      const d = g.getImageData(0, 0, canvas.width, canvas.height).data;
      let clear = 0, n = 0;
      for (let i = 3; i < d.length; i += 4 * 40) { n++; if (d[i] < 40) clear++; }
      if (clear / n > 0.55) reveal();
    }
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    canvas.addEventListener('pointerdown', (e) => { if (revealed) return; drawing = true; last = null; canvas.setPointerCapture(e.pointerId); const p = pos(e); scratchAt(p.x, p.y); });
    canvas.addEventListener('pointermove', (e) => { if (!drawing || revealed) return; const p = pos(e); scratchAt(p.x, p.y); });
    const lift = () => { if (!drawing) return; drawing = false; last = null; if (!revealed) checkCleared(); };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);

    function reveal() {
      if (revealed || !res) return;
      revealed = true;
      canvas.style.opacity = 0;
      canvas.style.pointerEvents = 'none';
      all.disabled = true;
      buy.disabled = false;
      const cells = [...grid.children];
      if (res.prize) {
        cells.forEach((c, i) => { if (res.cells[i] === res.prize.sym) { c.classList.add('match'); c.style.animationDelay = `${i * 60}ms`; setTimeout(() => fx.pop(c, { n: 18, speed: 320, color: '#f5c542' }), i * 60 + 200); } else c.classList.add('dim'); });
        const row = controls.querySelector(`tr[data-s="${CSS.escape(res.prize.sym)}"]`);
        row && row.classList.add('hl');
        setTimeout(() => row && row.classList.remove('hl'), 2500);
        hint.innerHTML = `<b class="gold">3× ${symbol(res.prize.sym)} · ${res.prize.mult}x!</b>`;
      } else {
        cells.forEach((c) => c.classList.add('dim'));
        hint.textContent = 'No match this time';
      }
      ui.showBanner(banner, res, ctx.cur, res.prize ? `3× ${symbol(res.prize.sym)}` : 'No match');
      ctx.settle(res);
    }

    buy.addEventListener('click', async () => {
      if (!revealed) return;
      buy.disabled = true;
      const r = await ctx.play('scratch', 'buy', { bet: bet.get() }).catch(() => null);
      if (!r) { buy.disabled = false; return; }
      res = r;
      revealed = false;
      grid.innerHTML = r.cells.map((s) => `<div class="sc-cell">${symbol(s)}</div>`).join('');
      $('#card', stage).classList.remove('deal'); void stage.offsetWidth; $('#card', stage).classList.add('deal');
      coat();
      sound.card();
      all.disabled = false;
      hint.textContent = 'Scratch the card! (or tap Reveal all)';
    });
    all.addEventListener('click', () => { sound.flip(); reveal(); });

    requestAnimationFrame(coat);
    const onResize = () => {
      if (canvas.offsetWidth && Math.abs(canvas.offsetWidth * (window.devicePixelRatio || 1) - canvas.width) < 2) return;
      coat(); // an unfinished card gets a fresh coating that fits the new size
      if (revealed && res) { canvas.style.opacity = 0; canvas.style.pointerEvents = 'none'; }
    };
    window.addEventListener('resize', onResize);
    // Leaving mid-card: the result is already decided server-side, so settle it now.
    return () => { window.removeEventListener('resize', onResize); if (!revealed && res) { revealed = true; ctx.settle(res, { effects: false }); } };
  },
};
