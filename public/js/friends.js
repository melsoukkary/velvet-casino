// Friends page: add by username, accept/decline requests, see who's online, invite to games.
import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';
import { art, artColors, icon } from './art.js';
import { live } from './live.js';

const $ = (sel, el) => el.querySelector(sel);
const $$ = (sel, el) => [...el.querySelectorAll(sel)];

// The tables a friend can be invited to (the same list the server accepts).
const INVITE_GAMES = [['livecrash', 'Live Crash'], ['liveblackjack', 'Live Blackjack'], ['liveroulette', 'Live Roulette'], ['horses', 'Horse Racing']];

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
  const head = (counts = '') => ui.pageHead({ ic: 'friends', title: 'Friends', sub: 'Add players, see who is online, and duel or invite them to a live table.', actions: counts });
  root.innerHTML = `${head()}${ui.skeleton('list', 5)}`;
  let data;
  try { data = await api.get('/api/friends'); } catch (e) {
    root.innerHTML = head();
    const box = html('<div class="panel"></div>');
    root.append(box);
    ui.errorState(box, e, () => { root.innerHTML = ''; renderFriends(root, { state, ctx, onChange }); });
    return () => {};
  }
  if (!root.isConnected) return () => {};

  const el = html(`<div class="fr-page">
    <div class="fr-head"></div>
    <div class="panel fr-add">
      <form id="add" class="add-friend" autocomplete="off">
        <label class="fr-in">${icon('adduser')}<input class="input" name="username" placeholder="Friend's username" maxlength="16" required aria-label="Friend's username" autocapitalize="none" spellcheck="false"></label>
        <button class="btn btn-primary" type="submit">${icon('adduser')}<span>Add friend</span></button>
      </form>
      <p class="muted" style="font-size:.82rem;margin:8px 0 0">Ask your friend for their exact username (they can see it on their Profile). They'll get a request to accept.</p>
    </div>
    <div id="incoming"></div>
    <div class="two-col friends-cols" style="margin-top:18px">
      <div class="panel fr-main"><div class="fr-list-head"><h3>Your friends</h3><label class="fr-search" hidden>${icon('search')}<input type="search" placeholder="Find a friend" aria-label="Find a friend"></label></div><div id="list"></div></div>
      <div class="panel"><h3>Sent requests</h3><div id="outgoing"></div>
        <h3 style="margin-top:20px">How invites work</h3>
        <ul class="muted help-list fr-help">
          <li>${ui.glyph('⚔️')}<span><b>Duel</b> sends a private coin flip challenge. Your bet is held until they accept or decline (or it expires after 30 minutes).</span></li>
          <li>${icon('mail')}<span><b>Invite</b> asks an online friend to join you at ${INVITE_GAMES.map(([, n]) => n).join(', ').replace(/, ([^,]*)$/, ' or $1')}. You go to the table straight away.</span></li>
          <li>${icon('gift')}<span><b>Send</b> gives them some of your ${esc(state.config.currencyName)}.</span></li>
        </ul></div>
    </div></div>`);
  root.replaceChildren(el);

  let query = '';
  const person = (f, right) => `<div class="friend-row" data-u="${esc(f.username)}">
      <a class="f-av ${ui.frameClass(f.frame)}" href="#/u/${encodeURIComponent(f.username)}" aria-label="${esc(f.username)}'s profile">${esc(f.avatar)}${f.online !== undefined ? `<i class="${f.online ? 'on' : ''}"></i>` : ''}</a>
      <div class="grow">${ui.who(f, { avatar: false, level: true })}
        ${f.online !== undefined ? `<br><small class="f-status ${f.online ? 'on' : ''}">${f.online ? 'Online now' : 'Offline'}</small>` : ''}</div>
      <div class="f-actions">${right}</div></div>`;
  const friendActions = (f) => `
    <button class="btn btn-sm btn-primary" data-act="duel" title="Challenge ${esc(f.username)} to a private duel">${ui.glyph('⚔️')}<span>Duel</span></button>
    <button class="btn btn-sm" data-act="invite" aria-haspopup="dialog" aria-expanded="false" ${f.online ? `title="Invite ${esc(f.username)} to a live table"` : 'disabled title="They need to be online"'}>${icon('mail')}<span>Invite</span></button>
    <button class="btn btn-sm btn-purple" data-act="gift" title="Send ${esc(f.username)} some ${esc(cur)}">${icon('gift')}<span>Send</span></button>
    <button class="btn btn-sm btn-ghost f-x" data-act="remove" title="Remove ${esc(f.username)} from friends" aria-label="Remove ${esc(f.username)}">${icon('close')}</button>`;

  function drawList() {
    const q = query.toLowerCase();
    const shown = data.friends.filter((f) => !q || f.username.toLowerCase().includes(q));
    const on = shown.filter((f) => f.online), off = shown.filter((f) => !f.online);
    const group = (label, list, cls) => (list.length ? `<div class="fr-group ${cls}"><div class="fr-gl">${label}<span>${list.length}</span></div>${list.map((f) => person(f, friendActions(f))).join('')}</div>` : '');
    $('#list', el).innerHTML = !data.friends.length
      ? ui.emptyState({ ic: 'friends', title: 'No friends yet', text: 'Add someone by their username above. Friends can duel you, invite you to live tables and send you gifts.' })
      : shown.length ? group('Online', on, 'on') + group('Offline', off, 'off')
        : ui.emptyState({ ic: 'search', title: 'No match', text: `None of your friends is called “${esc(query)}”.` });
  }
  function draw() {
    const online = data.friends.filter((f) => f.online).length;
    $('.fr-head', el).innerHTML = head(`<span class="ph-stat"><b>${fmt(data.friends.length)}</b> friend${data.friends.length === 1 ? '' : 's'}</span><span class="ph-stat on"><i></i><b>${fmt(online)}</b> online</span>`);
    $('#incoming', el).innerHTML = data.incoming.length ? `<div class="panel requests" style="margin-top:18px"><h3>${icon('adduser')} Friend requests <span class="count-pill">${data.incoming.length}</span></h3>
      ${data.incoming.map((f) => person(f, `<button class="btn btn-sm btn-primary" data-act="accept">${icon('check')}<span>Accept</span></button><button class="btn btn-sm" data-act="decline">Decline</button>`)).join('')}</div>` : '';
    $('.fr-search', el).hidden = data.friends.length <= 5;
    drawList();
    $('#outgoing', el).innerHTML = data.outgoing.length ? data.outgoing.map((f) => person(f, '<button class="btn btn-sm" data-act="cancel">Cancel</button>')).join('')
      : '<p class="muted fr-none">No requests waiting for an answer.</p>';
    state.user.friendRequests = data.incoming.length;
    onChange();
  }
  draw();
  $('.fr-search input', el).addEventListener('input', (e) => { query = e.target.value.trim(); drawList(); });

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
    if (!name) { input.focus(); return; }
    const btn = $('#add button', el);
    btn.disabled = true;
    try {
      const res = await post('request', { username: name });
      input.value = '';
      sound.click();
      ui.toast(res.status === 'friends' ? `You and <b>${esc(res.user.username)}</b> are now friends!` : `Friend request sent to <b>${esc(res.user.username)}</b>.`, { icon: '👥', type: 'success' });
    } catch (ex) { ui.toastError(ex); } finally { btn.disabled = false; }
  });

  async function invite(b, name, game) {
    b.disabled = true;
    try {
      await post('invite', { username: name, game });
      ui.toast(`Invite sent to <b>${esc(name)}</b>.`, { icon: '📨', type: 'success' });
      location.hash = '#/play/' + game;
    } catch (ex) { ui.toastError(ex); b.disabled = false; }
  }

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
    if (act === 'invite') {
      ui.popover(b, (p) => {
        p.innerHTML = `<div class="pop-head"><b>Invite ${esc(name)} to…</b></div><div class="inv-list">${INVITE_GAMES.map(([id, n]) => `<button type="button" class="inv-row" data-g="${id}"><span class="inv-art" style="${artColors(id)}">${art(id)}</span><span>${n}</span>${icon('chevron')}</button>`).join('')}</div>`;
        $$('.inv-row', p).forEach((r) => r.addEventListener('click', () => { ui.closePopover(); invite(b, name, r.dataset.g); }));
        requestAnimationFrame(() => $('.inv-row', p)?.focus());
      }, { cls: 'inv-pop', label: `Invite ${name}` });
      return;
    }
    if (act === 'remove') {
      const ok = await ui.modal({ icon: '👥', title: `Remove ${esc(name)}?`, body: '<p>You can add them again later.</p>', buttons: [{ label: 'Keep', value: null }, { label: 'Remove', cls: 'btn-red', value: 'yes' }] });
      if (ok !== 'yes') return;
    }
    b.disabled = true;
    try {
      await post(act, { username: name });
      if (act === 'accept') { sound.coin(); ui.toast(`You and <b>${esc(name)}</b> are now friends!`, { icon: '🎉', type: 'gold' }); }
    } catch (ex) { ui.toastError(ex); b.disabled = false; }
  });

  // Keep online status and requests fresh while the page is open.
  let t = null;
  const refresh = () => {
    clearTimeout(t);
    t = setTimeout(async () => { if (!el.isConnected) return; try { data = await api.get('/api/friends', { bg: true }); draw(); } catch { /* ignore */ } }, 300);
  };
  const offs = [live.on('presence', refresh), live.on('friends', refresh)];
  return () => { clearTimeout(t); offs.forEach((f) => f()); };
}
