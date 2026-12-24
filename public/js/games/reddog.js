import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

const pct = (p) => (p * 100).toFixed(1) + '%';
const ratio = (pays) => `${pays}:1`;

export default {
  id: 'reddog', name: 'Red Dog', icon: '🐕', tag: 'CARDS',
  desc: 'Two cards are dealt. Will the third land between them? Raise when the gap is wide.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    let st = null; // the hand waiting for a decision
    let busy = false;

    const bet = ui.betControl('reddog', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <button class="btn btn-primary btn-block" id="deal">DEAL</button>
      <div class="rd-choice" id="choice" hidden>
        <div class="info-line">Win chance <b id="chance">–</b></div>
        <div class="info-line">Pays <b id="pays">–</b></div>
        <div class="rd-btns"><button class="btn btn-green" id="call">CALL<small id="callInfo"></small></button><button class="btn btn-purple" id="raise">RAISE<small id="raiseInfo"></small></button></div>
      </div>
      <p class="muted" style="font-size:.8rem">Aces are high. If the third card's rank is strictly between the first two, you win. Raising doubles your bet before the third card. Best play: raise on a spread of 7 or more.</p></div>`));
    stage.append(html(`<div class="rd-wrap">
      <div class="rd-table">
        <div class="rd-slot" id="c1"></div>
        <div class="rd-mid"><div class="rd-slot rd-third" id="c3"></div><div class="rd-spread" id="spread">Place a bet and deal</div></div>
        <div class="rd-slot" id="c2"></div>
      </div>
      <div class="rd-pays">
        <div data-s="1"><span>Spread 1</span><b>5:1</b></div>
        <div data-s="2"><span>Spread 2</span><b>4:1</b></div>
        <div data-s="3"><span>Spread 3</span><b>2:1</b></div>
        <div data-s="4"><span>Spread 4 to 11</span><b>1:1</b></div>
        <div data-s="0"><span>Cards next to each other</span><b>Push</b></div>
        <div data-s="p"><span>A pair, then the same rank</span><b>11:1</b></div>
      </div>
      <div class="pills" id="hist"></div></div>`));

    const slot = (id) => $('#' + id, stage);
    const put = (id, c, flip = true) => { const s = slot(id); s.innerHTML = ''; const el = ui.cardEl(c, { flip }); s.append(el); if (c) sound.card(); return el; };
    function backs() { ['c1', 'c2', 'c3'].forEach((id) => put(id, null, false)); slot('c3').classList.remove('in', 'out'); }
    function highlight(key) { $$('.rd-pays [data-s]', stage).forEach((d) => d.classList.toggle('on', d.dataset.s === key)); }
    const payKey = (spread) => (spread === null ? 'p' : spread === 0 ? '0' : spread >= 4 ? '4' : String(spread));

    function setDeciding(res) {
      st = res && res.state === 'deciding' ? res : null;
      const deciding = !!st;
      $('#choice', controls).hidden = !deciding;
      $('#deal', controls).hidden = deciding;
      bet.disable(deciding || busy);
      $('#deal', controls).disabled = busy;
      if (!deciding) return;
      $('#chance', controls).textContent = pct(st.chance);
      $('#pays', controls).textContent = ratio(st.pays);
      $('#callInfo', controls).textContent = `win ${fmt(st.bet * st.pays)}`;
      $('#raiseInfo', controls).textContent = `+${fmt(st.bet)} · win ${fmt(st.bet * 2 * st.pays)}`;
      $('#raise', controls).classList.toggle('best', st.spread >= 7);
      $('#call', controls).classList.toggle('best', st.spread < 7);
      $('#spread', stage).innerHTML = `Spread <b>${st.spread}</b> · ${pct(st.chance)} to win`;
      highlight(payKey(st.spread));
    }

    async function deal() {
      if (busy) return;
      busy = true;
      setDeciding(null);
      backs();
      highlight(null);
      $('#spread', stage).textContent = 'Dealing…';
      const res = await ctx.play('reddog', 'deal', { bet: bet.get() }).catch(() => null);
      if (!res) { busy = false; $('#spread', stage).textContent = 'Place a bet and deal'; setDeciding(null); return; }
      await sleep(250);
      put('c1', res.cards[0]);
      await sleep(380);
      put('c2', res.cards[1]);
      await sleep(420);
      if (res.done) return finish(res); // a pair or two cards next to each other: settled at once
      busy = false;
      setDeciding(res);
    }

    async function decide(action) {
      if (busy || !st) return;
      busy = true;
      $('#call', controls).disabled = $('#raise', controls).disabled = true;
      const res = await ctx.play('reddog', action).catch(() => null);
      $('#call', controls).disabled = $('#raise', controls).disabled = false;
      if (!res) { busy = false; return; }
      finish(res);
    }

    async function finish(res) {
      if (res.cards[2]) {
        await sleep(200);
        const el = put('c3', res.cards[2]);
        el.classList.add('big-card');
        await sleep(420);
      }
      const third = slot('c3');
      const label = res.pair ? (res.state === 'won' ? 'Three of a kind!' : 'Pair: push')
        : res.spread === 0 ? 'Next to each other: push'
          : res.state === 'won' ? `Inside!${res.raised ? ' (raised)' : ''}` : `Outside${res.raised ? ' (raised)' : ''}`;
      third.classList.toggle('in', res.state === 'won');
      third.classList.toggle('out', res.state === 'lost');
      $('#spread', stage).textContent = label;
      highlight(payKey(res.pair ? null : res.spread));
      if (res.state === 'won') fx.pop(third, { n: 30, speed: 420, colors: fx.GOLD });
      if (res.state === 'lost') fx.replay(stage, 'shake', 450);
      ui.pill($('#hist', stage), res.state === 'won' ? '✓' : res.state === 'lost' ? '✕' : '=', res.state === 'won' ? 'g' : res.state === 'lost' ? 'r' : 'y', 16);
      ui.showBanner(banner, res, ctx.cur, label);
      ctx.settle(res);
      busy = false;
      setDeciding(null);
    }

    $('#deal', controls).addEventListener('click', deal);
    $('#call', controls).addEventListener('click', () => decide('call'));
    $('#raise', controls).addEventListener('click', () => decide('raise'));
    const onKey = (e) => {
      if (e.target !== document.body) return;
      if (e.code === 'Space') { e.preventDefault(); if (st) decide('call'); else deal(); }
      if (e.code === 'KeyR' && st) decide('raise');
    };
    document.addEventListener('keydown', onKey);

    backs();
    // A hand left open (a reload, or another tab) comes back as it was.
    ctx.play('reddog', 'state').then((res) => {
      if (res.state !== 'deciding') return;
      put('c1', res.cards[0], false);
      put('c2', res.cards[1], false);
      setDeciding(res);
    }).catch(() => {});
    return () => document.removeEventListener('keydown', onKey);
  },
};
