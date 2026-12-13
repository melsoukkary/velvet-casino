import * as ui from '../ui.js';
import { $, html } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';
import { boardHtml, wheelHtml, makeWheel, chipSelector, chipTracker } from '../roulette-ui.js';

export default {
  id: 'roulette', name: 'Roulette', icon: '🎡', tag: 'EUROPEAN',
  desc: 'Single-zero European wheel. Bet numbers, colours, dozens and more.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    let lastBets = null;
    let busy = false;

    const chips = chipSelector('vc_roul_chip', () => sound.click());
    controls.append(html(`<label class="field"><span>Chip value</span></label>`), chips.el);
    controls.append(html(`<div>
      <div class="info-line">Total bet <b id="total">0</b></div>
      <div class="row" style="margin:12px 0"><button class="btn btn-sm grow" id="undo">↶ Undo</button><button class="btn btn-sm grow" id="clear">✕ Clear</button><button class="btn btn-sm grow" id="dbl">2× Double</button><button class="btn btn-sm grow" id="rebet">⟳ Rebet</button></div>
      <button class="btn btn-primary btn-block" id="spin">SPIN</button>
      <p class="muted" style="font-size:.8rem">Payouts: number 35:1 · dozen/column 2:1 · red/black, odd/even, 1–18/19–36 1:1. Zero loses all outside bets.</p></div>`));
    stage.append(html(`<div style="width:100%">
      <div class="roulette-top">${wheelHtml()}
        <div><h3 class="muted" style="font-size:.8rem;letter-spacing:2px">LAST RESULTS</h3><div class="pills" id="hist" style="justify-content:flex-start;max-width:240px"></div></div>
      </div>${boardHtml()}</div>`));

    const wheel = makeWheel($('.wheel-wrap', stage));
    const board = $('.board', stage);
    const t = chipTracker(board, $('#total', controls), ctx.cur);

    board.addEventListener('click', (e) => {
      const cell = e.target.closest('.cell');
      if (!cell || busy) return;
      if (t.total() + chips.get() > ctx.balance()) return ui.toast('Not enough balance for that chip.', { icon: '⚠️', type: 'error' });
      t.add(cell.dataset.k, chips.get());
      sound.chip();
      t.render();
    });
    $('#undo', controls).addEventListener('click', () => { t.undo(); sound.click(); });
    $('#clear', controls).addEventListener('click', () => { t.clear(); sound.click(); });
    $('#dbl', controls).addEventListener('click', () => {
      if (t.total() * 2 > ctx.balance()) return ui.toast('Not enough balance to double.', { icon: '⚠️', type: 'error' });
      for (const [k, b] of [...t.bets]) t.add(k, b.amount);
      sound.chip(); t.render();
    });
    $('#rebet', controls).addEventListener('click', () => { if (lastBets) { t.load(lastBets); sound.chip(); } });

    $('#spin', controls).addEventListener('click', async () => {
      if (busy) return;
      if (!t.bets.size) return ui.toast('Place a chip on the board first.', { icon: '🎡' });
      busy = true;
      $('#spin', controls).disabled = true;
      board.querySelectorAll('.cell.hit').forEach((c) => c.classList.remove('hit'));
      const res = await ctx.play('roulette', 'spin', { bets: t.payload() }).catch(() => null);
      if (!res) { busy = false; $('#spin', controls).disabled = false; return; }
      lastBets = t.snapshot();
      sound.spin();
      await wheel.spinTo(res.number);
      wheel.show(res.number);
      const hit = board.querySelector(`[data-k="straight:${res.number}"]`);
      if (hit) { hit.classList.add('hit'); fx.pop(hit, { n: 18, speed: 260, color: '#f5c542', r: 60 }); }
      ui.pill($('#hist', stage), res.number, res.color === 'red' ? 'r' : res.color === 'green' ? 'g' : '', 14);
      ui.showBanner(banner, res, ctx.cur, `${res.number} ${res.color.toUpperCase()}`);
      ctx.settle(res);
      t.clear();
      busy = false;
      $('#spin', controls).disabled = false;
    });
    t.render();
  },
};
