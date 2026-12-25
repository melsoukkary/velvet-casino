// Profile (#/profile/<tab>): statistics with charts, achievements, history with filters, settings.
// Switching tabs only redraws the tab, not the whole page.
import { api } from './api.js';
import { sound } from './sound.js';
import * as fx from './fx.js';
import * as ui from './ui.js';
import { $, $$, esc, fmt, fmtSigned, html } from './ui.js';
import { art, artColors, icon } from './art.js';
import { lineChart, ring, bars } from './charts.js';

const TABS = [['stats', 'Statistics', 'chart'], ['achievements', 'Achievements', 'medal'], ['history', 'History', 'clock'], ['settings', 'Settings', 'sliders']];
let d = null; // what app.js hands over (state, game lookups, settings helpers)

const tone = (n) => (n > 0 ? 'win' : n < 0 ? 'loss' : '');
const mini = (id) => (d.gameById[id] ? `<span class="mini-art" style="${artColors(id)}">${art(id)}</span>` : '');
// Rows that are a round of something you bet on (games, live tables, lottery tickets).
const isRound = (h) => !!d.gameById[h.game] || h.game === 'lottery' || h.game === 'liveholdem';

export async function renderProfile(root, tab, deps) {
  d = deps;
  if (!TABS.some(([k]) => k === tab)) tab = 'stats';
  try { d.state.user = (await api.get('/api/me')).user; } catch { /* use what we have */ }
  if (!root.isConnected) return;
  const u = d.state.user, cfg = d.state.config;
  const vip = u.vip && u.vip.tier;
  const el = html(`<div class="pf-page">
    <div class="panel profile-head">
      <div class="big-avatar ${ui.frameClass(u.cosmetics?.frame)}">${esc(u.avatar)}</div>
      <div class="grow"><h1 class="pf-name"><span class="${ui.colorClass(u.cosmetics?.color)}">${esc(u.username)}</span> ${ui.titleTag(d.titleName(u.cosmetics?.title), true)}</h1>
        <div class="pf-meta"><span>${icon('calendar')}Member since ${new Date(u.createdAt).toLocaleDateString()}</span><span>${ui.glyph('🔥')} ${u.daily.streak}-day streak</span>
          <a href="#/pass">${ui.glyph('❄️')} Pass tier ${u.level}${u.pass?.gold ? ' · Gold' : ''}</a>${vip ? `<a href="#/rewards" class="vip-badge vip-${esc(vip.id)}">${vip.icon} VIP ${esc(vip.name)}</a>` : ''}</div></div>
      <div class="pf-head-r"><div class="balance pf-bal"><span class="coin">${esc(cfg.currencyShort)}</span><span class="amount" data-live-balance>${fmt(u.balance)}</span></div>
        <a class="btn btn-sm" href="#/u/${encodeURIComponent(u.username)}">${icon('user')}<span>Public profile</span></a></div>
    </div>
    ${ui.tabsHtml(TABS, tab, { label: 'Profile sections' })}
    <div class="tab-body"></div></div>`);
  root.append(el);
  const body = $('.tab-body', el);
  const show = (k) => {
    body.innerHTML = '';
    fx.replay(body, 'tab-in');
    ({ stats: statsTab, achievements: achTab, history: historyTab, settings: settingsTab })[k](body, el);
  };
  ui.wireTabs($('.ptabs', el), (k) => { history.replaceState(null, '', '#/profile/' + k); show(k); });
  show(tab);
}

// --------------------------------- Statistics ---------------------------------
const kpi = (label, inner, cls = '') => `<div class="stat kpi"><div class="k">${label}</div><div class="v ${cls}">${inner}</div></div>`;

function statsTab(body) {
  const u = d.state.user, s = u.stats, cur = esc(d.state.config.currencyShort);
  const net = u.net;
  const winRate = s.rounds ? Math.round((s.wins / s.rounds) * 100) : 0;
  const pushes = Math.max(0, s.rounds - s.wins - s.losses);
  const played = Object.entries(s.perGame || {}).filter(([, p]) => p.rounds).sort((a, b) => b[1].rounds - a[1].rounds || b[1].wagered - a[1].wagered).slice(0, 6);
  // Every game: what you've played first (most rounds on top), then the lottery and rakeback lines,
  // then the games you haven't tried yet, folded away.
  const all = d.statRows(s);
  const extra = ([, p]) => p.rounds === undefined;
  const busy = all.filter((r) => !extra(r) && r[1].rounds > 0).sort((a, b) => b[1].rounds - a[1].rounds || b[1].wagered - a[1].wagered);
  const idle = all.filter((r) => !extra(r) && !(r[1].rounds > 0));
  const gameRow = ([id, p], hidden = false) => { const n = p.won - p.wagered; return `<tr${hidden ? ' class="pf-idle" hidden' : ''}><td>${mini(id)}${esc(d.gameName(id))}</td><td>${p.rounds === undefined ? '' : fmt(p.rounds)}</td><td>${fmt(p.wagered)}</td><td>${fmt(p.won)}</td><td class="${tone(n)}">${fmtSigned(n)}</td></tr>`; };
  body.append(html(`<div>
    <div class="stat-strip kpis" data-stagger>
      ${kpi('Rounds', `<span data-count="${s.rounds}">${fmt(s.rounds)}</span>`)}
      ${kpi('Win rate', `<span data-count="${winRate}" data-suffix="%">${winRate}%</span>`)}
      ${kpi('Total wagered', `<span data-count="${s.wagered}">${fmt(s.wagered)}</span>`)}
      ${kpi('Total returned', `<span data-count="${s.won}">${fmt(s.won)}</span>`)}
      ${kpi('Net result', `<span data-count="${net}" data-signed>${fmtSigned(net)}</span>`, net >= 0 ? 'win' : 'loss')}
      ${kpi('Biggest win', `<span data-count="${s.biggestWin}">${fmt(s.biggestWin)}</span>`, 'gold')}
      ${kpi('Best multiplier', `${s.bestMultiplier}x`)}
    </div>
    <div class="pf-grid">
      <section class="panel pf-chart"><div class="pf-h"><h3>${icon('trend')}Your running result</h3><span class="muted" id="pf-csub"></span></div>
        <div class="chart-box" id="pf-chart">${ui.skeleton('block')}</div></section>
      <section class="panel pf-split"><div class="pf-h"><h3>${icon('target')}Wins and losses</h3></div>
        <div class="pf-ring">${ring(s.rounds ? s.wins / s.rounds : 0, { big: `${winRate}%`, small: 'won', tone: 'win' })}
          <ul class="pf-legend"><li><i class="w"></i>Wins<b>${fmt(s.wins)}</b></li><li><i class="l"></i>Losses<b>${fmt(s.losses)}</b></li><li><i class="p"></i>Pushes<b>${fmt(pushes)}</b></li></ul></div></section>
    </div>
    <section class="panel pf-played"><div class="pf-h"><h3>${icon('star')}Most played</h3><span class="muted">rounds this season, with your net result</span></div>
      ${played.length ? bars(played.map(([id, p]) => { const n = p.won - p.wagered; return { label: `${mini(id)}${esc(d.gameName(id))}`, value: p.rounds, note: fmtSigned(n), tone: tone(n) }; }))
        : ui.emptyState({ ic: 'dice', title: 'No rounds yet this season', text: 'Your most played games will show up here.', action: '<a class="btn btn-sm btn-primary" href="#/">Find a game</a>' })}</section>
    <details class="panel pf-all" open><summary><b>Every game</b><span class="muted">rounds, wagered, returned and net</span></summary>
      <div class="table-wrap"><table class="table"><thead><tr><th>Game</th><th>Rounds</th><th>Wagered</th><th>Returned</th><th>Net</th></tr></thead><tbody>
        ${busy.map((r) => gameRow(r)).join('')}${all.filter(extra).map((r) => gameRow(r)).join('')}
        ${idle.map((r) => gameRow(r, true)).join('')}
        ${idle.length ? `<tr class="pf-more"><td colspan="5"><button type="button" class="linkish" data-idle aria-expanded="false">Show ${idle.length} game${idle.length === 1 ? '' : 's'} you haven't played</button></td></tr>` : ''}
        <tr class="me"><td><b>Net result</b></td><td></td><td></td><td></td><td class="${tone(net)}"><b>${fmtSigned(net)}</b></td></tr>
      </tbody></table></div>
      <p class="muted small-note">Net result is everything you won back minus everything you bet this season. Free rewards and gifts aren't counted, so it won't match your balance.</p></details>
    ${(u.past || []).map((p) => `<div class="panel past-card"><span class="big">🎖️</span><div class="grow"><b>${esc(p.name)}</b>
      <div class="muted" style="font-size:.88rem">${p.rank ? `Finished <b>#${fmt(p.rank)}</b> of ${fmt(p.of)}` : 'Not ranked'} · final balance ${fmt(p.balance)} ${cur} · level ${fmt(p.level)} · ${fmt(p.rounds)} rounds · biggest win ${fmt(p.biggestWin)}</div></div>
      <a class="btn btn-sm" href="#/hall">Hall of Fame</a></div>`).join('')}</div>`));
  const more = $('[data-idle]', body);
  if (more) {
    more.addEventListener('click', () => {
      const open = more.getAttribute('aria-expanded') !== 'true';
      body.querySelectorAll('.pf-idle').forEach((tr) => { tr.hidden = !open; });
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? 'Hide games you haven\'t played' : `Show ${idle.length} game${idle.length === 1 ? '' : 's'} you haven't played`;
    });
  }
  ui.countUp(body);
  loadChart(body);
}

async function loadChart(body) {
  const box = $('#pf-chart', body), sub = $('#pf-csub', body);
  let history;
  try { history = (await api.get('/api/history', { bg: true })).history; } catch (e) { ui.errorState(box, e, () => { box.innerHTML = ui.skeleton('block'); loadChart(body); }); return; }
  if (!box.isConnected) return;
  const rounds = history.filter((h) => d.gameById[h.game]).reverse(); // oldest first
  if (rounds.length < 2) {
    sub.textContent = '';
    box.innerHTML = ui.emptyState({ ic: 'trend', title: 'Not enough rounds yet', text: 'Play a few rounds and your running result will be drawn here.' });
    return;
  }
  let run = 0;
  const totals = rounds.map((h) => (run += h.payout - h.bet));
  const { svg, points } = lineChart(totals, { label: `Running result over your last ${rounds.length} rounds: ${fmtSigned(run)}` });
  sub.innerHTML = `last ${rounds.length} rounds · <b class="${tone(run)}">${fmtSigned(run)}</b>`;
  box.innerHTML = `${svg}<i class="lc-dot" hidden></i><div class="lc-tip" hidden></div>`;
  const dot = $('.lc-dot', box), tip = $('.lc-tip', box);
  box.onpointermove = (e) => {
    const r = box.getBoundingClientRect();
    const i = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (points.length - 1));
    const [px, py] = points[i], h = rounds[i], p = h.payout - h.bet;
    dot.hidden = tip.hidden = false;
    dot.style.left = px + '%';
    dot.style.top = py + '%';
    tip.innerHTML = `<b>${esc(d.gameName(h.game))}</b> <span class="${tone(p)}">${fmtSigned(p)}</span><small>Round ${i + 1} of ${rounds.length} · running ${fmtSigned(totals[i])} · ${ui.timeAgo(h.t)}</small>`;
    tip.style.left = Math.min(100 - (tip.offsetWidth / r.width) * 100, Math.max(0, px - (tip.offsetWidth / r.width) * 50)) + '%';
    tip.style.top = (py > 50 ? py - 4 : py + 6) + '%';
    tip.classList.toggle('above', py > 50);
  };
  box.onpointerleave = () => { dot.hidden = true; tip.hidden = true; };
}

// -------------------------------- Achievements --------------------------------
function achTab(body) {
  const u = d.state.user, cfg = d.state.config, cur = esc(cfg.currencyShort);
  const list = cfg.achievements;
  const got = list.filter((a) => u.achievements[a.id]);
  const earned = got.reduce((t, a) => t + a.reward, 0);
  let f = 'all';
  body.append(html(`<div>
    <div class="panel ach-head">${ring(got.length / list.length, { big: String(got.length), small: `of ${list.length}`, tone: 'gold' })}
      <div class="grow"><h3>${got.length === list.length ? 'Every achievement unlocked!' : `${list.length - got.length} still to unlock`}</h3>
        <p class="muted">You've earned <b class="gold">${fmt(earned)} ${cur}</b> from achievements. Each one pays a one-time bonus when you unlock it.</p></div>
      <div class="seg" id="ach-f" role="group" aria-label="Show"><button type="button" data-f="all" class="on">All</button><button type="button" data-f="got">Unlocked</button><button type="button" data-f="todo">Locked</button></div></div>
    <div class="ach-grid" id="ach-grid" data-stagger></div></div>`));
  const grid = $('#ach-grid', body);
  const draw = () => {
    const rows = list.filter((a) => f === 'all' || (f === 'got') === !!u.achievements[a.id]);
    grid.innerHTML = rows.length ? rows.map((a, i) => { const t = u.achievements[a.id]; return `<div class="ach ${t ? 'unlocked' : 'locked'}" style="--i:${Math.min(i, 14)}">
        <div class="ai">${a.icon}</div><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small><br>
        <small class="gold">+${fmt(a.reward)} ${cur}</small>${t ? `<small class="ach-when">${icon('check')}${new Date(t).toLocaleDateString()}</small>` : `<small class="ach-lock">${icon('lock')}Locked</small>`}</div></div>`; }).join('')
      : `<div class="grid-empty">${ui.emptyState({ ic: 'medal', title: f === 'got' ? 'None unlocked yet' : 'All unlocked', text: f === 'got' ? 'Win a round to unlock your first one.' : 'There is nothing left to unlock.' })}</div>`;
  };
  $$('#ach-f button', body).forEach((b) => b.addEventListener('click', () => {
    f = b.dataset.f;
    sound.click();
    $$('#ach-f button', body).forEach((x) => x.classList.toggle('on', x === b));
    draw();
  }));
  draw();
}

// ---------------------------------- History -----------------------------------
const KINDS = [['all', 'All'], ['win', 'Wins'], ['loss', 'Losses'], ['other', 'Rewards & gifts']];
function historyTab(body) {
  const cur = esc(d.state.config.currencyShort);
  body.append(html(`<div>
    <div class="panel hist-bar">
      <label class="hist-pick">${icon('filter')}<span class="sr-only">Game</span><select class="input" id="hf-game" aria-label="Game" disabled><option value="">All games</option></select></label>
      <div class="seg" id="hf-kind" role="group" aria-label="Show">${KINDS.map(([k, l], i) => `<button type="button" data-k="${k}" class="${i ? '' : 'on'}" aria-pressed="${!i}">${l}</button>`).join('')}</div>
      <span class="hist-sum" id="hf-sum"></span></div>
    <div class="panel table-wrap" id="hf-table">${ui.skeleton('list', 8)}</div>
    <p class="muted small-note">Your last 100 entries are kept: rounds, rewards, gifts, lottery tickets and Season Pass claims.</p></div>`));
  const table = $('#hf-table', body), pickEl = $('#hf-game', body), sum = $('#hf-sum', body);
  let rows = [], kind = 'all';
  const draw = () => {
    const g = pickEl.value;
    const list = rows.filter((h) => (!g || h.game === g) && (kind === 'all'
      || (kind === 'win' && isRound(h) && h.payout > h.bet) || (kind === 'loss' && isRound(h) && h.payout < h.bet) || (kind === 'other' && !isRound(h))));
    const played = list.filter(isRound);
    const bet = played.reduce((t, h) => t + h.bet, 0), paid = played.reduce((t, h) => t + h.payout, 0);
    sum.innerHTML = list.length ? `<b>${fmt(list.length)}</b> entr${list.length === 1 ? 'y' : 'ies'}${played.length ? ` · bet ${fmt(bet)} · returned ${fmt(paid)} · net <b class="${tone(paid - bet)}">${fmtSigned(paid - bet)}</b> ${cur}` : ''}` : '';
    if (!rows.length) { table.innerHTML = ui.emptyState({ ic: 'clock', title: 'No history yet', text: 'Rounds you play and rewards you claim show up here.', action: '<a class="btn btn-sm btn-primary" href="#/">Play a game</a>' }); return; }
    if (!list.length) { table.innerHTML = ui.emptyState({ ic: 'filter', title: 'Nothing matches', text: 'Try another game or show all entries.' }); return; }
    table.innerHTML = `<table class="table hist-table"><thead><tr><th>When</th><th>Game</th><th>Bet</th><th>Payout</th><th>Profit</th><th>Details</th></tr></thead><tbody>
      ${list.map((h) => { const p = h.payout - h.bet; const none = !h.bet && !h.payout; // gifts and season notes: the amount is in the details
        return `<tr><td class="muted" title="${esc(new Date(h.t).toLocaleString())}">${ui.timeAgo(h.t)}</td><td>${mini(h.game)}${esc(d.gameName(h.game))}</td>
        ${none ? '<td class="muted">—</td><td class="muted">—</td><td class="muted">—</td>' : `<td>${fmt(h.bet)}</td><td>${fmt(h.payout)}</td><td class="${tone(p)}">${fmtSigned(p)}</td>`}<td class="muted">${esc(h.details || '')}</td></tr>`; }).join('')}</tbody></table>`;
  };
  const load = async () => {
    table.innerHTML = ui.skeleton('list', 8);
    try { rows = (await api.get('/api/history')).history; } catch (e) { ui.errorState(table, e, load); return; }
    if (!table.isConnected) return;
    const ids = [...new Set(rows.map((h) => h.game))].sort((a, b) => d.gameName(a).localeCompare(d.gameName(b)));
    pickEl.innerHTML = `<option value="">All games and rewards</option>${ids.map((id) => `<option value="${esc(id)}">${esc(d.gameName(id))}</option>`).join('')}`;
    pickEl.disabled = !ids.length;
    draw();
  };
  pickEl.addEventListener('change', draw);
  $$('#hf-kind button', body).forEach((b) => b.addEventListener('click', () => {
    kind = b.dataset.k;
    sound.click();
    $$('#hf-kind button', body).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    draw();
  }));
  load();
}

// ---------------------------------- Settings ----------------------------------
const STRENGTH = [['Too short', 'bad'], ['Weak', 'bad'], ['Okay', 'mid'], ['Strong', 'good']];
function settingsTab(body, page) {
  const u = d.state.user, cfg = d.state.config, cur = esc(cfg.currencyShort);
  const rem = d.reminderMinutes();
  const sess = d.sessionInfo();
  const avatars = [...cfg.avatars, ...(cfg.shop || []).filter((i) => i.slot === 'avatar' && (u.cosmetics?.owned || []).includes(i.id)).map((i) => i.value)];
  const el = html(`<div class="set-grid">
    <section class="panel set-card"><h3>${icon('user')}Avatar</h3>
      <div class="avatar-pick">${avatars.map((a) => `<button type="button" class="${a === u.avatar ? 'on' : ''}" data-a="${esc(a)}" aria-pressed="${a === u.avatar}">${esc(a)}</button>`).join('')}</div>
      <p class="muted set-note">Want rarer avatars, frames or a colored name? <a href="#/shop">Visit the shop</a>.</p></section>
    <section class="panel set-card"><h3>${icon('sound')}Sound</h3>
      <div class="set-row"><span><b>Sound effects</b><small>Clicks, cards, wheels and wins. Nothing plays until you've clicked something.</small></span><button type="button" class="switch" role="switch" id="set-snd" aria-checked="${sound.enabled}" aria-label="Sound effects"><i></i></button></div>
      <label class="set-row set-vol"><span><b>Volume</b><small id="vol-v">${Math.round(sound.volume * 100)}%</small></span><input type="range" id="set-vol" min="0" max="100" step="5" value="${Math.round(sound.volume * 100)}" aria-label="Volume" ${sound.enabled ? '' : 'disabled'}></label>
      <button type="button" class="btn btn-sm" id="set-test" ${sound.enabled ? '' : 'disabled'}>${icon('sound')}Play a test sound</button></section>
    <section class="panel set-card"><h3>${icon('motion')}Display</h3>
      <div class="set-row"><span><b>Animations</b><small>Spins, rolls, card deals and win effects.${fx.deviceReduced() ? ' Your device is set to reduce motion.' : ''}</small></span><button type="button" class="switch" role="switch" id="set-motion" aria-checked="${!fx.reduced()}" aria-label="Animations"><i></i></button></div></section>
    <section class="panel set-card"><h3>${icon('clock')}Play smart</h3>
      <p class="muted set-note">A break reminder shows how long you've played and your result for the session.</p>
      <div class="seg" id="rem" role="group" aria-label="Break reminder">${[[0, 'Off'], [15, '15 min'], [30, '30 min'], [60, '60 min']].map(([v, l]) => `<button type="button" data-v="${v}" class="${rem === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="set-session"><div><span>Playing for</span><b>${sess.minutes} min</b></div><div><span>This session</span><b class="${tone(sess.net)}">${fmtSigned(sess.net)} ${cur}</b></div></div>
      <p class="muted set-note"><a href="#/help/smart">Tips for playing smart</a></p></section>
    <section class="panel set-card"><h3>${icon('lock')}Change password</h3>
      <form id="pw" novalidate>
        ${ui.pwInput('current', { label: 'Current password' })}
        ${ui.pwInput('next', { label: 'New password', ac: 'new-password', hint: '<span class="pw-meter" hidden><i></i><i></i><i></i><b></b></span>' })}
        ${ui.pwInput('again', { label: 'New password again', ac: 'new-password' })}
        <div class="form-error" role="alert"></div><button class="btn btn-purple" type="submit">Update password</button></form></section>
    <section class="panel set-card"><h3>${icon('logout')}Account</h3>
      <p class="muted set-note">Signed in as <b>${esc(u.username)}</b>. Changing your password signs out your other devices.</p>
      <button type="button" class="btn btn-red" id="logout">${icon('logout')}Log out</button>
      <p class="muted set-note">${esc(cfg.currencyName)} are fictional and have no value. They can never be bought, sold, or exchanged.</p></section>
  </div>`);
  body.append(el);
  ui.wirePasswords(el);

  $$('.avatar-pick button', el).forEach((b) => b.addEventListener('click', async () => {
    try {
      const r = await api.post('/api/profile', { avatar: b.dataset.a });
      d.state.user = r.user;
      sound.click();
      d.updateNavAvatar();
      $$('.avatar-pick button', el).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      $('.big-avatar', page).textContent = r.user.avatar;
    } catch (e) { ui.toastError(e); }
  }));

  const snd = $('#set-snd', el), vol = $('#set-vol', el), test = $('#set-test', el);
  snd.addEventListener('click', () => { const on = d.toggleSound(); snd.setAttribute('aria-checked', on); vol.disabled = !on; test.disabled = !on; });
  vol.addEventListener('input', () => { sound.setVolume(vol.value / 100); $('#vol-v', el).textContent = vol.value + '%'; });
  vol.addEventListener('change', () => sound.click());
  test.addEventListener('click', () => sound.win());
  const mo = $('#set-motion', el);
  mo.addEventListener('click', () => { d.setMotionOn(fx.reduced()); mo.setAttribute('aria-checked', !fx.reduced()); });
  $$('#rem button', el).forEach((b) => b.addEventListener('click', () => {
    d.setReminder(Number(b.dataset.v));
    $$('#rem button', el).forEach((x) => x.classList.toggle('on', x === b));
    sound.click();
  }));

  const form = $('#pw', el), err = $('.form-error', form), meter = $('.pw-meter', form);
  form.next.addEventListener('input', () => {
    const v = form.next.value;
    meter.hidden = !v;
    const k = ui.pwStrength(v);
    meter.className = 'pw-meter s' + k;
    $('b', meter).textContent = STRENGTH[k][0];
  });
  // Point at the box that needs fixing: red outline, focus, and the message under the form.
  const fail = (input, text) => { err.textContent = text; input.classList.add('bad'); input.focus(); };
  form.addEventListener('input', (e) => { if (e.target.classList) e.target.classList.remove('bad'); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    form.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad'));
    if (!form.current.value) return fail(form.current, 'Type your current password.');
    if (form.next.value.length < 8) return fail(form.next, 'The new password needs at least 8 characters.');
    if (form.next.value !== form.again.value) return fail(form.again, "The two new passwords don't match.");
    const btn = $('button[type=submit]', form);
    btn.disabled = true;
    btn.classList.add('loading');
    try {
      await api.post('/api/password', { current: form.current.value, next: form.next.value });
      form.reset();
      meter.hidden = true;
      ui.toast('Password updated. Other devices were signed out.', { icon: '🔒', type: 'success' });
    } catch (ex) {
      if (ex.status === 401) fail(form.current, ex.message); else err.textContent = ex.message;
    } finally { btn.disabled = false; btn.classList.remove('loading'); }
  });
  $('#logout', el).addEventListener('click', () => d.logout());
}
