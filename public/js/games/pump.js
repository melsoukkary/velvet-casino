import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

const COLORS = { low: '#22c55e', medium: '#3b82f6', high: '#a855f7', extreme: '#ef4444' };

export default {
  id: 'pump', name: 'Balloon Pump', icon: '🎈', tag: 'NEW',
  desc: 'Pump the balloon to grow your multiplier. One pump too many and… POP!',
  mount(view, ctx) {
    const RISK = ctx.config.games.pump;
    const { controls, stage, banner } = ui.gameShell(view, this);
    let risk = localStorage.getItem('vc_pump_risk') || 'medium';
    if (!RISK[risk]) risk = 'medium';
    let st = null;
    let busy = false;

    const bet = ui.betControl('pump', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Risk</span><div class="seg seg-4" id="risk">
        ${Object.keys(RISK).map((r) => `<button data-r="${r}">${r[0].toUpperCase() + r.slice(1)}</button>`).join('')}</div></label>
      <div class="info-line">Current multiplier <b id="cur">1.00x</b></div>
      <div class="info-line">Next pump <b id="next">–</b></div>
      <div class="info-line" style="margin-bottom:14px">Pop chance next pump <b id="chance">–</b></div>
      <button class="btn btn-primary btn-block" id="go">START</button>
      <button class="btn btn-green btn-block" id="cash" style="margin-top:8px" hidden>CASH OUT</button>
      <p class="muted" style="font-size:.8rem">The balloon has 25 pumps of air in it, and some of them will pop it (1 on Low, 3 on Medium, 5 on High, 10 on Extreme). The pop chance goes up as it fills.</p></div>`));
    stage.classList.add('pump-stage');
    stage.append(html(`<div class="pump-scene">
      <div class="balloon-wrap" id="bw"><div class="balloon" id="balloon"><span class="shine"></span><b id="bm">1.00x</b></div><div class="string"></div></div>
      <div class="pump-meter"><div id="meter"></div></div>
      <div class="pump-machine" id="machine"><div class="handle"></div><div class="body">PUMP</div></div>
      <div class="shards" id="shards"></div></div>`));

    const go = $('#go', controls);
    const cash = $('#cash', controls);
    const balloon = $('#balloon', stage);

    function size(pumps) {
      const max = 25 - RISK[risk];
      const k = pumps / max;
      balloon.style.setProperty('--s', (0.55 + k * 0.85).toFixed(3));
      balloon.style.setProperty('--c', COLORS[risk]);
      $('#meter', stage).style.width = (k * 100) + '%';
      balloon.classList.toggle('tense', k > 0.6);
    }

    function setRisk() {
      $$('#risk button', controls).forEach((b) => b.classList.toggle('on', b.dataset.r === risk));
      balloon.classList.remove('popped');
      $('#bw', stage).classList.remove('float', 'fresh');
      size(0);
      $('#bm', stage).textContent = '1.00x';
      $('#chance', controls).textContent = Math.round((RISK[risk] / 25) * 1000) / 10 + '%';
    }

    function render(res) {
      st = res;
      const playing = res && res.state === 'playing';
      bet.disable(playing);
      $$('#risk button', controls).forEach((b) => (b.disabled = playing));
      if (playing) {
        size(res.pumps);
        $('#bm', stage).textContent = res.mult.toFixed(2) + 'x';
        $('#cur', controls).textContent = res.mult.toFixed(2) + 'x';
        $('#next', controls).textContent = res.next.toFixed(2) + 'x';
        $('#chance', controls).textContent = Math.round((RISK[risk] / (25 - res.pumps)) * 1000) / 10 + '%';
        go.textContent = `PUMP ➜ ${res.next.toFixed(2)}x`;
        go.disabled = false;
        cash.hidden = false;
        cash.disabled = !res.pumps;
        cash.textContent = res.pumps ? `CASH OUT ${fmt(res.bet * res.mult)}` : 'CASH OUT';
      } else {
        go.textContent = 'START';
        go.disabled = false;
        cash.hidden = true;
      }
    }

    function burst() {
      const shards = $('#shards', stage);
      shards.innerHTML = '';
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const d = 90 + Math.random() * 80;
        const s = html(`<i style="--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d}px;--r:${Math.random() * 360}deg;background:${COLORS[risk]}"></i>`);
        shards.append(s);
      }
      setTimeout(() => (shards.innerHTML = ''), 900);
      fx.pop(balloon, { n: 50, kind: 'shard', speed: 760, size: 8, gravity: 900, life: 1.1, colors: [COLORS[risk], '#ffffff'], color: COLORS[risk], r: 220 });
    }

    $('#risk', controls).addEventListener('click', (e) => {
      if (!e.target.dataset.r || (st && st.state === 'playing')) return;
      risk = e.target.dataset.r; localStorage.setItem('vc_pump_risk', risk); sound.click(); setRisk();
    });

    go.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      go.disabled = true; cash.disabled = true;
      if (!st || st.state !== 'playing') {
        const res = await ctx.play('pump', 'start', { bet: bet.get(), risk }).catch(() => null);
        busy = false;
        if (!res) { go.disabled = false; return; }
        setRisk();
        sound.click();
        return render(res);
      }
      const machine = $('#machine', stage);
      machine.classList.remove('press'); void machine.offsetWidth; machine.classList.add('press');
      sound.pump();
      const res = await ctx.play('pump', 'pump').catch(() => null);
      await sleep(180);
      busy = false;
      if (!res) return render(st);
      if (res.state === 'popped') {
        size(res.pumps);
        await sleep(120);
        balloon.classList.add('popped');
        burst();
        sound.pop();
        fx.replay(stage, 'shake', 500);
        return finish(res);
      }
      balloon.classList.remove('grow'); void balloon.offsetWidth; balloon.classList.add('grow');
      if (res.state === 'cashed') return finish(res);
      render(res);
    });
    cash.addEventListener('click', async () => {
      if (busy || !st || st.state !== 'playing' || !st.pumps) return;
      busy = true;
      cash.disabled = true; go.disabled = true;
      const res = await ctx.play('pump', 'cashout').catch(() => null);
      busy = false;
      if (!res) return render(st);
      finish(res);
    });

    function finish(res) {
      render(null);
      $('#cur', controls).textContent = res.state === 'cashed' ? res.mult.toFixed(2) + 'x' : '0.00x';
      $('#next', controls).textContent = '–';
      if (res.state === 'cashed') { sound.cashout(); $('#bw', stage).classList.add('float');
        // Once it has drifted away, a fresh small balloon pops up (instead of the old one falling back down).
        setTimeout(() => {
          if (st && st.state === 'playing') return;
          const bw = $('#bw', stage);
          bw.classList.add('instant'); setRisk(); void bw.offsetWidth; bw.classList.remove('instant');
          fx.replay(bw, 'fresh', 400);
        }, 1700);
      }
      ui.showBanner(banner, res, ctx.cur, res.state === 'popped' ? `Popped on pump ${res.pumps}` : `${res.pumps} pumps`);
      ctx.settle(res, { effects: res.state !== 'popped' });
    }

    setRisk();
    ctx.play('pump', 'state').then((res) => {
      if (res.state === 'playing') { risk = res.risk; setRisk(); render(res); }
    }).catch(() => {});
  },
};
