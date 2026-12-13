import * as ui from '../ui.js';
import { $, $$, html } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

import { spriteUrl } from '../sprites.js';

const KEYS = ['cherry', 'lemon', 'orange', 'grape', 'bell', 'diamond', 'seven'];
const SYM = Object.fromEntries(KEYS.map((k) => [k, `<img class="spr" src="${spriteUrl(k)}" alt="${k}" draggable="false">`]));
const bulbs = (n) => `<div class="bulbs">${Array.from({ length: n }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>`;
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
        <tr data-k="2× cherry"><td>Any two ${SYM.cherry}</td><td>1.5x</td></tr></table></div>`));

    stage.append(html(`<div style="display:flex;flex-direction:column;align-items:center">
      <div class="slot-machine"><div class="slot-top">${bulbs(13)}<div class="slot-title">Velvet Slots</div></div>
        <div class="reels" id="reels">${[0, 1, 2].map(() => `<div class="reel"><div class="strip">${[rand(), rand(), rand()].map((s) => `<div class="sym">${SYM[s]}</div>`).join('')}</div></div>`).join('')}<div class="payline"></div></div>${bulbs(13)}
      </div><div class="pills" id="hist"></div></div>`));

    const reels = $$('.reel', stage);

    async function spinReel(reel, result, duration) {
      const strip = $('.strip', reel);
      const symH = reel.clientHeight / 3;
      const n = 16 + Math.floor(duration / 70);
      const draw = (list) => { strip.innerHTML = list.map((s) => `<div class="sym">${s}</div>`).join(''); };
      // The three visible symbols sit at the bottom of the new strip, so the spin starts seamlessly.
      const current = [...strip.children].map((c) => c.innerHTML);
      const final = [SYM[rand()], SYM[result], SYM[rand()]];
      draw([...final, ...Array.from({ length: n }, () => SYM[rand()]), ...current]);
      const from = -(n + 3) * symH;
      reel.classList.remove('land');
      reel.classList.add('spinning');
      await fx.tween(duration, (e, k) => {
        strip.style.transform = `translateY(${from * (1 - e)}px)`;
        if (k > 0.72) reel.classList.remove('spinning');
      }, (k) => (k < 0.12 ? k * k * 4 : 0.0576 + (1 - 0.0576) * (1 - Math.pow(1 - (k - 0.12) / 0.88, 2.4))));
      // Keep only what's visible: resizing the window can't push the reels out of line any more.
      draw(final);
      strip.style.transform = '';
      reel.classList.remove('spinning', 'tease');
      fx.replay(reel, 'land', 350);
      if (reel.isConnected) sound.reelStop();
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
      const machine = $('.slot-machine', stage);
      machine.classList.add('lit');
      const stop = fx.ticker(sound.tick, 90, stage);
      // Two of a kind on the first reels: the last one takes its time.
      const tease = res.reels[0] === res.reels[1];
      const first = [spinReel(reels[0], res.reels[0], 1000), spinReel(reels[1], res.reels[1], 1400)];
      const third = spinReel(reels[2], res.reels[2], tease ? 3000 : 1800);
      await Promise.all(first);
      if (tease && !fx.reduced()) reels[2].classList.add('tease');
      await third;
      stop();
      machine.classList.remove('lit');
      if (res.line) {
        $('#reels', stage).classList.add('won');
        const row = controls.querySelector(`tr[data-k="${res.line}"]`);
        if (row) row.classList.add('hl');
        const pair = res.line.startsWith('2');
        reels.forEach((r, i) => {
          if (pair && res.reels[i] !== 'cherry') return;
          const s = r.querySelectorAll('.sym')[1];
          s.classList.add('hit');
          fx.pop(s, { n: 26, speed: 460, color: '#f5c542' });
        });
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
