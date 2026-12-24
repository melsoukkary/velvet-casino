import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

// A die face as SVG. Ones and fours have red pips, as on traditional Sic Bo dice.
const PIPS = { 1: [[2, 2]], 2: [[1, 1], [3, 3]], 3: [[1, 1], [2, 2], [3, 3]], 4: [[1, 1], [1, 3], [3, 1], [3, 3]], 5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]], 6: [[1, 1], [1, 2], [1, 3], [3, 1], [3, 2], [3, 3]] };
const face = (n, cls = 'sb-face') => `<svg class="${cls}" viewBox="0 0 32 32" aria-hidden="true"><rect x="1.5" y="1.5" width="29" height="29" rx="7"/>${PIPS[n].map(([a, b]) => `<circle cx="${a * 8}" cy="${b * 8}" r="${n === 1 ? 4 : 2.9}" class="${n === 1 || n === 4 ? 'red' : ''}"/>`).join('')}</svg>`;
const keyOf = (b) => b.type + (b.value ?? '');
const x = (m) => `${m}x`;

export default {
  id: 'sicbo', name: 'Sic Bo', icon: '🎲', tag: 'DICE TABLE',
  desc: 'Three dice, one roll. Bet on the total, a number, small or big, or go for a triple.',
  mount(view, ctx) {
    const P = ctx.config.games.sicbo;
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    const bets = new Map(); // key -> { type, value, amount }
    const placed = []; // keys in the order chips went down (for Undo)
    let busy = false;
    let last = JSON.parse(localStorage.getItem('vc_sicbo_last') || 'null');

    const chip = ui.betControl('sicbo', ctx, { label: 'Chip value' });
    controls.append(chip.el);
    controls.append(html(`<div>
      <div class="info-line">Total bet <b id="tot">0</b></div>
      <div class="sb-tools"><button class="btn btn-sm" id="undo">↶ Undo</button><button class="btn btn-sm" id="dbl">2× Double</button><button class="btn btn-sm" id="rebet">↻ Rebet</button><button class="btn btn-sm" id="clear">✕ Clear</button></div>
      <button class="btn btn-primary btn-block" id="roll">ROLL</button>
      <p class="muted" style="font-size:.8rem">Tap a spot to put a chip on it. Payouts include your bet. Small, Big, Odd and Even lose on any triple.</p></div>`));
    const spot = (b, label, sub, mult, cls = '') => `<button class="sb-spot ${cls}" data-type="${b.type}" ${b.value !== undefined ? `data-value="${b.value}"` : ''}>${label}${sub ? `<small>${sub}</small>` : ''}<em>${mult}</em><span class="amt"></span></button>`;
    const totals = Object.keys(P.total).map(Number);
    stage.append(html(`<div class="sb-wrap">
      <div class="sb-dish"><div class="sb-dice">${[1, 2, 3].map((n) => `<div class="sb-die">${face(n)}</div>`).join('')}</div><div class="sb-sum" id="sum">Place your bets</div></div>
      <div class="sb-board">
        <div class="sb-row sb-main">
          ${spot({ type: 'small' }, 'SMALL', '4 to 10', x(P.small))}${spot({ type: 'odd' }, 'ODD', '', x(P.odd))}
          ${spot({ type: 'anytriple' }, 'ANY TRIPLE', '', x(P.anytriple), 'sb-any')}
          ${spot({ type: 'even' }, 'EVEN', '', x(P.even))}${spot({ type: 'big' }, 'BIG', '11 to 17', x(P.big))}
        </div>
        <div class="sb-row sb-triples">${[1, 2, 3, 4, 5, 6].map((n) => spot({ type: 'triple', value: n }, `<span class="sb-trio">${face(n)}${face(n)}${face(n)}</span>`, '', x(P.triple))).join('')}</div>
        <div class="sb-row sb-totals">${totals.map((t) => spot({ type: 'total', value: t }, `<b class="sb-num">${t}</b>`, '', x(P.total[t]))).join('')}</div>
        <div class="sb-row sb-singles">${[1, 2, 3, 4, 5, 6].map((n) => spot({ type: 'single', value: n }, face(n), '', `${x(P.single[1])} · ${x(P.single[2])} · ${x(P.single[3])}`)).join('')}</div>
      </div>
      <div class="pills" id="hist"></div></div>`));

    const total = () => [...bets.values()].reduce((a, b) => a + b.amount, 0);
    function renderBets() {
      $$('.sb-spot', stage).forEach((s) => {
        const b = bets.get(s.dataset.type + (s.dataset.value ?? ''));
        s.querySelector('.amt').textContent = b ? fmt(b.amount) : '';
        s.classList.toggle('has', !!b);
      });
      $('#tot', controls).textContent = fmt(total()) + ' ' + ctx.cur;
      $('#roll', controls).disabled = busy || !bets.size;
      $('#undo', controls).disabled = busy || !placed.length;
      $('#dbl', controls).disabled = busy || !bets.size;
      $('#clear', controls).disabled = busy || !bets.size;
      $('#rebet', controls).disabled = busy || !last;
    }
    function add(type, value, amount) {
      const k = type + (value ?? '');
      if (!bets.has(k) && bets.size >= 40) { ui.toast('That is the most spots for one roll.', { icon: '⚠️', type: 'error' }); return false; }
      const b = bets.get(k) || { type, value: value ?? null, amount: 0 };
      b.amount += amount;
      bets.set(k, b);
      return true;
    }
    const clearHits = () => $$('.sb-spot', stage).forEach((s) => s.classList.remove('hit', 'miss'));

    $('.sb-board', stage).addEventListener('click', (e) => {
      const s = e.target.closest('.sb-spot');
      if (!s || busy) return;
      clearHits();
      const amt = chip.get();
      if (total() + amt > ctx.balance()) return ui.toast('Not enough balance for that chip.', { icon: '⚠️', type: 'error' });
      const value = s.dataset.value === undefined ? null : Number(s.dataset.value);
      if (!add(s.dataset.type, value, amt)) return;
      placed.push([s.dataset.type + (s.dataset.value ?? ''), amt]);
      sound.chip();
      fx.replay(s, 'bump', 300);
      renderBets();
    });
    $('#undo', controls).addEventListener('click', () => {
      const p = placed.pop();
      if (!p) return;
      const b = bets.get(p[0]);
      if (b) { b.amount -= p[1]; if (b.amount <= 0) bets.delete(p[0]); }
      sound.click(); renderBets();
    });
    $('#dbl', controls).addEventListener('click', () => {
      if (total() * 2 > ctx.balance()) return ui.toast('Not enough balance to double.', { icon: '⚠️', type: 'error' });
      for (const [k, b] of bets) { placed.push([k, b.amount]); b.amount *= 2; }
      sound.chip(); renderBets();
    });
    $('#clear', controls).addEventListener('click', () => { bets.clear(); placed.length = 0; clearHits(); sound.click(); renderBets(); });
    $('#rebet', controls).addEventListener('click', () => {
      if (!last) return;
      const need = last.reduce((a, b) => a + b.amount, 0);
      if (need > ctx.balance()) return ui.toast('Not enough balance to repeat that bet.', { icon: '⚠️', type: 'error' });
      bets.clear(); placed.length = 0; clearHits();
      last.forEach((b) => { add(b.type, b.value, b.amount); placed.push([keyOf(b), b.amount]); });
      sound.chip(); renderBets();
    });

    const dieEls = $$('.sb-die', stage);
    async function tumble(final) {
      const rolling = !fx.reduced();
      dieEls.forEach((d) => { d.classList.remove('land'); if (rolling) d.classList.add('rolling'); });
      if (rolling) {
        sound.spin();
        for (let i = 0; i < 10; i++) {
          dieEls.forEach((d) => { d.innerHTML = face(1 + Math.floor(Math.random() * 6)); });
          await sleep(70 + i * 9);
          if (i % 3 === 0) sound.tick();
        }
      }
      dieEls.forEach((d, i) => { d.innerHTML = face(final[i]); d.classList.remove('rolling'); void d.offsetWidth; d.classList.add('land'); });
      sound.card();
    }

    async function roll() {
      if (busy || !bets.size) return;
      busy = true;
      clearHits();
      renderBets();
      const list = [...bets.values()];
      $('#sum', stage).textContent = 'Rolling…';
      const res = await ctx.play('sicbo', 'roll', { bets: list }).catch(() => null);
      if (!res) { busy = false; $('#sum', stage).textContent = 'Place your bets'; renderBets(); return; }
      last = list.map((b) => ({ ...b }));
      localStorage.setItem('vc_sicbo_last', JSON.stringify(last));
      await tumble(res.dice);
      const hits = new Set(res.hits);
      $$('.sb-spot', stage).forEach((s) => {
        const k = s.dataset.type + (s.dataset.value ?? '');
        if (hits.has(k)) s.classList.add('hit');
        else if (bets.has(k)) s.classList.add('miss');
      });
      // Light up what the roll was, even on spots nobody bet on.
      $$('.sb-spot', stage).forEach((s) => {
        const t = s.dataset.type, v = Number(s.dataset.value);
        const lit = t === 'total' ? v === res.sum : t === 'single' ? res.dice.includes(v) : t === 'triple' ? res.triple && res.dice[0] === v
          : t === 'anytriple' ? res.triple : res.triple ? false : t === 'small' ? res.sum <= 10 : t === 'big' ? res.sum >= 11 : t === 'odd' ? res.sum % 2 === 1 : res.sum % 2 === 0;
        s.classList.toggle('lit', lit);
      });
      const label = `${res.dice.join(' · ')} = ${res.sum}${res.triple ? ' · triple!' : res.sum <= 10 ? ' · small' : ' · big'}`;
      $('#sum', stage).textContent = label;
      ui.pill($('#hist', stage), res.triple ? `★${res.dice[0]}` : String(res.sum), res.triple ? 'g' : res.sum <= 10 ? 'y' : 'r', 16);
      if (res.payout > res.bet) fx.pop($('.sb-dice', stage), { n: 34, speed: 420, colors: fx.GOLD });
      ui.showBanner(banner, res, ctx.cur, label);
      ctx.settle(res);
      bets.clear();
      placed.length = 0;
      busy = false;
      renderBets();
    }
    $('#roll', controls).addEventListener('click', roll);
    const onKey = (e) => { if (e.target === document.body && e.code === 'Space') { e.preventDefault(); roll(); } };
    document.addEventListener('keydown', onKey);
    renderBets();
    return () => document.removeEventListener('keydown', onKey);
  },
};
