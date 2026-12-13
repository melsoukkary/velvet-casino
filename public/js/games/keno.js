import * as ui from '../ui.js';
import { $, $$, html, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

export default {
  id: 'keno', name: 'Keno', icon: '🔢', tag: 'UP TO 980x',
  desc: 'Pick up to 10 numbers. 10 are drawn. More hits, bigger wins.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    const TABLE = ctx.config.games.keno;
    let picks = new Set(JSON.parse(localStorage.getItem('vc_keno_picks') || '[]'));
    let busy = false;

    const bet = ui.betControl('keno', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <div class="row" style="margin-bottom:12px"><button class="btn btn-sm grow" id="auto">🎲 Auto pick</button><button class="btn btn-sm grow" id="clear">✕ Clear</button></div>
      <button class="btn btn-primary btn-block" id="play">PLAY</button>
      <h3 style="margin-top:16px">Payouts <span class="muted" style="font-size:.8rem" id="pc"></span></h3>
      <table class="paytable" id="pays"></table></div>`));
    stage.append(html(`<div style="width:100%;display:flex;flex-direction:column;align-items:center">
      <div class="keno-grid">${Array.from({ length: 40 }, (_, i) => `<button class="kn" data-n="${i + 1}">${i + 1}</button>`).join('')}</div>
      <div class="muted" id="msg" style="margin-top:14px">Pick 1–10 numbers</div></div>`));

    const cells = $$('.kn', stage);
    function renderPicks() {
      cells.forEach((c) => { c.classList.toggle('pick', picks.has(Number(c.dataset.n))); });
      const k = picks.size;
      $('#pc', controls).textContent = k ? `(${k} pick${k > 1 ? 's' : ''})` : '';
      $('#pays', controls).innerHTML = k ? TABLE[k].map((m, h) => (m ? `<tr data-h="${h}"><td>${h} hit${h === 1 ? '' : 's'}</td><td>${m}x</td></tr>` : '')).reverse().join('') : '<tr><td class="muted">Pick numbers to see payouts</td></tr>';
      $('#msg', stage).textContent = k ? `${k}/10 picked` : 'Pick 1–10 numbers';
      localStorage.setItem('vc_keno_picks', JSON.stringify([...picks]));
    }
    function clearDraw() { cells.forEach((c) => c.classList.remove('drawn', 'hit')); }

    cells.forEach((c) => c.addEventListener('click', () => {
      if (busy) return;
      const n = Number(c.dataset.n);
      clearDraw();
      if (picks.has(n)) picks.delete(n);
      else if (picks.size < 10) picks.add(n);
      else return ui.toast('You can pick up to 10 numbers.', { icon: '🔢' });
      sound.click();
      renderPicks();
    }));
    $('#clear', controls).addEventListener('click', () => { if (busy) return; picks.clear(); clearDraw(); sound.click(); renderPicks(); });
    $('#auto', controls).addEventListener('click', () => {
      if (busy) return;
      const k = picks.size || 5;
      const all = [...Array(40).keys()].map((i) => i + 1).sort(() => Math.random() - 0.5);
      picks = new Set(all.slice(0, k));
      clearDraw(); sound.chip(); renderPicks();
    });

    $('#play', controls).addEventListener('click', async () => {
      if (busy) return;
      if (!picks.size) return ui.toast('Pick at least one number first.', { icon: '🔢' });
      busy = true;
      $('#play', controls).disabled = true;
      clearDraw();
      $$('#pays tr', controls).forEach((r) => r.classList.remove('hl'));
      const res = await ctx.play('keno', 'play', { bet: bet.get(), picks: [...picks] }).catch(() => null);
      if (!res) { busy = false; $('#play', controls).disabled = false; return; }
      let hits = 0;
      for (const n of res.drawn) {
        const c = cells[n - 1];
        c.classList.add('drawn');
        if (!stage.isConnected) break; // left the game mid-draw
        if (picks.has(n)) { c.classList.add('hit'); hits++; sound.gem(); fx.pop(c, { n: 16, speed: 280, color: '#f5c542', r: 60 }); } else sound.tick();
        $('#msg', stage).textContent = `${hits} hit${hits === 1 ? '' : 's'}`;
        await sleep(140);
      }
      const row = controls.querySelector(`#pays tr[data-h="${res.hits}"]`);
      if (row) row.classList.add('hl');
      ui.showBanner(banner, res, ctx.cur, `${res.hits} of ${picks.size} hit`);
      ctx.settle(res);
      busy = false;
      $('#play', controls).disabled = false;
    });
    renderPicks();
  },
};
