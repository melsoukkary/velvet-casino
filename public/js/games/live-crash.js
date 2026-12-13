import * as ui from '../ui.js';
import { $, html, esc, fmt } from '../ui.js';
import { sound } from '../sound.js';
import { live, liveState } from '../live.js';
import * as fx from '../fx.js';
import { makeGraph } from '../crash-graph.js';
import { attachEmotes } from '../emotes.js';

export default {
  id: 'livecrash', name: 'Live Crash', icon: '🚀', tag: 'MULTIPLAYER', live: true,
  desc: 'Everyone rides the same rocket. Cash out before it blows!',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    const K = ctx.config.games.crashK;
    const me = ctx.me().username;
    let alive = true;
    let busy = false;

    const bet = ui.betControl('livecrash', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Auto cash-out <em class="muted" style="font-style:normal;text-transform:none">(optional)</em></span>
        <input class="input" id="auto" type="number" step="0.01" min="1.01" placeholder="e.g. 2.00" value="${localStorage.getItem('vc_lcrash_auto') || ''}"></label>
      <button class="btn btn-primary btn-block" id="go">PLACE BET</button>
      <p class="muted" style="font-size:.8rem">Bets open for 8 seconds before each launch. Everyone sees the same multiplier.</p></div>`));
    stage.append(html(`<div style="width:100%;display:flex;flex-direction:column;align-items:center">
      <div class="crash-box"><canvas></canvas><div class="crash-mult" id="mult">…</div></div>
      <div class="pills" id="hist"></div>
      <div class="players panel" id="players"></div></div>`));

    const go = $('#go', controls);
    const autoIn = $('#auto', controls);
    const multEl = $('#mult', stage);
    const graph = makeGraph($('canvas:not(.amb)', stage), K);
    const S = () => liveState.crash;
    const myBet = () => (S() && S().bets ? S().bets.find((b) => b.username === me) : null);

    function renderPlayers() {
      const c = S();
      const bets = (c && c.bets) || [];
      const total = bets.reduce((a, b) => a + b.bet, 0);
      ui.swapList($('#players', stage), `<div class="players-head" data-key="head"><b>${bets.length} player${bets.length === 1 ? '' : 's'} this round</b><span class="muted">${fmt(total)} ${esc(ctx.cur)} wagered</span></div>
        ${bets.length ? bets.map((b) => `<div class="player-row ${b.username === me ? 'me' : ''}" data-key="${esc(b.username)}">
          <span>${ui.who(b, { level: true })}</span><span>${fmt(b.bet)}</span>
          <span class="${b.cashedAt ? 'win' : c.phase === 'ended' ? 'loss' : 'muted'}">${b.cashedAt ? `${b.cashedAt.toFixed(2)}x · +${fmt(b.payout - b.bet)}` : c.phase === 'ended' ? 'busted' : '—'}</span></div>`).join('')
        : '<div class="muted" style="padding:8px 0">No bets yet. Be the first!</div>'}`);
    }
    function renderHistory() {
      const h = (S() && S().history) || [];
      $('#hist', stage).innerHTML = h.slice(0, 14).map((x) => `<span class="pill ${x >= 2 ? 'g' : 'r'}">${x.toFixed(2)}x</span>`).join('');
    }
    function renderButton() {
      const c = S();
      const mine = myBet();
      if (!c) { go.disabled = true; go.textContent = 'Connecting…'; return; }
      const editable = c.phase === 'betting' && !mine;
      bet.disable(!editable);
      autoIn.disabled = !editable;
      if (c.phase === 'betting') {
        go.className = 'btn btn-primary btn-block';
        go.textContent = mine ? `BET PLACED · ${fmt(mine.bet)}` : 'PLACE BET';
        go.disabled = !!mine || busy;
      } else if (c.phase === 'running' && mine && !mine.cashedAt) {
        go.className = 'btn btn-green btn-block';
        go.disabled = busy;
      } else {
        go.className = 'btn btn-block';
        go.textContent = mine && mine.cashedAt ? `CASHED @ ${mine.cashedAt.toFixed(2)}x` : 'Wait for next round…';
        go.disabled = true;
      }
    }
    const renderAll = () => { renderPlayers(); renderHistory(); renderButton(); };

    function frame() {
      if (!alive) return;
      const c = S();
      if (c) {
        if (c.phase === 'betting') {
          const left = Math.max(0, (c.remaining - (performance.now() - c.receivedAt)) / 1000);
          multEl.className = 'crash-mult';
          multEl.innerHTML = `<span style="font-size:.5em">Launching in</span>${left.toFixed(1)}s<small>Round #${c.round}</small>`;
          graph.draw('idle');
        } else if (c.phase === 'running') {
          const elapsed = performance.now() - c.receivedAt + (c.elapsed || 0);
          const exact = Math.exp(K * elapsed);
          const m = Math.floor(exact * 100) / 100;
          const mine = myBet();
          multEl.className = 'crash-mult' + (m >= 10 ? ' hot3' : m >= 5 ? ' hot2' : m >= 2 ? ' hot1' : '');
          multEl.innerHTML = `${m.toFixed(2)}x<small>${mine && !mine.cashedAt ? `Your payout ${fmt(mine.bet * m)} ${esc(ctx.cur)}` : 'In flight'}</small>`;
          if (mine && !mine.cashedAt) go.textContent = `CASH OUT ${fmt(mine.bet * m)}`;
          graph.draw('run', exact);
        } else if (c.phase === 'ended' && c.crashPoint) {
          multEl.className = 'crash-mult crashed';
          multEl.innerHTML = `${c.crashPoint.toFixed(2)}x<small>CRASHED</small>`;
          graph.draw('crash', c.crashPoint);
        }
      }
      requestAnimationFrame(frame);
    }

    // Cash out on press (not release) so a quick tap is never lost; the click that follows is ignored.
    let pressedAt = 0;
    go.addEventListener('pointerdown', (e) => {
      const c = S(), mine = myBet();
      if (e.button !== 0 || busy || !c || c.phase !== 'running' || !mine || mine.cashedAt) return;
      pressedAt = Date.now();
      busy = true; go.disabled = true;
      ctx.live('crash', 'cashout').catch(() => {}).finally(() => { busy = false; renderButton(); });
    });
    go.addEventListener('click', async () => {
      const c = S();
      if (!c || busy || Date.now() - pressedAt < 1500) return;
      busy = true;
      go.disabled = true;
      try {
        if (c.phase === 'betting') {
          const autoVal = autoIn.value.trim();
          localStorage.setItem('vc_lcrash_auto', autoVal);
          await ctx.live('crash', 'bet', { bet: bet.get(), autoCashout: autoVal === '' ? null : Number(autoVal) });
          sound.chip();
        } else if (c.phase === 'running') {
          await ctx.live('crash', 'cashout');
        }
      } catch { /* toast shown */ }
      busy = false;
      renderButton();
    });

    const offs = [
      live.on('crash', (msg) => {
        if (msg.ev === 'start') sound.spin();
        if (msg.ev === 'crashed') { if (myBet()) sound.boom(); fx.replay(stage, 'shake', 500); }
        if (msg.ev === 'cashout' && msg.username === me) { sound.cashout(); fx.pop(multEl, { n: 40, speed: 560, color: '#22c55e', r: 190 }); }
        renderAll();
      }),
      live.on('hello', renderAll),
      live.on('settle', (msg) => {
        if (msg.game !== 'livecrash') return;
        const r = msg.result;
        ui.showBanner(banner, r, ctx.cur, r.payout ? `Cashed @ ${r.mult}x` : 'Busted');
        ui.celebrate(r);
      }),
    ];
    offs.push(attachEmotes(controls, stage, ctx, 'livecrash'));
    graph.resize();
    const onResize = () => graph.resize();
    window.addEventListener('resize', onResize);
    renderAll();
    requestAnimationFrame(frame);
    return () => { alive = false; offs.forEach((f) => f()); window.removeEventListener('resize', onResize); };
  },
};
