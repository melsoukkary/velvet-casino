// Profile previews: point at a player's name anywhere (leaderboard, chat, friends, big wins) and a
// small card shows who they are: look, tier, online, and a few stats. Mouse only; a tap still
// opens the full profile. Each player is fetched at most once a minute.
import { api } from './api.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';
import { icon } from './art.js';

let app = null; // { state, gameName }
const cache = new Map(); // lower-case name -> { at, p }
let card = null, target = null, showT = 0, hideT = 0;

const nameOf = (a) => {
  const m = /^#\/u\/(.+)$/.exec(a.getAttribute('href') || '');
  if (!m) return '';
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
};

async function load(name) {
  const k = name.toLowerCase();
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < 60000) return hit.p;
  const { player } = await api.get('/api/player?u=' + encodeURIComponent(name), { bg: true });
  cache.set(k, { at: Date.now(), p: player });
  if (cache.size > 80) cache.delete(cache.keys().next().value);
  return player;
}

function draw(p) {
  const s = p.stats, cur = app.state.config.currencyShort;
  const rate = s.rounds ? Math.round((s.wins / s.rounds) * 100) : 0;
  const rel = { self: 'This is you', friend: 'Friends', incoming: 'Sent you a friend request', outgoing: 'Friend request sent' }[p.relation] || '';
  return `<div class="pk-top"><span class="wav big ${ui.frameClass(p.frame)}">${esc(p.avatar)}</span>
      <div class="pk-id">${ui.who(p, { avatar: false, link: false, title: true })}
        <div class="pk-sub"><em class="lvl">Tier ${fmt(p.level)}${p.gold ? ' · Gold' : ''}</em>${p.online ? '<span class="pk-on">Online</span>' : '<span class="muted">Offline</span>'}</div></div></div>
    <div class="pk-stats"><div><b>${fmt(s.rounds)}</b><span>Rounds</span></div><div><b>${rate}%</b><span>Win rate</span></div><div><b class="gold">${fmt(s.biggestWin)}</b><span>Biggest win</span></div></div>
    <div class="pk-foot">${p.favoriteGame ? `<span>${icon('star')}Plays ${esc(app.gameName(p.favoriteGame))} most</span>` : ''}<span>${icon('medal')}${fmt(p.achievements.length)} achievements</span>${rel ? `<span>${icon('friends')}${esc(rel)}</span>` : ''}</div>
    <a class="pk-open" href="#/u/${encodeURIComponent(p.username)}">View profile ${icon('chevron')}</a>`;
}

function place(a) {
  const r = a.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
  let top = r.bottom + 8;
  if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 8);
  card.style.left = Math.min(innerWidth - w - 8, Math.max(8, r.left)) + 'px';
  card.style.top = top + 'px';
}

function hide() {
  clearTimeout(showT); clearTimeout(hideT);
  target = null;
  if (card) { card.remove(); card = null; }
}

async function show(a) {
  const name = nameOf(a);
  if (!name || !app.state.user) return;
  let p;
  try { p = await load(name); } catch { return; }
  if (target !== a || !a.isConnected) return;
  if (card) card.remove();
  card = html(`<div class="peek" role="tooltip">${draw(p)}</div>`);
  card.addEventListener('pointerenter', () => clearTimeout(hideT));
  card.addEventListener('pointerleave', () => { hideT = setTimeout(hide, 180); });
  document.body.append(card);
  place(a);
  requestAnimationFrame(() => card && card.classList.add('in'));
}

export function initPeek(ctx) {
  app = ctx;
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const a = e.target.closest && e.target.closest('a.who[href^="#/u/"], a.f-av[href^="#/u/"]');
    if (!a) return;
    if (a === target) { clearTimeout(hideT); return; }
    // Not on that player's own profile page: everything is already there.
    if (location.hash === a.getAttribute('href')) return;
    hide();
    target = a;
    showT = setTimeout(() => show(a), 450);
  });
  document.addEventListener('pointerout', (e) => {
    const a = e.target.closest && e.target.closest('a.who, a.f-av');
    if (!a || a !== target || (e.relatedTarget && a.contains(e.relatedTarget))) return;
    clearTimeout(showT);
    hideT = setTimeout(hide, 180);
  });
  addEventListener('scroll', hide, { passive: true, capture: true });
  addEventListener('hashchange', hide);
  document.addEventListener('pointerdown', (e) => { if (card && !card.contains(e.target)) hide(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
}
