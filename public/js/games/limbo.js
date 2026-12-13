import * as ui from '../ui.js';
import { $, html, fmt } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

export default {
  id: 'limbo', name: 'Limbo', icon: '🎯', tag: 'INSTANT',
  desc: 'Set a target multiplier. Beat it to win it.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    let busy = false;
    const bet = ui.betControl('limbo', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Target multiplier</span><input class="input" id="target" type="number" step="0.01" min="1.01" value="${localStorage.getItem('vc_limbo_target') || '2.00'}"></label>
      <div class="row" style="margin-bottom:12px">${[1.5, 2, 5, 10, 100].map((m) => `<button class="btn btn-sm grow" data-m="${m}">${m}x</button>`).join('')}</div>
      <div class="info-line">Win chance <b id="chance"></b></div>
      <div class="info-line" style="margin-bottom:14px">Payout on win <b id="pay"></b></div>
      <button class="btn btn-primary btn-block" id="go">PLAY</button></div>`));
    stage.append(html(`<div style="display:flex;flex-direction:column;align-items:center">
      <div class="limbo-num" id="num">1.00x</div>
      <div class="muted" id="tgt"></div>
      <div class="pills" id="hist"></div></div>`));

    const tIn = $('#target', controls);
    const target = () => Math.max(1.01, Math.min(1000000, Math.floor(Number(tIn.value) * 100) / 100 || 2));
    function update() {
      const t = target();
      $('#chance', controls).textContent = (99 / t).toFixed(4).replace(/\.?0+$/, '') + '%';
      $('#pay', controls).textContent = fmt(bet.get() * t) + ' ' + ctx.cur;
      $('#tgt', stage).textContent = `Target: ${t.toFixed(2)}x`;
      localStorage.setItem('vc_limbo_target', tIn.value);
    }
    tIn.addEventListener('input', update);
    tIn.addEventListener('change', () => { tIn.value = target().toFixed(2); update(); });
    controls.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { tIn.value = Number(b.dataset.m).toFixed(2); sound.click(); update(); }));
    bet.el.addEventListener('change', update);
    bet.el.addEventListener('input', update);
    update();

    $('#go', controls).addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      $('#go', controls).disabled = true;
      const t = target();
      const res = await ctx.play('limbo', 'play', { bet: bet.get(), target: t }).catch(() => null);
      if (!res) { busy = false; $('#go', controls).disabled = false; return; }
      const num = $('#num', stage);
      num.className = 'limbo-num';
      // Count up from 1.00 to the result (log scale so big numbers still finish quickly).
      const end = Math.log(res.result);
      let passed = false;
      await fx.tween(850, (e) => {
        const v = e >= 1 ? res.result : Math.exp(end * e);
        num.textContent = v.toFixed(2) + 'x';
        num.style.transform = `scale(${1 + Math.min(0.25, Math.log(v) * 0.06)})`;
        // Light up the moment the target is beaten.
        if (!passed && v >= t) { passed = true; num.classList.add('win'); if (num.isConnected) { sound.gem(); fx.pop(num, { n: 36, speed: 520, color: '#22c55e', r: 180, colors: ['#86efac', '#22c55e', '#f5c542', '#ffffff'] }); } }
      });
      num.style.transform = '';
      num.classList.toggle('win', res.win);
      num.classList.toggle('loss', !res.win);
      ui.pill($('#hist', stage), res.result.toFixed(2) + 'x', res.win ? 'g' : 'r', 14);
      ui.showBanner(banner, res, ctx.cur, `Target ${t.toFixed(2)}x`);
      ctx.settle(res);
      busy = false;
      $('#go', controls).disabled = false;
    });
    const onKey = (e) => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); $('#go', controls).click(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  },
};
