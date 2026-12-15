import * as ui from '../ui.js';
import { $, html, fmt } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';
import { makeGraph } from '../crash-graph.js';

export default {
  id: 'crash', name: 'Crash', icon: '🚀', tag: 'LIVE',
  desc: 'Watch the multiplier climb and cash out before it crashes.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    const K = ctx.config.games.crashK;
    let running = false;
    let busy = false;
    let alive = true;
    let startPerf = 0;
    let curMult = 1;
    let pollTimer = null;
    let finalState = null; // {kind:'crashed'|'cashed', mult}
    let curBet = 0;

    const bet = ui.betControl('crash', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Auto cash-out <em class="muted" style="font-style:normal;text-transform:none">(optional)</em></span>
        <input class="input" id="auto" type="number" step="0.01" min="1.01" placeholder="e.g. 2.00" value="${localStorage.getItem('vc_crash_auto') || ''}"></label>
      <button class="btn btn-primary btn-block" id="go">START ROUND</button>
      <p class="muted" style="font-size:.8rem">The rocket can crash at any moment, even at 1.00x. Cash out to lock in your multiplier.</p></div>`));
    stage.append(html(`<div style="width:100%;display:flex;flex-direction:column;align-items:center">
      <div class="crash-box"><canvas></canvas><div class="crash-mult" id="mult">1.00x<small>Place a bet to launch</small></div></div>
      <div class="pills" id="hist"></div></div>`));

    const graph = makeGraph($('canvas:not(.amb)', stage), K);
    const multEl = $('#mult', stage);
    const big = multEl.firstChild; // text node with the number
    const small = $('small', multEl);
    const go = $('#go', controls);
    const autoIn = $('#auto', controls);

    // One loop draws every state, so the stars keep drifting and the explosion can play out.
    let endMult = 1;
    function frame() {
      if (!alive) return;
      if (running) {
        const elapsed = performance.now() - startPerf;
        const exact = Math.exp(K * elapsed);
        curMult = Math.floor(exact * 100) / 100;
        multEl.className = 'crash-mult' + (curMult >= 10 ? ' hot3' : curMult >= 5 ? ' hot2' : curMult >= 2 ? ' hot1' : '');
        big.data = curMult.toFixed(2) + 'x';
        small.textContent = `Payout ${fmt(curBet * curMult)} ${ctx.cur}`;
        go.textContent = `CASH OUT ${fmt(curBet * curMult)}`;
        graph.draw('run', exact);
      } else if (finalState) graph.draw(finalState.kind === 'crashed' ? 'crash' : 'cash', endMult);
      else graph.draw('idle');
      requestAnimationFrame(frame);
    }

    function setIdleButton() {
      go.className = 'btn btn-primary btn-block';
      go.textContent = 'START ROUND';
      go.disabled = false;
      bet.disable(false);
      autoIn.disabled = false;
    }

    function finish(res) {
      running = false;
      clearInterval(pollTimer);
      const crashed = res.state === 'crashed';
      finalState = { kind: crashed ? 'crashed' : 'cashed' };
      endMult = crashed ? res.crashPoint : res.cashedAt;
      big.data = endMult.toFixed(2) + 'x';
      if (crashed) {
        sound.boom();
        multEl.className = 'crash-mult crashed';
        small.textContent = 'CRASHED';
        fx.replay(stage, 'shake', 500);
      } else {
        sound.cashout();
        multEl.className = 'crash-mult cashed';
        small.textContent = `Cashed out · crashed at ${res.crashPoint.toFixed(2)}x`;
        fx.pop(multEl, { n: 40, speed: 560, color: '#22c55e', r: 190, colors: ['#86efac', '#22c55e', '#f5c542', '#ffffff'] });
      }
      ui.pill($('#hist', stage), res.crashPoint.toFixed(2) + 'x', res.crashPoint >= 2 ? 'g' : 'r', 16);
      ui.showBanner(banner, res, ctx.cur, crashed ? `Crashed @ ${res.crashPoint.toFixed(2)}x` : `Cashed @ ${res.cashedAt.toFixed(2)}x`);
      ctx.settle(res, { effects: !crashed });
      setIdleButton();
    }

    function startRunning(res) {
      running = true;
      finalState = null;
      curBet = res.bet;
      startPerf = performance.now() - (res.elapsed || 0);
      go.className = 'btn btn-green btn-block';
      go.disabled = false;
      bet.disable(true);
      autoIn.disabled = true;
      sound.spin();
      clearInterval(pollTimer);
      pollTimer = setInterval(poll, 250);
    }

    // Polling has its own flag so a status check in flight never swallows a cash-out click.
    let polling = false;
    async function poll() {
      if (!running || polling || busy) return;
      polling = true;
      try {
        const res = await ctx.play('crash', 'status', {}, { quiet: true });
        if (!running || busy) return; // a cash-out finished (or is finishing) the round meanwhile
        if (res.state === 'running') {
          // Resync clock if we drifted.
          const local = performance.now() - startPerf;
          if (Math.abs(local - res.elapsed) > 300) startPerf = performance.now() - res.elapsed;
        } else if (res.state === 'crashed' || res.state === 'cashed') finish(res);
        else if (res.state === 'idle') { // the round already ended (e.g. a cash-out whose reply got lost)
          running = false;
          clearInterval(pollTimer);
          ctx.settle({ balance: res.balance });
          small.textContent = 'Round finished: see your history';
          setIdleButton();
        }
      } catch { /* the next check tries again */ } finally { polling = false; }
    }

    // A dropped connection or a server hiccup retries right away, so a cash-out is never lost.
    async function cashOut() {
      if (!running || busy) return;
      busy = true;
      go.disabled = true;
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            const res = await ctx.play('crash', 'cashout', {}, { quiet: attempt < 2 });
            if ((res.state === 'crashed' || res.state === 'cashed') && running) finish(res);
            break;
          } catch (e) {
            const retry = attempt < 2 && (e.status === 0 || e.status === 429 || e.status >= 500);
            if (!retry) { if (running) go.disabled = false; break; }
            await new Promise((r) => setTimeout(r, 150));
          }
        }
      } finally { busy = false; }
    }
    // Cash out on press (not release) so a fast tap is never lost.
    let pressedAt = 0;
    go.addEventListener('pointerdown', (e) => { if (running && e.button === 0) { pressedAt = Date.now(); cashOut(); } });
    go.addEventListener('click', async () => {
      if (busy || Date.now() - pressedAt < 1500) return; // the click that follows a cash-out press must not start a new round
      if (running) return cashOut(); // keyboard (Enter/Space)

      const autoVal = autoIn.value.trim();
      localStorage.setItem('vc_crash_auto', autoVal);
      busy = true;
      go.disabled = true;
      try {
        const res = await ctx.play('crash', 'start', { bet: bet.get(), autoCashout: autoVal === '' ? null : Number(autoVal) });
        busy = false;
        if (res.state === 'running') startRunning(res);
        else finish(res); // instant crash at 1.00x
      } catch { busy = false; setIdleButton(); }
    });

    requestAnimationFrame(frame);

    // Resume a round in progress (e.g. after a page refresh).
    ctx.play('crash', 'state').then((res) => {
      if (res.state === 'running') startRunning(res);
      else if (res.state === 'crashed' || res.state === 'cashed') finish(res);
    }).catch(() => {});

    return () => { alive = false; clearInterval(pollTimer); };
  },
};
