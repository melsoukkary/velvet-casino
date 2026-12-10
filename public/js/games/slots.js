import * as ui from '../ui.js';
import { $, $$, html, sleep } from '../ui.js';
import { sound } from '../sound.js';

const SYM = { cherry: '🍒', lemon: '🍋', orange: '🍊', grape: '🍇', bell: '🔔', diamond: '💎', seven: '7️⃣' };
const KEYS = Object.keys(SYM);
const rand = () => KEYS[(Math.random() * KEYS.length) | 0];

export default {
  id: 'slots', name: 'Slots', icon: '🎰', tag: 'JACKPOT 500x',
  desc: 'Three reels, one payline. Line up three 7s for 500x.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    let busy = false;
    let auto = false;
    let alive = true;

    const bet = ui.betControl('slots', ctx);
    controls.append(bet.el);
    const pays = ctx.config.games.slots.slice().reverse();
    controls.append(html(`<div>
      <button class="btn btn-primary btn-block" id="spin">SPIN</button>
      <button class="btn btn-block" id="auto" style="margin-top:8px">▶ Auto spin</button>
      <h3 style="margin-top:18px">Paytable</h3>
      <table class="paytable">${pays.map((p) => `<tr data-k="3× ${p.id}"><td>${SYM[p.id].repeat(3)}</td><td>${p.pay3}x</td></tr>`).join('')}
        <tr data-k="2× cherry"><td>Any two 🍒</td><td>1.5x</td></tr></table></div>`));

    stage.append(html(`<div style="display:flex;flex-direction:column;align-items:center">
      <div class="slot-machine"><div class="slot-title">★ VELVET SLOTS ★</div>
        <div class="reels" id="reels">${[0, 1, 2].map(() => `<div class="reel"><div class="strip">${[rand(), rand(), rand()].map((s) => `<div class="sym">${SYM[s]}</div>`).join('')}</div></div>`).join('')}<div class="payline"></div></div>
      </div><div class="pills" id="hist"></div></div>`));

    const reels = $$('.reel', stage);

    async function spinReel(reel, result, duration) {
      const strip = $('.strip', reel);
      const symH = reel.clientHeight / 3;
      const n = 22 + Math.floor(duration / 100);
      const syms = [];
      // Keep the currently visible 3 symbols at the top so the spin starts seamlessly.
      const current = [...strip.children].slice(-3).map((c) => c.textContent);
      for (let i = 0; i < n; i++) syms.push(SYM[rand()]);
      syms.push(SYM[rand()], SYM[result], SYM[rand()]);
      strip.style.transition = 'none';
      strip.innerHTML = [...current, ...syms].map((s) => `<div class="sym">${s}</div>`).join('');
      strip.style.transform = 'translateY(0)';
      void strip.offsetHeight;
      strip.style.transition = `transform ${duration}ms cubic-bezier(.15,.75,.25,1.02)`;
      strip.style.transform = `translateY(${-(strip.children.length - 3) * symH}px)`;
      await sleep(duration);
      sound.reelStop();
    }

    async function spin() {
      if (busy) return;
      busy = true;
      $('#spin', controls).disabled = true;
      $('#reels', stage).classList.remove('won');
      $$('.paytable tr', controls).forEach((r) => r.classList.remove('hl'));
      const res = await ctx.play('slots', 'spin', { bet: bet.get() }).catch(() => null);
      if (!res) { busy = false; auto = false; syncAuto(); $('#spin', controls).disabled = false; return; }
      sound.spin();
      const ticker = setInterval(sound.tick, 90);
      await Promise.all(reels.map((r, i) => spinReel(r, res.reels[i], 1100 + i * 450)));
      clearInterval(ticker);
      if (res.line) {
        $('#reels', stage).classList.add('won');
        const row = controls.querySelector(`tr[data-k="${res.line}"]`);
        if (row) row.classList.add('hl');
      }
      ui.pill($('#hist', stage), res.reels.map((r) => SYM[r]).join(''), res.payout > res.bet ? 'g' : res.payout ? 'y' : 'r', 8);
      ui.showBanner(banner, res, ctx.cur, res.line ? res.line.replace(/(\w+)$/, (m) => SYM[m]) : '');
      ctx.settle(res);
      busy = false;
      $('#spin', controls).disabled = false;
      if (auto && alive) setTimeout(() => auto && alive && spin(), 700);
    }

    function syncAuto() { $('#auto', controls).textContent = auto ? '■ Stop auto' : '▶ Auto spin'; $('#auto', controls).classList.toggle('btn-purple', auto); }
    $('#spin', controls).addEventListener('click', spin);
    $('#auto', controls).addEventListener('click', () => { auto = !auto; syncAuto(); sound.click(); if (auto) spin(); });
    const onKey = (e) => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); spin(); } };
    document.addEventListener('keydown', onKey);
    return () => { alive = false; auto = false; document.removeEventListener('keydown', onKey); };
  },
};
