import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import * as fx from './fx.js';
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
import keno from './games/keno.js';
import limbo from './games/limbo.js';
import wheel from './games/wheel.js';
import hilo from './games/hilo.js';
import tower from './games/tower.js';
import chicken from './games/chicken.js';
import pump from './games/pump.js';
import scratch from './games/scratch.js';
import fish from './games/fish.js';
import penalty from './games/penalty.js';
import dragontiger from './games/dragontiger.js';
import sicbo from './games/sicbo.js';
import darts from './games/darts.js';
import reddog from './games/reddog.js';
import liveCrash from './games/live-crash.js';
import liveRoulette from './games/live-roulette.js';
import duels from './games/duels.js';
import liveBlackjack from './games/live-blackjack.js';
import pokerRoom from './games/poker-room.js';
import horses from './games/horses.js';
import sports from './games/sports.js';
import { live, liveState } from './live.js';
import { art, artColors, icon, installArt } from './art.js';
import { installSprites } from './sprites.js';
import { velvetStage } from './velvet.js';
import { renderRewards } from './rewards.js';
import { renderFriends } from './friends.js';
import { renderShop } from './shop.js';
import { renderPlayer } from './player.js';
import { renderAdmin } from './admin.js';
import { renderLottery, lobbyTicket, loadLottery, watchLottery } from './lottery.js';
import { renderPass, renderHall, seasonWelcome, seasonLeft } from './pass.js';
import { initChat, chatSession, chatPreview, openChat } from './chat.js';
import { showRules, renderHelp, rtpText } from './help.js';
import { initNotify, note, refreshBell } from './notify.js';
import { initAccount } from './account.js';
import { initPalette, openPalette } from './palette.js';
import { initPeek } from './peek.js';
import { renderLeaderboard } from './leaders.js';
import { renderProfile } from './profile.js';

const GAMES = [sicbo, darts, reddog, fish, penalty, chicken, slots, blackjack, roulette, crash, mines, plinko, pump, poker, scratch, baccarat, dragontiger, keno, hilo, tower, limbo, wheel, dice, coinflip];
const NEW_GAMES = new Set(['sicbo', 'darts', 'reddog']);
const LIVE_GAMES = [pokerRoom, sports, horses, liveCrash, liveBlackjack, liveRoulette, duels];
const GAME_BY_ID = Object.fromEntries([...GAMES, ...LIVE_GAMES].map((g) => [g.id, g]));
// History rows that aren't games.
const EXTRA_NAMES = { gift: 'Gift', bonuswheel: 'Bonus Wheel', daily: 'Daily reward', refill: 'Refill', jackpot: 'JACKPOT', cashback: 'VIP Rakeback', lottery: 'Velvet Lottery', liveholdem: "Live Hold'em", pass: 'Season Pass', season: 'New season' };
const rakePct = (r) => `${+(r * 100).toFixed(2)}%`;

const state = { user: null, config: null, cleanup: null, shownBalance: 0 };
const view = $('#view');

// ------------------------------- Balance -------------------------------------
let balAnim = null;
function setBalance(n, animate = true) {
  const target = Math.floor(n);
  if (state.user) state.user.balance = target;
  // The lobby's big balance and stats strip follow along (gifts and rain arrive while you sit there).
  $$('[data-live-balance]').forEach((x) => (x.textContent = fmt(target)));
  fitHero();
  const el = $('#balance-amount');
  const from = state.shownBalance;
  state.shownBalance = target;
  cancelAnimationFrame(balAnim);
  const box = $('#balance');
  if (target !== from) {
    box.classList.remove('up', 'down');
    void box.offsetWidth;
    box.classList.add(target > from ? 'up' : 'down');
    clearTimeout(box._t);
    box._t = setTimeout(() => box.classList.remove('up', 'down'), 700);
  }
  if (!animate || Math.abs(target - from) < 2) { el.textContent = fmt(target); fitBar(); return; }
  // Fit the bar to the wider of the two numbers first, so it never spills while counting.
  el.textContent = fmt(Math.max(from, target)); fitBar(); el.textContent = fmt(from);
  const t0 = performance.now();
  const dur = 600;
  const step = (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / dur));
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (target - from) * e);
    if (k < 1) balAnim = requestAnimationFrame(step); else fitBar();
  };
  balAnim = requestAnimationFrame(step);
}

// The top bar never runs past the edge of the screen. The breakpoints in premium.css leave room
// for a 7-digit balance; a longer one makes the least-needed buttons step aside, a step at a time.
// Everything they hide is also in the account menu, the bell or the lobby.
const FIT = ['fit-1', 'fit-2', 'fit-3', 'fit-4'];
function fitBar() {
  const nav = $('#nav');
  if (!nav || nav.hidden) return;
  nav.classList.remove(...FIT);
  for (const c of FIT) {
    if (nav.scrollWidth <= nav.clientWidth) break;
    nav.classList.add(c);
  }
}
// The lobby's big balance shrinks to fit between the curtains instead of spilling out.
function fitHero() {
  const b = $('.mq-amt b');
  if (!b) return;
  b.style.fontSize = '';
  const row = b.parentElement, cur = b.nextElementSibling;
  const room = row.clientWidth - (cur ? cur.offsetWidth + (parseFloat(getComputedStyle(row).columnGap) || 0) : 0);
  // Text doesn't scale in exact proportion to its size (glyph widths get rounded), so measure again after each step.
  let size = parseFloat(getComputedStyle(b).fontSize);
  for (let i = 0; i < 8 && room > 0 && b.offsetWidth > room; i++) {
    size = Math.floor(size * Math.min(room / b.offsetWidth, 0.985) * 10) / 10;
    b.style.fontSize = size + 'px';
  }
}
let fitRaf = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(() => { fitBar(); ui.fitStats(); }); });

function showUnlocked(list) {
  for (const a of list || []) {
    sound.achievement();
    ui.toast(`<b>Achievement unlocked: ${esc(a.name)}</b><br><span class="muted">+${fmt(a.reward)} ${state.config.currencyShort} · ${esc(a.desc)}</span>`, { icon: a.icon, type: 'gold', ms: 6000 });
    note({ ic: 'medal', text: `Achievement unlocked: **${a.name}** (+${fmt(a.reward)} ${state.config.currencyShort})`, href: '#/profile/achievements' });
    state.user.achievements[a.id] = Date.now();
  }
}

// Level-ups and finished tasks that come back with any round result.
function showProgress(res) {
  if (!res) return;
  if (res.vipUp) {
    const v = res.vipUp;
    if (state.user.vip) state.user.vip.tier = { id: v.id, name: v.name, icon: v.icon, rake: v.rake };
    updateLevelChip();
    setTimeout(() => {
      sound.bigWin();
      ui.confetti(160);
      ui.toast(`<b>VIP ${esc(v.name)} unlocked!</b><br><span class="muted">${v.bonus ? `+${fmt(v.bonus)} ${esc(state.config.currencyShort)} bonus · ` : ''}${rakePct(v.rake)} rakeback on every bet</span>`, { icon: v.icon, type: 'gold', ms: 7000 });
    }, 600);
    note({ ic: 'crown', text: `**VIP ${v.name}** unlocked: ${rakePct(v.rake)} rakeback on every bet${v.bonus ? ` and a ${fmt(v.bonus)} ${state.config.currencyShort} bonus` : ''}`, href: '#/rewards' });
  }
  if (res.tierUp) showTierUp(res.tierUp);
  for (const t of res.tasksCompleted || []) {
    ui.toast(`<b>Task complete!</b><br><span class="muted">${esc(t.text)} · claim +${fmt(t.reward)} on the <a href="#/rewards">Rewards</a> page</span>`, { icon: '✅', type: 'success', ms: 6000 });
    state.user.tasksClaimable = true;
  }
  if (res.tasksCompleted && res.tasksCompleted.length) updateRewardsDot();
}
const bonusTotal = (res) => (res.unlocked || []).reduce((a, d) => a + d.reward, 0) + (res.vipUp ? res.vipUp.bonus : 0);

// A new Season Pass tier (or a bonus tier after 50): its rewards wait on the Pass page.
function showTierUp(t) {
  state.user.level = t.tier;
  if (state.user.pass) { state.user.pass.tier = t.tier; state.user.pass.ready = (state.user.pass.ready || 0) + 1; }
  sound.bigWin();
  ui.confetti(120);
  const msg = t.bonus ? `<b>Bonus tier ${fmt(t.bonus)}!</b><br><span class="muted">A bonus reward is waiting on the <a href="#/pass">Season Pass</a></span>`
    : `<b>Tier ${t.tier} reached!</b><br><span class="muted">New rewards are waiting on the <a href="#/pass">Season Pass</a></span>`;
  ui.toast(msg, { icon: '❄️', type: 'gold', ms: 6000 });
  note({ ic: 'pass', text: t.bonus ? `Season Pass bonus tier **${fmt(t.bonus)}** reached` : `Season Pass **tier ${t.tier}** reached: new rewards to claim`, href: '#/pass' });
  updateLevelChip();
  updateRewardsDot();
}

function updateLevelChip() {
  const el = $('#level-chip');
  if (el && state.user) {
    const t = state.user.vip?.tier;
    el.textContent = (t ? t.icon + ' ' : '') + 'Tier ' + (state.user.level || 1);
    el.title = `Season Pass tier ${state.user.level || 1}${t ? ` · VIP ${t.name}` : ''}`;
    el.classList.toggle('ready', !!state.user.pass?.ready);
  }
  const a = $('#admin-link');
  if (a) a.hidden = !state.user?.isAdmin;
  syncCoin();
  fitBar();
}

// Owner-only switch: double-click the VB coin next to the balance. A thin light ring on the coin
// means it's on. Only the owner's account has the alwaysWin field; for everyone else this does nothing.
function syncCoin() {
  const c = $('#balance .coin');
  if (c) c.classList.toggle('lit', state.user?.alwaysWin === true);
}
async function toggleCoin() {
  if (typeof state.user?.alwaysWin !== 'boolean') return;
  try {
    const r = await api.post('/api/prefs/coin', { on: !state.user.alwaysWin });
    state.user.alwaysWin = r.on;
    syncCoin();
  } catch { /* stays as it was */ }
}

// ------------------------------ Banned screen --------------------------------
let bannedShown = false;
function showBanned(ban) {
  if (bannedShown || !ban) return;
  bannedShown = true;
  live.disconnect();
  if (state.cleanup) { try { state.cleanup(); } catch { /* ignore */ } state.cleanup = null; }
  $('#nav').hidden = true;
  const until = ban.until === null ? 'This ban is <b>permanent</b>.' : `It ends <b>${new Date(ban.until).toLocaleString()}</b> (in ${ui.countdown(ban.until)}).`;
  view.innerHTML = '';
  const el = html(`<div class="banned-screen panel"><div class="big">⛔</div><h1>Account banned</h1>
    <p>${until}</p><p class="banned-reason"><span class="muted">Reason</span><br>${esc(ban.reason || 'No reason given')}</p>
    <p class="muted" style="font-size:.85rem">Banned by ${esc(ban.by || 'an admin')}${ban.at ? ' · ' + ui.timeAgo(ban.at) : ''}</p>
    <button class="btn" id="ban-out">Back to login</button></div>`);
  view.append(el);
  $('#ban-out', el).addEventListener('click', async () => {
    try { await api.post('/api/logout'); } catch { /* ignore */ }
    bannedShown = false; state.user = null;
    location.hash = '#/'; render();
  });
}
window.addEventListener('vc:banned', (e) => { if (state.user) showBanned(e.detail); });
live.on('banned', (msg) => showBanned(msg.ban));
function updateRewardsDot() {
  const dot = $('#rewards-dot');
  if (dot) dot.hidden = !state.user?.tasksClaimable;
  const pd = $('#pass-dot');
  if (pd) pd.hidden = !state.user?.pass?.ready;
  refreshBell();
}
function updateNavAvatar() {
  const a = $('#nav-avatar');
  if (!a || !state.user) return;
  a.textContent = state.user.avatar;
  a.className = 'avatar-btn ' + ui.frameClass(state.user.cosmetics?.frame);
}
function updateFriendsBadge() {
  const b = $('#friends-badge');
  const n = state.user?.friendRequests || 0;
  if (b) { b.hidden = !n; b.textContent = n > 9 ? '9+' : n; }
  refreshBell();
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
function setReminder(mins) {
  localStorage.setItem('vc_reminder', mins);
  session.lastReminder = Date.now();
  sessionStorage.setItem('vc_session_last', session.lastReminder);
}
const sessionInfo = () => ({ minutes: Math.round((Date.now() - session.start) / 60000), net: session.net });
function trackRound(res) {
  session.net += res.payout - res.bet;
  sessionStorage.setItem('vc_session_net', session.net);
}

// "This session" for the game on screen: rounds, result and best win since the browser tab opened.
const gsKey = (id) => 'vc_gs_' + id;
function gameSession(id) {
  try { const s = JSON.parse(sessionStorage.getItem(gsKey(id))); if (s && typeof s.rounds === 'number') return s; } catch { /* fresh */ }
  return { rounds: 0, net: 0, best: 0 };
}
function paintGameSession(id) {
  const el = $(`#gs-strip[data-g="${id}"]`);
  if (!el) return;
  const s = gameSession(id), cur = esc(state.config.currencyShort);
  el.innerHTML = `<span class="gs-k">${icon('clock')}This session</span>${s.rounds
    ? `<b>${fmt(s.rounds)} round${s.rounds === 1 ? '' : 's'}</b><b class="${s.net > 0 ? 'win' : s.net < 0 ? 'loss' : ''}">${fmtSigned(s.net)} ${cur}</b>${s.best ? `<b class="gold" data-tip="Your biggest win in this game since you opened the site">best +${fmt(s.best)}</b>` : ''}`
    : '<b class="muted">No rounds yet</b>'}`;
}
function bumpGameSession(id, res) {
  const s = gameSession(id);
  s.rounds++;
  s.net += res.payout - res.bet;
  if (res.payout > res.bet) s.best = Math.max(s.best, res.payout - res.bet);
  try { sessionStorage.setItem(gsKey(id), JSON.stringify(s)); } catch { /* full */ }
  paintGameSession(id);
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
let playing = null; // context of the game on screen
function makeCtx() {
  const self = {
    alive: true, // false once the player has left the game
    config: state.config,
    cur: state.config.currencyShort,
    balance: () => state.user.balance,
    me: () => state.user,
    // Live multiplayer action (results arrive later over the live stream).
    async live(area, action, body = {}) {
      try {
        const res = await api.post(`/api/live/${area}/${action}`, body);
        if (res.balance !== undefined) setBalance(res.balance);
        return res;
      } catch (e) {
        if (e.status === 401) { state.user = null; render(); }
        ui.toastError(e);
        if (/Not enough/.test(e.message)) maybeOfferRefill();
        throw e;
      }
    },
    // quiet: background checks (e.g. Crash's status) fail silently; the next check tries again.
    async play(game, action, body = {}, { quiet = false } = {}) {
      try {
        const res = await api.post(`/api/game/${game}/${action}`, body);
        // Show the bet leaving the balance now; the win is added in settle() after the animation.
        if (res.done) setBalance(res.balance - res.payout - bonusTotal(res));
        else setBalance(res.balance);
        return res;
      } catch (e) {
        if (e.status === 401) { state.user = null; render(); }
        if (!quiet) ui.toastError(e);
        if (/Not enough/.test(e.message)) maybeOfferRefill();
        throw e;
      }
    },
    settle(res, { effects = true } = {}) {
      if (!res) return;
      setBalance(res.balance);
      if (res.done) {
        trackRound(res);
        if (self.gameId) bumpGameSession(self.gameId, res);
        state.user.stats.rounds++;
        if (effects && self.alive) ui.celebrate(res);
      }
      showUnlocked(res.unlocked);
      showProgress(res);
      if (res.done && state.user.balance < 100) setTimeout(maybeOfferRefill, 1500);
    },
  };
  return self;
}

// Live stream events that matter app-wide (balance, rewards, online count).
live.on('settle', (msg) => {
  if (!state.user) return;
  const r = msg.result;
  setBalance(r.balance);
  trackRound(r);
  state.user.stats.rounds++;
  showUnlocked(r.unlocked);
  showProgress(r);
});
live.on('refund', (msg) => { setBalance(msg.balance); ui.toast(esc(msg.reason), { icon: '↩️' }); note({ ic: 'undo', text: String(msg.reason || 'A bet was refunded.') }); });
const updateOnline = () => { const el = $('#online'); if (el) el.querySelector('b').textContent = liveState.online; };
live.on('presence', updateOnline);

// Connection status: a small notice when the live connection has been down for a few seconds,
// or the device is offline. It goes away by itself once things reconnect.
let connTimer = 0;
function connNotice(text) {
  let el = $('#conn');
  if (!text) { if (el) { el.classList.remove('in'); setTimeout(() => { if (!el.classList.contains('in')) el.remove(); }, 260); } return; }
  if (!el) { el = html('<div class="conn" id="conn" role="status"></div>'); document.body.append(el); }
  el.innerHTML = `<span class="conn-dot"></span>${text}`;
  requestAnimationFrame(() => el.classList.add('in'));
}
live.on('status', ({ connected }) => {
  clearTimeout(connTimer);
  if (connected) return connNotice('');
  connTimer = setTimeout(() => { if (state.user && !liveState.connected && !bannedShown) connNotice(navigator.onLine === false ? "You're offline. Live tables will reconnect when you're back." : 'Reconnecting to the live tables…'); }, 4000);
});
window.addEventListener('offline', () => { if (state.user) connNotice("You're offline. Live tables will reconnect when you're back."); });
window.addEventListener('online', () => { if (liveState.connected || !state.user) connNotice(''); else connNotice('Reconnecting to the live tables…'); });

watchLottery({ state, setBalance, trackRound });
live.on('hello', updateOnline);

// Friends: requests and acceptances.
live.on('friends', (msg) => {
  if (!state.user) return;
  state.user.friendRequests = msg.requests;
  updateFriendsBadge();
  const onFriends = location.hash.startsWith('#/friends');
  if (msg.ev === 'request' && !onFriends) {
    sound.click();
    ui.toast(`<b>${esc(msg.from.username)}</b> sent you a friend request. <a href="#/friends">View</a>`, { icon: '👥', type: 'gold', ms: 7000 });
  }
  if (msg.ev === 'request') note({ ic: 'adduser', text: `**${msg.from.username}** sent you a friend request`, href: '#/friends' });
  if (msg.ev === 'accepted') {
    ui.toast(`<b>${esc(msg.from.username)}</b> accepted your friend request!`, { icon: '🎉', type: 'success', ms: 6000 });
    note({ ic: 'friends', text: `**${msg.from.username}** accepted your friend request`, href: '#/u/' + encodeURIComponent(msg.from.username) });
  }
});

// Duel results while you're somewhere else (e.g. a friend accepted your challenge).
live.on('duels', (msg) => {
  if (msg.ev !== 'result' || !state.user || location.hash.startsWith('#/play/duel')) return;
  const d = msg.duel;
  const me = state.user.username;
  if (d.creator.username !== me && d.joiner.username !== me) return;
  const other = d.creator.username === me ? d.joiner.username : d.creator.username;
  const won = d.winner === me;
  ui.toast(`<b>Duel vs ${esc(other)}: you ${won ? 'won' : 'lost'}!</b><br><span class="muted">${d.result === 'heads' ? '👑 Heads' : '⭐ Tails'} · ${won ? '+' + fmt(d.bet * 1.96 - d.bet) : '−' + fmt(d.bet)} ${state.config.currencyShort}</span>`,
    { icon: won ? '🏆' : '⚔️', type: won ? 'gold' : '', ms: 6000 });
  note({ ic: won ? 'trophy' : 'dice', text: `Duel vs **${other}**: you ${won ? `won **+${fmt(d.bet * 1.96 - d.bet)}**` : `lost ${fmt(d.bet)}`} ${state.config.currencyShort}`, href: '#/play/duel' });
});

// Game invites from friends.
const INVITE_NAMES = { livecrash: '🚀 Live Crash', liveroulette: '🌐 Live Roulette', liveblackjack: '♣️ Live Blackjack', pokerroom: '♠️ the Poker Room', horses: '🏇 Horse Racing' };
// Your poker chips went back to your balance (left the table, busted out or kicked for being away).
live.on('pokerbalance', (msg) => { if (state.user) setBalance(msg.balance); });
// A sports bet settled.
live.on('sportsbet', (msg) => {
  if (!state.user) return;
  const b = msg.bet;
  const names = b.legs.map((l) => esc(l.pickName)).join(' + ');
  if (b.status === 'won') { sound.win(); ui.confetti(80); ui.toast(`🏆 Your bet on <b>${names}</b> won <b class="gold">${fmt(b.payout)} ${esc(state.config.currencyShort)}</b>!`, { icon: '🏟️', type: 'gold', ms: 8000 }); }
  else if (b.status === 'lost') ui.toast(`Your bet on <b>${names}</b> lost.`, { icon: '🏟️', ms: 5000 });
  const plain = b.legs.map((l) => l.pickName).join(' + ');
  if (b.status === 'won') note({ ic: 'trophy', text: `Your sports bet on **${plain}** won **${fmt(b.payout)} ${state.config.currencyShort}**`, href: '#/play/sports' });
  else if (b.status === 'lost') note({ ic: 'flag', text: `Your sports bet on **${plain}** lost`, href: '#/play/sports' });
});
live.on('invite', async (msg) => {
  if (state.user) note({ ic: 'mail', text: msg.game === 'duel' ? `**${msg.from.username}** challenged you to a duel` : `**${msg.from.username}** invited you to ${(INVITE_NAMES[msg.game] || msg.game).replace(/^\S+ /, '')}`, href: '#/play/' + msg.game });
  if (!state.user || $('.modal-backdrop')) {
    // Don't stack pop-ups; a toast is enough.
    if (state.user) ui.toast(`<b>${esc(msg.from.username)}</b> ${msg.game === 'duel' ? 'challenged you to a duel' : `invited you to ${INVITE_NAMES[msg.game]}`}. <a href="#/play/${msg.game}">Go</a>`, { icon: '📨', type: 'gold', ms: 8000 });
    return;
  }
  sound.achievement();
  const cur = state.config.currencyShort;
  if (msg.game === 'duel') {
    const d = msg.duel;
    const v = await ui.modal({
      icon: '⚔️', title: `${esc(msg.from.avatar)} ${esc(msg.from.username)} challenged you!`,
      body: `<p>Coin flip duel for <b class="gold">${fmt(d.bet)} ${esc(cur)}</b>. They picked ${d.side === 'heads' ? '👑 Heads' : '⭐ Tails'}, so you'd get ${d.side === 'heads' ? '⭐ Tails' : '👑 Heads'}.</p>
        <p class="muted">Winner gets 1.96× the bet. Accepting places your ${fmt(d.bet)} ${esc(cur)} bet and flips right away.</p>`,
      buttons: [{ label: 'Decline', value: 'no' }, { label: 'Later', value: null }, { label: `Accept · ${fmt(d.bet)} ${esc(cur)}`, cls: 'btn-primary', value: 'yes' }],
    });
    const ctx = makeCtx();
    if (v === 'yes') {
      if (!location.hash.startsWith('#/play/duel')) { location.hash = '#/play/duel'; await ui.sleep(300); }
      try { await ctx.live('duel', 'join', { id: d.id }); } catch { /* toast shown */ }
    } else if (v === 'no') {
      try { await ctx.live('duel', 'decline', { id: d.id }); ui.toast('Challenge declined.', { icon: '↩️' }); } catch { /* toast shown */ }
    }
    return;
  }
  const v = await ui.modal({
    icon: '📨', title: `${esc(msg.from.avatar)} ${esc(msg.from.username)} invited you`,
    body: `<p>Join them at <b>${INVITE_NAMES[msg.game] || esc(msg.game)}</b>${msg.tableName ? ` (table <b>${esc(msg.tableName)}</b>)` : ''}?</p>`,
    buttons: [{ label: 'Not now', value: null }, { label: 'Join', cls: 'btn-primary', value: 'yes' }],
  });
  if (v === 'yes') {
    if (msg.table) sessionStorage.setItem('vc_poker_open', msg.table);
    if (location.hash === '#/play/' + msg.game) render(); else location.hash = '#/play/' + msg.game;
  }
});

function maybeOfferRefill() {
  if (!state.user || state.user.balance >= state.config.refill.threshold) return;
  ui.toast(`Running low? <a href="#/">Grab a free +${fmt(state.config.refill.amount)} refill in the Lobby</a>${state.user.bonusWheel?.available ? ' or <a href="#/rewards">spin the Bonus Wheel</a>' : ''}`, { icon: '🪙', ms: 6000 });
}

// Someone sent you VB, or you caught some of a rain in the chat.
live.on('gift', (msg) => {
  if (!state.user) return;
  setBalance(msg.balance);
  sound.coin();
  ui.confetti(60);
  const amt = `<b class="gold">${fmt(msg.amount)} ${esc(state.config.currencyShort)}</b>`;
  ui.toast(msg.rain ? `You caught ${amt} from <b>${esc(msg.from.username)}</b>'s rain!` : `<b>${esc(msg.from.username)}</b> sent you ${amt}! 🎁`, { icon: msg.rain ? '☔' : esc(msg.from.avatar), type: 'gold', ms: 7000 });
  const plain = `${fmt(msg.amount)} ${state.config.currencyShort}`;
  note({ ic: msg.rain ? 'rain' : 'gift', text: msg.rain ? `You caught **${plain}** from **${msg.from.username}**'s rain` : `**${msg.from.username}** sent you **${plain}**`, href: '#/profile/history' });
});

// Send-VB dialog, used from profiles and the Friends page.
async function sendGift(toName) {
  const u = state.user;
  const cur = state.config.currencyShort;
  const g = u.gifts || { min: 1 };
  if (u.balance < g.min) return ui.toast(`You don't have any ${esc(cur)} to send right now.`, { icon: '🪙' });
  const presets = [100, 1000, 10000, 100000].filter((n) => n <= u.balance);
  const v = await ui.modal({
    icon: '🎁', title: `Send ${esc(cur)} to ${esc(toName)}`,
    body: `<label class="field"><span>Amount</span><input class="input" type="number" id="gift-amt" min="${g.min}" max="${u.balance}" value="${Math.min(1000, u.balance)}"></label>
      <div class="row" style="gap:6px;margin:-4px 0 10px;flex-wrap:wrap">${presets.map((n) => `<button type="button" class="btn btn-sm" data-amt="${n}">${fmt(n)}</button>`).join('')}
        <button type="button" class="btn btn-sm" data-amt="${Math.floor(u.balance / 2)}">Half</button><button type="button" class="btn btn-sm btn-purple" data-amt="${u.balance}">All · ${fmt(u.balance)}</button></div>
      <p class="muted" style="font-size:.82rem">No limits: send any amount up to your balance. Gifts can't be undone. ${esc(state.config.currencyName)} are play money with no real value.</p>`,
    buttons: [{ label: 'Cancel', value: null }, { label: 'Send', cls: 'btn-primary', value: 'send' }],
    onOpen: (box) => box.querySelectorAll('[data-amt]').forEach((b) => b.addEventListener('click', () => { box.querySelector('#gift-amt').value = b.dataset.amt; })),
    collect: (box) => Number(box.querySelector('#gift-amt').value),
  });
  if (!v || v.value !== 'send') return;
  try {
    const res = await api.post('/api/gift', { username: toName, amount: v.data });
    state.user = res.user;
    setBalance(res.user.balance);
    showUnlocked(res.unlocked);
    sound.coin();
    ui.toast(`Sent <b class="gold">${fmt(res.amount)} ${esc(cur)}</b> to <b>${esc(res.to)}</b>.`, { icon: '🎁', type: 'success' });
  } catch (e) { ui.toastError(e); }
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
      body: `<p>Daily reward claimed. Streak: <b>${res.user.daily.streak} day${res.user.daily.streak === 1 ? '' : 's'}</b> 🔥${res.xp ? `<br><span class="xp-chip">+${fmt(res.xp)} Pass XP</span>` : ''}</p><p class="muted">Come back tomorrow to grow your streak (bigger rewards up to day ${7}).</p>`,
    });
    if (res.tierUp) showTierUp(res.tierUp);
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
      <div class="auth-fan">${['blackjack', 'fish', 'roulette', 'penalty', 'crash'].map((id) => `<div class="gc" style="${artColors(id)}"><div class="gc-art">${art(id)}</div></div>`).join('')}</div>
      <h1>Velvet Casino</h1>
      <p>${GAMES.length + LIVE_GAMES.length} casino-style games (including live multiplayer with friends), daily tasks, achievements and leaderboards, all played with <b class="gold">${esc(cfg.currencyName)}</b>,
        a <b>100% fictional</b> currency. No real money, no purchases, no prizes. Just for fun.</p>
      <p class="mq-season" style="margin-top:14px">${ui.glyph('❄️')} Season ${cfg.season.id} · ${esc(cfg.season.name)} is live</p>
      <ul class="auth-feats">
        <li>${icon('dice')}<b>${GAMES.length + LIVE_GAMES.length} games</b><span>House games and live tables</span></li>
        <li>${icon('pass')}<b>Season Pass</b><span>50 free tiers of rewards</span></li>
        <li>${icon('friends')}<b>Friends and chat</b><span>Duels, invites and rain</span></li>
        <li>${icon('shield')}<b>Play money only</b><span>No purchases, no prizes</span></li>
      </ul>
      <p class="muted" style="font-size:.9rem;margin-top:10px">Every new player starts with ${fmt(cfg.startingBalance)} ${esc(cfg.currencyShort)} and a free 50-tier Season Pass. Ages ${cfg.minAge}+.</p>
    </div>
    <div class="panel auth-card">
      <div class="seg" role="tablist"><button class="on" data-m="login" role="tab" aria-selected="true">Log in</button><button data-m="register" role="tab" aria-selected="false">Create account</button></div>
      <h2 class="auth-title">Welcome back</h2>
      <form novalidate>
        <label class="field"><span>Username</span><input class="input" name="username" autocomplete="username" required maxlength="16" autocapitalize="none" spellcheck="false">
          <small class="hint reg-only" hidden>3 to 16 letters, numbers or underscores. Other players will see it.</small></label>
        ${ui.pwInput('password', { hint: '<small class="hint reg-only" hidden>At least 8 characters. Don\'t use a password from another site.</small>' })}
        <div class="reg-only" hidden>
          <label class="field"><span>Birth year <em class="muted" style="font-style:normal;text-transform:none">(checked, never stored)</em></span>
            <input class="input" name="birthYear" type="number" inputmode="numeric" min="1900" max="${new Date().getFullYear()}" placeholder="e.g. 2009"></label>
          <label class="check"><input type="checkbox" name="acceptTerms"> <span>I understand ${esc(cfg.currencyName)} are fictional, have no cash value, and this site is for entertainment only.</span></label>
        </div>
        <div class="form-error" role="alert"></div>
        <button class="btn btn-primary btn-block" type="submit">Log in</button>
      </form>
      <p class="muted auth-foot">${icon('lock')}Passwords are stored only as a salted hash. Never share yours, not even in the chat.</p>
    </div></div>`);
  view.append(el);
  ui.wirePasswords(el);
  let mode = 'login';
  const form = $('form', el);
  const err = $('.form-error', el);
  const submit = $('button[type=submit]', el);
  const label = () => (mode === 'register' ? 'Create account & get ' + fmt(cfg.startingBalance) + ' ' + cfg.currencyShort : 'Log in');
  $$('.seg button', el).forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    mode = b.dataset.m;
    $$('.seg button', el).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
    $$('.reg-only', el).forEach((x) => (x.hidden = mode !== 'register'));
    form.password.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
    $('.auth-title', el).textContent = mode === 'register' ? 'Create your account' : 'Welcome back';
    submit.textContent = label();
    err.textContent = '';
    $$('.input.bad', el).forEach((x) => x.classList.remove('bad'));
  }));
  // The same rules the server checks, so mistakes show before anything is sent.
  const problem = () => {
    const name = form.username.value.trim();
    if (!name) return [form.username, 'Type your username.'];
    if (mode === 'login') return form.password.value ? null : [form.password, 'Type your password.'];
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return [form.username, 'Usernames are 3 to 16 letters, numbers or underscores.'];
    if (form.password.value.length < 8) return [form.password, 'Your password needs at least 8 characters.'];
    const y = Number(form.birthYear.value), now = new Date().getFullYear();
    if (!Number.isInteger(y) || y < 1900 || y > now) return [form.birthYear, 'Please enter the year you were born.'];
    if (!form.acceptTerms.checked) return [form.acceptTerms, `Please confirm you understand ${cfg.currencyName} are fictional.`];
    return null;
  };
  form.addEventListener('input', (e) => e.target.classList.remove('bad'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const bad = problem();
    if (bad) { err.textContent = bad[1]; bad[0].classList.add('bad'); bad[0].focus(); return; }
    const btn = submit;
    btn.disabled = true;
    btn.classList.add('loading');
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
      if (res.user.welcome) setTimeout(() => seasonWelcome(state), 900);
    } catch (ex) {
      err.textContent = ex.message;
    } finally { btn.disabled = false; btn.classList.remove('loading'); }
  });
}

// -------------------------------- Lobby --------------------------------------
// Lobby filters. A game can be in more than one.
const FILTERS = [
  ['all', 'All games'], ['live', 'Live', LIVE_GAMES.map((g) => g.id)],
  ['cards', 'Cards', ['pokerroom', 'liveblackjack', 'blackjack', 'poker', 'baccarat', 'dragontiger', 'reddog', 'hilo']],
  ['tables', 'Dice & wheels', ['sicbo', 'roulette', 'liveroulette', 'dice', 'wheel', 'darts']],
  ['risk', 'Cash out in time', ['penalty', 'crash', 'livecrash', 'mines', 'tower', 'chicken', 'pump', 'hilo']],
  ['skill', 'Action', ['fish', 'penalty', 'chicken', 'pump', 'horses', 'livecrash']],
  ['quick', 'Quick play', ['darts', 'slots', 'plinko', 'scratch', 'keno', 'limbo', 'dice', 'coinflip', 'sicbo', 'duel']],
];
// Favourite games (the star on tiles and game pages), saved on the account.
const isFav = (id) => (state.user?.favs || []).includes(id);
async function toggleFav(id) {
  const on = !isFav(id);
  try {
    const r = await api.post('/api/prefs/fav', { id, on });
    state.user.favs = r.favs;
    sound.click();
    $$(`[data-fav="${id}"]`).forEach((b) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    ui.toast(on ? `<b>${esc(GAME_BY_ID[id].name)}</b> added to your favorites.` : `<b>${esc(GAME_BY_ID[id].name)}</b> removed from your favorites.`, { icon: '⭐', ms: 2200 });
  } catch (e) { ui.toastError(e); }
}
const favBtn = (id, cls = 'gc-fav') => `<span class="${cls} ${isFav(id) ? 'on' : ''}" role="button" tabindex="0" aria-pressed="${isFav(id)}" aria-label="Favorite" title="Favorite" data-fav="${id}">${icon('star')}</span>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-fav]');
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  toggleFav(b.dataset.fav);
}, true);
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.fav) { e.preventDefault(); toggleFav(e.target.dataset.fav); } });
const miniArt = (g) => `<span class="mini-art" style="${artColors(g.id)}">${art(g.id)}</span>`;
const gameTile = (g, tag, resume = false, live = false, wide = false) => `<a class="gc ${live ? 'gc-live' : ''} ${wide ? 'wide' : ''}" href="#/play/${g.id}" data-id="${g.id}" style="${artColors(g.id)}">
  <div class="gc-art">${art(g.id)}</div>${tag ? `<span class="gc-tag ${resume ? 'resume' : tag === 'New' ? 'new' : ''}">${tag}</span>` : ''}${favBtn(g.id)}
  <div class="gc-text"><h3>${g.name}</h3>${live ? `<div class="gc-live-text" data-live="${g.id}">${liveCount(g.id)}</div>` : ''}<p>${g.desc}</p></div></a>`;

const gameName = (id) => (GAME_BY_ID[id] ? GAME_BY_ID[id].name : EXTRA_NAMES[id] || id);
function feedRow(f) {
  return `<div class="feed-row" data-key="${esc(`${f.username}|${f.game}|${f.profit}|${f.t || ''}`)}"><span>${ui.who(f)}</span><span class="muted">${esc(gameName(f.game))}</span>
    <span class="gold">${f.mult}x</span><span class="win">+${fmt(f.profit)}</span></div>`;
}
function liveCount(id) {
  if (id === 'livecrash') { const n = liveState.crash?.bets?.length || 0; return n ? `${n} in this round` : 'Join the next round'; }
  if (id === 'liveroulette') { const n = liveState.roulette?.bets?.length || 0; return n ? `${n} at the table` : 'Table is open'; }
  if (id === 'liveblackjack') {
    const t = liveState.blackjack;
    const n = t?.seats?.length || 0;
    return n ? `${n}/${t.seatsMax} seats taken` : 'Seats open';
  }
  if (id === 'pokerroom') { const n = (liveState.pokerLobby || []).reduce((a, t) => a + t.players, 0); return n ? `${n} playing now` : 'Open a table with friends'; }
  if (id === 'horses') { const h = liveState.horses; return h ? (h.phase === 'betting' ? `Race ${h.round} · betting open` : `Race ${h.round} · ${h.phase === 'racing' ? 'racing now!' : 'results'}`) : 'A race every minute'; }
  if (id === 'sports') return 'Real games · real scores';
  const n = liveState.duels?.open?.length || 0;
  return n ? `${n} open duel${n === 1 ? '' : 's'}` : 'Start a duel';
}

const WIDE = new Set(['fish', 'penalty', 'slots', 'pokerroom']); // the headliners get a double-width tile
// A row of small tiles (recently played, favorites). Nothing at all when the row would be empty.
const miniTile = (g) => `<a class="gc gc-mini" href="#/play/${g.id}" data-id="${g.id}" style="${artColors(g.id)}"><div class="gc-art">${art(g.id)}</div>${favBtn(g.id)}<div class="gc-text"><h3>${g.name}</h3></div></a>`;
const shelf = (title, sub, list) => (list.length ? `<section data-sec class="shelf"><div class="section-title"><h2>${title}</h2><span class="muted">${sub}</span></div><div class="gc-row">${list.map(miniTile).join('')}</div></section>` : '');
// The last few chat messages, under the big-wins feed.
function chatRows() {
  const list = chatPreview(3);
  return list.length ? list.map((m) => `<div class="lc-row" data-key="${esc(m.id)}">${ui.who(m.from)}<span class="lc-text">${esc(m.text)}</span></div>`).join('')
    : '<p class="muted">Nobody has said anything yet. Say hi!</p>';
}
const tone = (n) => (n > 0 ? 'win' : n < 0 ? 'loss' : '');
// A different house game is featured each day (the same one for everybody on that date).
function featuredGame() {
  const now = new Date();
  return GAMES[Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5) % GAMES.length];
}
// First steps for new players: accounts under two weeks old, until every step is done or it's hidden.
const onboardKey = (u) => 'vc_onboard_' + u.username.toLowerCase();
function onboardingCard(u) {
  if (!u.createdAt || Date.now() - u.createdAt > 14 * 864e5 || localStorage.getItem(onboardKey(u)) === 'hidden') return '';
  const fg = featuredGame();
  const steps = [
    [u.daily.streak > 0, 'Claim your daily reward', 'Tap the gift in the top bar, or open Rewards.', '#/rewards'],
    [u.stats.rounds > 0, 'Play your first round', `Try ${fg.name}. Every game explains its rules and odds.`, '#/play/' + fg.id],
    [(u.favs || []).length > 0, 'Star a favorite game', 'Tap the star on any game to keep it at the top of the lobby.', ''],
    [!!u.achievements.social, 'Make a friend', 'Add someone by their username, then duel or invite them.', '#/friends'],
    [u.level >= 2, 'Reach Season Pass tier 2', 'Rounds, tasks and the daily reward all give XP.', '#/pass'],
  ];
  const done = steps.filter((s) => s[0]).length;
  if (done === steps.length) return '';
  return `<section class="panel onb" id="onb"><div class="onb-h"><span class="ph-ic">${icon('target')}</span><div class="grow"><h3>Get started</h3><p class="muted">${done} of ${steps.length} done</p></div>
      <button type="button" class="btn btn-sm btn-ghost" data-onb-hide>Hide</button></div>
    <div class="progress"><i style="width:${(done / steps.length) * 100}%"></i></div>
    <ol class="onb-list">${steps.map(([ok, t, sub, href]) => { const inner = `<i class="onb-tick">${icon(ok ? 'check' : 'target')}</i><span><b>${t}</b><small>${sub}</small></span>`;
      return `<li class="${ok ? 'ok' : ''}">${href && !ok ? `<a href="${href}">${inner}</a>` : `<div>${inner}</div>`}</li>`; }).join('')}</ol></section>`;
}
// Today's play, worked out from the last 100 history entries.
function fillDay(box, history) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const t0 = start.getTime();
  const today = history.filter((h) => h.t >= t0 && GAME_BY_ID[h.game]);
  const more = history.length >= 100 && history[history.length - 1].t >= t0; // there may be older ones from today
  const net = today.reduce((t, h) => t + h.payout - h.bet, 0);
  const best = today.reduce((b, h) => (h.payout - h.bet > (b ? b.payout - b.bet : 0) ? h : b), null);
  const s = sessionInfo(), rem = reminderMinutes();
  box.innerHTML = `<div class="day-grid">
      <div><span>Rounds today</span><b>${fmt(today.length)}${more ? '+' : ''}</b></div>
      <div><span>Result today</span><b class="${tone(net)}">${fmtSigned(net)}</b></div>
      <div><span>Best win today</span><b class="gold">${best ? '+' + fmt(best.payout - best.bet) : '–'}</b>${best ? `<small>${esc(gameName(best.game))}</small>` : ''}</div>
      <div><span>Playing for</span><b>${fmt(s.minutes)} min</b></div></div>
    <p class="day-note">${icon('clock')}${rem ? `Break reminder every ${rem} min · <a href="#/profile/settings">change</a>` : '<a href="#/profile/settings">Set a break reminder</a>'}</p>`;
  ui.fitStats(box);
}

let curtainShown = false; // the curtain only opens once per visit
async function renderLobby(root) {
  try { state.user = (await api.get('/api/me')).user; setBalance(state.user.balance, false); updateDailyIndicator(); } catch { /* use cached */ }
  const u = state.user;
  const cur = state.config.currencyShort;
  const net = u.net;
  const recent = (u.recent || []).map((id) => GAME_BY_ID[id]).filter(Boolean);
  const favs = (u.favs || []).map((id) => GAME_BY_ID[id]).filter(Boolean);
  const fg = featuredGame();
  const fgRtp = rtpText(fg.id, state.config);
  const el = html(`<div class="lobby">
    <section class="marquee ${curtainShown ? '' : 'opening'}">
      <div class="mq-curtain l"></div><div class="mq-curtain r"></div><div class="mq-valance"></div>
      <div class="mq-inner">
        <a class="mq-season" href="#/pass">${ui.glyph('❄️')} Season ${u.season.id} · ${esc(u.season.name)} <em data-season-left>${u.season.ended ? 'season over' : 'ends in ' + seasonLeft(u.season.endsAt)}</em></a>
        <p class="mq-hi">Welcome back, <b>${esc(u.username)}</b></p>
        <h1 class="mq-label">Your balance</h1>
        <div class="mq-amt"><b data-live-balance>${fmt(u.balance)}</b><span>${esc(cur)}</span></div>
        <p class="mq-sub">Play money only: ${esc(state.config.currencyName)} have no cash value.</p>
        <div class="row" id="hero-actions"></div>
      </div>
    </section>
    <div class="ledger">
      <div><span>Balance</span><b class="gold" data-live-balance>${fmt(u.balance)}</b></div>
      <div><span>Rounds</span><b>${fmt(u.stats.rounds)}</b></div>
      <div><span>Net result</span><b class="${net >= 0 ? 'win' : 'loss'}">${fmtSigned(net)}</b></div>
      <div><span>Biggest win</span><b>${fmt(u.stats.biggestWin)}</b></div>
      <a href="#/pass"><span>Pass tier ${u.level}</span><div class="xpbar"><i style="width:${Math.min(100, (u.xp / u.xpToNext) * 100)}%"></i></div></a>
      <a href="#/rewards"><span>Tasks</span><b class="${u.tasksClaimable ? 'gold' : ''}">${u.tasksClaimable ? 'Claim now' : 'View'}</b></a>
    </div>
    <div id="lobby-lottery">${lobbyTicket(cur)}</div>
    ${onboardingCard(u)}
    <div class="finder">
      <div class="finder-tabs" role="tablist">${FILTERS.map(([id, label]) => `<button role="tab" data-f="${id}" aria-selected="${id === 'all'}">${label}</button>`).join('')}</div>
      <label class="finder-search">${icon('search')}<input type="search" placeholder="Search games" aria-label="Search games"></label>
    </div>
    ${shelf('Jump back in', 'Games you played last', recent)}
    ${shelf('Your favorites', 'Star any game to keep it here', favs)}
    <section class="spot-row" id="spot-row">
      <a class="spot" href="#/play/${fg.id}" style="${artColors(fg.id)}">
        <div class="spot-art">${art(fg.id)}</div>
        <div class="spot-tx"><span class="spot-k">${icon('star')}Featured today</span><h2>${fg.name}</h2><p>${fg.desc}</p>
          <div class="spot-meta">${fgRtp && /\d/.test(fgRtp) ? `<span class="gh-rtp">RTP ${esc(fgRtp)}</span>` : ''}<span class="btn btn-primary btn-sm">Play now</span></div></div></a>
      <div class="panel day" id="day"><div class="day-h"><h3>${icon('calendar')}Your day</h3><span class="muted">${esc(new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }))}</span></div>
        <div class="day-b">${ui.skeleton('kpis', 4)}</div></div>
    </section>
    <section data-sec>
      <div class="section-title"><h2>Live tables</h2><span class="muted" id="lobby-online"><span class="live-dot"></span><b>${liveState.online || 1}</b> online</span></div>
      <div class="live-layout">
        <div class="gc-grid gc-grid-live">${LIVE_GAMES.map((g) => gameTile(g, '', false, true, WIDE.has(g.id))).join('')}</div>
        <div class="live-side">
          <div class="panel feed"><h3>Latest big wins</h3><div id="feed">${liveState.feed.length ? liveState.feed.slice(0, 8).map(feedRow).join('') : '<p class="muted">Big wins from every player show up here.</p>'}</div></div>
          <div class="panel lobby-chat"><div class="lc-head"><h3>${icon('chat')} Live chat</h3><button class="btn btn-sm btn-primary" data-open-chat>Open chat</button></div><div id="lchat">${chatRows()}</div></div>
        </div>
      </div>
    </section>
    <section data-sec>
      <div class="section-title"><h2>House games</h2><span class="muted">${GAMES.length} games · <a href="#/help/odds">odds for every game</a></span></div>
      <div class="gc-grid">${GAMES.map((g) => (u.active.includes(g.id) ? gameTile(g, 'In progress', true, false, WIDE.has(g.id)) : gameTile(g, NEW_GAMES.has(g.id) ? 'New' : '', false, false, WIDE.has(g.id)))).join('')}</div>
    </section>
    <p class="muted finder-none" hidden>No games match that. Try another word or pick "All games".</p></div>`);
  const opening = !curtainShown;
  curtainShown = true;
  let filter = 'all';
  const applyFilter = () => {
    const ids = (FILTERS.find((f) => f[0] === filter) || [])[2];
    const q = $('.finder-search input', el).value.trim().toLowerCase();
    let shown = 0;
    $$('.gc', el).forEach((c) => {
      const ok = (!ids || ids.includes(c.dataset.id)) && (!q || GAME_BY_ID[c.dataset.id].name.toLowerCase().includes(q));
      c.hidden = !ok;
      if (ok) shown++;
    });
    $$('[data-sec]', el).forEach((s) => (s.hidden = !s.querySelector('.gc:not([hidden])')));
    $('.finder-none', el).hidden = shown > 0;
    $('#spot-row', el).hidden = filter !== 'all' || !!q; // the spotlight steps aside while you look for something
  };
  $$('.finder-tabs button', el).forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f;
    sound.click();
    $$('.finder-tabs button', el).forEach((x) => x.setAttribute('aria-selected', x === b));
    applyFilter();
  }));
  $('.finder-search input', el).addEventListener('input', applyFilter);
  root.append(el);
  // The big balance refits whenever its line changes width (window size, scrollbar, chat panel).
  // It watches the label above it, whose size never depends on the number, so refitting can't loop.
  const fitObs = new ResizeObserver(() => fitHero());
  const fitLbl = $('.mq-label', el);
  if (fitLbl) fitObs.observe(fitLbl);
  $('[data-onb-hide]', el)?.addEventListener('click', () => { localStorage.setItem(onboardKey(u), 'hidden'); sound.click(); $('#onb', el).remove(); });
  api.get('/api/history', { bg: true }).then(({ history }) => { if (el.isConnected) fillDay($('#day .day-b', el), history); })
    .catch(() => { const b = $('#day .day-b', el); if (b) b.innerHTML = '<p class="muted">Your day will show up here after your first round.</p>'; });
  if (!$('#lobby-lottery', el).innerHTML) loadLottery().then(() => { $('#lobby-lottery', el).innerHTML = lobbyTicket(cur); }).catch(() => {});
  const stopVelvet = velvetStage($('.marquee', el), { open: opening });
  // Tiles rise into place as they scroll into view.
  const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { rootMargin: '0px 0px -6% 0px' });
  $$('.gc', el).forEach((t, i) => { t.style.setProperty('--d', (i % 7) * 45 + 'ms'); io.observe(t); });
  // Keep the live section fresh while the lobby is open.
  const refreshLive = () => {
    if (!el.isConnected) return;
    $$('[data-live]', el).forEach((x) => (x.textContent = liveCount(x.dataset.live)));
    $('#lobby-online b', el).textContent = liveState.online || 1;
    ui.swapList($('#feed', el), liveState.feed.length ? liveState.feed.slice(0, 8).map(feedRow).join('') : '<p class="muted">Big wins from every player show up here.</p>');
    ui.swapList($('#lchat', el), chatRows());
  };
  refreshLive();
  const offs = ['crash', 'roulette', 'duels', 'blackjack', 'pokerlobby', 'horses', 'feed', 'presence', 'hello', 'chat'].map((t) => live.on(t, refreshLive));
  state.cleanup = () => { offs.forEach((f) => f()); stopVelvet(); io.disconnect(); fitObs.disconnect(); };
  const actions = $('#hero-actions', el);
  const ready = u.pass?.ready || 0;
  actions.append(html(`<a class="btn btn-pass btn-lg" href="#/pass">${ui.glyph('❄️')} Season Pass · Tier ${u.level}${ready ? `<span class="n">${ready > 99 ? '99+' : ready}</span>` : ''}</a>`));
  if (u.daily.available) {
    const b = html(`<button class="btn btn-primary btn-lg">Claim daily +${fmt(u.daily.reward)} ${esc(cur)}</button>`);
    b.onclick = claimDaily;
    actions.append(b);
  } else {
    actions.append(html(`<span class="mq-streak">${u.daily.streak}-day streak · next reward in ${ui.countdown(u.daily.nextAt)}</span>`));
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

// One row per game (live tables included), then jackpots, lottery and rakeback, so the rows add up to the net result.
function statRows(s) {
  const none = { rounds: 0, wagered: 0, won: 0 };
  const ids = [...new Set([...GAMES.map((g) => g.id), ...LIVE_GAMES.map((g) => g.id), ...Object.keys(s.perGame)])];
  const rows = ids.map((id) => [id, s.perGame[id] || none]);
  if (s.jackpotWon) rows.push(['jackpot', { wagered: 0, won: s.jackpotWon }]);
  if (s.lotterySpent || s.lotteryWon) rows.push(['lottery', { wagered: s.lotterySpent || 0, won: s.lotteryWon || 0 }]);
  if (s.cashbackClaimed) rows.push(['cashback', { wagered: 0, won: s.cashbackClaimed }]);
  return rows;
}

// ------------------------------- Profile -------------------------------------
// The page itself is in profile.js.
const titleName = (id) => (id ? (state.config.shop || []).find((i) => i.id === id)?.name || null : null);

// -------------------------------- Router -------------------------------------
async function render() {
  if (bannedShown) return;
  if (playing) { playing.alive = false; playing = null; }
  if (state.cleanup) { try { state.cleanup(); } catch { /* ignore */ } state.cleanup = null; }
  view.innerHTML = '';
  view.style.animation = 'none'; void view.offsetWidth; view.style.animation = '';
  if (!state.user) { chatSession(); live.disconnect(); return renderAuth(); }

  live.connect();
  $('#nav').hidden = false;
  chatSession();
  updateNavAvatar();
  updateDailyIndicator();
  updateLevelChip();
  updateRewardsDot();
  updateFriendsBadge();
  askMotion();
  const parts = (location.hash.slice(1) || '/').split('/').filter(Boolean);
  const page = parts[0] || 'lobby';
  const navFor = { play: 'lobby', lottery: 'lobby', hall: 'leaderboard', help: '' };
  $$('.nav-links a').forEach((a) => a.classList.toggle('active', a.dataset.nav === (navFor[page] || page)));
  window.scrollTo({ top: 0 });

  if (page === 'play' && GAME_BY_ID[parts[1]]) {
    const g = GAME_BY_ID[parts[1]];
    document.title = `${g.name} · Velvet Casino Arcade`;
    playing = makeCtx();
    const solo = GAMES.includes(g);
    if (solo) playing.gameId = g.id;
    state.cleanup = g.mount(view, playing) || null;
    const controls = solo && $('.controls', view);
    if (controls) { controls.append(html(`<div class="gs-strip" id="gs-strip" data-g="${g.id}" aria-live="polite"></div>`)); paintGameSession(g.id); }
    // Every game page: how to play (with its odds) and the favorite star.
    const head = $('.game-head', view);
    if (head) {
      const rtp = rtpText(g.id, state.config);
      head.append(html(`<div class="gh-tools">${rtp && /\d/.test(rtp) ? `<span class="gh-rtp" title="Return to player">RTP ${esc(rtp)}</span>` : ''}
        <button class="btn btn-sm gh-info" title="How to play">${icon('info')}<span>How to play</span></button>${favBtn(g.id, 'btn btn-sm gh-fav')}</div>`));
      $('.gh-info', head).addEventListener('click', () => { sound.click(); showRules(g, state.config); });
    }
    return;
  }
  document.title = 'Velvet Casino Arcade: Play-Money Games';
  // Each render gets its own root; a stale async render appends into a detached node harmlessly.
  const root = html('<div></div>');
  view.append(root);
  if (page === 'leaderboard') { document.title = 'Leaderboard · Velvet Casino Arcade'; return renderLeaderboard(root, parts[1], { state }); }
  if (page === 'admin') return renderAdmin(root, { state, gameName });
  if (page === 'profile') {
    document.title = 'Your profile · Velvet Casino Arcade';
    return renderProfile(root, parts[1] || 'stats', {
      state, gameById: GAME_BY_ID, gameName, statRows, titleName,
      reminderMinutes, setReminder, sessionInfo, toggleSound, setMotionOn, updateNavAvatar, logout,
    });
  }
  const pageCtx = () => ({ ...makeCtx(), setBalance, showUnlocked, sendGift });
  const titled = (t) => { document.title = `${t} · Velvet Casino Arcade`; };
  if (page === 'shop') { titled('Shop'); return renderShop(root, { state, setBalance, showUnlocked, onChange: updateNavAvatar }); }
  if (page === 'u' && parts[1]) {
    let name = parts[1];
    try { name = decodeURIComponent(name); } catch { /* keep raw */ }
    titled(name.slice(0, 16));
    return renderPlayer(root, name, {
      state, ctx: pageCtx(), onChange: updateFriendsBadge,
      gameName, gameIcon: (id) => (GAME_BY_ID[id] ? GAME_BY_ID[id].icon : '🎲'),
    });
  }
  if (page === 'lottery') {
    document.title = 'Velvet Lottery · Velvet Casino Arcade';
    const cleanup = await renderLottery(root, { state, setBalance, trackRound });
    if (root.isConnected) state.cleanup = cleanup; else cleanup();
    return;
  }
  if (page === 'friends') {
    titled('Friends');
    const cleanup = await renderFriends(root, { state, ctx: pageCtx(), onChange: updateFriendsBadge });
    if (root.isConnected) state.cleanup = cleanup; else cleanup();
    return;
  }
  if (page === 'rewards') {
    titled('Rewards');
    return renderRewards(root, {
      state, setBalance, showUnlocked, trackRound, showProgress,
      onChange: () => { updateRewardsDot(); updateLevelChip(); },
      claimDaily,
    });
  }
  if (page === 'pass') {
    document.title = 'Season Pass · Velvet Casino Arcade';
    const cleanup = await renderPass(root, { state, setBalance, showUnlocked, onChange: () => { updateRewardsDot(); updateLevelChip(); updateNavAvatar(); } });
    if (root.isConnected) state.cleanup = cleanup; else cleanup();
    return;
  }
  if (page === 'hall') { titled('Hall of Fame'); return renderHall(root, { state }); }
  if (page === 'help') {
    document.title = 'Help center · Velvet Casino Arcade';
    return renderHelp(root, { state, tab: parts[1], games: GAMES, liveGames: LIVE_GAMES });
  }
  return renderLobby(root);
}

function syncSound() {
  const b = $('#sound-btn'), on = sound.enabled;
  b.innerHTML = icon(on ? 'sound' : 'mute');
  b.setAttribute('aria-pressed', on);
  b.dataset.tip = on ? 'Sound: on' : 'Sound: off';
}
function toggleSound() {
  const on = sound.toggle();
  syncSound();
  return on;
}

// ✨ button: animations on/off. Devices set to "reduce motion" start with them off, so ask once.
function syncMotion() {
  const on = !fx.reduced(), b = $('#motion-btn');
  b.classList.toggle('off', !on);
  b.setAttribute('aria-pressed', on);
  b.removeAttribute('title');
  b.dataset.tip = on ? 'Animations: on' : 'Animations: off';
}
function setMotionOn(on) { fx.setMotion(on); syncMotion(); }
function toggleMotion() {
  setMotionOn(fx.reduced());
  ui.toast(fx.reduced() ? 'Animations are off.' : 'Animations are on.', { icon: '✨' });
}

async function logout() {
  try { await api.post('/api/logout'); } catch { /* the cookie is cleared either way below */ }
  state.user = null;
  ui.closePopover();
  if (location.hash === '' || location.hash === '#/') render(); else location.hash = '#/';
}

// Which lobby shelves a game is on, for search ("Cards · Quick play").
function tags(id) {
  const names = FILTERS.filter(([k, , ids]) => k !== 'all' && ids && ids.includes(id)).map(([, label]) => label);
  return names.length ? names.join(' · ') : 'Game';
}
let motionAsked = false;
function askMotion() {
  if (motionAsked || fx.motionChosen() || !fx.deviceReduced()) return;
  motionAsked = true;
  ui.modal({
    icon: '✨', title: 'Turn on animations?',
    body: 'Your device is set to reduce motion, so spins, dice rolls and win effects are switched off here. You can change this any time from the menu under your avatar, or in Profile → Settings.',
    buttons: [{ label: 'Keep them off', value: 'off' }, { label: 'Turn on', cls: 'btn-primary', value: 'on' }],
    dismissable: false,
  }).then((v) => { fx.setMotion(v === 'on'); syncMotion(); });
}

// Opening a game from a tile: the picture grows out of the tile into the game's header.
let opener = null;
document.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('a.gc'); opener = t || null; });
function navigate() {
  const toGame = /^#\/play\//.test(location.hash) && state.user && !bannedShown;
  if (!toGame || !document.startViewTransition || fx.reduced() || document.hidden) { opener = null; return render(); }
  const from = opener && opener.isConnected && opener.querySelector('.gc-art');
  opener = null;
  if (from) from.style.viewTransitionName = 'game-art';
  const vt = document.startViewTransition(() => {
    if (from) from.style.viewTransitionName = '';
    render(); // games build their page synchronously
    const to = $('.gh-art');
    if (from && to) to.style.viewTransitionName = 'game-art';
  });
  vt.ready.catch(() => {});
  vt.finished.catch(() => {}).then(() => { const to = $('.gh-art'); if (to) to.style.viewTransitionName = ''; });
}

async function boot() {
  installArt();
  installSprites();
  fx.installTilt('.gc');
  fx.installRipple();
  $$('[data-icon]').forEach((x) => (x.innerHTML = icon(x.dataset.icon)));
  view.innerHTML = '<div class="spinner"></div>';
  try {
    state.config = await api.get('/api/config');
  } catch (e) {
    view.innerHTML = `<div class="panel"><h2>Can't reach the server</h2><p class="muted">${esc(e.message)}</p></div>`;
    return;
  }
  $$('[data-cur-name]').forEach((x) => (x.textContent = state.config.currencyName));
  $$('[data-year]').forEach((x) => (x.textContent = new Date().getFullYear()));
  initChat({ state, setBalance, showUnlocked, sendGift, gameName, isGame: (id) => !!GAME_BY_ID[id] });
  ui.installTips();
  initNotify({ state, claimDaily });
  initAccount({ state, toggleSound, setMotionOn, logout, sessionInfo, openPalette, titleName });
  initPalette({ state, games: GAMES, liveGames: LIVE_GAMES, openChat, claimDaily, toggleSound, setMotionOn, tags });
  initPeek({ state, gameName });
  $('#balance .coin').textContent = state.config.currencyShort;
  syncSound();
  $('#sound-btn').addEventListener('click', toggleSound);
  $('#motion-btn').addEventListener('click', toggleMotion);
  syncMotion();
  $('#daily-btn').addEventListener('click', claimDaily);
  $('#balance .coin').addEventListener('dblclick', toggleCoin);
  try {
    state.user = (await api.get('/api/me')).user;
    setBalance(state.user.balance, false);
    syncCoin();
  } catch (e) {
    state.user = null;
    if (e.data?.banned) { window.addEventListener('hashchange', render); return showBanned(e.data.banned); }
  }
  window.addEventListener('hashchange', navigate);
  await render();
  if (state.user?.welcome) setTimeout(() => seasonWelcome(state), 900);
  else if (state.user?.daily.available) setTimeout(() => ui.toast('Your daily reward is ready!', { icon: '🎁', type: 'gold', ms: 6000, action: { label: 'Claim now', run: claimDaily } }), 800);
}

boot();
