// Friends page: add by username, accept/decline requests, see who's online, invite to games.
import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';
import { live } from './live.js';

const $ = (sel, el) => el.querySelector(sel);
const $$ = (sel, el) => [...el.querySelectorAll(sel)];

// Ask for a bet + side, then create a private duel for one friend.
export async function challengeFriend(name, { cur, liveAction, maxBalance }) {
  const last = Number(localStorage.getItem('vc_bet_duel')) || 100;
  const p = ui.modal({
    icon: '⚔️', title: `Challenge ${esc(name)}`,
    body: `<p class="muted" style="margin-top:0">A private coin flip duel. Only ${esc(name)} can join. Winner gets 1.96× the bet.</p>
      <label class="field" style="text-align:left"><span>Bet (${esc(cur)})</span><input class="input" id="ch-bet" type="number" min="1" step="1" value="${Math.min(last, Math.max(1, Math.floor(maxBalance)))}"></label>
      <div class="side-pick" id="ch-side"><button data-s="heads" class="on">👑 Heads</button><button data-s="tails">⭐ Tails</button></div>`,
    buttons: [{ label: 'Cancel', value: null }, { label: 'Send challenge', cls: 'btn-primary', value: 'go' }],
  });
  const box = document.querySelector('#modal-root .modal-backdrop:last-child');
  let side = 'heads';
  const betInput = $('#ch-bet', box);
  $$('#ch-side button', box).forEach((b) => b.addEventListener('click', () => {
    side = b.dataset.s; sound.click();
    $$('#ch-side button', box).forEach((x) => x.classList.toggle('on', x === b));
  }));
  if ((await p) !== 'go') return false;
  const bet = Math.floor(Number(betInput.value));
  try {
    await liveAction('duel', 'create', { bet, side, to: name });
    localStorage.setItem('vc_bet_duel', bet);
    sound.chip();
    ui.toast(`Challenge sent to <b>${esc(name)}</b> for ${fmt(bet)} ${esc(cur)}. It shows up in Duels until they answer.`, { icon: '⚔️', type: 'gold', ms: 5000 });
    return true;
  } catch { return false; } // error already shown
}

export async function renderFriends(root, { state, ctx, onChange }) {
  const cur = state.config.currencyShort;
  root.innerHTML = '<div class="spinner"></div>';
  let data;
  try { data = await api.get('/api/friends'); } catch (e) { root.innerHTML = `<div class="panel"><p class="loss">${esc(e.message)}</p></div>`; return () => {}; }

  const el = html(`<div>
    <div class="section-title" style="margin-top:0"><h1>👥 Friends</h1><span class="muted" id="f-count"></span></div>
    <div class="panel">
      <form id="add" class="add-friend" autocomplete="off">
        <input class="input" name="username" placeholder="Friend's username" maxlength="16" required aria-label="Friend's username">
        <button class="btn btn-primary" type="submit">➕ Add friend</button>
      </form>
      <p class="muted" style="font-size:.82rem;margin:8px 0 0">Ask your friend for their exact username (they can see it on their Profile). They'll get a request to accept.</p>
    </div>
    <div id="incoming"></div>
    <div class="two-col friends-cols" style="margin-top:18px">
      <div class="panel"><h3>Your friends</h3><div id="list"></div></div>
      <div class="panel"><h3>Sent requests</h3><div id="outgoing"></div>
        <h3 style="margin-top:20px">How invites work</h3>
        <ul class="muted help-list">
          <li><b>⚔️ Duel</b> sends a private coin flip challenge. Your bet is held until they accept or decline (or it expires after 30 minutes).</li>
          <li><b>🚀 / 🌐</b> invite an online friend to join you at Live Crash or Live Roulette.</li>
        </ul></div>
    </div></div>`);
  root.innerHTML = '';
  root.append(el);

  const person = (f, right) => `<div class="friend-row" data-u="${esc(f.username)}">
      <a class="f-av ${ui.frameClass(f.frame)}" href="#/u/${encodeURIComponent(f.username)}">${esc(f.avatar)}${f.online !== undefined ? `<i class="${f.online ? 'on' : ''}"></i>` : ''}</a>
      <div class="grow">${ui.who(f, { avatar: false, level: true })}
        ${f.online !== undefined ? `<br><small class="${f.online ? 'win' : 'muted'}">${f.online ? '● Online' : 'Offline'}</small>` : ''}</div>
      <div class="f-actions">${right}</div></div>`;

  function draw() {
    $('#f-count', el).textContent = `${data.friends.length} friend${data.friends.length === 1 ? '' : 's'} · ${data.friends.filter((f) => f.online).length} online`;
    $('#incoming', el).innerHTML = data.incoming.length ? `<div class="panel requests" style="margin-top:18px"><h3>📨 Friend requests (${data.incoming.length})</h3>
      ${data.incoming.map((f) => person(f, `<button class="btn btn-sm btn-primary" data-act="accept">Accept</button><button class="btn btn-sm" data-act="decline">Decline</button>`)).join('')}</div>` : '';
    $('#list', el).innerHTML = data.friends.length ? data.friends.map((f) => person(f, `
        <button class="btn btn-sm btn-primary" data-act="duel" title="Challenge to a private duel">⚔️ Duel</button>
        <button class="btn btn-sm" data-act="inv-livecrash" title="Invite to Live Crash" ${f.online ? '' : 'disabled'}>🚀</button>
        <button class="btn btn-sm" data-act="inv-liveblackjack" title="Invite to Live Blackjack" ${f.online ? '' : 'disabled'}>♣️</button>
        <button class="btn btn-sm btn-purple" data-act="gift" title="Send VB">🎁</button>
        <button class="btn btn-sm" data-act="inv-liveroulette" title="Invite to Live Roulette" ${f.online ? '' : 'disabled'}>🌐</button>
        <button class="btn btn-sm btn-ghost" data-act="remove" title="Remove friend">✕</button>`)).join('')
      : '<p class="muted">No friends yet. Add someone by their username above!</p>';
    $('#outgoing', el).innerHTML = data.outgoing.length ? data.outgoing.map((f) => person(f, `<button class="btn btn-sm" data-act="cancel">Cancel</button>`)).join('')
      : '<p class="muted">No pending requests.</p>';
    state.user.friendRequests = data.incoming.length;
    onChange();
  }
  draw();

  async function post(action, body) {
    const res = await api.post('/api/friends/' + action, body);
    data = { friends: res.friends, incoming: res.incoming, outgoing: res.outgoing };
    if (res.unlocked && res.unlocked.length) { ctx.setBalance(res.balance); ctx.showUnlocked(res.unlocked); }
    draw();
    return res;
  }

  $('#add', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = e.target.username;
    const name = input.value.trim();
    if (!name) return;
    try {
      const res = await post('request', { username: name });
      input.value = '';
      sound.click();
      ui.toast(res.status === 'friends' ? `You and <b>${esc(res.user.username)}</b> are now friends!` : `Friend request sent to <b>${esc(res.user.username)}</b>.`, { icon: '👥', type: 'success' });
    } catch (ex) { ui.toastError(ex); }
  });

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const name = b.closest('[data-u]').dataset.u;
    const act = b.dataset.act;
    if (act === 'duel') {
      await challengeFriend(name, { cur, liveAction: ctx.live, maxBalance: state.user.balance });
      return;
    }
    if (act === 'gift') { await ctx.sendGift(name); return; }
    if (act === 'remove') {
      const ok = await ui.modal({ icon: '👥', title: `Remove ${esc(name)}?`, body: '<p>You can add them again later.</p>', buttons: [{ label: 'Keep', value: null }, { label: 'Remove', cls: 'btn-red', value: 'yes' }] });
      if (ok !== 'yes') return;
    }
    b.disabled = true;
    try {
      if (act.startsWith('inv-')) {
        const game = act.slice(4);
        await post('invite', { username: name, game });
        ui.toast(`Invite sent to <b>${esc(name)}</b>.`, { icon: '📨', type: 'success' });
        location.hash = '#/play/' + game;
        return;
      }
      await post(act, { username: name });
      if (act === 'accept') { sound.coin(); ui.toast(`You and <b>${esc(name)}</b> are now friends!`, { icon: '🎉', type: 'gold' }); }
    } catch (ex) { ui.toastError(ex); b.disabled = false; }
  });

  // Keep online status and requests fresh while the page is open.
  let t = null;
  const refresh = () => {
    clearTimeout(t);
    t = setTimeout(async () => { if (!el.isConnected) return; try { data = await api.get('/api/friends'); draw(); } catch { /* ignore */ } }, 300);
  };
  const offs = [live.on('presence', refresh), live.on('friends', refresh)];
  return () => { clearTimeout(t); offs.forEach((f) => f()); };
}
