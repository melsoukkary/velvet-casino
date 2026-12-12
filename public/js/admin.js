// Admin panel: search players, ban / unban them, see the moderation log.
// Only shown to admins; the server also refuses these routes for everyone else.
import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';

const $ = (sel, el) => el.querySelector(sel);
const $$ = (sel, el) => [...el.querySelectorAll(sel)];

const LENGTHS = [['1h', '1 hour'], ['1d', '1 day'], ['3d', '3 days'], ['7d', '7 days'], ['30d', '30 days'], ['perm', 'Permanent']];
const LENGTH_NAME = Object.fromEntries(LENGTHS);
const until = (b) => (b.until === null ? '<b class="loss">Permanent</b>' : `ends in ${ui.countdown(b.until)}`);

export async function renderAdmin(root, { state }) {
  if (!state.user?.isAdmin) { root.innerHTML = '<div class="panel"><h2>Not found</h2></div>'; return; }
  let filter = 'all';
  let q = '';
  const el = html(`<div>
    <div class="section-title" style="margin-top:0"><h1>🛡️ Admin panel</h1><span class="muted" id="adm-totals"></span></div>
    <div class="panel adm-bar">
      <input class="input" id="adm-q" placeholder="Search username…" maxlength="16" autocomplete="off">
      <div class="seg" id="adm-f"><button data-f="all" class="on">All</button><button data-f="online">🟢 Online</button><button data-f="banned">⛔ Banned</button></div>
    </div>
    <div class="panel table-wrap" id="adm-table" style="margin-top:14px"><div class="spinner"></div></div>
    <div class="panel" style="margin-top:14px"><h3 style="margin-top:0">Moderation log</h3><div id="adm-log" class="adm-log"><div class="spinner"></div></div></div>
  </div>`);
  root.append(el);

  const table = $('#adm-table', el);
  async function load() {
    try {
      const data = await api.get(`/api/admin/users?filter=${filter}&q=${encodeURIComponent(q)}`);
      if (!el.isConnected) return;
      $('#adm-totals', el).textContent = `${fmt(data.totals.players)} players · ${fmt(data.totals.online)} online · ${fmt(data.totals.banned)} banned`;
      table.innerHTML = data.rows.length ? `<table class="table adm-table"><thead><tr><th>Player</th><th>Level</th><th>Balance</th><th>Rounds</th><th>Last seen</th><th>Status</th><th></th></tr></thead><tbody>
        ${data.rows.map((r) => `<tr class="${r.ban ? 'adm-banned' : ''}">
          <td>${ui.who(r)}${r.admin ? ' <span class="adm-tag">ADMIN</span>' : ''}</td>
          <td>⭐ ${r.level}</td><td class="gold">${fmt(r.balance)}</td><td>${fmt(r.rounds)}</td>
          <td class="muted">${r.online ? '<span class="win">● online</span>' : r.lastSeen ? ui.timeAgo(r.lastSeen) : 'joined ' + ui.timeAgo(r.createdAt)}</td>
          <td>${r.ban ? `<span class="loss">⛔ Banned</span><br><small class="muted">${until(r.ban)} · ${esc(r.ban.reason)}</small>` : '<span class="muted">Active</span>'}</td>
          <td style="text-align:right">${r.admin ? '' : r.ban
            ? `<button class="btn btn-sm" data-unban="${esc(r.username)}">Unban</button>`
            : `<button class="btn btn-sm btn-red" data-ban="${esc(r.username)}">Ban</button>`}</td></tr>`).join('')}
        </tbody></table>${data.matches > data.rows.length ? `<p class="muted" style="font-size:.8rem">Showing ${data.rows.length} of ${fmt(data.matches)}. Search to narrow it down.</p>` : ''}`
        : '<p class="muted">No players match.</p>';
      $$('[data-ban]', table).forEach((b) => b.addEventListener('click', () => doBan(b.dataset.ban)));
      $$('[data-unban]', table).forEach((b) => b.addEventListener('click', () => doUnban(b.dataset.unban)));
    } catch (e) { table.innerHTML = `<p class="loss">${esc(e.message)}</p>`; }
  }

  async function loadLog() {
    try {
      const { log } = await api.get('/api/admin/log');
      if (!el.isConnected) return;
      $('#adm-log', el).innerHTML = log.length ? log.slice(0, 30).map((x) => `<div class="adm-log-row">
        <span>${x.action === 'ban' ? '⛔' : '✅'}</span>
        <div><b>${esc(x.by)}</b> ${x.action === 'ban' ? 'banned' : 'unbanned'} <a href="#/u/${encodeURIComponent(x.user)}">${esc(x.user)}</a>
        ${x.action === 'ban' ? `<span class="muted">· ${esc(LENGTH_NAME[x.duration] || x.duration)} · ${esc(x.reason)}</span>` : ''}</div>
        <span class="muted">${ui.timeAgo(x.t)}</span></div>`).join('') : '<p class="muted">No bans yet.</p>';
    } catch (e) { $('#adm-log', el).innerHTML = `<p class="loss">${esc(e.message)}</p>`; }
  }

  async function doBan(name) {
    const r = await ui.modal({
      icon: '⛔', title: `Ban ${esc(name)}?`,
      body: `<label class="field"><span>Length</span><select class="input" name="len">${LENGTHS.map(([v, l]) => `<option value="${v}" ${v === '1d' ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>Reason (they will see this)</span><input class="input" name="reason" maxlength="200" placeholder="e.g. Spamming emotes"></label>
        <p class="muted" style="font-size:.82rem">They are signed out right away and can't log back in until the ban ends.</p>`,
      buttons: [{ label: 'Cancel', value: false }, { label: 'Ban player', cls: 'btn-red', value: true }],
      onOpen: (m) => $('[name=reason]', m)?.focus(),
      collect: (m) => ({ duration: $('[name=len]', m).value, reason: $('[name=reason]', m).value }),
    });
    if (!r.value) return;
    try {
      await api.post('/api/admin/ban', { username: name, ...r.data });
      sound.click();
      ui.toast(`<b>${esc(name)}</b> was banned (${esc(LENGTH_NAME[r.data.duration])}).`, { icon: '⛔', type: 'success' });
      load(); loadLog();
    } catch (e) { ui.toastError(e); }
  }

  async function doUnban(name) {
    const ok = await ui.modal({
      icon: '✅', title: `Unban ${esc(name)}?`, body: '<p class="muted">They will be able to log in and play again right away.</p>',
      buttons: [{ label: 'Cancel', value: false }, { label: 'Unban', cls: 'btn-primary', value: true }],
    });
    if (!ok) return;
    try {
      await api.post('/api/admin/unban', { username: name });
      ui.toast(`<b>${esc(name)}</b> was unbanned.`, { icon: '✅', type: 'success' });
      load(); loadLog();
    } catch (e) { ui.toastError(e); }
  }

  let t = null;
  $('#adm-q', el).addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { q = e.target.value.trim(); load(); }, 250); });
  $$('#adm-f button', el).forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f;
    $$('#adm-f button', el).forEach((x) => x.classList.toggle('on', x === b));
    load();
  }));
  load(); loadLog();
}
