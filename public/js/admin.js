// Admin panel: a dashboard of numbers, player search with ban / unban, and the moderation log.
// Only shown to admins; the server also refuses these routes (a plain 404) for everyone else.
import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';
import { art, artColors, icon } from './art.js';
import { bars } from './charts.js';

const $ = (sel, el) => el.querySelector(sel);
const $$ = (sel, el) => [...el.querySelectorAll(sel)];

const LENGTHS = [['1h', '1 hour'], ['1d', '1 day'], ['3d', '3 days'], ['7d', '7 days'], ['30d', '30 days'], ['perm', 'Permanent']];
const LENGTH_NAME = Object.fromEntries(LENGTHS);
const MUTE_NAME = { '10m': '10 min', '1h': '1 hour', '24h': '24 hours', '7d': '7 days', perm: 'forever' };
const until = (b) => (b.until === null ? '<b class="loss">Permanent</b>' : `ends in ${ui.countdown(b.until)}`);
const userLink = (n) => (n ? `<a href="#/u/${encodeURIComponent(n)}">${esc(n)}</a>` : 'someone');

// One line per log entry, for every kind of action admins can take.
function logLine(x) {
  const who = `<b>${esc(x.by || 'An admin')}</b>`;
  switch (x.action) {
    case 'ban': return ['ban', 'bans', `${who} banned ${userLink(x.user)} <span class="muted">· ${esc(LENGTH_NAME[x.duration] || x.duration || '')}${x.reason ? ' · ' + esc(x.reason) : ''}</span>`];
    case 'unban': return ['check', 'bans', `${who} unbanned ${userLink(x.user)}`];
    case 'chat delete': return ['close', 'chat', `${who} deleted a chat message from ${userLink(x.user)}${x.reason ? ` <span class="muted">· “${esc(x.reason)}”</span>` : ''}`];
    case 'chat clear': return ['chat', 'chat', `${who} cleared the chat room`];
    case 'chat mute': return ['mute', 'chat', `${who} muted ${userLink(x.user)} in chat <span class="muted">· ${esc(MUTE_NAME[x.duration] || x.duration || '')}</span>`];
    case 'chat unmute': return ['sound', 'chat', `${who} unmuted ${userLink(x.user)} in chat`];
    case 'chat pin': return ['pin', 'chat', `${who} pinned a message in chat`];
    case 'chat unpin': return ['pin', 'chat', `${who} unpinned the chat message`];
    default: return ['info', 'other', `${who} ${esc(x.action || 'did something')}${x.user ? ' · ' + userLink(x.user) : ''}`];
  }
}

const COLS = [['username', 'Player'], ['level', 'Tier'], ['balance', 'Balance'], ['rounds', 'Rounds'], ['seen', 'Last seen'], ['status', 'Status']];

export async function renderAdmin(root, { state, gameName = (id) => id }) {
  if (!state.user?.isAdmin) { root.innerHTML = `<div class="panel">${ui.emptyState({ ic: 'shield', title: 'Not found', text: 'This page does not exist.' })}</div>`; return; }
  document.title = 'Admin · Velvet Casino Arcade';
  let filter = 'all', q = '', sort = { k: 'seen', dir: -1 }, rows = [], extra = { matches: 0 };
  let logFilter = 'all', logRows = [];
  const el = html(`<div class="adm-page">
    ${ui.pageHead({ ic: 'shield', title: 'Admin', sub: 'Players, bans and the moderation log. Only admins can open this page.', actions: `<button type="button" class="btn btn-sm" id="adm-refresh">${icon('undo')}<span>Refresh</span></button>` })}
    <div id="adm-kpis">${ui.skeleton('kpis', 8)}</div>
    <div class="adm-grid">
      <div class="panel adm-top"><div class="section-title" style="margin:0 0 10px"><h3 style="margin:0">${icon('chart')} Most played</h3><span class="muted">all players, this season</span></div><div id="adm-games">${ui.skeleton('list', 4)}</div></div>
      <div class="panel adm-mod"><div class="section-title" style="margin:0 0 10px"><h3 style="margin:0">${icon('flag')} Moderation log</h3>
        <div class="seg seg-sm" id="adm-lf" role="group" aria-label="Show">${[['all', 'All'], ['bans', 'Bans'], ['chat', 'Chat']].map(([k, t]) => `<button type="button" data-lf="${k}" class="${k === 'all' ? 'on' : ''}" aria-pressed="${k === 'all'}">${t}</button>`).join('')}</div></div>
        <div id="adm-log" class="adm-log">${ui.skeleton('list', 4)}</div></div>
    </div>
    <div class="panel adm-bar">
      <label class="adm-q">${icon('search')}<input class="input" id="adm-q" placeholder="Search username…" maxlength="16" autocomplete="off" aria-label="Search players"></label>
      <div class="seg" id="adm-f" role="group" aria-label="Filter players"><button data-f="all" class="on" aria-pressed="true">All</button><button data-f="online" aria-pressed="false"><i class="dot-on"></i>Online</button><button data-f="banned" aria-pressed="false">${icon('ban')}Banned</button></div>
      <span class="muted adm-count" id="adm-totals"></span>
    </div>
    <div class="panel table-wrap" id="adm-table" style="margin-top:14px">${ui.skeleton('list', 6)}</div>
  </div>`);
  root.append(el);

  // ------------------------------- Dashboard --------------------------------
  async function loadStats() {
    const box = $('#adm-kpis', el), games = $('#adm-games', el);
    try {
      const s = await api.get('/api/admin/stats', { bg: true });
      if (!el.isConnected) return;
      const k = (label, v, ic, cls = '', sub = '') => `<div class="stat kpi ${cls}"><div class="k">${icon(ic)}${label}</div><div class="v"><span data-count="${v}">${fmt(v)}</span></div>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;
      box.innerHTML = `<div class="stat-strip kpis adm-kpis" data-stagger>
        ${k('Players', s.players, 'friends', '', `${fmt(s.newThisWeek)} new this week`)}
        ${k('Online now', s.online, 'user', 'on')}
        ${k('Active today', s.activeToday, 'clock')}
        ${k('Rounds played', s.rounds, 'dice')}
        ${k(`${esc(state.config.currencyShort)} wagered`, s.wagered, 'trend')}
        ${k(`${esc(state.config.currencyShort)} held by players`, s.circulation, 'scale')}
        ${k('Banned', s.banned, 'ban', s.banned ? 'warn' : '')}
        ${k('Chat reports', s.chatReports || 0, 'flag', s.chatReports ? 'warn' : '', s.chatReports ? '<button type="button" class="linkish" data-open-chat>Review in chat</button>' : 'nothing to review')}
      </div>`;
      $$('[data-stagger] > *', box).forEach((c, i) => c.style.setProperty('--i', i));
      ui.countUp(box);
      games.innerHTML = s.topGames.length
        ? bars(s.topGames.map((g) => ({ label: `<span class="mini-art" style="${artColors(g.id)}">${art(g.id)}</span>${esc(gameName(g.id))}`, value: g.rounds, note: 'rounds' })))
        : ui.emptyState({ ic: 'dice', title: 'No rounds yet', text: 'Games show up here once players start playing.' });
    } catch (e) {
      ui.errorState(box, e, loadStats);
      games.innerHTML = '';
    }
  }

  // -------------------------------- Players ---------------------------------
  const table = $('#adm-table', el);
  const sortVal = (r, k) => (k === 'seen' ? (r.online ? Infinity : r.lastSeen || r.createdAt || 0) : k === 'status' ? (r.ban ? 1 : 0) : k === 'username' ? r.username.toLowerCase() : r[k] || 0);
  function drawTable() {
    if (!rows.length) { table.innerHTML = ui.emptyState({ ic: 'search', title: 'No players match', text: q ? `Nobody's username contains “${esc(q)}”.` : 'Try another filter.' }); return; }
    const list = [...rows].sort((a, b) => { const x = sortVal(a, sort.k), y = sortVal(b, sort.k); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir; });
    table.innerHTML = `<table class="table adm-table"><thead><tr>${COLS.map(([k, t]) => `<th aria-sort="${sort.k === k ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="th-sort ${sort.k === k ? 'on' : ''}" data-sort="${k}">${t}${icon(sort.k === k && sort.dir > 0 ? 'up' : 'down')}</button></th>`).join('')}<th><span class="sr-only">Actions</span></th></tr></thead><tbody>
      ${list.map((r) => `<tr class="${r.ban ? 'adm-banned' : ''}">
        <td>${ui.who(r)}${r.admin ? ' <span class="adm-tag">ADMIN</span>' : ''}</td>
        <td>${ui.glyph('❄️')} ${r.level}</td><td class="gold num">${fmt(r.balance)}</td><td class="num">${fmt(r.rounds)}</td>
        <td class="muted">${r.online ? '<span class="win"><i class="dot-on"></i>online</span>' : r.lastSeen ? ui.timeAgo(r.lastSeen) : 'joined ' + ui.timeAgo(r.createdAt)}</td>
        <td>${r.ban ? `<span class="loss">${icon('ban')} Banned</span><br><small class="muted">${until(r.ban)} · ${esc(r.ban.reason)}</small>` : '<span class="muted">Active</span>'}</td>
        <td style="text-align:right">${r.admin ? '' : r.ban
          ? `<button class="btn btn-sm" data-unban="${esc(r.username)}">Unban</button>`
          : `<button class="btn btn-sm btn-red" data-ban="${esc(r.username)}">Ban</button>`}</td></tr>`).join('')}
      </tbody></table>${extra.matches > rows.length ? `<p class="muted" style="font-size:.8rem">Showing ${rows.length} of ${fmt(extra.matches)}. Search to narrow it down.</p>` : ''}`;
    $$('[data-sort]', table).forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.sort;
      sort = sort.k === k ? { k, dir: -sort.dir } : { k, dir: k === 'username' ? 1 : -1 };
      sound.click();
      drawTable();
      $(`[data-sort="${k}"]`, table)?.focus();
    }));
    $$('[data-ban]', table).forEach((b) => b.addEventListener('click', () => doBan(rows.find((r) => r.username === b.dataset.ban))));
    $$('[data-unban]', table).forEach((b) => b.addEventListener('click', () => doUnban(b.dataset.unban)));
  }
  let seq = 0;
  async function load() {
    const mine = ++seq;
    try {
      const data = await api.get(`/api/admin/users?filter=${filter}&q=${encodeURIComponent(q)}`, { bg: true });
      if (!el.isConnected || mine !== seq) return; // a newer search is on its way
      $('#adm-totals', el).textContent = `${fmt(data.totals.players)} players · ${fmt(data.totals.online)} online · ${fmt(data.totals.banned)} banned`;
      rows = data.rows;
      extra = { matches: data.matches };
      drawTable();
    } catch (e) { if (mine === seq) ui.errorState(table, e, load); }
  }

  // ---------------------------------- Log -----------------------------------
  function drawLog() {
    const list = logRows.map((x) => [x, ...logLine(x)]).filter(([, , kind]) => logFilter === 'all' || kind === logFilter).slice(0, 50);
    $('#adm-log', el).innerHTML = list.length ? list.map(([x, ic, kind, text]) => `<div class="adm-log-row k-${kind}">
        <span class="lg-ic ${x.action === 'ban' ? 'bad' : ''}">${icon(ic)}</span><div>${text}</div>
        <span class="muted" title="${esc(new Date(x.t).toLocaleString())}">${ui.timeAgo(x.t)}</span></div>`).join('')
      : ui.emptyState({ ic: 'flag', title: 'Nothing here', text: logFilter === 'all' ? 'Admin actions show up here.' : 'No actions of this kind yet.' });
  }
  async function loadLog() {
    try {
      const { log } = await api.get('/api/admin/log', { bg: true });
      if (!el.isConnected) return;
      logRows = log;
      drawLog();
    } catch (e) { ui.errorState($('#adm-log', el), e, loadLog); }
  }

  // ------------------------------- Ban / unban ------------------------------
  async function doBan(r) {
    if (!r) return;
    const name = r.username;
    const r2 = await ui.modal({
      icon: '⛔', title: `Ban ${esc(name)}?`,
      body: `<div class="ban-who">${ui.who(r, { link: false, level: true })}
          <dl><div><dt>Balance</dt><dd class="gold">${fmt(r.balance)}</dd></div><div><dt>Rounds</dt><dd>${fmt(r.rounds)}</dd></div>
          <div><dt>Joined</dt><dd>${ui.timeAgo(r.createdAt)}</dd></div><div><dt>Last seen</dt><dd>${r.online ? 'online now' : r.lastSeen ? ui.timeAgo(r.lastSeen) : '–'}</dd></div></dl></div>
        <label class="field"><span>Length</span><select class="input" name="len">${LENGTHS.map(([v, l]) => `<option value="${v}" ${v === '1d' ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>Reason (they will see this)</span><input class="input" name="reason" maxlength="200" placeholder="e.g. Spamming emotes"></label>
        <p class="muted" style="font-size:.82rem">They are signed out right away and can't log back in until the ban ends. You can unban them any time.</p>`,
      buttons: [{ label: 'Cancel', value: false }, { label: 'Ban for 1 day', cls: 'btn-red', value: true }],
      onOpen: (m) => {
        $('[name=reason]', m)?.focus();
        const sel = $('[name=len]', m), go = $$('.actions .btn', m)[1];
        sel.addEventListener('change', () => { go.textContent = sel.value === 'perm' ? 'Ban permanently' : `Ban for ${LENGTH_NAME[sel.value]}`; });
      },
      collect: (m) => ({ duration: $('[name=len]', m).value, reason: $('[name=reason]', m).value }),
    });
    if (!r2.value) return;
    try {
      await api.post('/api/admin/ban', { username: name, ...r2.data });
      sound.click();
      ui.toast(`<b>${esc(name)}</b> was banned (${esc(LENGTH_NAME[r2.data.duration])}).`, { icon: '⛔', type: 'success' });
      refresh();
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
      refresh();
    } catch (e) { ui.toastError(e); }
  }

  const refresh = () => { load(); loadLog(); loadStats(); };
  let t = null;
  $('#adm-q', el).addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { q = e.target.value.trim(); load(); }, 250); });
  $$('#adm-f button', el).forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f;
    $$('#adm-f button', el).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    load();
  }));
  $$('#adm-lf button', el).forEach((b) => b.addEventListener('click', () => {
    logFilter = b.dataset.lf;
    $$('#adm-lf button', el).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    drawLog();
  }));
  $('#adm-refresh', el).addEventListener('click', () => { sound.click(); refresh(); });
  refresh();
}
