import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';
import { sprite } from '../sprites.js';

const GEM = sprite('diamond'), SKULL = sprite('skull'), BLAST = sprite('blast');

export default {
  id: 'tower', name: 'Tower', icon: '🏰', tag: '8 LEVELS',
  desc: 'Climb the tower one safe tile at a time. Cash out before you fall.',
  mount(view, ctx) {
    const { levels: LEVELS, modes: MODES } = ctx.config.games.tower;
    const { controls, stage, banner } = ui.gameShell(view, this);
    let mode = localStorage.getItem('vc_tower_mode') || 'medium';
    let st = null;
    let busy = false;

    const bet = ui.betControl('tower', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Difficulty</span><div class="seg" id="mode">
        <button data-m="easy">Easy</button><button data-m="medium">Medium</button><button data-m="hard">Hard</button></div></label>
      <div class="info-line">Current multiplier <b id="cur">1.00x</b></div>
      <div class="info-line" style="margin-bottom:14px">Next level <b id="next">–</b></div>
      <button class="btn btn-primary btn-block" id="go">START CLIMB</button>
      <p class="muted" style="font-size:.8rem">Easy: 1 trap in 4 tiles · Medium: 1 in 3 · Hard: 1 in 2.</p></div>`));
    stage.append(html(`<div class="tower" id="tower"></div>`));

    const go = $('#go', controls);
    const mult = (level) => (level ? Math.round(0.99 * Math.pow(MODES[mode].tiles / (MODES[mode].tiles - MODES[mode].bombs), level) * 100) / 100 : 1);

    function build() {
      const tiles = MODES[mode].tiles;
      const el = $('#tower', stage);
      el.innerHTML = '';
      for (let lv = LEVELS - 1; lv >= 0; lv--) {
        el.append(html(`<div class="tower-row" data-lv="${lv}"><span class="tm">${mult(lv + 1).toFixed(2)}x</span>
          <div class="tower-tiles" style="grid-template-columns:repeat(${tiles},1fr)">${Array.from({ length: tiles }, (_, c) => `<button class="ttile" data-c="${c}" disabled></button>`).join('')}</div></div>`));
      }
      $$('#mode button', controls).forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
    }
    const row = (lv) => stage.querySelector(`.tower-row[data-lv="${lv}"]`);

    function render(res) {
      st = res;
      const playing = res && res.state === 'playing';
      bet.disable(playing);
      $$('#mode button', controls).forEach((b) => (b.disabled = playing));
      $$('.tower-row', stage).forEach((r) => r.classList.toggle('active', playing && Number(r.dataset.lv) === res.level));
      $$('.ttile', stage).forEach((t) => (t.disabled = !(playing && Number(t.closest('.tower-row').dataset.lv) === res.level)));
      if (playing) {
        res.picks.forEach((c, lv) => { const t = row(lv).querySelector(`[data-c="${c}"]`); t.className = 'ttile safe'; t.innerHTML = GEM; });
        $('#cur', controls).textContent = res.mult.toFixed(2) + 'x';
        $('#next', controls).textContent = res.next.toFixed(2) + 'x';
        go.className = 'btn btn-green btn-block';
        go.textContent = res.level ? `CASH OUT ${fmt(res.bet * res.mult)}` : 'Pick a tile…';
        go.disabled = !res.level;
      } else {
        go.className = 'btn btn-primary btn-block';
        go.textContent = 'START CLIMB';
        go.disabled = false;
      }
    }

    function reveal(res) {
      res.bombs.forEach((cols, lv) => {
        row(lv).style.setProperty('--d', Math.abs(lv - (res.picks.length - 1)) * 70 + 'ms');
        row(lv).querySelectorAll('.ttile').forEach((t, c) => {
          if (cols.includes(c)) { if (res.picks[lv] === c) { t.className = 'ttile boom'; t.innerHTML = BLAST; } else { t.className = 'ttile trap ghost'; t.innerHTML = SKULL; } }
          else if (res.picks[lv] === c) { t.className = 'ttile safe'; t.innerHTML = GEM; }
        });
      });
    }

    $('#mode', controls).addEventListener('click', (e) => {
      if (!e.target.dataset.m || (st && st.state === 'playing')) return;
      mode = e.target.dataset.m; localStorage.setItem('vc_tower_mode', mode); sound.click(); build();
    });

    go.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      go.disabled = true;
      if (!st || st.state !== 'playing') {
        const res = await ctx.play('tower', 'start', { bet: bet.get(), mode }).catch(() => null);
        busy = false;
        if (!res) { go.disabled = false; return; }
        build();
        sound.click();
        render(res);
        return;
      }
      const res = await ctx.play('tower', 'cashout').catch(() => null);
      busy = false;
      if (!res) { render(st); return; }
      finish(res);
    });

    function finish(res) {
      reveal(res);
      render(null);
      $('#cur', controls).textContent = res.state === 'cashed' ? res.mult.toFixed(2) + 'x' : '0.00x';
      $('#next', controls).textContent = '–';
      if (res.state === 'bust') { sound.boom(); fx.explode($('.ttile.boom', stage)); fx.replay(stage, 'shake', 500); } else sound.cashout();
      ui.showBanner(banner, res, ctx.cur, res.state === 'bust' ? 'You fell!' : `Level ${res.picks.length}`);
      ctx.settle(res, { effects: res.state !== 'bust' });
    }

    stage.addEventListener('click', async (e) => {
      const t = e.target.closest('.ttile');
      if (!t || t.disabled || busy || !st || st.state !== 'playing') return;
      busy = true;
      $$('.ttile', stage).forEach((x) => (x.disabled = true));
      const res = await ctx.play('tower', 'pick', { col: Number(t.dataset.c) }).catch(() => null);
      busy = false;
      if (!res) { render(st); return; }
      if (!stage.isConnected) return res.state === 'playing' ? undefined : finish(res);
      if (res.state === 'playing') { sound.gem(); render(res); fx.pop(t, { n: 18, speed: 300, color: '#22c55e', r: 80, colors: ['#a7f3d0', '#34d399', '#ffffff'] }); return; }
      if (res.state === 'cashed') { t.className = 'ttile safe'; t.innerHTML = GEM; sound.gem(); await sleep(250); }
      finish(res);
    });

    build();
    ctx.play('tower', 'state').then((res) => {
      if (res.state === 'playing') { mode = res.mode; build(); render(res); }
    }).catch(() => {});
  },
};
