import * as ui from '../ui.js';
import { $, html, sleep } from '../ui.js';
import { sound } from '../sound.js';

const RESULT_TEXT = { win: ['WIN', 'win'], blackjack: ['BLACKJACK!', 'gold'], push: ['PUSH', 'muted'], lose: ['LOSE', 'loss'], bust: ['BUST', 'loss'] };

export default {
  id: 'blackjack', name: 'Blackjack', icon: '🃏', tag: 'BJ PAYS 3:2',
  desc: 'Beat the dealer to 21. Double, split and hit your way to a win.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    let busy = false;
    let shown = { dealer: 0, hands: [] }; // number of cards already rendered (for animation)

    const bet = ui.betControl('blackjack', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <button class="btn btn-primary btn-block" id="deal">DEAL</button>
      <div class="bj-actions" style="margin-top:10px">
        <button class="btn" id="hit" disabled>Hit</button><button class="btn" id="stand" disabled>Stand</button>
        <button class="btn" id="double" disabled>Double</button><button class="btn" id="split" disabled>Split</button>
      </div>
      <p class="muted" style="font-size:.8rem">Dealer stands on all 17s. Blackjack pays 3:2. Split once; split aces get one card each. Keys: H hit · S stand · D double · P split.</p></div>`));
    stage.append(html(`<div style="width:100%">
      <div class="bj-area"><h3>DEALER <span class="bj-total" id="dt" hidden></span></h3><div class="cards" id="dealer"></div></div>
      <div class="bj-sep"></div>
      <div class="bj-area"><h3>YOU</h3><div class="bj-hands" id="hands"><div class="cards"></div></div></div></div>`));

    const btn = (id) => $('#' + id, controls);

    function setButtons(st) {
      const playing = st && st.state === 'playing';
      btn('deal').disabled = playing || busy;
      bet.disable(playing);
      btn('hit').disabled = !playing || busy;
      btn('stand').disabled = !playing || busy;
      btn('double').disabled = !playing || busy || !st.canDouble;
      btn('split').disabled = !playing || busy || !st.canSplit;
    }

    async function render(st, { fresh = false } = {}) {
      if (fresh) shown = { dealer: 0, hands: [] };
      const dealerEl = $('#dealer', stage);
      const handsEl = $('#hands', stage);
      // Dealer
      const prevDealer = shown.dealer;
      const hadHole = dealerEl.querySelector('.card.back');
      if (hadHole && st.dealer[1]) { hadHole.replaceWith(ui.cardEl(st.dealer[1], { flip: true })); sound.card(); await sleep(250); }
      // Players
      if (st.hands.length !== shown.hands.length) { handsEl.innerHTML = ''; shown.hands = st.hands.map(() => 0); }
      let delay = 0;
      const finals = [];
      st.hands.forEach((h, hi) => {
        let wrap = handsEl.children[hi];
        if (!wrap) {
          wrap = html(`<div class="bj-hand"><div class="cards"></div><div class="res"></div></div>`);
          handsEl.append(wrap);
        }
        wrap.classList.toggle('active', st.state === 'playing' && st.hands.length > 1 && hi === st.idx);
        const cardsEl = wrap.querySelector('.cards');
        for (let i = shown.hands[hi]; i < h.cards.length; i++) {
          cardsEl.append(ui.cardEl(h.cards[i], { delay }));
          delay += fresh ? 0 : 120;
        }
        shown.hands[hi] = h.cards.length;
        // Win/lose is only written once the dealer's cards are out (see below), so it isn't given away early.
        const label = (r) => `<span class="bj-total">${h.total}</span> ${r ? `<span class="bj-res ${r[1]}">${r[0]}</span>` : ''}${st.hands.length > 1 ? ` <span class="muted">· ${h.bet}</span>` : ''}`;
        const resEl = wrap.querySelector('.res');
        if (fresh) resEl.innerHTML = ''; else resEl.innerHTML = label(h.result === 'bust' ? RESULT_TEXT.bust : null);
        finals.push(() => { resEl.innerHTML = label(RESULT_TEXT[h.result]); });
      });
      // Deal initial cards in alternating order for a nicer feel.
      if (fresh) {
        const pc = handsEl.querySelectorAll('.card');
        pc.forEach((c, i) => c.style.setProperty('--d', `${i * 260}ms`));
      }
      const startDealer = Math.max(prevDealer, hadHole ? 2 : 0);
      for (let i = startDealer; i < st.dealer.length; i++) {
        const c = ui.cardEl(st.dealer[i], { delay: fresh ? 130 + i * 260 : 0 });
        dealerEl.append(c);
        if (!fresh) { sound.card(); await sleep(380); }
      }
      if (fresh) { for (let i = 0; i < 4; i++) setTimeout(sound.card, i * 260); await sleep(900); }
      shown.dealer = st.dealer.length;
      const dt = $('#dt', stage);
      dt.hidden = false;
      dt.textContent = st.dealerTotal;
      finals.forEach((f) => f());
    }

    async function act(action, body) {
      if (busy) return;
      busy = true;
      setButtons(null);
      btn('deal').disabled = true;
      const res = await ctx.play('blackjack', action, body).catch(() => null);
      if (!res) { busy = false; const st = await ctx.play('blackjack', 'state').catch(() => null); setButtons(st); return; }
      if (action === 'deal') { $('#dealer', stage).innerHTML = ''; $('#hands', stage).innerHTML = ''; }
      else if (action !== 'deal') sound.card();
      await render(res, { fresh: action === 'deal' });
      busy = false;
      if (res.done) {
        const anyBJ = res.hands.some((h) => h.result === 'blackjack');
        ui.showBanner(banner, res, ctx.cur, anyBJ ? 'Blackjack!' : `Dealer ${res.dealerTotal > 21 ? 'busts' : res.dealerTotal}`);
        ctx.settle(res);
        setButtons(null);
      } else setButtons(res);
    }

    btn('deal').addEventListener('click', () => act('deal', { bet: bet.get() }));
    btn('hit').addEventListener('click', () => act('hit'));
    btn('stand').addEventListener('click', () => act('stand'));
    btn('double').addEventListener('click', () => act('double'));
    btn('split').addEventListener('click', () => act('split'));
    const keys = { KeyH: 'hit', KeyS: 'stand', KeyD: 'double', KeyP: 'split' };
    const onKey = (e) => {
      if (e.target !== document.body) return;
      if (e.code === 'Space') { e.preventDefault(); if (!btn('deal').disabled) btn('deal').click(); }
      const a = keys[e.code];
      if (a && !btn(a).disabled) btn(a).click();
    };
    document.addEventListener('keydown', onKey);

    // Resume an unfinished hand.
    setButtons(null);
    ctx.play('blackjack', 'state').then(async (res) => {
      if (res.state === 'playing') { await render(res, { fresh: true }); setButtons(res); }
    }).catch(() => {});

    return () => document.removeEventListener('keydown', onKey);
  },
};
