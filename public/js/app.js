import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import { $, $$, esc, fmt, fmtSigned, html } from './ui.js';

import slots from './games/slots.js';
import blackjack from './games/blackjack.js';
import roulette from './games/roulette.js';
import crash from './games/crash.js';
import mines from './games/mines.js';
import plinko from './games/plinko.js';
import dice from './games/dice.js';
import coinflip from './games/coinflip.js';
import baccarat from './games/baccarat.js';
import poker from './games/poker.js';

const GAMES = [slots, blackjack, roulette, crash, mines, plinko, poker, baccarat, dice, coinflip];
const GAME_BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g]));

const state = { user: null, config: null, cleanup: null, shownBalance: 0 };
const view = $('#view');

// ------------------------------- Balance -------------------------------------
let balAnim = null;
function setBalance(n, animate = true) {
  const target = Math.floor(n);
  if (state.user) state.user.balance = target;
  const el = $('#balance-amount');
  const from = state.shownBalance;
  state.shownBalance = target;
  cancelAnimationFrame(balAnim);
  const box = $('#balance');
  if (target !== from) {
    box.classList.remove('up', 'down');
    void box.offsetWidth;
    box.classList.add(target > from ? 'up' : 'down');
    setTimeout(() => box.classList.remove('up', 'down'), 700);
  }
  if (!animate || Math.abs(target - from) < 2) { el.textContent = fmt(target); return; }
  const t0 = performance.now();
  const dur = 600;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (target - from) * e);
    if (k < 1) balAnim = requestAnimationFrame(step);
  };
  balAnim = requestAnimationFrame(step);
}

function showUnlocked(list) {
  for (const a of list || []) {
    sound.achievement();
    ui.toast(`<b>Achievement unlocked: ${esc(a.name)}</b><br><span class="muted">+${fmt(a.reward)} ${state.config.currencyShort} · ${esc(a.desc)}</span>`, { icon: a.icon, type: 'gold', ms: 6000 });
    state.user.achievements[a.id] = Date.now();
  }
}

// --------------------------- Session safeguards ------------------------------
// "Reality check": periodically reminds the player how long they've played and their session result.
const session = {
  start: Number(sessionStorage.getItem('vc_session_start')) || Date.now(),
  net: Number(sessionStorage.getItem('vc_session_net')) || 0,
  lastReminder: Number(sessionStorage.getItem('vc_session_last')) || Date.now(),
};
sessionStorage.setItem('vc_session_start', session.start);
const reminderMinutes = () => Number(localStorage.getItem('vc_reminder') ?? 30);
function trackRound(res) {
  session.net += res.payout - res.bet;
  sessionStorage.setItem('vc_session_net', session.net);
}
setInterval(() => {
  const mins = reminderMinutes();
  if (!state.user || !mins || $('.modal-backdrop')) return;
  if (Date.now() - session.lastReminder >= mins * 60000) {
    session.lastReminder = Date.now();
    sessionStorage.setItem('vc_session_last', session.lastReminder);
    const played = Math.round((Date.now() - session.start) / 60000);
    ui.modal({
      icon: '⏰', title: 'Time for a break?',
      body: `<p>You've been playing for <b>${played} minutes</b>.<br>Session result: <b class="${session.net >= 0 ? 'win' : 'loss'}">${fmtSigned(session.net)} ${state.config.currencyShort}</b></p>
             <p class="muted">Remember: these are fictional coins. Stretch, drink some water and come back later!</p>`,
      buttons: [{ label: 'Keep playing', value: 'keep' }, { label: 'Take a break', cls: 'btn-primary', value: 'break' }],
    }).then((v) => { if (v === 'break') location.hash = '#/profile'; });
  }
}, 20000);

// --------------------------- Context for games -------------------------------
function makeCtx() {
  return {
    config: state.config,
    cur: state.config.currencyShort,
    balance: () => state.user.balance,
    async play(game, action, body = {}) {
      try {
        const res = await api.post(`/api/game/${game}/${action}`, body);
        const rewards = (res.unlocked || []).reduce((a, d) => a + d.reward, 0);
        // Show the bet leaving the balance now; the win is added in settle() after the animation.
        if (res.done) setBalance(res.balance - res.payout - rewards);
        else setBalance(res.balance);
        return res;
      } catch (e) {
        if (e.status === 401) { state.user = null; render(); }
        ui.toastError(e);
        if (/Not enough/.test(e.message)) maybeOfferRefill();
        throw e;
      }
    },
    settle(res, { effects = true } = {}) {
      if (!res) return;
      setBalance(res.balance);
      if (res.done) {
        trackRound(res);
        state.user.stats.rounds++;
        if (effects) ui.celebrate(res);
      }
      showUnlocked(res.unlocked);
      if (res.done && state.user.balance < 100) setTimeout(maybeOfferRefill, 1500);
    },
  };
}

function maybeOfferRefill() {
  if (!state.user || state.user.balance >= 100) return;
  ui.toast(`Running low? <a href="#/">Grab a free refill in the Lobby</a>`, { icon: '🪙' });
}

// --------------------------- Daily reward ------------------------------------
function updateDailyIndicator() {
  const avail = state.user?.daily?.available;
  $('#daily-btn .dot').hidden = !avail;
  $('#daily-btn').classList.toggle('ready', !!avail);
}
async function claimDaily() {
  const d = state.user.daily;
  if (!d.available) {
    ui.modal({ icon: '🎁', title: 'Daily reward claimed', body: `<p>Come back in <b>${ui.countdown(d.nextAt)}</b> for your next reward.</p><p class="muted">Current streak: ${d.streak} day${d.streak === 1 ? '' : 's'} 🔥</p>` });
    return;
  }
  try {
    const res = await api.post('/api/daily');
    state.user = res.user;
    sound.coin();
    ui.confetti(100);
    setBalance(res.user.balance);
    updateDailyIndicator();
    await ui.modal({
      icon: '🎁', title: `+${fmt(res.reward)} ${state.config.currencyShort}!`,
      body: `<p>Daily reward claimed. Streak: <b>${res.user.daily.streak} day${res.user.daily.streak === 1 ? '' : 's'}</b> 🔥</p><p class="muted">Come back tomorrow to grow your streak (bigger rewards up to day ${7}).</p>`,
    });
    showUnlocked(res.unlocked);
    if (location.hash === '' || location.hash === '#/') render();
  } catch (e) { ui.toastError(e); }
}

// -------------------------------- Auth ---------------------------------------
function renderAuth() {
  $('#nav').hidden = true;
  const cfg = state.config;
  view.innerHTML = '';
  const el = html(`<div class="auth-wrap">
    <div class="auth-hero">
      <h1>Velvet Casino Arcade</h1>
      <p>Ten casino-style games, daily rewards, achievements and leaderboards, all played with <b class="gold">${esc(cfg.currencyName)}</b>,
        a <b>100% fictional</b> currency. No real money, no purchases, no prizes. Just for fun.</p>
      <div class="chips">${GAMES.map((g) => `<span>${g.icon} ${g.name}</span>`).join('')}</div>
      <p class="muted" style="font-size:.9rem;margin-top:18px">Every new player starts with ${fmt(cfg.startingBalance)} ${esc(cfg.currencyShort)}. Ages ${cfg.minAge}+.</p>
    </div>
    <div class="panel auth-card">
      <div class="seg" role="tablist"><button class="on" data-m="login">Log in</button><button data-m="register">Create account</button></div>
      <form novalidate>
        <label class="field"><span>Username</span><input class="input" name="username" autocomplete="username" required maxlength="16"></label>
        <label class="field"><span>Password</span><input class="input" name="password" type="password" autocomplete="current-password" required minlength="8" maxlength="128"></label>
        <div class="reg-only" hidden>
          <label class="field"><span>Birth year <em class="muted" style="font-style:normal;text-transform:none">(checked, never stored)</em></span>
            <input class="input" name="birthYear" type="number" inputmode="numeric" min="1900" max="${new Date().getFullYear()}" placeholder="e.g. 2009"></label>
          <label class="check"><input type="checkbox" name="acceptTerms"> <span>I understand ${esc(cfg.currencyName)} are fictional, have no cash value, and this site is for entertainment only.</span></label>
        </div>
        <div class="form-error" role="alert"></div>
        <button class="btn btn-primary btn-block" type="submit">Log in</button>
      </form>
    </div></div>`);
  view.append(el);
  let mode = 'login';
  const form = $('form', el);
  const err = $('.form-error', el);
  $$('.seg button', el).forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    mode = b.dataset.m;
    $$('.seg button', el).forEach((x) => x.classList.toggle('on', x === b));
    $('.reg-only', el).hidden = mode !== 'register';
    form.password.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
    $('button[type=submit]', el).textContent = mode === 'register' ? 'Create account & get ' + fmt(cfg.startingBalance) + ' ' + cfg.currencyShort : 'Log in';
    err.textContent = '';
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const btn = $('button[type=submit]', el);
    btn.disabled = true;
    try {
      const body = { username: form.username.value.trim(), password: form.password.value };
      if (mode === 'register') Object.assign(body, { birthYear: Number(form.birthYear.value), acceptTerms: form.acceptTerms.checked });
      const res = await api.post(mode === 'register' ? '/api/register' : '/api/login', body);
      state.user = res.user;
      sound.coin();
      if (mode === 'register') {
        ui.confetti(140);
        ui.toast(`Welcome, ${esc(res.user.username)}! You received ${fmt(cfg.startingBalance)} ${esc(cfg.currencyShort)}.`, { icon: '🎉', type: 'gold' });
      }
      if (location.hash === '' || location.hash === '#/') render(); else location.hash = '#/';
    } catch (ex) {
      err.textContent = ex.message;
    } finally { btn.disabled = false; }
  });
}

// -------------------------------- Lobby --------------------------------------
const GRADS = {
  slots: 'linear-gradient(135deg,#7c3aed,#3b0764)', blackjack: 'linear-gradient(135deg,#166534,#052e16)', roulette: 'linear-gradient(135deg,#b91c1c,#3f0d0d)',
  crash: 'linear-gradient(135deg,#ea580c,#431407)', mines: 'linear-gradient(135deg,#0f766e,#042f2e)', plinko: 'linear-gradient(135deg,#db2777,#3b0820)',
  poker: 'linear-gradient(135deg,#1d4ed8,#0b1a45)', baccarat: 'linear-gradient(135deg,#a16207,#2b1a03)', dice: 'linear-gradient(135deg,#4338ca,#140f3d)',
  coinflip: 'linear-gradient(135deg,#ca8a04,#3a2702)',
};

async function renderLobby(root) {
  try { state.user = (await api.get('/api/me')).user; setBalance(state.user.balance, false); updateDailyIndicator(); } catch { /* use cached */ }
  const u = state.user;
  const cur = state.config.currencyShort;
  const net = u.stats.won - u.stats.wagered;
  const el = html(`<div>
    <div class="hero">
      <div>
        <h1>Welcome back, ${esc(u.username)} ${esc(u.avatar)}</h1>
        <p>Pick a game and play with fictional ${esc(state.config.currencyName)}. Good luck!</p>
      </div>
      <div class="row" id="hero-actions"></div>
    </div>
    <div class="stat-strip">
      <div class="stat"><div class="k">Balance</div><div class="v gold">${fmt(u.balance)}</div></div>
      <div class="stat"><div class="k">Rounds played</div><div class="v">${fmt(u.stats.rounds)}</div></div>
      <div class="stat"><div class="k">Net result</div><div class="v ${net >= 0 ? 'win' : 'loss'}">${fmtSigned(net)}</div></div>
      <div class="stat"><div class="k">Biggest win</div><div class="v">${fmt(u.stats.biggestWin)}</div></div>
      <div class="stat"><div class="k">Achievements</div><div class="v">${Object.keys(u.achievements).length}/${state.config.achievements.length}</div></div>
    </div>
    <div class="section-title"><h2>Games</h2><span class="muted">${GAMES.length} games</span></div>
    <div class="games-grid">
      ${GAMES.map((g) => `<a class="game-card" href="#/play/${g.id}" style="--g:${GRADS[g.id]}">
          <span class="tag ${u.active.includes(g.id) ? 'resume' : ''}">${u.active.includes(g.id) ? '● IN PROGRESS' : g.tag}</span>
          <span class="gi">${g.icon}</span><h3>${g.name}</h3><p>${g.desc}</p></a>`).join('')}
    </div></div>`);
  root.append(el);
  const actions = $('#hero-actions', el);
  if (u.daily.available) {
    const b = html(`<button class="btn btn-primary">🎁 Claim daily +${fmt(u.daily.reward)} ${esc(cur)}</button>`);
    b.onclick = claimDaily;
    actions.append(b);
  } else {
    actions.append(html(`<span class="muted">🔥 ${u.daily.streak}-day streak · next reward in ${ui.countdown(u.daily.nextAt)}</span>`));
  }
  if (u.refill.eligible) {
    const b = html(`<button class="btn btn-purple" ${u.refill.available ? '' : 'disabled'}>🪙 ${u.refill.available ? `Free refill +${fmt(u.refill.amount)}` : `Refill in ${ui.countdown(u.refill.nextAt)}`}</button>`);
    b.onclick = async () => {
      try {
        const r = await api.post('/api/refill');
        state.user = r.user;
        sound.coin();
        setBalance(r.user.balance);
        ui.toast(`+${fmt(r.reward)} ${esc(cur)} added. Play smart!`, { icon: '🪙', type: 'success' });
        render();
      } catch (e) { ui.toastError(e); }
    };
    actions.append(b);
  }
}

// ----------------------------- Leaderboard -----------------------------------
async function renderLeaderboard(root, type = 'balance') {
  const types = { balance: 'Top balance', biggestWin: 'Biggest win', wagered: 'Most wagered', achievements: 'Achievements' };
  const el = html(`<div><div class="section-title" style="margin-top:0"><h1>🏆 Leaderboard</h1><span class="muted lb-rank"></span></div>
    <div class="tabs">${Object.entries(types).map(([k, v]) => `<button class="btn btn-sm ${k === type ? 'btn-primary' : ''}" data-t="${k}">${v}</button>`).join('')}</div>
    <div class="panel table-wrap"><div class="spinner"></div></div></div>`);
  root.append(el);
  $$('.tabs button', el).forEach((b) => b.addEventListener('click', () => { root.innerHTML = ''; renderLeaderboard(root, b.dataset.t); }));
  try {
    const data = await api.get('/api/leaderboard?type=' + type);
    $('.lb-rank', el).textContent = `Your rank: #${data.myRank} of ${data.players}`;
    $('.table-wrap', el).innerHTML = `<table class="table"><thead><tr><th>#</th><th>Player</th><th style="text-align:right">${types[type]}</th></tr></thead><tbody>
      ${data.rows.map((r, i) => `<tr class="${r.username === data.me ? 'me' : ''}"><td><span class="rank r${i + 1}">${i + 1}</span></td>
        <td>${esc(r.avatar)} <b>${esc(r.username)}</b>${r.username === data.me ? ' <span class="muted">(you)</span>' : ''}</td>
        <td style="text-align:right;font-weight:800" class="${type === 'achievements' ? '' : 'gold'}">${fmt(r.value)}</td></tr>`).join('')}
      </tbody></table>`;
  } catch (e) { $('.table-wrap', el).innerHTML = `<p class="loss">${esc(e.message)}</p>`; }
}

// ------------------------------- Profile -------------------------------------
async function renderProfile(root, tab = 'stats') {
  try { state.user = (await api.get('/api/me')).user; } catch { /* cached */ }
  const u = state.user;
  const cfg = state.config;
  const s = u.stats;
  const el = html(`<div>
    <div class="panel profile-head">
      <div class="big-avatar">${esc(u.avatar)}</div>
      <div class="grow"><h1 style="margin:0">${esc(u.username)}</h1>
        <div class="muted">Member since ${new Date(u.createdAt).toLocaleDateString()} · 🔥 ${u.daily.streak}-day streak</div></div>
      <div class="balance" style="min-width:auto"><span class="coin">${esc(cfg.currencyShort)}</span><span class="amount">${fmt(u.balance)}</span></div>
    </div>
    <div class="tabs" style="margin-top:16px">
      ${[['stats', '📊 Statistics'], ['achievements', '🏅 Achievements'], ['history', '🕘 History'], ['settings', '⚙️ Settings']]
        .map(([k, v]) => `<button class="btn btn-sm ${k === tab ? 'btn-primary' : ''}" data-tab="${k}">${v}</button>`).join('')}
    </div>
    <div class="tab-body"></div></div>`);
  root.append(el);
  $$('[data-tab]', el).forEach((b) => b.addEventListener('click', () => { window.history.replaceState(null, '', '#/profile/' + b.dataset.tab); root.innerHTML = ''; renderProfile(root, b.dataset.tab); }));
  const body = $('.tab-body', el);

  if (tab === 'stats') {
    const net = s.won - s.wagered;
    const winRate = s.rounds ? Math.round((s.wins / s.rounds) * 100) : 0;
    body.append(html(`<div>
      <div class="stat-strip">
        <div class="stat"><div class="k">Rounds</div><div class="v">${fmt(s.rounds)}</div></div>
        <div class="stat"><div class="k">Win rate</div><div class="v">${winRate}%</div></div>
        <div class="stat"><div class="k">Total wagered</div><div class="v">${fmt(s.wagered)}</div></div>
        <div class="stat"><div class="k">Total returned</div><div class="v">${fmt(s.won)}</div></div>
        <div class="stat"><div class="k">Net result</div><div class="v ${net >= 0 ? 'win' : 'loss'}">${fmtSigned(net)}</div></div>
        <div class="stat"><div class="k">Biggest win</div><div class="v gold">${fmt(s.biggestWin)}</div></div>
        <div class="stat"><div class="k">Best multiplier</div><div class="v">${s.bestMultiplier}x</div></div>
      </div>
      <div class="panel table-wrap" style="margin-top:16px"><table class="table"><thead><tr><th>Game</th><th>Rounds</th><th>Wagered</th><th>Returned</th><th>Net</th></tr></thead><tbody>
        ${GAMES.map((g) => { const p = s.perGame[g.id] || { rounds: 0, wagered: 0, won: 0 }; const n = p.won - p.wagered;
          return `<tr><td>${g.icon} ${g.name}</td><td>${fmt(p.rounds)}</td><td>${fmt(p.wagered)}</td><td>${fmt(p.won)}</td><td class="${n > 0 ? 'win' : n < 0 ? 'loss' : ''}">${fmtSigned(n)}</td></tr>`; }).join('')}
      </tbody></table></div></div>`));
  }

  if (tab === 'achievements') {
    const got = Object.keys(u.achievements).length;
    body.append(html(`<div><p class="muted">${got} of ${cfg.achievements.length} unlocked. Each one awards bonus ${esc(cfg.currencyShort)}.</p>
      <div class="ach-grid">${cfg.achievements.map((a) => `<div class="ach ${u.achievements[a.id] ? 'unlocked' : 'locked'}">
        <div class="ai">${a.icon}</div><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small><br>
        <small class="gold">+${fmt(a.reward)} ${esc(cfg.currencyShort)}${u.achievements[a.id] ? ' · ✔ ' + new Date(u.achievements[a.id]).toLocaleDateString() : ''}</small></div></div>`).join('')}
      </div></div>`));
  }

  if (tab === 'history') {
    body.append(html(`<div class="panel table-wrap"><div class="spinner"></div></div>`));
    try {
      const { history } = await api.get('/api/history');
      $('.table-wrap', body).innerHTML = history.length ? `<table class="table"><thead><tr><th>When</th><th>Game</th><th>Bet</th><th>Payout</th><th>Profit</th><th>Details</th></tr></thead><tbody>
        ${history.map((h) => { const p = h.payout - h.bet; const g = GAME_BY_ID[h.game];
          return `<tr><td class="muted">${ui.timeAgo(h.t)}</td><td>${g ? g.icon + ' ' + g.name : esc(h.game)}</td><td>${fmt(h.bet)}</td><td>${fmt(h.payout)}</td>
          <td class="${p > 0 ? 'win' : p < 0 ? 'loss' : ''}">${fmtSigned(p)}</td><td class="muted">${esc(h.details || '')}</td></tr>`; }).join('')}
        </tbody></table>` : '<p class="muted">No rounds played yet. Go try a game!</p>';
    } catch (e) { $('.table-wrap', body).innerHTML = `<p class="loss">${esc(e.message)}</p>`; }
  }

  if (tab === 'settings') {
    const rem = reminderMinutes();
    const sEl = html(`<div class="two-col">
      <div class="panel"><h3>Avatar</h3><div class="avatar-pick">${cfg.avatars.map((a) => `<button class="${a === u.avatar ? 'on' : ''}" data-a="${a}">${a}</button>`).join('')}</div>
        <h3 style="margin-top:22px">Sound</h3><div class="seg" id="snd"><button data-v="on" class="${sound.enabled ? 'on' : ''}">🔊 On</button><button data-v="off" class="${sound.enabled ? '' : 'on'}">🔇 Off</button></div>
        <h3 style="margin-top:22px">Break reminders</h3><p class="muted" style="margin-top:0">Get a reminder showing your play time and session result.</p>
        <div class="seg" id="rem">${[[0, 'Off'], [15, '15 min'], [30, '30 min'], [60, '60 min']].map(([v, l]) => `<button data-v="${v}" class="${rem === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <p class="muted" style="font-size:.85rem">This session: ${Math.round((Date.now() - session.start) / 60000)} min played · result ${fmtSigned(session.net)} ${esc(cfg.currencyShort)}</p>
      </div>
      <div class="panel"><h3>Change password</h3>
        <form id="pw"><label class="field"><span>Current password</span><input class="input" type="password" name="current" autocomplete="current-password"></label>
        <label class="field"><span>New password</span><input class="input" type="password" name="next" autocomplete="new-password" minlength="8"></label>
        <div class="form-error"></div><button class="btn btn-purple" type="submit">Update password</button></form>
        <h3 style="margin-top:22px">Account</h3><button class="btn btn-red" id="logout">Log out</button>
        <p class="muted" style="font-size:.85rem;margin-top:18px">${esc(cfg.currencyName)} are fictional and have no value. They can never be bought, sold, or exchanged.</p>
      </div></div>`);
    body.append(sEl);
    $$('.avatar-pick button', sEl).forEach((b) => b.addEventListener('click', async () => {
      try {
        const r = await api.post('/api/profile', { avatar: b.dataset.a });
        state.user = r.user; sound.click(); $('#nav-avatar').textContent = r.user.avatar;
        $$('.avatar-pick button', sEl).forEach((x) => x.classList.toggle('on', x === b));
        $('.big-avatar', el).textContent = r.user.avatar;
      } catch (e) { ui.toastError(e); }
    }));
    $$('#snd button', sEl).forEach((b) => b.addEventListener('click', () => {
      if ((b.dataset.v === 'on') !== sound.enabled) toggleSound();
      $$('#snd button', sEl).forEach((x) => x.classList.toggle('on', x === b));
    }));
    $$('#rem button', sEl).forEach((b) => b.addEventListener('click', () => {
      localStorage.setItem('vc_reminder', b.dataset.v);
      session.lastReminder = Date.now(); sessionStorage.setItem('vc_session_last', session.lastReminder);
      $$('#rem button', sEl).forEach((x) => x.classList.toggle('on', x === b));
      sound.click();
    }));
    $('#pw', sEl).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await api.post('/api/password', { current: f.current.value, next: f.next.value });
        f.reset(); $('.form-error', f).textContent = '';
        ui.toast('Password updated. Other devices were signed out.', { icon: '🔒', type: 'success' });
      } catch (ex) { $('.form-error', f).textContent = ex.message; }
    });
    $('#logout', sEl).addEventListener('click', async () => {
      try { await api.post('/api/logout'); } catch { /* ignore */ }
      state.user = null;
      if (location.hash === '' || location.hash === '#/') render(); else location.hash = '#/';
    });
  }
}

// -------------------------------- Router -------------------------------------
async function render() {
  if (state.cleanup) { try { state.cleanup(); } catch { /* ignore */ } state.cleanup = null; }
  view.innerHTML = '';
  view.style.animation = 'none'; void view.offsetWidth; view.style.animation = '';
  if (!state.user) return renderAuth();

  $('#nav').hidden = false;
  $('#nav-avatar').textContent = state.user.avatar;
  updateDailyIndicator();
  const parts = (location.hash.slice(1) || '/').split('/').filter(Boolean);
  const page = parts[0] || 'lobby';
  $$('.nav-links a').forEach((a) => a.classList.toggle('active', a.dataset.nav === (page === 'play' ? 'lobby' : page)));
  window.scrollTo({ top: 0 });

  if (page === 'play' && GAME_BY_ID[parts[1]]) {
    const g = GAME_BY_ID[parts[1]];
    document.title = `${g.name} · Velvet Casino Arcade`;
    state.cleanup = g.mount(view, makeCtx()) || null;
    return;
  }
  document.title = 'Velvet Casino Arcade: Play-Money Games';
  // Each render gets its own root; a stale async render appends into a detached node harmlessly.
  const root = html('<div></div>');
  view.append(root);
  if (page === 'leaderboard') return renderLeaderboard(root);
  if (page === 'profile') return renderProfile(root, parts[1] || 'stats');
  return renderLobby(root);
}

function toggleSound() {
  const on = sound.toggle();
  $('#sound-btn').textContent = on ? '🔊' : '🔇';
}

async function boot() {
  view.innerHTML = '<div class="spinner"></div>';
  try {
    state.config = await api.get('/api/config');
  } catch (e) {
    view.innerHTML = `<div class="panel"><h2>Can't reach the server</h2><p class="muted">${esc(e.message)}</p></div>`;
    return;
  }
  $$('[data-cur-name]').forEach((x) => (x.textContent = state.config.currencyName));
  $('#balance .coin').textContent = state.config.currencyShort;
  $('#sound-btn').textContent = sound.enabled ? '🔊' : '🔇';
  $('#sound-btn').addEventListener('click', toggleSound);
  $('#daily-btn').addEventListener('click', claimDaily);
  try {
    state.user = (await api.get('/api/me')).user;
    setBalance(state.user.balance, false);
  } catch { state.user = null; }
  window.addEventListener('hashchange', render);
  render();
  if (state.user?.daily.available) setTimeout(() => ui.toast('Your daily reward is ready! Tap 🎁 to claim.', { icon: '🎁', type: 'gold', ms: 5000 }), 800);
}

boot();
