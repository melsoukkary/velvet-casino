import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';

export default {
  id: 'coinflip', name: 'Coin Flip', icon: '🪙', tag: '1.96x',
  desc: 'Heads or tails? Double-or-nothing in one flip.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    let side = 'heads';
    let rot = 0;
    let busy = false;
    let streak = 0;

    const bet = ui.betControl('coinflip', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Choose a side</span></label>
      <div class="side-pick"><button data-s="heads" class="on">👑 Heads</button><button data-s="tails">⭐ Tails</button></div>
      <div class="info-line">Multiplier <b>1.96x</b></div>
      <div class="info-line" style="margin-bottom:14px">Payout on win <b id="pay"></b></div>
      <button class="btn btn-primary btn-block" id="flip">Flip Coin</button></div>`));
    stage.append(html(`<div style="display:flex;flex-direction:column;align-items:center">
      <div class="coin-scene"><div class="coin3d" id="coin"><div class="face heads">👑</div><div class="face tails">⭐</div></div></div>
      <div class="muted" id="streak">Win streak: 0</div>
      <div class="pills" id="hist"></div></div>`));

    const coin = $('#coin', stage);
    const updatePay = () => { $('#pay', controls).textContent = fmt(bet.get() * 1.96) + ' ' + ctx.cur; };
    bet.el.addEventListener('change', updatePay);
    bet.el.addEventListener('input', updatePay);
    updatePay();
    $$('.side-pick button', controls).forEach((b) => b.addEventListener('click', () => {
      side = b.dataset.s; sound.click();
      $$('.side-pick button', controls).forEach((x) => x.classList.toggle('on', x === b));
    }));

    $('#flip', controls).addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      $('#flip', controls).disabled = true;
      const res = await ctx.play('coinflip', 'flip', { bet: bet.get(), side }).catch(() => null);
      if (!res) { busy = false; $('#flip', controls).disabled = false; return; }
      sound.coin();
      // Spin at least 5 full turns and land on the right face.
      const base = Math.ceil(rot / 360) * 360 + 360 * 5;
      rot = base + (res.result === 'tails' ? 180 : 0);
      coin.style.transition = 'transform 1.6s cubic-bezier(.2,.8,.25,1)';
      coin.style.transform = `rotateY(${rot}deg)`;
      await sleep(1650);
      streak = res.win ? streak + 1 : 0;
      $('#streak', stage).textContent = `Win streak: ${streak}${streak >= 3 ? ' 🔥' : ''}`;
      ui.pill($('#hist', stage), res.result === 'heads' ? '👑' : '⭐', res.win ? 'g' : 'r', 16);
      ui.showBanner(banner, res, ctx.cur, res.result.toUpperCase());
      ctx.settle(res);
      busy = false;
      $('#flip', controls).disabled = false;
    });
  },
};
