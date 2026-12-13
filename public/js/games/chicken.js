import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';
import { sprite } from '../sprites.js';

const LANE_W = 78;
const CARS = Array.from({ length: 7 }, (_, i) => sprite('car' + i));
const HEN = sprite('hen');

export default {
  id: 'chicken', name: 'Chicken Dash', icon: '🐔', tag: 'CROSS & CASH',
  desc: 'Help the chicken cross the highway. Every lane boosts your multiplier. Cash out before you get flattened!',
  mount(view, ctx) {
    const MODES = ctx.config.games.chicken;
    const { controls, stage, banner } = ui.gameShell(view, this);
    let mode = localStorage.getItem('vc_chicken_mode') || 'medium';
    if (!MODES[mode]) mode = 'medium';
    let st = null;
    let busy = false;
    let alive = true;

    const bet = ui.betControl('chicken', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Difficulty</span><div class="seg seg-4" id="mode">
        ${Object.keys(MODES).map((m) => `<button data-m="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div></label>
      <div class="info-line">Current multiplier <b id="cur">1.00x</b></div>
      <div class="info-line">Next lane <b id="next">–</b></div>
      <div class="info-line" style="margin-bottom:14px">Car chance per lane <b id="risk">–</b></div>
      <button class="btn btn-primary btn-block" id="go">START RUN</button>
      <button class="btn btn-green btn-block" id="cash" style="margin-top:8px" hidden>CASH OUT</button>
      <p class="muted" style="font-size:.8rem">Tap <b>GO</b> (or the next lane) to hop forward. Each lane has the same chance of a car, so the multiplier grows faster the further you go.</p></div>`));
    stage.classList.add('chicken-stage');
    stage.append(html(`<div class="road-wrap"><div class="road" id="road"></div></div>`));

    const go = $('#go', controls);
    const cash = $('#cash', controls);
    const road = $('#road', stage);
    const wrap = $('.road-wrap', stage);
    const mult = (lane) => (lane ? Math.floor((0.99 / Math.pow(1 - MODES[mode].hit, lane)) * 100) / 100 : 1);

    function build() {
      const n = MODES[mode].lanes;
      road.innerHTML = '';
      road.style.width = (n + 2) * LANE_W + 'px';
      road.append(html(`<div class="curb start"><span>START</span></div>`));
      for (let i = 1; i <= n; i++) {
        const dur = (1.6 + Math.random() * 1.8).toFixed(2);
        const delay = (-Math.random() * 3).toFixed(2);
        road.append(html(`<div class="lane" data-l="${i}">
          <div class="traffic" style="animation-duration:${dur}s;animation-delay:${delay}s">${CARS[Math.floor(Math.random() * CARS.length)]}</div>
          <div class="manhole">${mult(i).toFixed(2)}x</div></div>`));
      }
      road.append(html(`<div class="curb finish"><span>SAFE</span></div>`));
      road.append(html(`<div class="chicken" id="hen"><span>${HEN}</span></div>`));
      placeHen(0, false);
      $$('#mode button', controls).forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
      $('#risk', controls).textContent = Math.round(MODES[mode].hit * 100) + '%';
      wrap.scrollLeft = 0;
    }

    function placeHen(lane, animate = true) {
      const hen = $('#hen', road);
      hen.classList.toggle('hopping', animate);
      hen.style.left = (lane * LANE_W + LANE_W / 2) + 'px';
      if (animate) setTimeout(() => hen.classList.remove('hopping'), 380);
      // keep the chicken in view
      const target = lane * LANE_W - wrap.clientWidth / 2 + LANE_W;
      wrap.scrollTo({ left: Math.max(0, target), behavior: animate ? 'smooth' : 'auto' });
    }

    function render(res) {
      st = res;
      const playing = res && res.state === 'playing';
      bet.disable(playing);
      $$('#mode button', controls).forEach((b) => (b.disabled = playing));
      $$('.lane', road).forEach((l) => {
        const i = Number(l.dataset.l);
        l.classList.toggle('crossed', playing && i <= res.lane);
        l.classList.toggle('next', playing && i === res.lane + 1);
      });
      if (playing) {
        $('#cur', controls).textContent = res.mult.toFixed(2) + 'x';
        $('#next', controls).textContent = res.next.toFixed(2) + 'x';
        go.textContent = `GO ➜ ${res.next.toFixed(2)}x`;
        go.className = 'btn btn-primary btn-block';
        go.disabled = false;
        cash.hidden = false;
        cash.disabled = !res.lane;
        cash.textContent = res.lane ? `CASH OUT ${fmt(res.bet * res.mult)}` : 'CASH OUT';
      } else {
        go.className = 'btn btn-primary btn-block';
        go.textContent = 'START RUN';
        go.disabled = false;
        cash.hidden = true;
      }
    }

    $('#mode', controls).addEventListener('click', (e) => {
      if (!e.target.dataset.m || (st && st.state === 'playing')) return;
      mode = e.target.dataset.m; localStorage.setItem('vc_chicken_mode', mode); sound.click(); build();
    });

    async function step() {
      if (busy || !st || st.state !== 'playing') return;
      busy = true;
      go.disabled = true; cash.disabled = true;
      const res = await ctx.play('chicken', 'step').catch(() => null);
      if (!res || !alive) { busy = false; if (res === null) render(st); return; }
      sound.hop();
      if (res.state === 'hit') {
        // Hop into the lane, then a car comes through.
        placeHen(res.lane);
        await sleep(360);
        const lane = road.querySelector(`.lane[data-l="${res.lane}"]`);
        lane && lane.classList.add('crash');
        sound.honk();
        await sleep(260);
        sound.boom();
        $('#hen', road).classList.add('splat');
        $('#hen span', road).innerHTML = sprite('blast');
        fx.explode($('#hen', road), 0.8);
        fx.pop($('#hen', road), { n: 22, kind: 'paper', colors: ['#ffffff', '#fef3c7', '#e5e7eb'], speed: 420, size: 5, gravity: 260, life: 1.6 });
        fx.replay(stage, 'shake', 500);
        busy = false;
        return finish(res);
      }
      placeHen(res.lane);
      await sleep(300);
      busy = false;
      fx.pop(road.querySelector(`.lane[data-l="${res.lane}"] .manhole`), { n: 14, speed: 240, color: '#22c55e', colors: ['#86efac', '#fde68a', '#ffffff'] });
      if (res.state === 'cashed') return finish(res);
      render(res);
    }

    go.addEventListener('click', async () => {
      if (busy) return;
      if (st && st.state === 'playing') return step();
      busy = true;
      go.disabled = true;
      const res = await ctx.play('chicken', 'start', { bet: bet.get(), mode }).catch(() => null);
      busy = false;
      if (!res) { go.disabled = false; return; }
      build();
      sound.click();
      render(res);
    });
    cash.addEventListener('click', async () => {
      if (busy || !st || st.state !== 'playing' || !st.lane) return;
      busy = true;
      cash.disabled = true; go.disabled = true;
      const res = await ctx.play('chicken', 'cashout').catch(() => null);
      busy = false;
      if (!res) { render(st); return; }
      finish(res);
    });
    road.addEventListener('click', (e) => { const l = e.target.closest('.lane.next'); if (l) step(); });

    function finish(res) {
      render(null);
      $('#cur', controls).textContent = res.state === 'cashed' ? res.mult.toFixed(2) + 'x' : '0.00x';
      $('#next', controls).textContent = '–';
      if (res.state === 'cashed') {
        sound.cashout();
        $('#hen', road).classList.add('safe');
        fx.pop($('#hen', road), { n: res.lane === MODES[mode].lanes ? 26 : 14, kind: 'coin', speed: 620, size: 11, gravity: 1300, drag: 0.5, life: 1.3, angle: -Math.PI / 2, spread: 1.7, color: '#f5c542', r: 110 });
      }
      ui.showBanner(banner, res, ctx.cur, res.state === 'hit' ? `Hit in lane ${res.lane}` : `${res.lane} lanes crossed`);
      ctx.settle(res, { effects: res.state !== 'hit' });
    }

    build();
    ctx.play('chicken', 'state').then((res) => {
      if (res.state === 'playing') { mode = res.mode; build(); placeHen(res.lane, false); render(res); }
    }).catch(() => {});
    return () => { alive = false; };
  },
};
