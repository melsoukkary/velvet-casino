import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

const RANK = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

export default {
  id: 'dragontiger', name: 'Dragon Tiger', icon: '🐲', tag: 'FAST CARDS',
  desc: 'One card for the Dragon, one for the Tiger. Higher card wins. The simplest card game there is!',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    const bets = { dragon: 0, tiger: 0, tie: 0 };
    let busy = false;

    const chip = ui.betControl('dragontiger', ctx, { label: 'Chip value' });
    controls.append(chip.el);
    controls.append(html(`<div>
      <div class="info-line">Total bet <b id="tot">0</b></div>
      <div class="row" style="margin:12px 0"><button class="btn btn-sm grow" id="rebet">↻ Rebet</button><button class="btn btn-sm grow" id="clear">✕ Clear</button></div>
      <button class="btn btn-primary btn-block" id="deal">DEAL</button>
      <p class="muted" style="font-size:.8rem">Tap a spot to add a chip. Dragon and Tiger pay 1:1, and on a tie you get half of those bets back. Tie pays 11:1. Aces are low.</p></div>`));
    stage.append(html(`<div style="width:100%">
      <div class="dt-table">
        <div class="dt-side dragon" id="sd"><h3>🐲 DRAGON</h3><div class="cards" id="cd"></div></div>
        <div class="dt-vs">VS</div>
        <div class="dt-side tiger" id="st"><h3>🐯 TIGER</h3><div class="cards" id="ct"></div></div>
      </div>
      <div class="bac-spots dt-spots">
        <button class="bac-spot" data-b="dragon">DRAGON<small>pays 1:1</small><span class="amt">0</span></button>
        <button class="bac-spot" data-b="tie">TIE<small>pays 11:1</small><span class="amt">0</span></button>
        <button class="bac-spot" data-b="tiger">TIGER<small>pays 1:1</small><span class="amt">0</span></button>
      </div>
      <div class="pills" id="hist"></div></div>`));

    let lastBets = JSON.parse(localStorage.getItem('vc_dt_last') || 'null');
    const total = () => bets.dragon + bets.tiger + bets.tie;
    function renderBets() {
      $$('.bac-spot', stage).forEach((s) => { s.querySelector('.amt').textContent = fmt(bets[s.dataset.b]); s.classList.toggle('has', bets[s.dataset.b] > 0); });
      $('#tot', controls).textContent = fmt(total()) + ' ' + ctx.cur;
      $('#deal', controls).disabled = busy || !total();
      $('#rebet', controls).disabled = busy || !lastBets;
    }
    const backs = () => { $('#cd', stage).innerHTML = ''; $('#ct', stage).innerHTML = ''; $('#cd', stage).append(ui.cardEl(null)); $('#ct', stage).append(ui.cardEl(null)); };

    $('.dt-spots', stage).addEventListener('click', (e) => {
      const s = e.target.closest('.bac-spot');
      if (!s || busy) return;
      if (total() + chip.get() > ctx.balance()) return ui.toast('Not enough balance for that chip.', { icon: '⚠️', type: 'error' });
      bets[s.dataset.b] += chip.get();
      sound.chip();
      s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump');
      renderBets();
    });
    $('#clear', controls).addEventListener('click', () => { bets.dragon = bets.tiger = bets.tie = 0; sound.click(); renderBets(); });
    $('#rebet', controls).addEventListener('click', () => { if (lastBets) { Object.assign(bets, lastBets); sound.chip(); renderBets(); } });

    $('#deal', controls).addEventListener('click', async () => {
      if (busy || !total()) return;
      busy = true;
      renderBets();
      $('#sd', stage).classList.remove('winner', 'loser');
      $('#st', stage).classList.remove('winner', 'loser');
      const res = await ctx.play('dragontiger', 'deal', { ...bets }).catch(() => null);
      if (!res) { busy = false; renderBets(); return; }
      lastBets = { ...bets };
      localStorage.setItem('vc_dt_last', JSON.stringify(lastBets));
      backs();
      await sleep(480);
      sound.card();
      $('#cd', stage).innerHTML = ''; $('#cd', stage).append(ui.cardEl(res.dragon, { flip: true }));
      await sleep(550);
      sound.card();
      $('#ct', stage).innerHTML = ''; $('#ct', stage).append(ui.cardEl(res.tiger, { flip: true }));
      await sleep(650);
      if (res.winner !== 'tie') fx.pop($(res.winner === 'dragon' ? '#cd' : '#ct', stage), { n: 30, speed: 420, color: '#f5c542', colors: res.winner === 'dragon' ? fx.FIRE : fx.GOLD });
      if (res.winner === 'tie') { $('#sd', stage).classList.add('winner'); $('#st', stage).classList.add('winner'); }
      else { $(res.winner === 'dragon' ? '#sd' : '#st', stage).classList.add('winner'); $(res.winner === 'dragon' ? '#st' : '#sd', stage).classList.add('loser'); }
      ui.pill($('#hist', stage), res.winner === 'dragon' ? '🐲' : res.winner === 'tiger' ? '🐯' : '🤝', res.winner === 'dragon' ? 'r' : res.winner === 'tiger' ? 'y' : 'g', 16);
      const label = res.winner === 'tie' ? `Tie · ${RANK[res.dragon.r] || res.dragon.r}` : `${res.winner === 'dragon' ? 'Dragon' : 'Tiger'} wins`;
      ui.showBanner(banner, res, ctx.cur, label);
      ctx.settle(res);
      bets.dragon = bets.tiger = bets.tie = 0;
      busy = false;
      renderBets();
    });

    backs();
    renderBets();
  },
};
