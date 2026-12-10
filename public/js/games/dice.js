import * as ui from '../ui.js';
import { $, html, fmt } from '../ui.js';
import { sound } from '../sound.js';

export default {
  id: 'dice', name: 'Dice', icon: '🎲', tag: 'INSTANT',
  desc: 'Pick a target, roll over or under. You set the odds.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    let mode = localStorage.getItem('vc_dice_mode') || 'over';
    let target = Number(localStorage.getItem('vc_dice_target')) || 50;
    let busy = false;

    const bet = ui.betControl('dice', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Mode</span><div class="seg" id="mode"><button data-m="under">Roll under</button><button data-m="over">Roll over</button></div></label>
      <label class="field"><span>Target <b id="tval"></b></span><input type="range" id="target" min="2" max="98" step="1"></label>
      <div class="info-line">Win chance <b id="chance"></b></div>
      <div class="info-line">Multiplier <b id="mult"></b></div>
      <div class="info-line" style="margin-bottom:14px">Payout on win <b id="payout"></b></div>
      <button class="btn btn-primary btn-block" id="roll">Roll Dice</button>
      <p class="muted" style="font-size:.8rem;margin-bottom:0">Tip: press <kbd>Space</kbd> to roll.</p></div>`));

    stage.append(html(`<div style="width:100%;display:flex;flex-direction:column;align-items:center">
      <div class="dice-result" id="res">50.00</div>
      <div class="dice-track" id="track"><div class="winzone" id="zone"></div>
        <div class="dice-marker" id="marker" style="left:50%"><span class="bubble" id="mval">50.00</span></div></div>
      <div class="dice-scale"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
      <div class="pills" id="hist"></div></div>`));

    const range = $('#target', controls);
    range.value = target;

    function update() {
      const chance = mode === 'under' ? target : 100 - target;
      const mult = Math.floor((99 / chance) * 10000) / 10000;
      $('#tval', controls).textContent = target;
      $('#chance', controls).textContent = chance.toFixed(2) + '%';
      $('#mult', controls).textContent = mult.toFixed(4) + 'x';
      $('#payout', controls).textContent = fmt(bet.get() * mult) + ' ' + ctx.cur;
      const zone = $('#zone', stage);
      if (mode === 'under') { zone.style.left = '0%'; zone.style.width = target + '%'; }
      else { zone.style.left = target + '%'; zone.style.width = 100 - target + '%'; }
      controls.querySelectorAll('#mode button').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
      localStorage.setItem('vc_dice_mode', mode);
      localStorage.setItem('vc_dice_target', target);
    }
    range.addEventListener('input', () => { target = Number(range.value); sound.tick(); update(); });
    $('#mode', controls).addEventListener('click', (e) => { if (e.target.dataset.m) { mode = e.target.dataset.m; sound.click(); update(); } });
    bet.el.addEventListener('change', update);
    bet.el.addEventListener('input', update);
    update();

    async function roll() {
      if (busy) return;
      busy = true;
      $('#roll', controls).disabled = true;
      const res = await ctx.play('dice', 'roll', { bet: bet.get(), target, mode }).catch(() => null);
      if (!res) { busy = false; $('#roll', controls).disabled = false; return; }
      sound.spin();
      // Spin the number for a moment before revealing.
      const out = $('#res', stage);
      out.style.color = '';
      const t0 = performance.now();
      await new Promise((done) => {
        const step = (t) => {
          if (t - t0 < 500) { out.textContent = (Math.random() * 100).toFixed(2); requestAnimationFrame(step); } else done();
        };
        requestAnimationFrame(step);
      });
      out.textContent = res.roll.toFixed(2);
      out.style.color = res.win ? 'var(--green)' : 'var(--red)';
      $('#marker', stage).style.left = res.roll + '%';
      $('#mval', stage).textContent = res.roll.toFixed(2);
      ui.pill($('#hist', stage), res.roll.toFixed(2), res.win ? 'g' : 'r');
      ui.showBanner(banner, res, ctx.cur);
      ctx.settle(res);
      busy = false;
      $('#roll', controls).disabled = false;
    }
    $('#roll', controls).addEventListener('click', roll);
    const onKey = (e) => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); roll(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  },
};
