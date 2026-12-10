import * as ui from '../ui.js';
import { $, html, esc, fmt } from '../ui.js';
import { sound } from '../sound.js';
import { live, liveState } from '../live.js';
import { attachEmotes } from '../emotes.js';
import { syncCards, phaseTimer, flyChip } from '../table-ui.js';

const DUR = { betting: 12000, playing: 15000, result: 6000 };
const STATUS = {
  waiting: ['Seated', ''], playing: ['Thinking…', 'act'], stand: ['Stand', ''], doubled: ['Doubled', 'gold'],
  bust: ['BUST', 'loss'], blackjack: ['BLACKJACK', 'gold'],
};
const OUTCOME = { win: ['WIN', 'win'], blackjack: ['BLACKJACK!', 'gold'], push: ['PUSH', 'muted'], lose: ['LOSE', 'loss'], bust: ['BUST', 'loss'] };

export default {
  id: 'liveblackjack', name: 'Live Blackjack', icon: '♣️', tag: 'MULTIPLAYER', live: true,
  desc: 'Up to 7 players share one shoe and play against the same dealer.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    const me = ctx.me().username;
    let busy = false;
    let lastRound = 0;
    const seatEls = new Map();

    const bet = ui.betControl('liveblackjack', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <button class="btn btn-primary btn-block" id="sit">TAKE A SEAT</button>
      <div class="bj-actions" style="margin-top:10px;grid-template-columns:repeat(3,1fr)">
        <button class="btn" id="hit" disabled>Hit</button><button class="btn" id="stand" disabled>Stand</button><button class="btn" id="double" disabled>Double</button>
      </div>
      <div class="info-line" style="margin-top:10px">Your status <b id="mystatus">Not seated</b></div>
      <p class="muted" style="font-size:.8rem">Everyone bets, then everyone plays their hand at the same time before the timer ends (no answer = stand).
        Dealer peeks for blackjack and stands on all 17s. Blackjack pays 3:2. Keys: H hit · S stand · D double.</p></div>`));
    stage.append(html(`<div class="lt-wrap">
      <div class="phase-bar"><div class="phase-fill"></div><span>Connecting…</span></div>
      <div class="lt-dealer"><div class="lt-label">DEALER <span class="bj-total" id="dt" hidden></span></div><div class="cards" id="dealer"></div></div>
      <div class="lt-seats" id="seats"></div>
      <div class="muted lt-empty" id="empty">No one is seated yet. Place a bet to start the next hand!</div></div>`));

    const S = () => liveState.blackjack;
    const btn = (id) => $('#' + id, controls);
    const mySeat = () => (S() && S().seats ? S().seats.find((s) => s.username === me) : null);

    function seatHtml(s) {
      return `<div class="lt-seat ${s.username === me ? 'me' : ''}">
        <div class="lt-who">${ui.who(s, { level: true })}</div>
        <div class="cards" data-c></div>
        <div class="lt-foot"><span class="lt-chip" data-bet></span><span data-total class="bj-total" hidden></span><span data-st></span></div></div>`;
    }

    function render() {
      const s = S();
      if (!s) return;
      if (s.round !== lastRound) { lastRound = s.round; seatEls.clear(); $('#seats', stage).innerHTML = ''; $('#dealer', stage).innerHTML = ''; $('#dealer', stage).dataset.sig = ''; }
      // Dealer
      syncCards($('#dealer', stage), s.dealer || []);
      const dt = $('#dt', stage);
      dt.hidden = !(s.dealer && s.dealer.length);
      dt.textContent = s.dealerTotal;
      // Seats
      const seatsEl = $('#seats', stage);
      for (const seat of s.seats) {
        let el = seatEls.get(seat.username);
        if (!el) { el = html(seatHtml(seat)); seatEls.set(seat.username, el); seatsEl.append(el); }
        el.classList.toggle('acting', seat.status === 'playing' && s.phase === 'playing');
        syncCards($('[data-c]', el), seat.cards || [], { small: true, quiet: seat.username !== me });
        $('[data-bet]', el).textContent = fmt(seat.bet);
        const t = $('[data-total]', el);
        t.hidden = !seat.cards.length; t.textContent = seat.total;
        const o = seat.outcome ? OUTCOME[seat.outcome] : STATUS[seat.status];
        const stEl = $('[data-st]', el);
        stEl.className = 'lt-status ' + (o ? o[1] : '');
        stEl.textContent = o ? o[0] : '';
        if (seat.outcome && seat.payout > seat.bet) el.classList.add('won');
      }
      $('#empty', stage).hidden = s.seats.length > 0;
      // Controls
      const mine = mySeat();
      const canAct = s.phase === 'playing' && mine && mine.status === 'playing';
      btn('sit').disabled = busy || s.phase !== 'betting' || !!mine || s.seats.length >= s.seatsMax;
      btn('sit').textContent = mine && s.phase === 'betting' ? 'SEATED ✓' : s.seats.length >= s.seatsMax && !mine ? 'TABLE FULL' : 'TAKE A SEAT';
      bet.disable(!!mine || s.phase !== 'betting');
      btn('hit').disabled = btn('stand').disabled = busy || !canAct;
      btn('double').disabled = busy || !canAct || mine.cards.length !== 2 || mine.bet > ctx.balance();
      $('#mystatus', controls).textContent = !mine ? (s.phase === 'betting' ? 'Not seated' : 'Watching') : canAct ? 'Your move!' : (mine.outcome ? OUTCOME[mine.outcome][0] : (STATUS[mine.status] || ['…'])[0]);
    }

    async function act(action, body) {
      if (busy) return;
      busy = true; render();
      try {
        await ctx.live('blackjack', action, body);
        if (action === 'bet') { sound.chip(); flyChip(btn('sit'), $('#seats', stage)); } else sound.click();
      } catch { /* toast shown */ }
      busy = false; render();
    }
    btn('sit').addEventListener('click', () => act('bet', { bet: bet.get() }));
    btn('hit').addEventListener('click', () => act('hit'));
    btn('stand').addEventListener('click', () => act('stand'));
    btn('double').addEventListener('click', () => act('double'));
    const keys = { KeyH: 'hit', KeyS: 'stand', KeyD: 'double' };
    const onKey = (e) => {
      if (e.target !== document.body) return;
      if (e.code === 'Space') { e.preventDefault(); if (!btn('sit').disabled) btn('sit').click(); }
      const a = keys[e.code];
      if (a && !btn(a).disabled) btn(a).click();
    };
    document.addEventListener('keydown', onKey);

    let prevPhase = S() ? S().phase : null;
    const offs = [
      live.on('blackjack', () => {
        const s = S();
        if (s.phase === 'playing' && prevPhase !== 'playing' && mySeat() && mySeat().status === 'playing') sound.tick ? sound.tick() : sound.click();
        prevPhase = s.phase;
        render();
      }),
      live.on('hello', render),
      live.on('settle', (msg) => {
        if (msg.game !== 'liveblackjack') return;
        // The table state for this hand arrives right after the settle message.
        setTimeout(() => {
          const s = S();
          ui.showBanner(banner, msg.result, ctx.cur, s ? `Dealer ${s.dealerTotal > 21 ? 'busts' : s.dealerTotal}` : '');
          ui.celebrate(msg.result);
        }, 150);
      }),
      phaseTimer(stage, S, (s, left) => s.phase === 'betting' ? `Place your bets · ${(left / 1000).toFixed(1)}s`
        : s.phase === 'playing' ? `Players act · ${(left / 1000).toFixed(1)}s`
        : s.phase === 'result' ? 'Hand over · next hand soon' : 'Dealer plays…', DUR),
      attachEmotes(controls, stage, ctx, 'liveblackjack'),
      () => document.removeEventListener('keydown', onKey),
    ];
    render();
    return () => offs.forEach((f) => f());
  },
};
