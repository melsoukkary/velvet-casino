import * as ui from '../ui.js';
import { $, $$, html, esc, fmt } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';
import { horse } from '../sprites.js';

const COATS = ['#7a4522', '#a5713c', '#4a2a17', '#8d8279', '#93511f', '#3a2a24', '#b98a55', '#633a20'];
import { live, liveState } from '../live.js';
import { attachEmotes } from '../emotes.js';
import { phaseTimer, flyChip } from '../table-ui.js';

const ORD = (n) => n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n] || 'th');

// Position along the track (0..1) at a fraction of the race, from the server's checkpoints.
function progressAt(pts, f) {
  if (f <= 0) return 0;
  for (let i = 1; i < pts.length; i++) {
    const [t1, p1] = pts[i];
    if (f <= t1) {
      const [t0, p0] = pts[i - 1];
      const k = (f - t0) / (t1 - t0 || 1);
      const e = k * k * (3 - 2 * k); // smooth between checkpoints
      return p0 + (p1 - p0) * e;
    }
  }
  return 1;
}

export default {
  id: 'horses', name: 'Horse Racing', icon: '🏇', tag: 'LIVE RACES', live: true,
  desc: 'A new race every minute. Everyone bets on the same race and watches it together.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    const me = ctx.me().username;
    const cur = ctx.cur;
    let type = 'win';
    let alive = true;
    let lastRound = 0;
    let lastPhase = '';
    let sawRace = -1;
    const offs = [];

    const bet = ui.betControl('horses', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <div class="seg hr-type" role="tablist"><button class="on" data-t="win">Win</button><button data-t="place">Place (top 2)</button></div>
      <p class="muted" style="font-size:.82rem;margin:8px 0">Pick a horse on the odds board to bet. <b>Win</b> pays if your horse finishes 1st. <b>Place</b> pays smaller odds if it finishes 1st or 2nd. You can bet on several horses.</p>
      <div class="info-line">Your bets this race <b id="hr-mytotal">0</b></div>
      <div id="hr-myslips" class="hr-slips"></div></div>`));
    $$('.hr-type button', controls).forEach((b) => b.addEventListener('click', () => {
      type = b.dataset.t;
      $$('.hr-type button', controls).forEach((x) => x.classList.toggle('on', x === b));
      drawBoard();
    }));

    stage.append(html(`<div class="hr-wrap">
      <div class="phase-bar"><div class="phase-fill"></div><span>Connecting…</span></div>
      <div class="hr-track" id="hr-track"><div class="hr-finish"></div></div>
      <div class="hr-board" id="hr-board"></div>
      <div class="hr-bottom">
        <div><h3>Bets on this race</h3><div id="hr-bets" class="hr-bets"></div></div>
        <div><h3>Recent winners</h3><div id="hr-hist" class="hr-hist"></div></div>
      </div></div>`));

    const S = () => liveState.horses;
    offs.push(phaseTimer(stage, S, (s, left) => {
      const sec = Math.ceil(left / 1000);
      if (s.phase === 'betting') return s.bets.length ? `Race ${s.round}: betting closes in ${sec}s` : `Race ${s.round}: place a bet to start the race (${sec}s)`;
      if (s.phase === 'racing') return `Race ${s.round}: they're off!`;
      return `Race ${s.round} result · next race in ${sec}s`;
    }, { betting: 25000, racing: 17000, result: 7000 }));

    let lanes = [];
    function buildTrack(s) {
      const track = $('#hr-track', stage);
      track.querySelectorAll('.hr-lane').forEach((x) => x.remove());
      lanes = s.horses.map((h) => {
        const lane = html(`<div class="hr-lane"><span class="hr-num" style="background:${h.color}">${h.n}</span>
          <div class="hr-runner" style="--c:${h.color}"><span class="hr-horse">${horse(h.color, COATS[(h.n - 1) % COATS.length])}</span><span class="hr-place" hidden></span></div></div>`);
        track.append(lane);
        return lane;
      });
    }

    function drawBoard() {
      const s = S();
      if (!s) return;
      const open = s.phase === 'betting';
      const mine = s.bets.find((b) => b.username === me);
      const myHorses = new Set(mine ? mine.picks.map((p) => p.horse) : []);
      $('#hr-board', stage).innerHTML = s.horses.map((h) => `<button class="hr-odds ${myHorses.has(h.n) ? 'mine' : ''} ${s.order && s.order[0] === h.n ? 'first' : ''}" data-h="${h.n}" ${open ? '' : 'disabled'}>
          <span class="hr-num" style="background:${h.color}">${h.n}</span>
          <span class="hr-nm"><b>${esc(h.name)}</b><small class="muted">Form ${h.form.join('-')}</small></span>
          <span class="hr-o ${type === 'win' ? 'on' : ''}">${h.win.toFixed(2)}x<small>win</small></span>
          <span class="hr-o ${type === 'place' ? 'on' : ''}">${h.place.toFixed(2)}x<small>place</small></span></button>`).join('');
    }

    function render() {
      const s = S();
      if (!s) return;
      if (s.round !== lastRound || !lanes.length) { lastRound = s.round; buildTrack(s); }
      if (s.phase !== lastPhase) {
        if (s.phase === 'racing') { sound.whoosh(); sawRace = s.round; }
        lastPhase = s.phase;
      }
      drawBoard();
      // Bets list
      $('#hr-bets', stage).innerHTML = s.bets.length ? s.bets.map((b) => `<div class="hr-bet-row ${b.username === me ? 'me' : ''}">${ui.who(b)}
          <span class="muted">${b.picks.map((p) => `#${p.horse}${p.type === 'place' ? ' P' : ''}`).join(' ')}</span>
          <b class="${b.payout === null ? '' : b.payout > 0 ? 'win' : 'loss'}">${b.payout === null ? fmt(b.total) : b.payout > 0 ? '+' + fmt(b.payout) : '−' + fmt(b.total)}</b></div>`).join('')
        : '<p class="muted">No bets yet. Be the first!</p>';
      $('#hr-hist', stage).innerHTML = s.history.map((h) => `<div class="hr-hist-row"><span class="muted">Race ${h.round}</span><span>#${h.first} ${esc(h.name)}</span><b class="gold">${h.odds.toFixed(2)}x</b></div>`).join('') || '<p class="muted">No races yet.</p>';
      // My slips
      const mine = s.bets.find((b) => b.username === me);
      $('#hr-mytotal', controls).textContent = mine ? `${fmt(mine.total)} ${cur}` : '0';
      $('#hr-myslips', controls).innerHTML = mine ? mine.picks.map((p) => { const h = s.horses[p.horse - 1]; return `<span class="pill"><i style="background:${h.color}"></i>#${p.horse} ${p.type === 'place' ? 'Place' : 'Win'} · ${fmt(p.amount)}</span>`; }).join('') : '';
      if (s.phase === 'result' && s.order) {
        lanes.forEach((lane, i) => {
          const pl = s.order.indexOf(i + 1) + 1;
          const tag = lane.querySelector('.hr-place');
          tag.hidden = false; tag.textContent = ORD(pl);
          if (pl === 1 && !lane.classList.contains('won') && sawRace === s.round) fx.pop(lane.querySelector('.hr-horse'), { n: 34, speed: 420, color: '#f5c542', r: 100 });
          lane.classList.toggle('won', pl === 1);
        });
      }
    }

    // Animation: horses move along the track according to the shared script.
    function frame() {
      if (!alive) return;
      const s = S();
      if (s && lanes.length) {
        let f = 0;
        if (s.phase === 'racing' && s.script) f = 1 - Math.max(0, s.remaining - (performance.now() - s.receivedAt)) / s.durations.racing;
        else if (s.phase === 'result') f = 1;
        lanes.forEach((lane, i) => {
          const pts = s.script && s.script[i + 1];
          const p = pts ? progressAt(pts, f) : 0;
          const r = lane.querySelector('.hr-runner');
          r.style.left = `calc((100% - 74px) * ${p.toFixed(4)})`;
          r.classList.toggle('running', s.phase === 'racing' && p < 1);
        });
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    stage.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-h]');
      if (!b || b.disabled) return;
      const amount = bet.get();
      try {
        await ctx.live('horses', 'bet', { horse: Number(b.dataset.h), type, amount });
        sound.chip();
        flyChip(bet.el, b);
      } catch { /* toast shown */ }
    });

    offs.push(
      live.on('horses', render),
      live.on('hello', render),
      live.on('settle', (msg) => {
        if (msg.game !== 'horses') return;
        const r = msg.result;
        ui.showBanner(banner, r, cur, r.payout > 0 ? 'Your horse came in!' : '');
        if (r.payout > r.bet) sound.win(); else sound.lose();
        if (r.payout >= r.bet * 5 && r.payout > 0) ui.confetti(100);
      }),
      attachEmotes(controls, stage, ctx, 'horses'),
    );
    render();
    return () => { alive = false; offs.forEach((f) => f()); };
  },
};
