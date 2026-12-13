import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

const CHIPS = [[10, '#2563eb'], [50, '#16a34a'], [100, '#111827'], [500, '#7c3aed'], [1000, '#ca8a04'], [5000, '#dc2626'], [50000, '#0e7490'], [500000, '#be185d']];

export default {
  id: 'baccarat', name: 'Baccarat', icon: '👑', tag: 'CLASSIC',
  desc: 'Back the Player, the Banker or a Tie. Closest to 9 wins.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    let chip = Number(localStorage.getItem('vc_bac_chip')) || 100;
    let bets = { player: 0, banker: 0, tie: 0 };
    let last = null;
    let busy = false;

    controls.append(html(`<div>
      <label class="field"><span>Chip value</span></label>
      <div class="chip-select">${CHIPS.map(([v, c]) => `<button data-v="${v}" style="--c:${c}" class="${v === chip ? 'on' : ''}"><b>${v >= 1000 ? v / 1000 + 'K' : v}</b></button>`).join('')}</div>
      <div class="info-line">Total bet <b id="total">0</b></div>
      <div class="row" style="margin:12px 0"><button class="btn btn-sm grow" id="clear">✕ Clear</button><button class="btn btn-sm grow" id="rebet">⟳ Rebet</button></div>
      <button class="btn btn-primary btn-block" id="deal">DEAL</button>
      <p class="muted" style="font-size:.8rem">Player pays 1:1 · Banker pays 0.95:1 · Tie pays 8:1 (Player/Banker bets are returned on a tie). Cards follow standard third-card rules.</p></div>`));
    stage.append(html(`<div style="width:100%">
      <div class="bac-table">
        <div class="bac-side" id="side-player"><h3>PLAYER</h3><div class="cards" id="pc"></div><div class="bac-total" id="pt">–</div></div>
        <div class="bac-side" id="side-banker"><h3>BANKER</h3><div class="cards" id="bc"></div><div class="bac-total" id="bt">–</div></div>
      </div>
      <div class="bac-spots">
        <div class="bac-spot" data-s="player">PLAYER<small>1:1</small><span class="amt"></span></div>
        <div class="bac-spot" data-s="tie">TIE<small>8:1</small><span class="amt"></span></div>
        <div class="bac-spot" data-s="banker">BANKER<small>0.95:1</small><span class="amt"></span></div>
      </div><div class="pills" id="hist"></div></div>`));

    const total = () => bets.player + bets.banker + bets.tie;
    function renderBets() {
      $$('.bac-spot', stage).forEach((s) => { const v = bets[s.dataset.s]; $('.amt', s).textContent = v ? fmt(v) + ' ' + ctx.cur : 'Tap to bet'; });
      $('#total', controls).textContent = fmt(total()) + ' ' + ctx.cur;
    }
    $$('.bac-spot', stage).forEach((s) => s.addEventListener('click', () => {
      if (busy) return;
      if (total() + chip > ctx.balance()) return ui.toast('Not enough balance for that chip.', { icon: '⚠️', type: 'error' });
      bets[s.dataset.s] += chip; sound.chip(); renderBets();
    }));
    $$('.chip-select button', controls).forEach((b) => b.addEventListener('click', () => {
      chip = Number(b.dataset.v); localStorage.setItem('vc_bac_chip', chip); sound.click();
      $$('.chip-select button', controls).forEach((x) => x.classList.toggle('on', x === b));
    }));
    $('#clear', controls).addEventListener('click', () => { bets = { player: 0, banker: 0, tie: 0 }; sound.click(); renderBets(); });
    $('#rebet', controls).addEventListener('click', () => { if (last) { bets = { ...last }; sound.chip(); renderBets(); } });

    $('#deal', controls).addEventListener('click', async () => {
      if (busy) return;
      if (!total()) return ui.toast('Tap Player, Tie or Banker to place chips.', { icon: '👑' });
      busy = true;
      $('#deal', controls).disabled = true;
      const res = await ctx.play('baccarat', 'deal', { ...bets }).catch(() => null);
      if (!res) { busy = false; $('#deal', controls).disabled = false; return; }
      last = { ...bets };
      const pc = $('#pc', stage), bc = $('#bc', stage);
      pc.innerHTML = ''; bc.innerHTML = '';
      $('#pt', stage).textContent = '–'; $('#bt', stage).textContent = '–';
      $$('.bac-side', stage).forEach((s) => s.classList.remove('winner'));
      const order = [[pc, res.player[0]], [bc, res.banker[0]], [pc, res.player[1]], [bc, res.banker[1]]];
      for (const [el, c] of order) { el.append(ui.cardEl(c)); sound.card(); await sleep(380); }
      const t2 = (cards) => cards.slice(0, 2).reduce((a, c) => a + (c.r >= 10 ? 0 : c.r), 0) % 10;
      $('#pt', stage).textContent = t2(res.player);
      $('#bt', stage).textContent = t2(res.banker);
      if (res.player[2]) { await sleep(450); pc.append(ui.cardEl(res.player[2])); sound.card(); await sleep(380); $('#pt', stage).textContent = res.playerTotal; }
      if (res.banker[2]) { await sleep(450); bc.append(ui.cardEl(res.banker[2])); sound.card(); await sleep(380); $('#bt', stage).textContent = res.bankerTotal; }
      $('#pt', stage).textContent = res.playerTotal;
      $('#bt', stage).textContent = res.bankerTotal;
      if (res.winner !== 'tie') { $('#side-' + res.winner, stage).classList.add('winner'); fx.pop($('#side-' + res.winner + ' .bac-total', stage), { n: 26, speed: 380, color: '#f5c542', r: 110 }); }
      else $$('.bac-side', stage).forEach((s) => s.classList.add('winner'));
      ui.pill($('#hist', stage), res.winner[0].toUpperCase(), res.winner === 'player' ? 'g' : res.winner === 'banker' ? 'r' : 'y', 20);
      ui.showBanner(banner, res, ctx.cur, `${res.winner.toUpperCase()} wins ${res.playerTotal}–${res.bankerTotal}`);
      ctx.settle(res);
      bets = { player: 0, banker: 0, tie: 0 };
      renderBets();
      busy = false;
      $('#deal', controls).disabled = false;
    });
    renderBets();
  },
};
