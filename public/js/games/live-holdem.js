import * as ui from '../ui.js';
import { $, html, fmt } from '../ui.js';
import { sound } from '../sound.js';
import { live, liveState } from '../live.js';
import { attachEmotes } from '../emotes.js';
import { syncCards, phaseTimer, flyChip } from '../table-ui.js';

const DUR = { betting: 12000, decide: 15000, result: 7000 };
const STATUS = { waiting: ['Ante in', ''], deciding: ['Deciding…', 'act'], called: ['CALLED', 'gold'], folded: ['Folded', 'muted'] };
const OUTCOME = { win: ['WIN', 'win'], 'no-qualify': ['DEALER NO QUALIFY', 'win'], push: ['PUSH', 'muted'], lose: ['LOSE', 'loss'], fold: ['Folded', 'muted'] };
const PAYTABLE = [['Royal / Straight flush', '100:1 / 20:1'], ['Four of a kind', '10:1'], ['Full house', '3:1'], ['Flush', '2:1'], ['Straight or lower', '1:1']];

export default {
  id: 'liveholdem', name: "Live Hold'em", icon: '♠️', tag: 'MULTIPLAYER', live: true,
  desc: "Shared flop, private hole cards. Everyone takes on the dealer's hand.",
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    const me = ctx.me().username;
    let busy = false;
    let lastRound = 0;
    const seatEls = new Map();

    const bet = ui.betControl('liveholdem', ctx, { label: 'Ante' });
    controls.append(bet.el);
    controls.append(html(`<div>
      <button class="btn btn-primary btn-block" id="sit">PLACE ANTE</button>
      <div class="bj-actions" style="margin-top:10px;grid-template-columns:1fr 1fr">
        <button class="btn btn-primary" id="call" disabled>Call (2×)</button><button class="btn" id="fold" disabled>Fold</button>
      </div>
      <div class="info-line" style="margin-top:10px">Your hand <b id="myhand">—</b></div>
      <div class="info-line">Your status <b id="mystatus">Not seated</b></div>
      <details class="he-rules"><summary>How it works & ante bonus</summary>
        <p class="muted">Place an ante (keep 2× free). You and the dealer get 2 cards and the flop is shown. <b>Call</b> (2× ante) to see the turn and river, or <b>fold</b> and lose the ante. No answer = fold.
        The dealer needs a pair of 4s or better to qualify. If they don't, your ante wins and your call is returned. If they do, the best 5-card hand wins: ante pays the bonus below, call pays 1:1.</p>
        <table class="paytable">${PAYTABLE.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table></details></div>`));
    stage.append(html(`<div class="lt-wrap">
      <div class="phase-bar"><div class="phase-fill"></div><span>Connecting…</span></div>
      <div class="lt-dealer"><div class="lt-label">DEALER <span class="bj-total" id="dh" hidden></span></div><div class="cards" id="dealer"></div></div>
      <div class="lt-board"><div class="lt-label">BOARD</div><div class="cards" id="board"></div></div>
      <div class="lt-seats" id="seats"></div>
      <div class="muted lt-empty" id="empty">No one is at the table yet. Place an ante to start the next hand!</div></div>`));

    const S = () => liveState.holdem;
    const btn = (id) => $('#' + id, controls);
    const mySeat = () => (S() && S().seats ? S().seats.find((s) => s.username === me) : null);

    function seatHtml(s) {
      return `<div class="lt-seat ${s.username === me ? 'me' : ''}">
        <div class="lt-who">${ui.who(s, { level: true })}</div>
        <div class="cards" data-c></div>
        <div class="lt-hand" data-h></div>
        <div class="lt-foot"><span class="lt-chip" data-bet></span><span data-st></span></div></div>`;
    }

    function render() {
      const s = S();
      if (!s) return;
      if (s.round !== lastRound) {
        lastRound = s.round; seatEls.clear();
        $('#seats', stage).innerHTML = '';
        for (const id of ['dealer', 'board']) { $('#' + id, stage).innerHTML = ''; $('#' + id, stage).dataset.sig = ''; }
      }
      syncCards($('#dealer', stage), s.dealer || []);
      syncCards($('#board', stage), s.board || [], { stagger: 220 });
      const dh = $('#dh', stage);
      dh.hidden = !s.dealerHand;
      dh.textContent = s.dealerHand ? `${s.dealerHand}${s.dealerQualifies ? '' : ' · no qualify'}` : '';
      const seatsEl = $('#seats', stage);
      for (const seat of s.seats) {
        let el = seatEls.get(seat.username);
        if (!el) { el = html(seatHtml(seat)); seatEls.set(seat.username, el); seatsEl.append(el); }
        el.classList.toggle('acting', seat.status === 'deciding' && s.phase === 'decide');
        el.classList.toggle('folded', seat.status === 'folded');
        syncCards($('[data-c]', el), seat.cards || [], { small: true, quiet: seat.username !== me });
        $('[data-bet]', el).textContent = fmt(seat.ante + seat.call);
        $('[data-h]', el).textContent = seat.hand || '';
        const o = seat.outcome ? OUTCOME[seat.outcome] : STATUS[seat.status];
        const stEl = $('[data-st]', el);
        stEl.className = 'lt-status ' + (o ? o[1] : '');
        stEl.textContent = o ? o[0] : '';
        if (seat.outcome && seat.payout > seat.ante + seat.call) el.classList.add('won');
      }
      $('#empty', stage).hidden = s.seats.length > 0;
      const mine = mySeat();
      const canAct = s.phase === 'decide' && mine && mine.status === 'deciding';
      btn('sit').disabled = busy || s.phase !== 'betting' || !!mine || s.seats.length >= s.seatsMax;
      btn('sit').textContent = mine && s.phase === 'betting' ? 'ANTE PLACED ✓' : s.seats.length >= s.seatsMax && !mine ? 'TABLE FULL' : 'PLACE ANTE';
      bet.disable(!!mine || s.phase !== 'betting');
      btn('call').disabled = btn('fold').disabled = busy || !canAct;
      if (mine) btn('call').textContent = `Call ${fmt(mine.ante * 2)}`;
      else btn('call').textContent = 'Call (2×)';
      $('#myhand', controls).textContent = mine && mine.hand ? mine.hand : '—';
      $('#mystatus', controls).textContent = !mine ? (s.phase === 'betting' ? 'Not seated' : 'Watching') : canAct ? 'Call or fold!' : (mine.outcome ? OUTCOME[mine.outcome][0] : (STATUS[mine.status] || ['…'])[0]);
    }

    async function act(action, body) {
      if (busy) return;
      busy = true; render();
      try {
        await ctx.live('holdem', action, body);
        if (action === 'fold') sound.click(); else { sound.chip(); flyChip(btn(action === 'bet' ? 'sit' : 'call'), $('#seats', stage)); }
      } catch { /* toast shown */ }
      busy = false; render();
    }
    btn('sit').addEventListener('click', () => {
      if (bet.get() * 3 > ctx.balance()) return ui.toast(`You need 3× your ante (${fmt(bet.get() * 3)}) so you can call.`, { icon: '⚠️', type: 'error' });
      act('bet', { bet: bet.get() });
    });
    btn('call').addEventListener('click', () => act('call'));
    btn('fold').addEventListener('click', () => act('fold'));
    const onKey = (e) => {
      if (e.target !== document.body) return;
      if (e.code === 'Space') { e.preventDefault(); if (!btn('sit').disabled) btn('sit').click(); }
      if (e.code === 'KeyC' && !btn('call').disabled) btn('call').click();
      if (e.code === 'KeyF' && !btn('fold').disabled) btn('fold').click();
    };
    document.addEventListener('keydown', onKey);

    const offs = [
      live.on('holdem', render),
      live.on('hello', render),
      live.on('settle', (msg) => {
        if (msg.game !== 'liveholdem') return;
        setTimeout(() => {
          const s = S();
          ui.showBanner(banner, msg.result, ctx.cur, s && s.dealerHand ? `Dealer: ${s.dealerHand}` : '');
          ui.celebrate(msg.result);
        }, 150);
      }),
      phaseTimer(stage, S, (s, left) => s.phase === 'betting' ? `Place your ante · ${(left / 1000).toFixed(1)}s`
        : s.phase === 'decide' ? `Call or fold · ${(left / 1000).toFixed(1)}s`
        : 'Showdown · next hand soon', DUR),
      attachEmotes(controls, stage, ctx, 'liveholdem'),
      () => document.removeEventListener('keydown', onKey),
    ];
    render();
    return () => offs.forEach((f) => f());
  },
};
