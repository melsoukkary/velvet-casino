import * as ui from '../ui.js';
import { $, $$, html, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

export default {
  id: 'poker', name: 'Poker', icon: '♠️', tag: 'JACKS OR BETTER',
  desc: 'Video poker: hold the best cards, draw, and hit a winning hand.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    const PAYS = ctx.config.games.pokerPays;
    let phase = 'idle'; // idle | dealt
    let holds = [false, false, false, false, false];
    let busy = false;

    const bet = ui.betControl('poker', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <button class="btn btn-primary btn-block" id="go">DEAL</button>
      <h3 style="margin-top:18px">Paytable <span class="muted" style="font-size:.8rem">(× bet)</span></h3>
      <table class="paytable">${PAYS.map(([n, m]) => `<tr data-n="${n}"><td>${n}</td><td>${m}x</td></tr>`).join('')}</table>
      <p class="muted" style="font-size:.8rem">Tap cards (or press 1–5) to hold them, then Draw. "Jacks or Better" means a pair of J, Q, K or A.</p></div>`));
    stage.append(html(`<div style="width:100%;display:flex;flex-direction:column;align-items:center">
      <div class="cards poker-cards" id="cards">${[0, 1, 2, 3, 4].map((i) => `<div class="poker-slot" data-i="${i}"><div class="card back"></div><div class="hold-tag"></div></div>`).join('')}</div>
      <h2 id="hand" style="margin-top:18px;min-height:1.3em" class="gold"></h2></div>`));

    const go = $('#go', controls);
    const slots = $$('.poker-slot', stage);

    function highlight(name) {
      $$('.paytable tr', controls).forEach((r) => r.classList.toggle('hl', r.dataset.n === name));
    }
    function setCard(i, c, delay = 0) {
      const old = slots[i].querySelector('.card');
      const el = ui.cardEl(c, { delay });
      if (holds[i] && phase === 'dealt') el.classList.add('held');
      old.replaceWith(el);
    }
    function renderHolds() {
      slots.forEach((s, i) => {
        const c = s.querySelector('.card');
        if (holds[i]) c.classList.add('dealt'); // so letting go doesn't deal it again
        c.classList.toggle('held', holds[i]);
        s.querySelector('.hold-tag').textContent = holds[i] ? 'HELD' : '';
      });
    }
    function showDealt(res) {
      phase = 'dealt';
      holds = [false, false, false, false, false];
      res.hand.forEach((c, i) => setCard(i, c, i * 110));
      for (let i = 0; i < 5; i++) setTimeout(sound.card, i * 110);
      renderHolds();
      $('#hand', stage).textContent = res.hint ? `You have: ${res.hint}` : '';
      highlight(res.hint);
      go.textContent = 'DRAW';
      bet.disable(true);
    }

    slots.forEach((s, i) => s.addEventListener('click', () => {
      if (phase !== 'dealt' || busy) return;
      holds[i] = !holds[i];
      sound.click();
      renderHolds();
    }));

    go.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      go.disabled = true;
      if (phase === 'idle') {
        const res = await ctx.play('poker', 'deal', { bet: bet.get() }).catch(() => null);
        if (res) showDealt(res);
      } else {
        const res = await ctx.play('poker', 'draw', { holds }).catch(() => null);
        if (res) {
          let d = 0;
          res.hand.forEach((c, i) => { if (!holds[i]) { setCard(i, c, d); setTimeout(sound.card, d); d += 140; } });
          await sleep(d + 480);
          phase = 'idle';
          holds = [false, false, false, false, false];
          slots.forEach((s) => { s.querySelector('.card').classList.remove('held'); s.querySelector('.hold-tag').textContent = ''; });
          $('#hand', stage).textContent = res.handName || 'No win';
          highlight(res.handName);
          if (res.payout) slots.forEach((s, i) => setTimeout(() => fx.replay(s, 'cheer', 600), i * 70));
          ui.showBanner(banner, res, ctx.cur, res.handName || '');
          ctx.settle(res);
          go.textContent = 'DEAL';
          bet.disable(false);
        }
      }
      busy = false;
      go.disabled = false;
    });

    const onKey = (e) => {
      if (e.target !== document.body) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 5) slots[n - 1].click();
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); go.click(); }
    };
    document.addEventListener('keydown', onKey);

    // Resume an unfinished hand.
    ctx.play('poker', 'state').then((res) => { if (res.state === 'dealt') showDealt(res); }).catch(() => {});
    return () => document.removeEventListener('keydown', onKey);
  },
};
