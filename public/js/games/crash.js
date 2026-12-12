import * as ui from '../ui.js';
import { $, html, fmt } from '../ui.js';
import { sound } from '../sound.js';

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

    const canvas = $('canvas', stage);
    const g = canvas.getContext('2d');
    const multEl = $('#mult', stage);
    const go = $('#go', controls);
    const autoIn = $('#auto', controls);

    function resize() {
      const dpr = Math.min(2, devicePixelRatio || 1);
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawGraph(elapsed, mult, color) {
      const W = canvas.clientWidth, H = canvas.clientHeight;
      g.clearRect(0, 0, W, H);
      const maxT = Math.max(10000, elapsed * 1.15);
      const maxM = Math.max(2, mult * 1.2);
      const X = (t) => 40 + (t / maxT) * (W - 60);
      const Y = (m) => H - 30 - ((m - 1) / (maxM - 1)) * (H - 60);
      // grid
      g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1;
      g.fillStyle = 'rgba(255,255,255,.35)'; g.font = '11px system-ui';
      const stepM = maxM > 20 ? 10 : maxM > 6 ? 2 : maxM > 3 ? 1 : 0.5;
      for (let m = 1; m <= maxM; m += stepM) { g.beginPath(); g.moveTo(40, Y(m)); g.lineTo(W - 20, Y(m)); g.stroke(); g.fillText(m.toFixed(1) + 'x', 4, Y(m) + 4); }
      if (elapsed <= 0) return;
      // curve
      g.beginPath();
      g.moveTo(X(0), Y(1));
      const steps = 60;
      for (let i = 1; i <= steps; i++) { const t = (elapsed * i) / steps; g.lineTo(X(t), Y(Math.exp(K * t))); }
      g.strokeStyle = color; g.lineWidth = 4; g.lineJoin = 'round'; g.stroke();
      g.lineTo(X(elapsed), Y(1)); g.closePath();
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, color + '55'); grad.addColorStop(1, color + '00');
      g.fillStyle = grad; g.fill();
      // rocket
      g.font = '26px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(finalState?.kind === 'crashed' ? '💥' : '🚀', X(elapsed), Y(Math.exp(K * elapsed)) - 4);
      g.textAlign = 'start'; g.textBaseline = 'alphabetic';
    }

    function frame() {
      if (!alive) return;
      if (running) {
        const elapsed = performance.now() - startPerf;
        curMult = Math.floor(Math.exp(K * elapsed) * 100) / 100;
        multEl.className = 'crash-mult';
        multEl.innerHTML = `${curMult.toFixed(2)}x<small>Payout ${fmt(curBet * curMult)} ${ctx.cur}</small>`;
        go.innerHTML = `CASH OUT ${fmt(curBet * curMult)}`;
        drawGraph(elapsed, curMult, '#f5c542');
      }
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
      const elapsed = Math.log(crashed ? res.crashPoint : res.cashedAt) / K;
      drawGraph(Math.max(elapsed, 1), crashed ? res.crashPoint : res.cashedAt, crashed ? '#ef4444' : '#22c55e');
      if (crashed) {
        sound.boom();
        multEl.className = 'crash-mult crashed';
        multEl.innerHTML = `${res.crashPoint.toFixed(2)}x<small>CRASHED</small>`;
      } else {
        sound.cashout();
        multEl.className = 'crash-mult cashed';
        multEl.innerHTML = `${res.cashedAt.toFixed(2)}x<small>Cashed out · crashed at ${res.crashPoint.toFixed(2)}x</small>`;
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
        const res = await ctx.play('crash', 'status');
        if (!running || busy) return; // a cash-out finished (or is finishing) the round meanwhile
        if (res.state === 'running') {
          // Resync clock if we drifted.
          const local = performance.now() - startPerf;
          if (Math.abs(local - res.elapsed) > 300) startPerf = performance.now() - res.elapsed;
        } else if (res.state === 'crashed' || res.state === 'cashed') finish(res);
      } catch { /* toast already shown */ } finally { polling = false; }
    }

    async function cashOut() {
      if (!running || busy) return;
      busy = true;
      go.disabled = true;
      try {
        const res = await ctx.play('crash', 'cashout');
        if ((res.state === 'crashed' || res.state === 'cashed') && running) finish(res);
      } catch { if (running) go.disabled = false; } finally { busy = false; }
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

    resize();
    const onResize = () => { resize(); if (!running) drawGraph(0, 1, '#f5c542'); };
    window.addEventListener('resize', onResize);
    drawGraph(0, 1, '#f5c542');
    requestAnimationFrame(frame);

    // Resume a round in progress (e.g. after a page refresh).
    ctx.play('crash', 'state').then((res) => {
      if (res.state === 'running') startRunning(res);
      else if (res.state === 'crashed' || res.state === 'cashed') finish(res);
    }).catch(() => {});

    return () => { alive = false; clearInterval(pollTimer); window.removeEventListener('resize', onResize); };
  },
};
