import { sound } from './sound.js';
import * as fx from './fx.js';
import { art, artColors, icon } from './art.js';
import { cardFace, suitPip } from './sprites.js';

export const { confetti } = fx;

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n) => Math.floor((Number(n) || 0) + 1e-7).toLocaleString('en-US');
export const fmtSigned = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A player's avatar (with shop frame) and name (with shop color), linking to their profile.
// `level` adds their Season Pass tier, `title` their title.
const cls = (prefix, id) => (id ? `${prefix} ${prefix}-${String(id).replace(/^[a-z]+_/, '').replace(/[^a-z0-9-]/g, '')}` : '');
export const frameClass = (frame) => cls('fr', frame);
export const colorClass = (color) => cls('nc', color);
export const titleTag = (t, big = false) => (t ? `<em class="ttl ${/^Season \d/.test(t) ? 'hall' : ''} ${big ? 'big' : ''}">${esc(t)}</em>` : '');
export function who(p, { link = true, avatar = true, level = false, title = false } = {}) {
  if (!p) return '';
  const av = avatar ? `<span class="wav ${frameClass(p.frame)}">${esc(p.avatar)}</span>` : '';
  const nm = `<b class="${colorClass(p.color)}">${esc(p.username)}</b>`;
  const tt = title && p.title ? ' ' + titleTag(p.title) : '';
  const lv = level && p.level ? ` <em class="lvl">Tier ${p.level}</em>` : '';
  const inner = `${av}${nm}`;
  return (link && p.level !== 0 ? `<a class="who" href="#/u/${encodeURIComponent(p.username)}">${inner}</a>` : `<span class="who">${inner}</span>`) + tt + lv;
}

export function html(str) {
  const t = document.createElement('template');
  t.innerHTML = str.trim();
  return t.content.firstElementChild;
}

// Drawn icons in place of emoji in messages and dialogs. Anything not listed (a player's avatar,
// an achievement badge) is shown as it is.
const coinGlyph = '<img src="/vb.svg" alt="">';
const GLYPHS = {
  '🪙': () => coinGlyph, '💰': () => coinGlyph, '💸': () => coinGlyph, '🎁': () => icon('gift'), '⭐': () => icon('rewards'), '✨': () => icon('motion'), '🎉': () => icon('motion'),
  '✅': () => icon('check'), '⚠️': () => icon('warn'), '⏰': () => icon('clock'), '⏳': () => icon('clock'), '↩️': () => icon('undo'), '👥': () => icon('friends'), '📨': () => icon('mail'),
  '🔒': () => icon('lock'), '⛔': () => icon('ban'), '🛍️': () => icon('shop'), '🔥': () => icon('flame'), '❄️': () => icon('pass'), '🎡': () => art('wheel'), '⚔️': () => art('duel'), '🏟️': () => art('sports'), '🎯': () => art('limbo'), '🎟️': () => art('lottery'),
  '☔': () => icon('rain'), '💬': () => icon('chat'), '📌': () => icon('pin'), 'ℹ️': () => icon('info'), '⚖️': () => icon('scale'),
};
const GLYPH_TONE = { '✅': 'ok', '⚠️': 'warn', '⛔': 'stop' };
export const glyph = (e) => (GLYPHS[e] ? `<span class="glyph ${GLYPH_TONE[e] || ''}" aria-hidden="true">${GLYPHS[e]()}</span>` : e);

// --------------------------------- Toasts ------------------------------------
export function toast(msg, { icon: mark = 'ℹ️', type = '', ms = 3500 } = {}) {
  const el = html(`<div class="toast ${type}"><span class="ti">${glyph(mark)}</span><div>${msg}</div></div>`);
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, ms);
}
export const toastError = (e) => toast(esc(e.message || e), { icon: '⚠️', type: 'error' });

// --------------------------------- Modal -------------------------------------
// `collect(box)` (optional) reads form values: the promise then resolves to { value, data }.
export function modal({ icon: mark = '', title = '', body = '', buttons = [{ label: 'OK', cls: 'btn-primary' }], dismissable = true, onOpen = null, collect = null }) {
  return new Promise((resolve) => {
    const root = $('#modal-root');
    const el = html(`<div class="modal-backdrop"><div class="modal panel" role="dialog" aria-modal="true">
      ${mark ? `<div class="big">${glyph(mark)}</div>` : ''}<h2>${title}</h2><div>${body}</div><div class="actions"></div></div></div>`);
    const close = (v) => { const data = collect ? collect(el) : undefined; if (fx.reduced()) el.remove(); else { el.classList.add('out'); setTimeout(() => el.remove(), 190); } resolve(collect ? { value: v, data } : v); };
    if (onOpen) setTimeout(() => onOpen(el));
    buttons.forEach((b, i) => {
      const btn = html(`<button class="btn ${b.cls || ''}">${b.label}</button>`);
      btn.onclick = () => close(b.value ?? i);
      $('.actions', el).append(btn);
    });
    if (dismissable) el.addEventListener('click', (e) => { if (e.target === el) close(null); });
    root.append(el);
    $('.actions .btn', el)?.focus();
  });
}

// ------------------------------- Game shell ----------------------------------
export function gameShell(container, game, { felt = false } = {}) {
  const el = html(`<div>
    <div class="game-head">
      <a class="back" href="#/" aria-label="Back to lobby">${icon('back')}</a>
      <span class="gh-art" style="${artColors(game.id)}">${art(game.id)}</span>
      <div><h1>${game.name}</h1><div class="sub">${game.desc}</div></div>
    </div>
    <div class="game-layout">
      <aside class="panel controls"></aside>
      <section class="stage ${felt ? 'felt' : ''}" data-game="${game.id}" style="${artColors(game.id)}"><div class="result-banner"></div><i class="lamp" aria-hidden="true"></i></section>
    </div></div>`);
  container.append(el);
  if (!['fish', 'penalty', 'sports'].includes(game.id)) fx.ambience($('.stage', el), felt ? '#ffe9b0' : '#ffcf80');
  return { controls: $('.controls', el), stage: $('.stage', el), banner: $('.result-banner', el) };
}

export function showBanner(banner, res, cur, extra = '') {
  if (!banner.isConnected) return;
  clearTimeout(banner._t);
  const profit = res.payout - res.bet;
  const stage = banner.closest('.stage');
  const won = res.payout > 0 && profit >= 0;
  banner.className = 'result-banner' + (won ? (profit > 0 ? ' gain' : '') : ' lose');
  if (won) {
    banner.innerHTML = profit > 0
      ? `<span class="gold">+${fmt(profit)} ${cur}</span><small>${res.mult}x ${extra}</small>`
      : `Push<small>Bet returned ${extra}</small>`;
  } else {
    banner.innerHTML = res.payout > 0 ? `<span class="loss">−${fmt(-profit)} ${cur}</span><small>${extra || `returned ${fmt(res.payout)}`}</small>` : `<span class="loss">No win</span><small>${extra || `−${fmt(res.bet)} ${cur}`}</small>`;
  }
  void banner.offsetWidth; // restart the entrance even when rounds come quickly
  banner.classList.add('show');
  // A glow around the whole table in the colour of the result.
  if (stage) { stage.classList.remove('fx-win', 'fx-lose'); if (profit) fx.replay(stage, profit > 0 ? 'fx-win' : 'fx-lose', 1100); }
  banner._t = setTimeout(() => banner.classList.remove('show'), 2100);
}

// Play the right sound/effects for a finished round.
export function celebrate(res) {
  if (!res || !res.done) return;
  if (res.payout > res.bet) {
    $('.stage')?._rush?.();
    fx.coinsToBalance($('.stage'), Math.min(22, 5 + Math.round(res.mult * 1.5)));
    if (res.mult >= 10) { sound.bigWin(); confetti(160); bigWin(res); } else { sound.win(); if (res.mult >= 3) confetti(90); }
  } else if (res.payout < res.bet) sound.lose();
}

// Full-screen "BIG WIN" moment: the title drops in letter by letter, the amount counts up, and the
// title climbs through the tiers it passes. It never blocks clicks, so play can continue.
let bigWinEl = null;
const letters = (t) => [...t].map((c, i) => `<i style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</i>`).join('');
export function bigWin(res) {
  if (bigWinEl) bigWinEl.remove();
  const profit = Math.max(0, res.payout - res.bet);
  const titles = ['Big Win', 'Mega Win', 'Legendary Win'];
  const tier = res.mult >= 100 ? 2 : res.mult >= 50 ? 1 : 0;
  const el = html(`<div class="bigwin t0" role="status"><div class="bw-rays"></div><div class="bw-rays two"></div><div class="bw-halo"></div>
    <div class="bw-box"><div class="bw-title" aria-label="${titles[tier]}">${letters(titles[0])}</div><div class="bw-amt">+<span>0</span></div><div class="bw-mult">${Math.floor(res.mult * 100) / 100}x your bet</div></div></div>`);
  document.body.append(el);
  bigWinEl = el;
  const title = $('.bw-title', el);
  const span = $('.bw-amt span', el);
  const dur = 1700 + tier * 900;
  let shown = 0;
  const cx = innerWidth / 2, cy = innerHeight * 0.46;
  const slam = (k) => {
    fx.burst(cx, cy, { n: 70, speed: 1000 * k, size: 5, life: 1 });
    fx.burst(cx, cy, { n: 40, kind: 'glow', speed: 620 * k, size: 5, gravity: -40, drag: 1.8, life: 1.7 });
    fx.ring(cx, cy, { r: 460 * k, w: 16, life: 0.75 });
    fx.ring(cx, cy, { r: 320 * k, w: 6, life: 0.95, color: '#fff2b3', wait: 0.08 });
  };
  fx.coinFountain(56 + tier * 45, 1.1 + tier * 0.7);
  slam(1);
  let tick = 0;
  fx.tween(dur, (e, k) => {
    span.textContent = fmt(Math.round(profit * e));
    const now = performance.now();
    if (k < 1 && now - tick > 75 && el.isConnected) { tick = now; sound.count(k); }
    const t = Math.min(tier, Math.floor(k * (tier + 1)));
    if (t > shown) { // step up to the next title with a fresh slam
      shown = t;
      title.innerHTML = letters(titles[t]);
      el.className = 'bigwin t' + t;
      if (el.isConnected) { slam(1 + t * 0.2); sound.tier(t); }
    }
  }).then(() => fx.replay($('.bw-amt', el), 'slam'));
  const close = () => {
    if (!el.isConnected) return;
    el.classList.add('out');
    setTimeout(() => el.remove(), 350);
    if (bigWinEl === el) bigWinEl = null;
  };
  setTimeout(close, dur + 1500);
}

// Replace a list's HTML, animating only rows that weren't there before.
// Rows are matched by their data-key.
export function swapList(el, markup) {
  if (!el || (el._markup === markup && el._first === el.firstChild)) return;
  const seen = new Set($$('[data-key]', el).map((c) => c.dataset.key));
  el.innerHTML = markup;
  $$('[data-key]', el).forEach((c) => { if (seen.has(c.dataset.key)) c.classList.add('still'); });
  el._markup = markup;
  el._first = el.firstChild;
}

// ------------------------------- Bet control ---------------------------------
export function betControl(gameId, ctx, { label = 'Bet amount' } = {}) {
  const key = 'vc_bet_' + gameId;
  const initial = Math.max(ctx.config.minBet, Number(localStorage.getItem(key)) || 100);
  const el = html(`<label class="field"><span>${label} <em class="muted" style="font-style:normal">${ctx.cur}</em></span>
    <div class="bet-box">
      <input type="number" inputmode="numeric" min="${ctx.config.minBet}" max="${ctx.config.maxBet}" step="1" value="${initial}" aria-label="${label}">
      <button type="button" data-a="half">½</button><button type="button" data-a="double">2×</button><button type="button" data-a="max">MAX</button>
    </div></label>`);
  const input = $('input', el);
  const clamp = (v) => Math.max(ctx.config.minBet, Math.min(ctx.config.maxBet, Math.floor(Number(v) || 0)));
  const set = (v) => { input.value = clamp(v); localStorage.setItem(key, input.value); el.dispatchEvent(new Event('change')); };
  el.addEventListener('click', (e) => {
    const a = e.target.dataset.a;
    if (!a) return;
    sound.click();
    const v = clamp(input.value);
    if (a === 'half') set(Math.max(ctx.config.minBet, Math.floor(v / 2)));
    if (a === 'double') set(Math.min(v * 2, Math.max(ctx.config.minBet, ctx.balance())));
    if (a === 'max') set(Math.max(ctx.config.minBet, Math.min(ctx.config.maxBet, ctx.balance())));
  });
  input.addEventListener('change', () => { input.value = clamp(input.value); localStorage.setItem(key, input.value); });
  return {
    el,
    get: () => clamp(input.value),
    set,
    disable(b) { input.disabled = b; $$('button', el).forEach((x) => (x.disabled = b)); },
  };
}

// ---------------------------------- Cards ------------------------------------
const RANKS = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
const SUITS = ['♠', '♥', '♦', '♣'];
export function cardEl(c, { flip = false, delay = 0 } = {}) {
  let el;
  if (!c) el = html(`<div class="card back"></div>`);
  else {
    const r = RANKS[c.r] || c.r;
    const corner = `${r}<small>${suitPip(c.s)}</small>`;
    el = html(`<div class="card ${c.s === 1 || c.s === 2 ? 'red' : ''} ${c.r > 10 ? 'court' : ''} ${flip ? 'flip' : ''}" role="img" aria-label="${cardText(c)}"><div class="tl">${corner}</div>${cardFace(c.r, c.s)}<div class="tl br">${corner}</div></div>`);
  }
  if (delay) el.style.setProperty('--d', `${delay}ms`);
  el.addEventListener('animationend', (e) => { if (e.target === el && !e.pseudoElement) el.classList.add('dealt'); });
  return el;
}
export const cardText = (c) => (RANKS[c.r] || c.r) + SUITS[c.s];

export function pill(container, text, cls = '', max = 12) {
  container.prepend(html(`<span class="pill ${cls}">${text}</span>`));
  while (container.children.length > max) container.lastElementChild.remove();
}

export function timeAgo(t) {
  const s = Math.floor((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function countdown(ts) {
  const s = Math.max(0, Math.floor((ts - Date.now()) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
}
