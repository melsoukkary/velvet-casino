// Notification center: the bell in the top bar.
// "Ready to claim" is worked out from your account every time it opens (daily reward, Season Pass
// rewards, tasks, the Bonus Wheel, rakeback, friend requests, a refill). Under it are the last 40
// things that happened to you (gifts, mentions, invites, results, achievements), kept on this device.
import { sound } from './sound.js';
import * as ui from './ui.js';
import { $, esc, fmt } from './ui.js';
import { icon } from './art.js';

const MAX = 40;
let app = null; // { state, claimDaily }
let items = [];
let owner = '';
let pop = null;
let fresh = new Set(); // ids that keep their "new" dot while the list is open

const storeKey = () => 'vc_notes_' + owner.toLowerCase();
function sync() {
  const u = app && app.state.user;
  if (!u) { owner = ''; items = []; return false; }
  if (owner !== u.username) {
    owner = u.username;
    try { items = JSON.parse(localStorage.getItem(storeKey())); } catch { items = null; }
    if (!Array.isArray(items)) items = [];
  }
  return true;
}
const save = () => { try { localStorage.setItem(storeKey(), JSON.stringify(items.slice(0, MAX))); } catch { /* storage full or blocked */ } };

// Text is plain; **double stars** make a part bold.
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const safeHref = (h) => (typeof h === 'string' && /^#\/[\w/%.-]*$/.test(h) ? h : '');

// Add one: note({ ic: 'gift', text: '**ana** sent you **500 VB**', href: '#/profile/history' }).
// act: 'chat' opens the live chat instead of a page.
export function note({ ic = 'info', text, href = '', act = '' }) {
  if (!sync() || !text) return;
  // With the list open it shows up right in front of you, so it counts as seen (it keeps its dot until closed).
  const showing = !!(pop && pop.el.isConnected && !pop.el.classList.contains('out'));
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  items.unshift({ id, t: Date.now(), ic, text: String(text).slice(0, 280), href: safeHref(href), act: act === 'chat' ? 'chat' : '', read: showing });
  if (items.length > MAX) items.length = MAX;
  if (showing) fresh.add(id);
  save();
  refreshBell();
  if (showing) draw(pop.el);
}

// Things waiting for you right now, from what the server last said about your account.
function readyList() {
  const u = app.state.user, cfg = app.state.config, cur = cfg.currencyShort, now = Date.now();
  const out = [];
  const d = u.daily || {};
  if (d.available || (d.nextAt && now >= d.nextAt)) out.push({ ic: 'gift', text: `Daily reward ready: **+${fmt(d.reward)} ${cur}**`, run: 'daily' });
  if (u.pass && u.pass.ready) out.push({ ic: 'pass', text: `**${fmt(u.pass.ready)}** Season Pass reward${u.pass.ready === 1 ? '' : 's'} to claim`, href: '#/pass' });
  if (u.tasksClaimable) out.push({ ic: 'check', text: 'Task rewards are ready to claim', href: '#/rewards' });
  const bw = u.bonusWheel;
  if (bw && (bw.free || now >= bw.nextAt)) out.push({ ic: 'rewards', text: 'Your free Bonus Wheel spin is ready', href: '#/rewards' });
  else if (bw && bw.extra > 0) out.push({ ic: 'rewards', text: `**${fmt(bw.extra)}** extra Bonus Wheel spin${bw.extra === 1 ? '' : 's'} to use`, href: '#/rewards' });
  if (u.vip && u.vip.cashback >= 1) out.push({ ic: 'scale', text: `Rakeback to claim: **${fmt(u.vip.cashback)} ${cur}**`, href: '#/rewards' });
  if (u.friendRequests) out.push({ ic: 'adduser', text: `**${fmt(u.friendRequests)}** friend request${u.friendRequests === 1 ? '' : 's'} waiting`, href: '#/friends' });
  const rf = u.refill;
  if (rf && u.balance < cfg.refill.threshold && now >= rf.nextAt) out.push({ ic: 'gift', text: `Free refill: **+${fmt(rf.amount)} ${cur}**`, href: '#/' });
  return out;
}

// The number on the bell: new notifications. A dot alone means something is ready to claim.
export function refreshBell() {
  const btn = $('#bell-btn'), badge = $('#bell-badge');
  if (!btn || !badge || !sync()) return;
  const unread = items.filter((x) => !x.read).length;
  const ready = readyList().length;
  badge.hidden = !unread && !ready;
  badge.classList.toggle('dot', !unread && !!ready);
  badge.textContent = unread ? (unread > 9 ? '9+' : String(unread)) : '';
  const parts = [unread && `${unread} new`, ready && `${ready} ready to claim`].filter(Boolean);
  btn.setAttribute('aria-label', 'Notifications' + (parts.length ? ` (${parts.join(', ')})` : ''));
  btn.dataset.tip = 'Notifications' + (parts.length ? ` · ${parts.join(' · ')}` : '');
}

function row(x, ready) {
  const isNew = !ready && (!x.read || fresh.has(x.id));
  const inner = `<span class="nt-ic ${ready ? 'ready' : ''}">${icon(x.ic)}</span><span class="nt-tx">${rich(x.text)}${ready ? '' : `<small>${ui.timeAgo(x.t)}</small>`}</span>${isNew ? '<i class="nt-new" aria-label="new"></i>' : ''}`;
  if (x.run === 'daily') return `<button type="button" class="nt-row" data-nt="daily">${inner}<span class="btn btn-sm btn-primary">Claim</span></button>`;
  if (x.act === 'chat') return `<button type="button" class="nt-row" data-open-chat>${inner}</button>`;
  const href = safeHref(x.href);
  return href ? `<a class="nt-row" href="${esc(href)}">${inner}${ready ? `<span class="nt-go">${icon('chevron')}</span>` : ''}</a>` : `<div class="nt-row">${inner}</div>`;
}

function draw(el) {
  const ready = readyList();
  const anyNew = fresh.size > 0 || items.some((x) => !x.read);
  el.innerHTML = `<div class="pop-head"><b>Notifications</b>${anyNew ? '<button type="button" class="linkish" data-nt="read">Mark all read</button>' : ''}</div>
    <div class="nt-body">
      ${ready.length ? `<div class="nt-sec">Ready to claim</div>${ready.map((x) => row(x, true)).join('')}` : ''}
      ${items.length ? `<div class="nt-sec">Recent</div>${items.map((x) => row(x, false)).join('')}`
        : ready.length ? '' : ui.emptyState({ ic: 'bell', title: "You're all caught up", text: 'Gifts, mentions, invites, results and achievements will show up here.' })}
    </div>
    ${items.length ? '<div class="pop-foot"><button type="button" class="linkish" data-nt="clear">Clear all</button></div>' : ''}`;
}

function open(btn) {
  sound.click();
  if (sync()) fresh = new Set(items.filter((x) => !x.read).map((x) => x.id));
  pop = ui.popover(btn, (el) => {
    draw(el);
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-nt], a.nt-row, [data-open-chat]');
      if (!b) return;
      const what = b.dataset.nt;
      if (what === 'read') { items.forEach((x) => { x.read = true; }); fresh.clear(); save(); refreshBell(); draw(el); return; }
      if (what === 'clear') { items = []; fresh.clear(); save(); refreshBell(); draw(el); return; }
      if (pop) pop.close();
      if (what === 'daily') await app.claimDaily();
    });
  }, { cls: 'nt-pop', label: 'Notifications' });
  if (!pop) return;
  // Opening the list counts as seeing everything in it (the dots stay until it's closed).
  if (items.some((x) => !x.read)) { items.forEach((x) => { x.read = true; }); save(); }
  refreshBell();
}

export function initNotify(ctx) {
  app = ctx;
  const btn = $('#bell-btn');
  btn.addEventListener('click', () => open(btn));
  setInterval(refreshBell, 60000); // timers run out on their own (the wheel, the daily reward)
}
