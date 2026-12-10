import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';

const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const color = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');
const CHIPS = [[10, '#2563eb'], [50, '#16a34a'], [100, '#111827'], [500, '#7c3aed'], [1000, '#ca8a04'], [5000, '#dc2626']];

export default {
  id: 'roulette', name: 'Roulette', icon: '🎡', tag: 'EUROPEAN',
  desc: 'Single-zero European wheel. Bet numbers, colours, dozens and more.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    let chip = Number(localStorage.getItem('vc_roul_chip')) || 100;
    let bets = new Map(); // key -> {type, value, amount}
    let order = []; // undo stack of keys
    let lastBets = null;
    let busy = false;
    let rot = 0;

    controls.append(html(`<div>
      <label class="field"><span>Chip value</span></label>
      <div class="chip-select">${CHIPS.map(([v, c]) => `<button data-v="${v}" style="background:${c}" class="${v === chip ? 'on' : ''}">${v >= 1000 ? v / 1000 + 'K' : v}</button>`).join('')}</div>
      <div class="info-line">Total bet <b id="total">0</b></div>
      <div class="row" style="margin:12px 0"><button class="btn btn-sm grow" id="undo">↶ Undo</button><button class="btn btn-sm grow" id="clear">✕ Clear</button><button class="btn btn-sm grow" id="dbl">2× Double</button><button class="btn btn-sm grow" id="rebet">⟳ Rebet</button></div>
      <button class="btn btn-primary btn-block" id="spin">SPIN</button>
      <p class="muted" style="font-size:.8rem">Payouts: number 35:1 · dozen/column 2:1 · red/black, odd/even, 1–18/19–36 1:1. Zero loses all outside bets.</p></div>`));

    // Board
    const cells = [];
    cells.push(`<div class="cell green" data-k="straight:0" style="grid-row:1/4;grid-column:1">0</div>`);
    for (let col = 0; col < 12; col++) {
      for (let row = 0; row < 3; row++) {
        const n = col * 3 + (3 - row);
        cells.push(`<div class="cell ${color(n)}" data-k="straight:${n}" style="grid-row:${row + 1};grid-column:${col + 2}">${n}</div>`);
      }
    }
    for (let row = 0; row < 3; row++) cells.push(`<div class="cell out" data-k="column:${3 - row}" style="grid-row:${row + 1};grid-column:14">2:1</div>`);
    for (let d = 0; d < 3; d++) cells.push(`<div class="cell out" data-k="dozen:${d + 1}" style="grid-row:4;grid-column:${2 + d * 4}/${6 + d * 4}">${d * 12 + 1}–${d * 12 + 12}</div>`);
    [['low', '1–18'], ['even', 'EVEN'], ['red', '◆ RED'], ['black', '◆ BLACK'], ['odd', 'ODD'], ['high', '19–36']].forEach(([k, l], i) => {
      cells.push(`<div class="cell ${k === 'red' ? 'red' : k === 'black' ? 'black' : 'out'}" data-k="${k}" style="grid-row:5;grid-column:${2 + i * 2}/${4 + i * 2}">${l}</div>`);
    });

    stage.append(html(`<div style="width:100%">
      <div class="roulette-top">
        <div class="wheel-wrap"><div class="pointer"></div><canvas width="600" height="600"></canvas><div class="wheel-center" id="center">?</div></div>
        <div><h3 class="muted" style="font-size:.8rem;letter-spacing:2px">LAST RESULTS</h3><div class="pills" id="hist" style="justify-content:flex-start;max-width:240px"></div></div>
      </div>
      <div class="board-scroll"><div class="board">${cells.join('')}</div></div></div>`));

    // Draw wheel
    const canvas = $('canvas', stage);
    const g = canvas.getContext('2d');
    const seg = (Math.PI * 2) / 37;
    const R = 300;
    g.translate(R, R);
    WHEEL.forEach((n, i) => {
      const a0 = -Math.PI / 2 + i * seg - seg / 2;
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, a0, a0 + seg); g.closePath();
      g.fillStyle = n === 0 ? '#15803d' : RED.has(n) ? '#b91c1c' : '#18181b'; g.fill();
      g.strokeStyle = '#d4a63a'; g.lineWidth = 2; g.stroke();
      g.save(); g.rotate(i * seg); g.fillStyle = '#fff'; g.font = 'bold 26px system-ui'; g.textAlign = 'center'; g.fillText(String(n), 0, -R + 36); g.restore();
    });
    g.beginPath(); g.arc(0, 0, R * 0.68, 0, Math.PI * 2); g.fillStyle = '#3b2410'; g.fill();

    const total = () => [...bets.values()].reduce((a, b) => a + b.amount, 0);
    function renderChips() {
      $$('.chip-on', stage).forEach((c) => c.remove());
      for (const [k, b] of bets) {
        const cell = stage.querySelector(`[data-k="${k}"]`);
        if (cell) cell.append(html(`<span class="chip-on">${b.amount >= 1000 ? (b.amount / 1000).toFixed(b.amount % 1000 ? 1 : 0) + 'K' : b.amount}</span>`));
      }
      $('#total', controls).textContent = fmt(total()) + ' ' + ctx.cur;
    }
    function addBet(k, amount) {
      const [type, v] = k.split(':');
      const cur = bets.get(k) || { type, value: v === undefined ? undefined : Number(v), amount: 0 };
      cur.amount += amount;
      bets.set(k, cur);
      order.push([k, amount]);
    }

    $('.board', stage).addEventListener('click', (e) => {
      const cell = e.target.closest('.cell');
      if (!cell || busy) return;
      if (total() + chip > ctx.balance()) { ui.toast('Not enough balance for that chip.', { icon: '⚠️', type: 'error' }); return; }
      addBet(cell.dataset.k, chip);
      sound.chip();
      renderChips();
    });
    $$('.chip-select button', controls).forEach((b) => b.addEventListener('click', () => {
      chip = Number(b.dataset.v); localStorage.setItem('vc_roul_chip', chip); sound.click();
      $$('.chip-select button', controls).forEach((x) => x.classList.toggle('on', x === b));
    }));
    $('#undo', controls).addEventListener('click', () => {
      const last = order.pop();
      if (!last) return;
      const b = bets.get(last[0]);
      b.amount -= last[1];
      if (b.amount <= 0) bets.delete(last[0]);
      sound.click(); renderChips();
    });
    $('#clear', controls).addEventListener('click', () => { bets.clear(); order = []; sound.click(); renderChips(); });
    $('#dbl', controls).addEventListener('click', () => {
      if (total() * 2 > ctx.balance()) return ui.toast('Not enough balance to double.', { icon: '⚠️', type: 'error' });
      for (const [k, b] of [...bets]) addBet(k, b.amount);
      sound.chip(); renderChips();
    });
    $('#rebet', controls).addEventListener('click', () => {
      if (!lastBets) return;
      bets.clear(); order = [];
      for (const [k, b] of lastBets) addBet(k, b.amount);
      sound.chip(); renderChips();
    });

    $('#spin', controls).addEventListener('click', async () => {
      if (busy) return;
      if (!bets.size) return ui.toast('Place a chip on the board first.', { icon: '🎡' });
      busy = true;
      $('#spin', controls).disabled = true;
      $$('.cell.hit', stage).forEach((c) => c.classList.remove('hit'));
      const payload = [...bets.values()].map((b) => ({ type: b.type, value: b.value, amount: b.amount }));
      const res = await ctx.play('roulette', 'spin', { bets: payload }).catch(() => null);
      if (!res) { busy = false; $('#spin', controls).disabled = false; return; }
      lastBets = new Map([...bets].map(([k, b]) => [k, { ...b }]));
      sound.spin();
      const center = $('#center', stage);
      center.className = 'wheel-center';
      center.textContent = '…';
      const idx = WHEEL.indexOf(res.number);
      const target = 360 - idx * (360 / 37);
      rot = rot - (rot % 360) + 360 * 6 + target;
      canvas.style.transition = 'transform 4.5s cubic-bezier(.12,.7,.2,1)';
      canvas.style.transform = `rotate(${rot}deg)`;
      const ticker = setInterval(sound.tick, 120);
      await sleep(4600);
      clearInterval(ticker);
      center.textContent = res.number;
      center.classList.add(res.color);
      const hit = stage.querySelector(`[data-k="straight:${res.number}"]`);
      hit && hit.classList.add('hit');
      ui.pill($('#hist', stage), res.number, res.color === 'red' ? 'r' : res.color === 'green' ? 'g' : '', 14);
      ui.showBanner(banner, res, ctx.cur, `${res.number} ${res.color.toUpperCase()}`);
      ctx.settle(res);
      bets.clear(); order = [];
      renderChips();
      busy = false;
      $('#spin', controls).disabled = false;
    });
    renderChips();
  },
};
