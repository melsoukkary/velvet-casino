// Search everything: Ctrl K (⌘K on a Mac), "/" or the search button. Games, pages, your friends,
// any player by username, and a few quick actions. Arrow keys move, Enter opens, Esc closes.
import { api } from './api.js';
import { sound } from './sound.js';
import * as fx from './fx.js';
import * as ui from './ui.js';
import { $, $$, esc, html } from './ui.js';
import { art, artColors, icon } from './art.js';

let app = null; // { state, games, liveGames, openChat, claimDaily, toggleSound, setMotionOn, tags }
let el = null;
let friends = null; // { at, list }
let results = [];
let sel = 0;

const PAGES = [
  ['Lobby', '#/', 'lobby', 'home games'], ['Season Pass', '#/pass', 'pass', 'tiers xp rewards gold'], ['Rewards', '#/rewards', 'rewards', 'tasks quests bonus wheel daily rakeback vip'],
  ['Friends', '#/friends', 'friends', 'add invite duel'], ['Shop', '#/shop', 'shop', 'frames colors titles avatars cosmetics'], ['Leaderboard', '#/leaderboard', 'trophy', 'top players rank'],
  ['Hall of Fame', '#/hall', 'crown', 'season 1 winners'], ['Velvet Lottery', '#/lottery', 'flag', 'tickets pot draw'],
  ['Profile: statistics', '#/profile/stats', 'chart', 'stats net result'], ['Profile: achievements', '#/profile/achievements', 'medal', 'badges'],
  ['Profile: history', '#/profile/history', 'clock', 'rounds bets'], ['Settings', '#/profile/settings', 'sliders', 'sound volume animations password avatar break reminders'],
  ['Help: how to play', '#/help/games', 'info', 'rules'], ['Help: odds & fair play', '#/help/odds', 'scale', 'rtp return'], ['Help: questions', '#/help/faq', 'info', 'faq'], ['Help: play smart', '#/help/smart', 'shield', 'breaks safety'],
];

function score(label, keys, q) {
  const n = label.toLowerCase();
  if (n === q) return 100;
  if (n.startsWith(q)) return 80;
  if (n.split(/[\s:'&-]+/).some((w) => w.startsWith(q))) return 60;
  if (n.includes(q)) return 40;
  return keys && keys.toLowerCase().includes(q) ? 20 : 0;
}

function build(qRaw) {
  const q = qRaw.trim().toLowerCase();
  const u = app.state.user;
  const groups = [];
  const games = [...app.games, ...app.liveGames].map((g) => ({ kind: 'Games', label: g.name, sub: app.tags(g.id), href: '#/play/' + g.id, art: g.id, keys: g.desc + ' ' + app.tags(g.id) }));
  const pages = PAGES.filter(([, href]) => href !== '#/admin').map(([label, href, ic, keys]) => ({ kind: 'Pages', label, href, ic, keys }));
  if (u.isAdmin) pages.push({ kind: 'Pages', label: 'Admin panel', href: '#/admin', ic: 'shield', keys: 'ban moderation players' });
  const actions = [{ kind: 'Actions', label: 'Open the live chat', ic: 'chat', run: () => app.openChat(), keys: 'talk message' }];
  if (u.daily.available) actions.push({ kind: 'Actions', label: 'Claim the daily reward', ic: 'gift', run: () => app.claimDaily(), keys: 'free bonus' });
  actions.push({ kind: 'Actions', label: `Turn sound ${sound.enabled ? 'off' : 'on'}`, ic: sound.enabled ? 'mute' : 'sound', run: () => app.toggleSound(), keys: 'mute audio volume' });
  actions.push({ kind: 'Actions', label: `Turn animations ${fx.reduced() ? 'on' : 'off'}`, ic: 'motion', run: () => app.setMotionOn(fx.reduced()), keys: 'motion effects' });
  const people = (friends ? friends.list : []).map((f) => ({ kind: 'Friends', label: f.username, sub: f.online ? 'Online now' : 'Offline', href: '#/u/' + encodeURIComponent(f.username), avatar: f.avatar, online: f.online }));

  if (!q) {
    const recent = (u.recent || []).map((id) => games.find((g) => g.href === '#/play/' + id)).filter(Boolean).slice(0, 4);
    if (recent.length) groups.push(['Jump back in', recent]);
    groups.push(['Pages', pages.slice(0, 6)]);
    groups.push(['Actions', actions]);
    return groups;
  }
  const pick = (list, n) => list.map((x) => ({ x, s: score(x.label, x.keys, q) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map((r) => r.x);
  const g = pick(games, 7), p = pick(pages, 5), f = pick(people, 5), a = pick(actions, 3);
  if (g.length) groups.push(['Games', g]);
  if (f.length) groups.push(['Friends', f]);
  if (/^[a-z0-9_]{3,16}$/i.test(q.trim()) && !f.some((x) => x.label.toLowerCase() === q)) {
    groups.push(['Players', [{ kind: 'Players', label: `Find player “${qRaw.trim()}”`, sub: 'Open their profile', href: '#/u/' + encodeURIComponent(qRaw.trim()), ic: 'user' }]]);
  }
  if (p.length) groups.push(['Pages', p]);
  if (a.length) groups.push(['Actions', a]);
  return groups;
}

function lead(x) {
  if (x.art) return `<span class="pal-art" style="${artColors(x.art)}">${art(x.art)}</span>`;
  if (x.avatar) return `<span class="pal-av">${esc(x.avatar)}${x.online ? '<i></i>' : ''}</span>`;
  return `<span class="pal-ic">${icon(x.ic || 'search')}</span>`;
}

function render(q) {
  const groups = build(q);
  results = groups.flatMap(([, list]) => list);
  sel = Math.min(sel, Math.max(0, results.length - 1));
  let i = 0;
  $('.pal-list', el).innerHTML = results.length ? groups.map(([name, list]) => `<div class="pal-sec">${esc(name)}</div>${list.map((x) => {
    const n = i++;
    return `<div class="pal-row ${n === sel ? 'on' : ''}" role="option" id="pal-${n}" data-i="${n}" aria-selected="${n === sel}">${lead(x)}<span class="pal-tx"><b>${esc(x.label)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span><span class="pal-go">${icon('chevron')}</span></div>`;
  }).join('')}`).join('') : ui.emptyState({ ic: 'search', title: 'Nothing found', text: 'Try a game name like “crash”, a page like “shop”, or a player’s username.' });
  $('.pal-in input', el).setAttribute('aria-activedescendant', results.length ? 'pal-' + sel : '');
}

function move(d) {
  if (!results.length) return;
  sel = (sel + d + results.length) % results.length;
  $$('.pal-row', el).forEach((r) => { const on = Number(r.dataset.i) === sel; r.classList.toggle('on', on); r.setAttribute('aria-selected', on); if (on) r.scrollIntoView({ block: 'nearest' }); });
  $('.pal-in input', el).setAttribute('aria-activedescendant', 'pal-' + sel);
}

function go(i) {
  const x = results[i];
  if (!x) return;
  close();
  sound.click();
  if (x.run) x.run();
  else if (location.hash === x.href) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = x.href;
}

function close() {
  if (!el) return;
  const box = el;
  el = null;
  document.body.classList.remove('pal-open');
  if (fx.reduced()) box.remove(); else { box.classList.add('out'); setTimeout(() => box.remove(), 160); }
}

export function openPalette() {
  if (!app || !app.state.user || el) return;
  if ($('.modal-backdrop')) return;
  ui.closePopover();
  el = html(`<div class="pal-back"><div class="pal" role="dialog" aria-modal="true" aria-label="Search">
    <label class="pal-in">${icon('search')}<input type="text" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list" placeholder="Search games, pages, friends or players" autocomplete="off" spellcheck="false" maxlength="40"><kbd>Esc</kbd></label>
    <div class="pal-list" id="pal-list" role="listbox"></div>
    <div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div></div></div>`);
  document.body.append(el);
  document.body.classList.add('pal-open');
  const input = $('input', el);
  sel = 0;
  render('');
  input.focus();
  input.addEventListener('input', () => { sel = 0; render(input.value); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); go(sel); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') e.preventDefault();
  });
  el.addEventListener('pointerdown', (e) => { if (e.target === e.currentTarget) close(); });
  el.addEventListener('click', (e) => { const r = e.target.closest('.pal-row'); if (r) go(Number(r.dataset.i)); });
  el.addEventListener('pointermove', (e) => {
    const r = e.target.closest('.pal-row');
    if (!r || Number(r.dataset.i) === sel) return;
    sel = Number(r.dataset.i);
    $$('.pal-row', el).forEach((x) => { const on = x === r; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); });
  });
  // Your friends, for searching by name (refreshed at most once a minute).
  if (!friends || Date.now() - friends.at > 60000) {
    api.get('/api/friends', { bg: true }).then((d) => { friends = { at: Date.now(), list: d.friends || [] }; if (el && input.value.trim()) render(input.value); }).catch(() => {});
  }
}

export function initPalette(ctx) {
  app = ctx;
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      if (!app.state.user) return;
      e.preventDefault();
      if (el) close(); else openPalette();
      return;
    }
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !el) {
      const t = e.target;
      if (t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (!app.state.user || $('.modal-backdrop')) return;
      e.preventDefault();
      openPalette();
    }
  });
  const btn = $('#search-btn');
  if (btn) {
    $('.sb-key', btn).textContent = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl K';
    btn.addEventListener('click', () => { sound.click(); openPalette(); });
  }
  addEventListener('hashchange', close);
}
