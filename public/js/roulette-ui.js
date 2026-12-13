// Shared roulette wheel + betting board (used by solo Roulette and Live Roulette).
import { $, $$, html, fmt } from './ui.js';
import { sound } from './sound.js';
import * as fx from './fx.js';

export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const color = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');
export const CHIPS = [[10, '#2563eb'], [50, '#16a34a'], [100, '#20222c'], [500, '#7c3aed'], [1000, '#ca8a04'], [5000, '#dc2626'], [50000, '#0e7490'], [500000, '#be185d']];
export const chipColor = (v) => ([...CHIPS].reverse().find(([n]) => v >= n) || CHIPS[0])[1];
export const chipLabel = (v) => (v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'K' : String(v));

export function chipSelector(storageKey, onChange) {
  let chip = Number(localStorage.getItem(storageKey)) || 100;
  const el = html(`<div class="chip-select">${CHIPS.map(([v, c]) => `<button data-v="${v}" style="--c:${c}" class="${v === chip ? 'on' : ''}"><b>${chipLabel(v)}</b></button>`).join('')}</div>`);
  $$('button', el).forEach((b) => b.addEventListener('click', () => {
    chip = Number(b.dataset.v);
    localStorage.setItem(storageKey, chip);
    $$('button', el).forEach((x) => x.classList.toggle('on', x === b));
    onChange && onChange(chip);
  }));
  return { el, get: () => chip };
}

export function boardHtml() {
  const cells = [`<div class="cell green" data-k="straight:0" style="grid-row:1/4;grid-column:1">0</div>`];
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
  return `<div class="board-scroll"><div class="board">${cells.join('')}</div></div>`;
}

export function wheelHtml() {
  return `<div class="wheel-wrap"><div class="pointer"></div><canvas width="600" height="600"></canvas><div class="ball-track"><i class="ball" hidden></i></div><div class="wheel-center">?</div></div>`;
}

// Draws the wheel into the canvas inside `wrap` and returns a spinner.
export function makeWheel(wrap) {
  const canvas = $('canvas', wrap);
  const center = $('.wheel-center', wrap);
  const g = canvas.getContext('2d');
  const seg = (Math.PI * 2) / 37;
  const R = 300;
  g.translate(R, R);
  const TAU = Math.PI * 2;
  const tint = (a, b, r0, r1) => { const q = g.createRadialGradient(0, 0, r0, 0, 0, r1); q.addColorStop(0, a); q.addColorStop(1, b); return q; };
  const FILL = { green: tint('#0b5a2c', '#26b566', R * 0.6, R), red: tint('#6f0a1c', '#e0233f', R * 0.6, R), black: tint('#08080c', '#3a3a48', R * 0.6, R) };
  WHEEL.forEach((n, i) => {
    const a0 = -Math.PI / 2 + i * seg - seg / 2;
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, a0, a0 + seg); g.closePath();
    g.fillStyle = FILL[color(n)]; g.fill();
    // Number
    g.save(); g.rotate(i * seg); g.fillStyle = '#fff8e6'; g.font = '700 27px Georgia, serif'; g.textAlign = 'center'; g.fillText(String(n), 0, -R + 38); g.restore();
  });
  // The pockets the ball falls into: darker, with a lit floor.
  g.beginPath(); g.arc(0, 0, R * 0.83, 0, TAU); g.arc(0, 0, R * 0.64, 0, TAU, true); g.fillStyle = 'rgba(0,0,0,.42)'; g.fill();
  // Brass frets between the pockets.
  for (let i = 0; i < 37; i++) { g.save(); g.rotate(i * seg + seg / 2); const f = g.createLinearGradient(-2.5, 0, 2.5, 0); f.addColorStop(0, '#8a5817'); f.addColorStop(0.5, '#fff0bd'); f.addColorStop(1, '#8a5817'); g.fillStyle = f; g.fillRect(-1.8, -R, 3.6, R * 0.37); g.restore(); }
  for (const [r, w] of [[0.985, 9], [0.83, 4], [0.64, 8]]) { g.beginPath(); g.arc(0, 0, R * r, 0, TAU); g.lineWidth = w; g.strokeStyle = '#d9a441'; g.stroke(); g.lineWidth = 1.5; g.strokeStyle = '#fff0bd'; g.stroke(); }
  // Polished wood cone with inlaid rays.
  g.beginPath(); g.arc(0, 0, R * 0.63, 0, TAU); g.fillStyle = tint('#8a4a1c', '#3a1a08', 0, R * 0.63); g.fill();
  for (let i = 0; i < 24; i++) { g.save(); g.rotate((i / 24) * TAU); g.fillStyle = i % 2 ? 'rgba(255,214,140,.10)' : 'rgba(0,0,0,.14)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(-R * 0.082, -R * 0.62); g.lineTo(R * 0.082, -R * 0.62); g.fill(); g.restore(); }
  for (let i = 0; i < 4; i++) { g.save(); g.rotate((i / 4) * TAU + 0.4); g.fillStyle = '#e8b64c'; g.beginPath(); g.moveTo(-9, 0); g.lineTo(-5, -R * 0.5); g.arc(0, -R * 0.52, 13, Math.PI * 0.75, Math.PI * 0.25); g.lineTo(9, 0); g.fill(); g.fillStyle = '#fff3c9'; g.beginPath(); g.arc(-3, -R * 0.53, 4, 0, TAU); g.fill(); g.restore(); }
  let rot = 0;
  const track = $('.ball-track', wrap);
  const ball = $('.ball', wrap);
  const pointer = $('.pointer', wrap);
  return {
    // The wheel turns one way, the ball races the other way along the rim, then drops and
    // bounces into the winning pocket, which ends up under the pointer.
    async spinTo(n, ms = 4500) {
      center.className = 'wheel-center';
      center.textContent = '…';
      const idx = WHEEL.indexOf(n);
      const from = rot % 360;
      rot = 360 * 5 + (360 - idx * (360 / 37));
      ball.hidden = false;
      const ballDone = fx.tween(ms, (e, k) => {
        track.style.transform = `rotate(${-360 * 9 * (1 - e)}deg)`;
        // Rim -> pocket, with three shrinking bounces.
        const d = Math.max(0, (k - 0.6) / 0.4);
        const drop = d <= 0 ? 0 : 1 - Math.abs(Math.cos(d * Math.PI * 3.5)) * Math.pow(1 - d, 1.6);
        ball.style.top = (1.2 + drop * 12.3) + '%';
      }, fx.ease.out);
      await Promise.all([ballDone, fx.spin(canvas, from, rot, ms, { seg: 360 / 37, onTick: () => { sound.tick(); fx.replay(pointer, 'flap', 90); } })]);
    },
    show(n) {
      center.textContent = n === null || n === undefined ? '?' : n;
      center.className = 'wheel-center' + (n === null || n === undefined ? '' : ' ' + color(n));
    },
  };
}

// Tracks chips placed on a board. bets: Map key -> {type, value, amount}
export function chipTracker(board, totalEl, cur) {
  const bets = new Map();
  let order = [];
  const total = () => [...bets.values()].reduce((a, b) => a + b.amount, 0);
  let shown = new Map();
  function render() {
    $$('.chip-on', board).forEach((c) => c.remove());
    for (const [k, b] of bets) {
      const cell = board.querySelector(`[data-k="${k}"]`);
      if (cell) cell.append(html(`<span class="chip-on ${shown.get(k) === b.amount ? 'still' : ''}" style="--c:${chipColor(b.amount)}"><b>${chipLabel(b.amount)}</b></span>`));
    }
    shown = new Map([...bets].map(([k, b]) => [k, b.amount]));
    if (totalEl) totalEl.textContent = fmt(total()) + ' ' + cur;
  }
  function add(k, amount) {
    const [type, v] = k.split(':');
    const b = bets.get(k) || { type, value: v === undefined ? undefined : Number(v), amount: 0 };
    b.amount += amount;
    bets.set(k, b);
    order.push([k, amount]);
  }
  return {
    bets, total, render, add,
    undo() { const last = order.pop(); if (!last) return; const b = bets.get(last[0]); b.amount -= last[1]; if (b.amount <= 0) bets.delete(last[0]); render(); },
    clear() { bets.clear(); order = []; render(); },
    payload: () => [...bets.values()].map((b) => ({ type: b.type, value: b.value, amount: b.amount })),
    snapshot: () => new Map([...bets].map(([k, b]) => [k, { ...b }])),
    load(snap) { bets.clear(); order = []; for (const [k, b] of snap) add(k, b.amount); render(); },
  };
}
