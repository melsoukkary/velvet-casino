// Live chat: one public room for every player, opened from the chat button at the top of every page.
// Messages are shown exactly as typed, but always as plain text (never as page code), and links in
// them aren't clickable. Players can hide anyone they don't want to see; admins get delete, mute,
// pin and a list of reported messages.
import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import { $, $$, esc, fmt, fmtSigned, html } from './ui.js';
import { art, artColors, icon } from './art.js';
import { live, liveState } from './live.js';
import { note as notify } from './notify.js';

const EXTRA_EMOJI = ['👍', '❤️', '😭', '🤑', '💯', '🙏', '🥶', '❄️'];
const MAX_DOM = 150;
const MUTE_LABEL = { '10m': '10 min', '1h': '1 hour', '24h': '24 hours', '7d': '7 days', perm: 'Forever' };
const S = { msgs: [], pin: null, reports: 0, open: false, unread: 0, mention: false, tab: 'room', muted: null, rainMin: 500, maxLen: 300, online: [], synced: false };
let app = null; // { state, setBalance, showUnlocked, sendGift, gameName, isGame }
let root = null;
let card = null;
let onlineTimer = null;

const readHidden = () => { try { return JSON.parse(localStorage.getItem('vc_chat_hidden') || '[]'); } catch { return []; } };
const hidden = new Set(readHidden());
const saveHidden = () => localStorage.setItem('vc_chat_hidden', JSON.stringify([...hidden]));
const cur = () => esc(app.state.config.currencyShort);
const me = () => app.state.user?.username || '';
const isAdmin = () => !!app.state.user?.isAdmin;
const time = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const isHidden = (name) => hidden.has(String(name).toLowerCase());
const shown = (m) => !(m.from && m.from.username !== me() && isHidden(m.from.username));
const muteText = (m) => (m.until === null ? 'You are muted in chat.' : `You are muted in chat until ${new Date(m.until).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.`);

// ------------------------------- Messages ------------------------------------
// Everything is escaped first; only @mentions get a highlight.
function textHtml(text) {
  const mine = me().toLowerCase();
  return esc(text).replace(/@([A-Za-z0-9_]{3,16})/g, (all, n) => `<b class="cm-at ${n.toLowerCase() === mine ? 'me' : ''}">@${n}</b>`);
}
function badges(p) {
  return `${p.admin ? '<em class="cm-admin">Admin</em>' : ''}${p.vip && p.vip.id !== 'bronze' ? `<span class="cm-vip" title="VIP ${esc(p.vip.name)}">${p.vip.icon}</span>` : ''}<em class="cm-tier" title="Season Pass tier ${p.tier}">T${p.tier}</em>`;
}
function body(m) {
  switch (m.k) {
    case 'msg': return `<div class="cm-text">${textHtml(m.text)}</div>`;
    case 'win': {
      const profit = m.payout - m.bet;
      const mult = m.bet ? Math.floor((m.payout / m.bet) * 100) / 100 : 0;
      return `<a class="cm-card ${profit > 0 ? 'up' : ''}" href="#/play/${esc(m.game)}" title="Play ${esc(app.gameName(m.game))}"><span class="mini-art" style="${artColors(m.game)}">${art(m.game)}</span>
        <span class="grow"><b>${esc(app.gameName(m.game))}</b><small>Bet ${fmt(m.bet)} · ${mult}x</small></span><b class="${profit > 0 ? 'win' : profit < 0 ? 'loss' : ''}">${fmtSigned(profit)}</b></a>`;
    }
    case 'rain': {
      const names = (m.to || []).slice(0, 8).map((n) => `<b class="${n === me() ? 'cm-me' : ''}">${esc(n)}</b>`).join(', ');
      const more = (m.to || []).length > 8 ? ` +${m.to.length - 8} more` : '';
      return `<div class="cm-rain"><span class="cm-rain-ic">${icon('rain')}</span><div><b>Made it rain ${fmt(m.amount)} ${cur()}!</b>
        <small>${m.n} player${m.n === 1 ? '' : 's'} caught ${fmt(m.each)} each: ${names}${more}</small></div></div>`;
    }
    case 'big': return `<div class="cm-sys">${ui.glyph('🔥')} Hit <b class="gold">${m.mult}x</b> on <a href="#/play/${esc(m.game)}">${esc(app.gameName(m.game))}</a> for <b class="win">+${fmt(m.profit)} ${cur()}</b></div>`;
    case 'lotto': return `<div class="cm-sys">${ui.glyph('🎟️')} Won <a href="#/lottery">Velvet Lottery</a> draw #${fmt(m.round)}: <b class="gold">+${fmt(m.amount)} ${cur()}</b></div>`;
    default: return '';
  }
}
function msgHtml(m) {
  const p = m.from;
  if (!p) return '';
  const mine = p.username === me();
  const pinged = m.k === 'msg' && !mine && me() && new RegExp(`@${me()}(?![A-Za-z0-9_])`, 'i').test(m.text);
  return `<div class="cm k-${esc(m.k)} ${mine ? 'mine' : ''} ${pinged ? 'pinged' : ''}" data-id="${esc(m.id)}">
    <button class="cm-av wav ${ui.frameClass(p.frame)}" data-user="${esc(p.username)}" aria-label="${esc(p.username)}">${esc(p.avatar)}</button>
    <div class="cm-main"><div class="cm-meta"><button class="cm-name ${ui.colorClass(p.color)}" data-user="${esc(p.username)}">${esc(p.username)}</button>${badges(p)}<time datetime="${new Date(m.t).toISOString()}">${time(m.t)}</time></div>${body(m)}</div>
    <button class="cm-more" data-more="${esc(m.id)}" aria-label="More options">${icon('more')}</button></div>`;
}
const EMPTY = () => `<div class="chat-empty">${icon('chat')}<b>Say hi to everyone</b><p class="muted">Messages show up for every player who's online. Never share your password or personal details like your address or phone number.</p></div>`;

const list = () => $('.chat-list', root);
const nearBottom = () => { const l = list(); return l.scrollHeight - l.scrollTop - l.clientHeight < 80; };
const toBottom = () => { const l = list(); l.scrollTop = l.scrollHeight; $('.chat-jump', root).hidden = true; };

function renderList() {
  const items = S.msgs.filter(shown).slice(-MAX_DOM);
  list().innerHTML = items.length ? items.map(msgHtml).join('') : EMPTY();
  toBottom();
}
function addMsg(m) {
  if (!m || S.msgs.some((x) => x.id === m.id)) return;
  S.msgs.push(m);
  if (S.msgs.length > 200) S.msgs.splice(0, S.msgs.length - 200);
  if (!shown(m)) return;
  const mine = m.from && m.from.username === me();
  if (!S.open && !mine) { S.unread++; updateBadge(); }
  if (!root) return;
  const stick = mine || nearBottom();
  $('.chat-empty', root)?.remove();
  const el = html(msgHtml(m));
  if (!el) return;
  el.classList.add('new');
  list().append(el);
  while (list().children.length > MAX_DOM) list().firstElementChild.remove();
  if (stick) toBottom(); else $('.chat-jump', root).hidden = false;
}
function removeMsgs(ids) {
  const set = new Set(ids);
  S.msgs = S.msgs.filter((m) => !set.has(m.id));
  if (root) ids.forEach((id) => $(`.cm[data-id="${CSS.escape(id)}"]`, root)?.remove());
  if (root && !list().children.length) list().innerHTML = EMPTY();
}

function renderPin() {
  const box = $('.chat-pin', root);
  box.hidden = !S.pin;
  if (!S.pin) return;
  box.innerHTML = `<span class="chat-pin-ic">${icon('pin')}</span><div class="grow"><small>Pinned by ${esc(S.pin.by)}</small><div>${textHtml(S.pin.text)}</div></div>${isAdmin() ? '<button class="btn btn-sm" data-unpin>Unpin</button>' : ''}`;
}
function updateBadge() {
  const b = $('#chat-badge');
  if (!b) return;
  const n = S.open ? 0 : S.unread;
  b.hidden = !n;
  b.textContent = S.mention ? '@' : n > 99 ? '99+' : n;
  b.classList.toggle('at', S.mention);
  $('#chat-btn')?.classList.toggle('has-new', !!n);
}
function updateComposer() {
  if (!root) return;
  const input = $('.chat-input', root);
  const muted = S.muted;
  input.disabled = !!muted;
  input.placeholder = muted ? muteText(muted) : 'Say something…';
  $('.chat-send', root).disabled = !!muted;
  $$('[data-tool]', root).forEach((b) => (b.disabled = !!muted));
}
function updateCounts() {
  if (!root) return;
  $('.chat-count b', root).textContent = fmt(liveState.online || 1);
  $('.chat-on-n', root).textContent = fmt(liveState.online || 1);
  const rep = $('[data-tab="reports"]', root);
  rep.hidden = !isAdmin();
  $('.chat-rep-n', root).textContent = S.reports;
  rep.classList.toggle('alert', S.reports > 0);
}
let noteTimer = null;
function note(text, kind = '') {
  const n = $('.chat-note', root);
  n.textContent = text;
  n.className = 'chat-note ' + kind;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { n.textContent = ''; }, 3500);
}

// --------------------------------- Tabs --------------------------------------
function setTab(tab) {
  S.tab = tab;
  $$('.chat-tabs [data-tab]', root).forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === tab));
  $$('.chat-pane', root).forEach((p) => (p.hidden = p.dataset.pane !== tab));
  $('.chat-foot', root).hidden = tab !== 'room';
  clearInterval(onlineTimer);
  if (tab === 'online') { loadOnline(); onlineTimer = setInterval(loadOnline, 20000); }
  if (tab === 'reports') loadReports();
  if (tab === 'room') toBottom();
}

async function loadOnline() {
  const pane = $('[data-pane="online"]', root);
  if (!pane.children.length) pane.innerHTML = '<div class="spinner"></div>';
  try {
    const r = await api.get('/api/chat/online');
    S.online = r.players;
    const rows = r.players.map((p) => `<button class="co-row" data-user="${esc(p.username)}">
      <span class="wav ${ui.frameClass(p.frame)}">${esc(p.avatar)}</span>
      <span class="grow"><span class="co-name"><b class="${ui.colorClass(p.color)}">${esc(p.username)}</b>${badges(p)}${p.me ? ' <span class="muted">(you)</span>' : ''}${p.friend ? ' <em class="co-tag">Friend</em>' : ''}${p.muted ? ' <em class="co-tag red">Muted</em>' : ''}</span>
      <small class="muted">${p.playing ? `Playing ${esc(app.gameName(p.playing))}` : 'In the lobby'}</small></span>
      ${p.playing ? `<span class="mini-art" style="${artColors(p.playing)}">${art(p.playing)}</span>` : ''}</button>`).join('');
    const hid = [...hidden];
    pane.innerHTML = `<p class="co-sum muted">${fmt(r.total)} player${r.total === 1 ? '' : 's'} online${r.total > r.players.length ? ` · showing ${r.players.length}` : ''}</p>${rows}
      ${hid.length ? `<div class="co-hidden"><h4>Hidden players</h4><p class="muted">You don't see their messages.</p>${hid.map((n) => `<span class="co-chip">${esc(n)} <button data-unhide="${esc(n)}" aria-label="Unhide ${esc(n)}">${icon('close')}</button></span>`).join('')}</div>` : ''}`;
  } catch (e) { pane.innerHTML = `<p class="loss" style="padding:14px">${esc(e.message)}</p>`; }
}

async function loadReports() {
  const pane = $('[data-pane="reports"]', root);
  pane.innerHTML = '<div class="spinner"></div>';
  try {
    const { reports } = await api.get('/api/chat/reports');
    S.reports = reports.length;
    updateCounts();
    pane.innerHTML = reports.length ? reports.map((r) => `<div class="cr-row" data-rep="${esc(r.id)}">
      <div class="cr-msg">${msgHtml(r.m)}</div>
      <p class="muted">Reported by ${r.by.map(esc).join(', ')} · ${ui.timeAgo(r.t)}</p>
      <div class="row"><button class="btn btn-sm btn-red" data-rep-act="delete">Delete message</button><button class="btn btn-sm" data-rep-act="mute">Mute 1 hour</button><button class="btn btn-sm" data-rep-act="dismiss">Dismiss</button></div></div>`).join('')
      : `<div class="chat-empty">${icon('check')}<b>Nothing reported</b><p class="muted">When players report a message, it shows up here.</p></div>`;
  } catch (e) { pane.innerHTML = `<p class="loss" style="padding:14px">${esc(e.message)}</p>`; }
}

// ------------------------------ Player card ----------------------------------
function closeCard() { if (card) { card.remove(); card = null; } }
function openCard(anchor, username, msgId) {
  closeCard();
  const m = msgId ? S.msgs.find((x) => x.id === msgId) : null;
  const p = (m && m.from && m.from.username === username ? m.from : null) || S.online.find((x) => x.username === username) || S.msgs.map((x) => x.from).reverse().find((f) => f && f.username === username) || { username, avatar: '🙂', tier: 0 };
  const mine = username === me();
  const reportable = m && !mine && (m.k === 'msg' || m.k === 'win');
  card = html(`<div class="chat-card" role="dialog" aria-label="${esc(username)}">
    <div class="cc-head"><span class="wav ${ui.frameClass(p.frame)}">${esc(p.avatar)}</span><div class="grow"><b class="${ui.colorClass(p.color)}">${esc(username)}</b>
      <small class="muted">${p.tier ? `Tier ${p.tier}` : ''}${p.vip ? ` · ${p.vip.icon} VIP ${esc(p.vip.name)}` : ''}${p.title ? ` · ${esc(p.title)}` : ''}</small></div>
      <button class="icon-btn cc-x" aria-label="Close">${icon('close')}</button></div>
    <div class="cc-acts">
      <a class="btn btn-sm" href="#/u/${encodeURIComponent(username)}" data-a="profile">${icon('user')} Profile</a>
      ${mine ? '' : `<button class="btn btn-sm" data-a="mention">@ Mention</button><button class="btn btn-sm" data-a="friend">${icon('friends')} Add friend</button>
      <button class="btn btn-sm" data-a="gift">${icon('gift')} Send ${cur()}</button><button class="btn btn-sm" data-a="hide">${isHidden(username) ? 'Unhide' : 'Hide'}</button>`}
      ${reportable ? `<button class="btn btn-sm" data-a="report">${icon('warn')} Report</button>` : ''}
    </div>
    ${isAdmin() ? `<div class="cc-admin"><small>Admin</small>
      ${m ? '<button class="btn btn-sm btn-red" data-a="delete">Delete this message</button>' : ''}
      ${mine || p.admin ? '' : `<div class="cc-mutes">${Object.entries(MUTE_LABEL).map(([d, l]) => `<button class="btn btn-sm" data-mute="${d}">Mute ${l === 'Forever' ? 'forever' : l}</button>`).join('')}<button class="btn btn-sm" data-a="unmute">Unmute</button></div>
      <label class="check"><input type="checkbox" class="cc-wipe"> <span>Also delete their messages</span></label>`}</div>` : ''}
  </div>`);
  card.dataset.user = username;
  if (m) card.dataset.msg = m.id;
  root.append(card);
  // Under the name, or above it when there isn't room below.
  const a = anchor.getBoundingClientRect(), r = root.getBoundingClientRect();
  const h = card.offsetHeight;
  const below = a.bottom - r.top + 6;
  card.style.top = Math.max(8, below + h > r.height - 8 ? a.top - r.top - h - 6 : below) + 'px';
  sound.click();
}
async function cardAction(a, btn) {
  const name = card.dataset.user;
  const id = card.dataset.msg;
  try {
    if (a === 'profile') { setTimeout(() => { closeCard(); if (innerWidth < 900) close(); }); return; } // after the link has been followed
    if (a === 'mention') {
      const input = $('.chat-input', root);
      input.value = `@${name} ${input.value.replace(new RegExp(`^@${name}\\s*`), '')}`;
      closeCard(); setTab('room'); input.focus();
      return;
    }
    if (a === 'friend') {
      const r = await api.post('/api/friends/request', { username: name });
      ui.toast(r.status === 'friends' ? `You and <b>${esc(name)}</b> are now friends!` : `Friend request sent to <b>${esc(name)}</b>.`, { icon: '👥', type: 'success' });
    }
    if (a === 'gift') { closeCard(); return app.sendGift(name); }
    if (a === 'hide') {
      const k = name.toLowerCase();
      if (hidden.has(k)) hidden.delete(k); else hidden.add(k);
      saveHidden();
      renderList();
      ui.toast(hidden.has(k) ? `You won't see messages from <b>${esc(name)}</b>. Undo it from the Online tab.` : `You'll see <b>${esc(name)}</b>'s messages again.`, { icon: '💬' });
      if (S.tab === 'online') loadOnline();
    }
    if (a === 'report') {
      await api.post('/api/chat/report', { id });
      ui.toast('Thanks, the message was reported to the admin.', { icon: '✅', type: 'success' });
    }
    if (a === 'delete') await api.post('/api/chat/delete', { id });
    if (a === 'unmute') { await api.post('/api/chat/unmute', { username: name }); ui.toast(`<b>${esc(name)}</b> can chat again.`, { icon: '💬' }); }
    if (a === 'mute') {
      const wipe = !!$('.cc-wipe', card)?.checked;
      await api.post('/api/chat/mute', { username: name, duration: btn.dataset.mute, wipe });
      ui.toast(`<b>${esc(name)}</b> is muted ${btn.dataset.mute === 'perm' ? 'until you unmute them' : 'for ' + MUTE_LABEL[btn.dataset.mute]}.`, { icon: '🔒' });
    }
    closeCard();
    if (S.tab === 'online') loadOnline();
  } catch (e) { ui.toastError(e); }
}

// ------------------------------ Sending --------------------------------------
async function adminCommand(text) {
  const [cmd, ...rest] = text.split(' ');
  const arg = rest.join(' ').trim();
  if (cmd === '/clear') {
    const v = await ui.modal({ icon: '⚠️', title: 'Clear the chat?', body: '<p>Every message disappears for everyone. This can\'t be undone.</p>', buttons: [{ label: 'Cancel', value: null }, { label: 'Clear chat', cls: 'btn-red', value: 'yes' }] });
    if (v === 'yes') await api.post('/api/chat/clear');
    return true;
  }
  if (cmd === '/pin') { await api.post('/api/chat/pin', { text: arg }); return true; }
  if (cmd === '/unpin') { await api.post('/api/chat/pin', { text: '' }); return true; }
  if (cmd === '/mute' || cmd === '/unmute') {
    const [name, duration = '1h'] = arg.split(/\s+/);
    if (!name) { note(`Use ${cmd} name${cmd === '/mute' ? ' 10m|1h|24h|7d|perm' : ''}`, 'err'); return true; }
    if (cmd === '/mute') await api.post('/api/chat/mute', { username: name.replace(/^@/, ''), duration });
    else await api.post('/api/chat/unmute', { username: name.replace(/^@/, '') });
    note(cmd === '/mute' ? `${name} muted (${MUTE_LABEL[duration] || duration})` : `${name} unmuted`);
    return true;
  }
  return false;
}
async function sendText() {
  const input = $('.chat-input', root);
  const text = input.value.trim();
  if (!text || S.muted) return;
  const send = $('.chat-send', root);
  send.disabled = true;
  try {
    if (/^\/rain(\s|$)/.test(text)) { input.value = ''; openRain(Number(text.split(/\s+/)[1]) || null); return; }
    if (text === '/help') { input.value = ''; note(`/rain amount${isAdmin() ? ' · /pin text · /unpin · /mute name 1h · /unmute name · /clear' : ''}`); return; }
    if (isAdmin() && text.startsWith('/') && await adminCommand(text)) { input.value = ''; return; }
    const r = await api.post('/api/chat/send', { text });
    input.value = '';
    updateLeft();
    addMsg(r.m);
  } catch (e) {
    if (e.data?.muted !== undefined) { S.muted = e.data.muted; updateComposer(); }
    note(e.message, 'err');
  } finally { send.disabled = !!S.muted; input.focus(); }
}
function updateLeft() {
  const input = $('.chat-input', root);
  const n = S.maxLen - [...input.value].length;
  const el = $('.chat-left', root);
  el.textContent = n <= 40 ? n : '';
  el.classList.toggle('loss', n < 0);
}

async function openRain(preset) {
  const u = app.state.user;
  if (u.balance < S.rainMin) return ui.toast(`You need at least ${fmt(S.rainMin)} ${cur()} to make it rain.`, { icon: '🪙' });
  const presets = [1000, 5000, 10000, 50000, 100000].filter((n) => n >= S.rainMin && n <= u.balance);
  const start = Math.min(u.balance, preset || presets[1] || presets[0] || S.rainMin);
  const v = await ui.modal({
    icon: '☔', title: 'Make it rain',
    body: `<p>Share ${cur()} with the chat. It's split evenly between everyone who sent a message in the last 15 minutes and is still online (up to 25 players, not you).</p>
      <label class="field"><span>Total amount</span><input class="input" type="number" id="rain-amt" min="${S.rainMin}" max="${u.balance}" value="${start}"></label>
      <div class="row" style="gap:6px;margin:-4px 0 10px;flex-wrap:wrap">${presets.map((n) => `<button type="button" class="btn btn-sm" data-amt="${n}">${fmt(n)}</button>`).join('')}</div>
      <p class="muted" style="font-size:.82rem">The smallest rain is ${fmt(S.rainMin)} ${cur()}. You can make it rain once a minute, and it can't be undone. ${esc(app.state.config.currencyName)} are play money with no real value.</p>`,
    buttons: [{ label: 'Cancel', value: null }, { label: 'Make it rain', cls: 'btn-primary', value: 'rain' }],
    onOpen: (box) => box.querySelectorAll('[data-amt]').forEach((b) => b.addEventListener('click', () => { box.querySelector('#rain-amt').value = b.dataset.amt; })),
    collect: (box) => Number(box.querySelector('#rain-amt').value),
  });
  if (!v || v.value !== 'rain') return;
  try {
    const r = await api.post('/api/chat/rain', { amount: v.data });
    app.state.user = r.user;
    app.setBalance(r.user.balance);
    app.showUnlocked(r.unlocked);
    sound.coin();
    ui.toast(`You made it rain on <b>${r.n}</b> player${r.n === 1 ? '' : 's'}: <b class="gold">${fmt(r.each)} ${cur()}</b> each.`, { icon: '☔', type: 'gold' });
  } catch (e) { ui.toastError(e); }
}

async function openShare() {
  let rounds = [];
  try { rounds = (await api.get('/api/history')).history.filter((h) => app.isGame(h.game) && h.bet > 0).slice(0, 12); } catch (e) { return ui.toastError(e); }
  if (!rounds.length) return ui.toast('Play a round first, then you can share it here.', { icon: 'ℹ️' });
  ui.modal({
    icon: '', title: 'Share a round',
    body: `<p class="muted" style="margin-top:0">Pick one of your recent rounds. Everyone in the chat sees the game, your bet and the result.</p>
      <div class="share-list">${rounds.map((h) => { const p = h.payout - h.bet; const mult = Math.floor((h.payout / h.bet) * 100) / 100;
        return `<button class="share-row" data-t="${h.t}"><span class="mini-art" style="${artColors(h.game)}">${art(h.game)}</span><span class="grow"><b>${esc(app.gameName(h.game))}</b><small class="muted">${ui.timeAgo(h.t)} · bet ${fmt(h.bet)} · ${mult}x</small></span><b class="${p > 0 ? 'win' : p < 0 ? 'loss' : ''}">${fmtSigned(p)}</b></button>`; }).join('')}</div>`,
    buttons: [{ label: 'Cancel', value: null }],
    onOpen: (box) => box.querySelectorAll('.share-row').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        await api.post('/api/chat/share', { t: Number(b.dataset.t) });
        box.dispatchEvent(new MouseEvent('click')); // closes the dialog
        open();
      } catch (e) { b.disabled = false; ui.toastError(e); }
    })),
  });
}

// The server's list is the truth; keep only messages that arrived after it was made.
function merge(fresh) {
  const last = fresh.length ? fresh[fresh.length - 1].t : 0;
  const ids = new Set(fresh.map((m) => m.id));
  S.msgs = [...fresh, ...S.msgs.filter((m) => !ids.has(m.id) && m.t > last)];
}

// ------------------------------- Open/close ----------------------------------
// On wide screens the panel docks under the top bar, whose bottom edge moves as the
// notice line above it scrolls away. Narrower screens ignore --chat-top (see features.css).
let dockFrame = 0;
function dockTop() {
  dockFrame = 0;
  if (!root || !S.open) return;
  const bottom = $('.nav')?.getBoundingClientRect().bottom || 0;
  // 0 means the bar isn't on screen yet: keep the stylesheet's default.
  if (bottom <= 0) root.style.removeProperty('--chat-top');
  else root.style.setProperty('--chat-top', Math.round(bottom) + 'px');
}
const queueDock = () => { if (!dockFrame) dockFrame = requestAnimationFrame(dockTop); };

function open() {
  if (!root || !app.state.user) return;
  S.open = true;
  S.unread = 0;
  S.mention = false;
  root.hidden = false;
  document.body.classList.add('chat-open');
  dockTop();
  $('#chat-btn')?.setAttribute('aria-expanded', 'true');
  localStorage.setItem('vc_chat_open', '1');
  updateBadge();
  updateCounts();
  if (!S.synced) sync();
  requestAnimationFrame(() => { root.classList.add('in'); if (S.tab === 'room') toBottom(); });
  if (innerWidth >= 900) setTimeout(() => $('.chat-input', root)?.focus({ preventScroll: true }), 220);
}
function close() {
  if (!root) return;
  S.open = false;
  closeCard();
  root.classList.remove('in');
  document.body.classList.remove('chat-open');
  $('#chat-btn')?.setAttribute('aria-expanded', 'false');
  localStorage.setItem('vc_chat_open', '0');
  clearInterval(onlineTimer);
  setTimeout(() => { if (!S.open) root.hidden = true; }, 220);
}
async function sync() {
  try {
    const v = await api.get('/api/chat');
    S.synced = true;
    Object.assign(S, { pin: v.pin, reports: v.reports || 0, muted: v.muted, rainMin: v.rainMin, maxLen: v.maxLen });
    merge(v.msgs);
    renderList(); renderPin(); updateComposer(); updateCounts();
  } catch { /* the live stream fills it in */ }
}

function build() {
  const emoji = [...(app.state.config.emotes || []), ...EXTRA_EMOJI];
  root = html(`<aside class="chat" id="chat" aria-label="Live chat" hidden>
    <header class="chat-head">
      <div class="chat-title"><span class="live-dot"></span><b>Live chat</b><span class="muted chat-count"><b>1</b> online</span>
        <button class="icon-btn chat-x" aria-label="Close chat">${icon('close')}</button></div>
      <div class="chat-tabs" role="tablist">
        <button role="tab" data-tab="room" aria-selected="true">Chat</button>
        <button role="tab" data-tab="online" aria-selected="false">Online <em class="chat-on-n">1</em></button>
        <button role="tab" data-tab="reports" aria-selected="false" hidden>Reports <em class="chat-rep-n">0</em></button>
      </div>
    </header>
    <div class="chat-pin" hidden></div>
    <div class="chat-pane chat-room" data-pane="room"><div class="chat-list" role="log" aria-live="polite" aria-relevant="additions"></div><button class="chat-jump" hidden>New messages ↓</button></div>
    <div class="chat-pane chat-online" data-pane="online" hidden></div>
    <div class="chat-pane chat-reports" data-pane="reports" hidden></div>
    <footer class="chat-foot">
      <div class="chat-emoji" hidden>${emoji.map((e) => `<button type="button" data-emo="${esc(e)}">${esc(e)}</button>`).join('')}</div>
      <form class="chat-form" autocomplete="off">
        <button type="button" class="chat-emo-btn" aria-label="Emoji" aria-expanded="false">😀</button>
        <input class="chat-input" maxlength="${S.maxLen}" placeholder="Say something…" aria-label="Chat message" enterkeyhint="send">
        <button class="btn btn-primary chat-send" aria-label="Send">${icon('send')}</button>
      </form>
      <div class="chat-tools"><button type="button" data-tool="rain">${icon('rain')}<span>Rain</span></button><button type="button" data-tool="share">${icon('share')}<span>Share a round</span></button><span class="chat-note" aria-live="polite"></span><span class="chat-left"></span></div>
    </footer>
  </aside>`);
  document.body.append(root);

  $('.chat-x', root).addEventListener('click', close);
  $$('.chat-tabs [data-tab]', root).forEach((b) => b.addEventListener('click', () => { sound.click(); setTab(b.dataset.tab); }));
  $('.chat-jump', root).addEventListener('click', toBottom);
  list().addEventListener('scroll', () => { if (nearBottom()) $('.chat-jump', root).hidden = true; }, { passive: true });
  root.addEventListener('click', (e) => {
    const t = e.target;
    if (card && card.contains(t)) {
      if (t.closest('.cc-x')) return closeCard();
      const b = t.closest('[data-a],[data-mute]');
      if (b) cardAction(b.dataset.mute ? 'mute' : b.dataset.a, b);
      return;
    }
    const more = t.closest('[data-more]');
    if (more) { const m = S.msgs.find((x) => x.id === more.dataset.more); if (m && m.from) openCard(more, m.from.username, m.id); return; }
    const u = t.closest('[data-user]');
    if (u) { const row = u.closest('.cm'); openCard(u, u.dataset.user, row && !row.closest('.cr-msg') ? row.dataset.id : null); return; }
    if (t.closest('[data-unpin]')) { api.post('/api/chat/pin', { text: '' }).catch(ui.toastError); return; }
    const un = t.closest('[data-unhide]');
    if (un) { hidden.delete(un.dataset.unhide); saveHidden(); renderList(); loadOnline(); return; }
    const rep = t.closest('[data-rep-act]');
    if (rep) {
      const row = rep.closest('[data-rep]');
      const r = row.dataset.rep;
      const m = $('.cm', row);
      const who = m && $('.cm-name', m)?.dataset.user;
      const act = rep.dataset.repAct;
      const done = act === 'delete' ? api.post('/api/chat/delete', { id: r }).catch(() => api.post('/api/chat/dismiss', { id: r }))
        : act === 'mute' ? api.post('/api/chat/mute', { username: who, duration: '1h' }).then(() => api.post('/api/chat/dismiss', { id: r }))
          : api.post('/api/chat/dismiss', { id: r });
      done.then(loadReports).catch(ui.toastError);
      return;
    }
    if (card && !t.closest('.chat-card')) closeCard();
  });
  document.addEventListener('click', (e) => { if (card && !root.contains(e.target)) closeCard(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !S.open) return;
    if (card) closeCard(); else if (root.contains(document.activeElement) || innerWidth < 900) close();
  });

  const input = $('.chat-input', root);
  $('.chat-form', root).addEventListener('submit', (e) => { e.preventDefault(); sendText(); });
  input.addEventListener('input', updateLeft);
  input.addEventListener('keydown', (e) => e.stopPropagation()); // typing never triggers game shortcuts
  const emo = $('.chat-emoji', root);
  $('.chat-emo-btn', root).addEventListener('click', (e) => { emo.hidden = !emo.hidden; e.currentTarget.setAttribute('aria-expanded', !emo.hidden); });
  emo.addEventListener('click', (e) => {
    const b = e.target.closest('[data-emo]');
    if (!b) return;
    const s = input.selectionStart ?? input.value.length;
    const add = b.dataset.emo + ' ';
    input.value = (input.value.slice(0, s) + add + input.value.slice(input.selectionEnd ?? s)).slice(0, S.maxLen);
    input.focus();
    input.setSelectionRange(s + add.length, s + add.length);
    updateLeft();
  });
  $('[data-tool="rain"]', root).addEventListener('click', () => openRain(null));
  $('[data-tool="share"]', root).addEventListener('click', openShare);
  renderList();
}

// ------------------------------- Live events ---------------------------------
function onChat(msg) {
  if (msg.ev === 'msg') addMsg(msg.m);
  if (msg.ev === 'del') removeMsgs(msg.ids || []);
  if (msg.ev === 'clear') { S.msgs = []; if (root) renderList(); }
  if (msg.ev === 'pin') { S.pin = msg.pin; if (root) renderPin(); }
  if (msg.ev === 'reports') { S.reports = msg.n; updateCounts(); if (S.tab === 'reports' && S.open) loadReports(); }
  if (msg.ev === 'muted') {
    S.muted = msg.muted;
    if (app.state.user) app.state.user.chatMute = msg.muted;
    updateComposer();
    ui.toast(msg.muted ? esc(muteText(msg.muted)) : 'You can chat again.', { icon: '💬' });
  }
}

// Set up once at start-up. The chat button shows while someone is logged in.
export function initChat(ctx) {
  app = ctx;
  live.on('hello', (msg) => {
    if (!msg.chat) return;
    merge(msg.chat.msgs);
    S.pin = msg.chat.pin;
    if (msg.chat.reports !== undefined) S.reports = msg.chat.reports;
    if (root) { renderList(); renderPin(); updateCounts(); }
  });
  live.on('chat', onChat);
  live.on('mention', (msg) => {
    if (isHidden(msg.m.from.username)) return;
    sound.click();
    if (S.open && S.tab === 'room') return;
    S.mention = true;
    updateBadge();
    const t = msg.m.text.length > 70 ? msg.m.text.slice(0, 70) + '…' : msg.m.text;
    ui.toast(`<b>${esc(msg.m.from.username)}</b> mentioned you: “${esc(t)}” <button class="linkish" data-open-chat>Open chat</button>`, { icon: '💬', type: 'gold', ms: 8000 });
    notify({ ic: 'chat', text: `**${msg.m.from.username}** mentioned you: “${t.replace(/\*\*/g, '')}”`, act: 'chat' });
  });
  live.on('presence', updateCounts);
  live.on('hello', updateCounts);
  document.addEventListener('click', (e) => { if (e.target.closest('[data-open-chat]')) { e.preventDefault(); open(); } });
  $('#chat-btn').addEventListener('click', () => { sound.click(); if (S.open) close(); else open(); });
  addEventListener('scroll', queueDock, { passive: true });
  addEventListener('resize', queueDock);
}

// Called on every page change: show the chat for logged-in players, hide it otherwise.
export function chatSession() {
  const u = app.state.user;
  $('#chat-btn').hidden = !u;
  if (!u) { if (root) close(); S.synced = false; return; }
  if (!root) build();
  S.muted = u.chatMute || null;
  updateComposer();
  updateCounts();
  renderPin();
  // Wide screens keep the chat open from visit to visit.
  if (!S.open && localStorage.getItem('vc_chat_open') === '1' && innerWidth >= 1280) open();
}
export const openChat = () => open();
export function chatPreview(n = 3) { return S.msgs.filter((m) => shown(m) && m.k === 'msg').slice(-n); }
