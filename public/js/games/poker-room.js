import * as ui from '../ui.js';
import { $, $$, html, esc, fmt } from '../ui.js';
import { api } from '../api.js';
import { sound } from '../sound.js';
import { live, liveState } from '../live.js';
import { attachEmotes } from '../emotes.js';
import { syncCards, flyChip } from '../table-ui.js';

// Seat positions around the oval (percent of the table area), clockwise from the bottom.
const POS = [[50, 86], [9, 64], [13, 20], [50, 6], [87, 20], [91, 64]];

export default {
  id: 'pokerroom', name: 'Poker Room', icon: '♠️', tag: 'PLAYER vs PLAYER', live: true,
  desc: "Real Texas Hold'em against other players. Open a private table for your friends.",
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    const me = ctx.me().username;
    const cur = ctx.cur;
    let tableId = null;
    let alive = true;
    let busy = false;
    const offs = [];

    // ------------------------------- Lobby ----------------------------------
    function showLobby() {
      tableId = null;
      controls.innerHTML = '';
      controls.append(html(`<div>
        <h3 style="margin:0 0 6px">How it works</h3>
        <p class="muted" style="font-size:.85rem;margin:0 0 10px">No-Limit Texas Hold'em against <b>real players</b>, with no house hand and no fee. Pick a table, buy in with ${esc(cur)} and play. When you leave, your chips go back to your balance.</p>
        <label class="field"><span>Private table for friends</span>
          <select id="pstakes" class="input">${Object.entries({ micro: 'Micro · 5/10', low: 'Low · 25/50', mid: 'Mid · 100/200', high: 'High Roller · 500/1,000' }).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <button class="btn btn-primary btn-block" id="create">➕ Open a private table</button>
        <p class="muted" style="font-size:.78rem">Your friends can see and join your private table. Invite them from the table.</p></div>`));
      $('#create', controls).addEventListener('click', async () => {
        try { const r = await ctx.live('poker', 'create', { stakes: $('#pstakes', controls).value }); openTable(r.id); } catch { /* toast shown */ }
      });
      stage.querySelectorAll('.pr-wrap').forEach((x) => x.remove());
      stage.append(html(`<div class="pr-wrap pr-lobby"><div class="section-title" style="margin:0 0 10px"><h2 style="margin:0">Tables</h2><span class="muted" id="pr-count"></span></div><div class="pr-tables" id="pr-tables"></div></div>`));
      drawLobby();
      ctx.live('poker', 'list').then((r) => { liveState.pokerLobby = r.tables; drawLobby(); if (r.mySeat) openTable(r.mySeat); }).catch(() => {});
    }
    function drawLobby() {
      const box = $('#pr-tables', stage);
      if (!box || tableId) return;
      const list = liveState.pokerLobby || [];
      $('#pr-count', stage).textContent = `${list.reduce((a, t) => a + t.players, 0)} playing`;
      ui.swapList(box, list.map((t) => `<div class="pr-table-card ${t.priv ? 'priv' : ''}" data-key="${t.id}">
          <div class="pr-tc-top"><b>${t.priv ? '🔒 ' : ''}${esc(t.name)}</b><span class="pill ${t.players ? 'g' : ''}">${t.players}/${t.max}</span></div>
          <div class="muted" style="font-size:.82rem">Blinds ${fmt(t.sb)}/${fmt(t.bb)} · Buy-in ${fmt(t.minBuy)}–${fmt(t.maxBuy)} ${esc(cur)}</div>
          <div class="pr-tc-who">${t.who.map((w) => `<span title="${esc(w.username)}">${esc(w.avatar)}</span>`).join('') || '<span class="muted" style="font-size:.8rem">Empty: be the first!</span>'}</div>
          <button class="btn btn-sm ${t.players < t.max ? 'btn-primary' : ''}" data-open="${esc(t.id)}">${t.players < t.max ? 'Open table' : 'Watch'}</button></div>`).join('') || '<p class="muted">Loading tables…</p>');
    }
    stage.addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) openTable(b.dataset.open); });

    // ------------------------------- Table ----------------------------------
    async function openTable(id) {
      try {
        const r = await ctx.live('poker', 'watch', { id });
        tableId = id;
        liveState.poker = { ...r.table, receivedAt: performance.now() };
        buildTable();
        render();
      } catch { /* toast shown */ }
    }

    let seatEls = [];
    function buildTable() {
      stage.querySelectorAll('.pr-wrap').forEach((x) => x.remove());
      const wrap = html(`<div class="pr-wrap">
        <div class="pr-top"><button class="btn btn-sm" id="pr-back">← Tables</button><b id="pr-name"></b><span class="muted" id="pr-blinds"></span></div>
        <div class="pr-felt">
          <div class="pr-center"><div class="pr-pot" id="pr-pot"></div><div class="cards pr-board" id="pr-board"></div><div class="pr-status" id="pr-status"></div></div>
          ${POS.map((_, i) => `<div class="pr-seat" data-pos="${i}"></div>`).join('')}
        </div>
        <div class="pr-log" id="pr-log"></div></div>`);
      stage.append(wrap);
      seatEls = $$('.pr-seat', wrap);
      $('#pr-back', wrap).addEventListener('click', backToLobby);
      wrap.addEventListener('click', (e) => { const b = e.target.closest('[data-sit]'); if (b) sit(Number(b.dataset.sit)); });

      controls.innerHTML = '';
      controls.append(html(`<div>
        <div class="info-line">Your hand <b id="pr-hand">—</b></div>
        <div class="info-line">To call <b id="pr-tocall">—</b></div>
        <div class="pr-actions">
          <div class="row" style="gap:8px"><button class="btn grow" id="a-fold">Fold</button><button class="btn btn-primary grow" id="a-call">Check</button></div>
          <div class="pr-raise">
            <div class="row" style="gap:6px;margin:10px 0 6px"><button class="btn btn-sm grow" data-q="min">Min</button><button class="btn btn-sm grow" data-q="half">½ Pot</button><button class="btn btn-sm grow" data-q="pot">Pot</button><button class="btn btn-sm grow" data-q="all">All-in</button></div>
            <input type="range" id="r-range" class="grow" style="width:100%">
            <div class="row" style="gap:8px;margin-top:6px"><input type="number" id="r-num" class="input grow" style="min-width:0"><button class="btn btn-purple" id="a-raise">Raise</button></div>
          </div>
        </div>
        <p class="muted" id="pr-wait" style="font-size:.82rem"></p>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">
          <button class="btn btn-sm" id="b-invite">📨 Invite friends</button>
          <button class="btn btn-sm" id="b-topup">➕ Add chips</button>
          <button class="btn btn-sm" id="b-sitout">Sit out</button>
          <button class="btn btn-sm btn-ghost" id="b-leave">Leave table</button>
        </div>
        <p class="muted" style="font-size:.75rem;margin-top:10px">Keys: F fold · C check/call · R raise. You have 20 seconds to act; miss twice and you're sat out.</p></div>`));
      const R = $('#r-range', controls), N = $('#r-num', controls);
      R.addEventListener('input', () => { N.value = R.value; });
      N.addEventListener('input', () => { R.value = N.value; });
      $('#a-fold', controls).addEventListener('click', () => act('fold'));
      $('#a-call', controls).addEventListener('click', () => { const y = T().you; act(y && y.canCheck ? 'check' : 'call'); });
      $('#a-raise', controls).addEventListener('click', () => act('raise', Number(N.value)));
      $$('[data-q]', controls).forEach((b) => b.addEventListener('click', () => {
        const t = T(), y = t.you;
        const pot = t.pot;
        const v = { min: y.minRaiseTo, all: y.maxRaiseTo, half: t.currentBet + Math.floor((pot + y.toCall) / 2), pot: t.currentBet + pot + y.toCall }[b.dataset.q];
        const c = Math.max(y.minRaiseTo, Math.min(y.maxRaiseTo, v));
        R.value = c; N.value = c;
      }));
      $('#b-leave', controls).addEventListener('click', leave);
      $('#b-sitout', controls).addEventListener('click', async () => { const y = T().you; try { await ctx.live('poker', 'sitout', { out: !y.sittingOut }); } catch { /* toast */ } });
      $('#b-topup', controls).addEventListener('click', topUp);
      $('#b-invite', controls).addEventListener('click', invite);
      offs.push(attachEmotes(controls, stage, ctx, 'pokerroom'));
    }

    const T = () => liveState.poker;
    let lastHand = 0;
    let lastActor = -2;

    function seatHtml(s, idx, t) {
      if (!s) {
        const canSit = !t.you && t.seats.filter(Boolean).length < 6;
        return `<div class="pr-empty">${canSit ? `<button class="btn btn-sm btn-primary" data-sit="${idx}">Sit here</button>` : '<span class="muted">Empty</span>'}</div>`;
      }
      return `<div class="pr-plate">
          <div class="pr-av ${ui.frameClass(s.frame)}">${esc(s.avatar)}<svg class="pr-ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16"></circle></svg></div>
          <div class="pr-info"><a class="pr-name ${ui.colorClass(s.color)}" href="#/u/${encodeURIComponent(s.username)}">${esc(s.username)}</a><b class="pr-stack">${fmt(s.stack)}</b></div>
        </div>
        <div class="cards pr-cards" data-c></div>
        <div class="pr-act" data-a></div>
        <div class="pr-bet" data-b></div>
        <div class="pr-dealer" hidden>D</div>`;
    }

    function render() {
      const t = T();
      if (!t || t.id !== tableId) return;
      const mySeat = t.you ? t.you.seat : 0;
      if (t.handNo !== lastHand) { lastHand = t.handNo; seatEls.forEach((el) => { const c = el.querySelector('[data-c]'); if (c) { c.innerHTML = ''; c.dataset.sig = ''; } }); $('#pr-board', stage).innerHTML = ''; $('#pr-board', stage).dataset.sig = ''; }
      $('#pr-name', stage).textContent = (t.priv ? '🔒 ' : '') + t.name;
      $('#pr-blinds', stage).textContent = `Blinds ${fmt(t.sb)}/${fmt(t.bb)} · Hand #${t.handNo}`;
      const pot = t.results ? t.results.pot : t.pot;
      $('#pr-pot', stage).innerHTML = pot ? `Pot <b>${fmt(pot)}</b>` : '';
      syncCards($('#pr-board', stage), t.board || [], { stagger: 200 });
      const players = t.seats.filter(Boolean).length;
      $('#pr-status', stage).textContent = t.phase === 'waiting' ? (players < 2 ? 'Waiting for players… invite a friend!' : 'Starting soon…') : t.phase === 'next' ? 'Next hand starting…'
        : t.phase === 'showdown' ? (t.results && t.results.pots.length ? t.results.pots.map((p) => `${p.winners.map((w) => t.seats[w]?.username).join(' & ')} win${p.winners.length > 1 ? '' : 's'} ${fmt(p.amount)}${p.hand ? ` · ${p.hand}` : ''}`).join(' | ') : '') : '';
      // Seats, rotated so you're at the bottom.
      t.seats.forEach((s, i) => {
        const pos = (i - mySeat + 6) % 6;
        const el = seatEls[pos];
        const sig = s ? `${s.username}` : `empty-${!t.you}`;
        if (el.dataset.who !== sig) { el.dataset.who = sig; el.innerHTML = seatHtml(s, i, t); }
        el.classList.toggle('me', !!(s && s.username === me));
        el.classList.toggle('acting', t.actor === i);
        el.classList.toggle('folded', !!(s && s.folded));
        el.classList.toggle('out', !!(s && (s.sittingOut || !s.inHand) && t.phase !== 'waiting' && t.phase !== 'next'));
        el.classList.toggle('winner', !!(s && s.won > 0));
        if (!s) return;
        el.querySelector('.pr-stack').textContent = fmt(s.stack);
        syncCards(el.querySelector('[data-c]'), s.folded && s.username !== me ? [] : s.cards, { small: true, quiet: s.username !== me });
        const a = el.querySelector('[data-a]');
        a.textContent = s.won ? `+${fmt(s.won)}${s.hand ? ` · ${s.hand}` : ''}` : s.hand || (s.sittingOut ? 'Sitting out' : s.lastAction || (s.online ? '' : 'Away'));
        a.className = 'pr-act' + (s.won ? ' win' : s.lastAction === 'Fold' ? ' muted' : '');
        const b = el.querySelector('[data-b]');
        b.textContent = s.bet ? fmt(s.bet) : '';
        b.hidden = !s.bet;
        el.querySelector('.pr-dealer').hidden = t.button !== i || t.phase === 'waiting';
      });
      // Log
      $('#pr-log', stage).innerHTML = (t.log || []).slice(-6).reverse().map((l) => `<div>${esc(l)}</div>`).join('');
      renderControls();
      // Turn sound
      if (t.actor !== lastActor) {
        lastActor = t.actor;
        if (t.you && t.you.myTurn) { sound.tick ? sound.tick() : sound.click(); document.title = '♠️ Your turn!'; } else document.title = 'Poker Room · Velvet Casino Arcade';
      }
    }

    function renderControls() {
      const t = T();
      const y = t.you;
      const my = y && y.myTurn && !busy;
      const btn = (id) => $(id, controls);
      if (!btn('#a-fold')) return;
      btn('#a-fold').disabled = !my || y.canCheck;
      btn('#a-call').disabled = !my;
      btn('#a-call').textContent = !y ? 'Check' : y.canCheck ? 'Check' : y.toCall >= y.maxRaiseTo - (t.seats[y.seat]?.bet || 0) ? `All-in ${fmt(y.toCall)}` : `Call ${fmt(y.toCall)}`;
      const canRaise = my && y.canRaise;
      $$('.pr-raise button, .pr-raise input', controls).forEach((x) => { x.disabled = !canRaise; });
      btn('#a-raise').textContent = t.currentBet ? 'Raise to' : 'Bet';
      const R = btn('#r-range'), N = btn('#r-num');
      if (y && canRaise) {
        R.min = N.min = y.minRaiseTo; R.max = N.max = y.maxRaiseTo; R.step = 1;
        if (!N.value || Number(N.value) < y.minRaiseTo || Number(N.value) > y.maxRaiseTo || !R.dataset.turn || R.dataset.turn !== `${t.handNo}-${t.street}-${t.currentBet}`) { R.value = N.value = y.minRaiseTo; R.dataset.turn = `${t.handNo}-${t.street}-${t.currentBet}`; }
      }
      btn('#pr-hand').textContent = y && y.hand ? y.hand : '—';
      btn('#pr-tocall').textContent = y && y.myTurn ? (y.toCall ? fmt(y.toCall) : 'Nothing: check or bet') : '—';
      btn('#pr-wait').textContent = !y ? 'Watching. Click "Sit here" on an empty seat to play.' : y.sittingOut ? "You're sitting out. Click \"I'm back\" to play the next hand." : y.myTurn ? '⏰ Your turn!' : t.phase === 'playing' ? 'Waiting for other players…' : '';
      btn('#b-sitout').textContent = y && y.sittingOut ? "I'm back" : 'Sit out';
      ['#b-sitout', '#b-topup', '#b-leave'].forEach((id) => { btn(id).disabled = !y; });
    }

    // Action timer ring on the acting seat.
    function frame() {
      if (!alive) return;
      const t = T();
      if (t && t.id === tableId && t.actor >= 0) {
        const left = Math.max(0, t.remaining - (performance.now() - t.receivedAt));
        const k = left / t.actMs;
        const mySeat = t.you ? t.you.seat : 0;
        const el = seatEls[(t.actor - mySeat + 6) % 6];
        const c = el && el.querySelector('.pr-ring circle');
        if (c) { c.style.strokeDashoffset = String(100.5 * (1 - k)); c.style.stroke = k < 0.25 ? '#ef4444' : '#f5c542'; }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    async function act(action, amount) {
      if (busy) return;
      busy = true; renderControls();
      try {
        await ctx.live('poker', 'act', { action, amount });
        if (action === 'fold') sound.click(); else if (action === 'check') sound.click(); else { sound.chip(); flyChip($('#a-call', controls), $('#pr-pot', stage)); }
      } catch { /* toast shown */ }
      busy = false;
      if (T()) renderControls();
    }

    async function sit(seat) {
      const t = T();
      const def = Math.min(t.maxBuy, Math.max(t.minBuy, Math.min(ctx.balance(), t.bb * 50)));
      if (ctx.balance() < t.minBuy) return ui.toast(`You need at least ${fmt(t.minBuy)} ${esc(cur)} to sit at this table.`, { icon: '⚠️', type: 'error' });
      const v = await ui.modal({
        icon: '♠️', title: 'Buy in',
        body: `<p class="muted">Blinds ${fmt(t.sb)}/${fmt(t.bb)}. Choose how many chips to bring (${fmt(t.minBuy)}–${fmt(Math.min(t.maxBuy, ctx.balance()))} ${esc(cur)}).</p>
          <input type="range" id="bi-r" min="${t.minBuy}" max="${Math.min(t.maxBuy, ctx.balance())}" value="${def}" style="width:100%">
          <div class="info-line"><span>Buy-in</span><b id="bi-v">${fmt(def)}</b></div>`,
        buttons: [{ label: 'Cancel', value: null }, { label: 'Sit down', cls: 'btn-primary', value: 'sit' }],
        onOpen: (box) => { const r = box.querySelector('#bi-r'); r.addEventListener('input', () => { box.querySelector('#bi-v').textContent = fmt(r.value); }); },
        collect: (box) => Number(box.querySelector('#bi-r').value),
      });
      if (!v || v.value !== 'sit') return;
      try { await ctx.live('poker', 'sit', { id: tableId, seat, buyIn: v.data }); sound.chip(); } catch { /* toast */ }
    }
    async function leave() {
      try {
        const r = await ctx.live('poker', 'leave');
        ui.toast(r.pending ? "You'll leave when this hand ends. Your chips will go back to your balance." : 'Your chips are back in your balance.', { icon: '♠️' });
      } catch { /* toast */ }
    }
    async function topUp() {
      const t = T();
      const s = t.seats[t.you.seat];
      const room = Math.min(t.maxBuy - s.stack, ctx.balance());
      if (room <= 0) return ui.toast(s.stack >= t.maxBuy ? "You're already at the table maximum." : 'Not enough balance.', { icon: '⚠️' });
      const v = await ui.modal({
        icon: '➕', title: 'Add chips', body: `<p class="muted">Add up to ${fmt(room)} (between hands).</p><input type="number" id="tu" min="1" max="${room}" value="${room}" style="width:100%">`,
        buttons: [{ label: 'Cancel', value: null }, { label: 'Add', cls: 'btn-primary', value: 'ok' }], collect: (box) => Number(box.querySelector('#tu').value),
      });
      if (!v || v.value !== 'ok') return;
      try { await ctx.live('poker', 'topup', { amount: v.data }); sound.chip(); } catch { /* toast */ }
    }
    async function invite() {
      let fr;
      try { fr = await api.get('/api/friends'); } catch (e) { return ui.toastError(e); }
      const online = fr.friends.filter((f) => f.online);
      if (!online.length) return ui.toast(fr.friends.length ? 'None of your friends are online right now.' : 'Add friends on the Friends page first!', { icon: '👥' });
      const v = await ui.modal({
        icon: '📨', title: 'Invite a friend',
        body: `<div class="pr-invite">${online.map((f) => `<button class="btn btn-sm" data-inv="${esc(f.username)}">${esc(f.avatar)} ${esc(f.username)}</button>`).join('')}</div>`,
        buttons: [{ label: 'Done', value: null }],
        onOpen: (box) => box.querySelectorAll('[data-inv]').forEach((b) => b.addEventListener('click', async () => {
          b.disabled = true;
          try { await ctx.live('poker', 'invite', { username: b.dataset.inv }); b.textContent = '✔ ' + b.dataset.inv; } catch { b.disabled = false; }
        })),
      });
      return v;
    }
    function backToLobby() {
      const t = T();
      if (!(t && t.you)) ctx.live('poker', 'unwatch').catch(() => {});
      liveState.poker = null;
      showLobby();
    }

    offs.push(
      live.on('poker', () => render()),
      live.on('pokerlobby', drawLobby),
      live.on('settle', (msg) => {
        if (msg.game !== 'pokerroom') return;
        const r = msg.result;
        if (r.payout > r.bet) { ui.showBanner(banner, r, cur, 'You win the pot!'); sound.win(); if (r.payout - r.bet >= 20 * (T()?.bb || 10)) ui.confetti(90); }
      }),
    );
    const onKey = (e) => {
      if (e.target !== document.body || !tableId) return;
      const k = { KeyF: '#a-fold', KeyC: '#a-call', KeyR: '#a-raise' }[e.code];
      const b = k && $(k, controls);
      if (b && !b.disabled) b.click();
    };
    document.addEventListener('keydown', onKey);

    // Opened from an invite?
    const want = sessionStorage.getItem('vc_poker_open');
    sessionStorage.removeItem('vc_poker_open');
    showLobby();
    if (want) openTable(want);

    return () => {
      alive = false;
      document.title = 'Velvet Casino Arcade';
      document.removeEventListener('keydown', onKey);
      offs.forEach((f) => f());
      const t = T();
      if (!(t && t.you)) ctx.live('poker', 'unwatch').catch(() => {});
    };
  },
};
