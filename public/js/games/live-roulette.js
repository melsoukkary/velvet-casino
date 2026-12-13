import * as ui from '../ui.js';
import { $, html, esc, fmt } from '../ui.js';
import { sound } from '../sound.js';
import { live, liveState } from '../live.js';
import { boardHtml, wheelHtml, makeWheel, chipSelector, chipLabel, chipColor, color } from '../roulette-ui.js';
import { attachEmotes } from '../emotes.js';

export default {
  id: 'liveroulette', name: 'Live Roulette', icon: '🌐', tag: 'MULTIPLAYER', live: true,
  desc: 'A shared European table. Place chips before the timer runs out.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    const me = ctx.me().username;
    let alive = true;
    let busy = false;
    const pending = new Map(); // chips not yet sent: key -> amount
    let pendingOrder = [];

    const chips = chipSelector('vc_lroul_chip', () => sound.click());
    controls.append(html(`<label class="field"><span>Chip value</span></label>`), chips.el);
    controls.append(html(`<div>
      <div class="info-line">Unconfirmed chips <b id="pend">0</b></div>
      <div class="info-line">Your bets this round <b id="placed">0</b></div>
      <div class="row" style="margin:12px 0"><button class="btn btn-sm grow" id="undo">↶ Undo</button><button class="btn btn-sm grow" id="clear">✕ Clear</button></div>
      <button class="btn btn-primary btn-block" id="confirm">CONFIRM BETS</button>
      <p class="muted" style="font-size:.8rem">Tap the board to add chips, then confirm before betting closes. You can confirm more chips as many times as you like during a round.</p></div>`));
    stage.append(html(`<div style="width:100%">
      <div class="phase-bar"><div class="phase-fill" id="fill"></div><span id="phase">Connecting…</span></div>
      <div class="roulette-top">${wheelHtml()}
        <div><h3 class="muted" style="font-size:.8rem;letter-spacing:2px">LAST RESULTS</h3><div class="pills" id="hist" style="justify-content:flex-start;max-width:240px"></div></div>
      </div>${boardHtml()}
      <div class="players panel" id="players" style="margin-top:14px"></div></div>`));

    const wheel = makeWheel($('.wheel-wrap', stage));
    const board = $('.board', stage);
    const S = () => liveState.roulette;
    const mine = () => (S() && S().bets ? S().bets.find((b) => b.username === me) : null);
    const pendingTotal = () => [...pending.values()].reduce((a, b) => a + b, 0);

    let shown = new Map();
    function renderChips() {
      board.querySelectorAll('.chip-on').forEach((c) => c.remove());
      const sums = new Map();
      const m = mine();
      if (m) for (const b of m.bets) { const k = b.type + (b.value === null || b.value === undefined ? '' : ':' + b.value); sums.set(k, (sums.get(k) || 0) + b.amount); }
      for (const [k, a] of pending) sums.set(k, (sums.get(k) || 0) + a);
      for (const [k, a] of sums) {
        const cell = board.querySelector(`[data-k="${k}"]`);
        // Chips that were already there don't pop in again.
        if (cell) cell.append(html(`<span class="chip-on ${pending.has(k) ? 'pending' : ''} ${shown.get(k) === a ? 'still' : ''}" style="--c:${chipColor(a)}"><b>${chipLabel(a)}</b></span>`));
      }
      shown = sums;
      $('#pend', controls).textContent = fmt(pendingTotal()) + ' ' + ctx.cur;
      $('#placed', controls).textContent = fmt(m ? m.total : 0) + ' ' + ctx.cur;
      $('#confirm', controls).disabled = busy || !pending.size || !S() || S().phase !== 'betting';
    }
    function renderPlayers() {
      const r = S();
      const bets = (r && r.bets) || [];
      ui.swapList($('#players', stage), `<div class="players-head"><b>${bets.length} player${bets.length === 1 ? '' : 's'} at the table</b><span class="muted">${fmt(bets.reduce((a, b) => a + b.total, 0))} ${esc(ctx.cur)} on the table</span></div>
        ${bets.length ? bets.map((b) => `<div class="player-row ${b.username === me ? 'me' : ''}" data-key="${esc(b.username)}"><span>${ui.who(b, { level: true })}</span><span>${fmt(b.total)}</span>
          <span class="${b.payout === null ? 'muted' : b.payout > b.total ? 'win' : b.payout > 0 ? '' : 'loss'}">${b.payout === null ? '—' : b.payout ? '+' + fmt(b.payout) : 'lost'}</span></div>`).join('')
        : '<div class="muted" style="padding:8px 0">No bets yet this round.</div>'}`);
    }
    function renderHistory() {
      const h = (S() && S().history) || [];
      $('#hist', stage).innerHTML = h.slice(0, 14).map((n) => `<span class="pill ${color(n) === 'red' ? 'r' : color(n) === 'green' ? 'g' : ''}">${n}</span>`).join('');
    }
    const renderAll = () => { renderChips(); renderPlayers(); renderHistory(); };

    function frame() {
      if (!alive) return;
      const r = S();
      if (r && r.receivedAt !== undefined) {
        const left = Math.max(0, r.remaining - (performance.now() - r.receivedAt));
        const fill = $('#fill', stage);
        if (r.phase === 'betting') {
          $('#phase', stage).textContent = `Place your bets · ${(left / 1000).toFixed(1)}s`;
          fill.style.width = (left / 15000) * 100 + '%';
          fill.className = 'phase-fill' + (left < 4000 ? ' warn' : '');
        } else if (r.phase === 'spinning') {
          $('#phase', stage).textContent = 'No more bets · spinning…';
          fill.style.width = '0%';
        } else if (r.phase === 'result') {
          $('#phase', stage).textContent = `Result: ${r.number} ${color(r.number).toUpperCase()} · next round soon`;
        }
      }
      requestAnimationFrame(frame);
    }

    board.addEventListener('click', (e) => {
      const cell = e.target.closest('.cell');
      if (!cell) return;
      if (!S() || S().phase !== 'betting') return ui.toast('Bets are closed. Wait for the next round.', { icon: '⏳' });
      if (pendingTotal() + chips.get() > ctx.balance()) return ui.toast('Not enough balance for that chip.', { icon: '⚠️', type: 'error' });
      const k = cell.dataset.k;
      pending.set(k, (pending.get(k) || 0) + chips.get());
      pendingOrder.push([k, chips.get()]);
      sound.chip();
      renderChips();
    });
    $('#undo', controls).addEventListener('click', () => {
      const last = pendingOrder.pop();
      if (!last) return;
      const v = pending.get(last[0]) - last[1];
      if (v > 0) pending.set(last[0], v); else pending.delete(last[0]);
      sound.click(); renderChips();
    });
    $('#clear', controls).addEventListener('click', () => { pending.clear(); pendingOrder = []; sound.click(); renderChips(); });
    $('#confirm', controls).addEventListener('click', async () => {
      if (busy || !pending.size) return;
      busy = true;
      renderChips();
      const bets = [...pending].map(([k, amount]) => { const [type, v] = k.split(':'); return { type, value: v === undefined ? undefined : Number(v), amount }; });
      try {
        await ctx.live('roulette', 'bet', { bets });
        pending.clear(); pendingOrder = [];
        sound.chip();
      } catch { /* toast shown */ }
      busy = false;
      renderChips();
    });

    const offs = [
      live.on('roulette', (msg) => {
        if (msg.ev === 'spin') {
          if (pending.size) { ui.toast('Unconfirmed chips were not placed.', { icon: '⏳' }); pending.clear(); pendingOrder = []; }
          board.querySelectorAll('.cell.hit').forEach((c) => c.classList.remove('hit'));
          sound.spin();
          wheel.spinTo(msg.number, Math.min(5500, msg.remaining - 500));
        }
        if (msg.ev === 'result') {
          wheel.show(msg.number);
          const hit = board.querySelector(`[data-k="straight:${msg.number}"]`);
          hit && hit.classList.add('hit');
        }
        if (msg.ev === 'betting') { board.querySelectorAll('.cell.hit').forEach((c) => c.classList.remove('hit')); }
        renderAll();
      }),
      live.on('hello', () => { renderAll(); const r = S(); if (r && r.number !== null && r.number !== undefined) wheel.show(r.number); }),
      live.on('settle', (msg) => {
        if (msg.game !== 'liveroulette') return;
        const r = msg.result;
        ui.showBanner(banner, r, ctx.cur, `${S()?.number ?? ''}`);
        ui.celebrate(r);
      }),
    ];
    offs.push(attachEmotes(controls, stage, ctx, 'liveroulette'));
    renderAll();
    const r0 = S();
    if (r0 && r0.phase === 'result') wheel.show(r0.number);
    requestAnimationFrame(frame);
    return () => { alive = false; offs.forEach((f) => f()); };
  },
};
