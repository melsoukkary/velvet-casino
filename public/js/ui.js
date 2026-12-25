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
// At most four on screen (the oldest makes room). Pointing at one keeps it; × closes it.
// action: { label, run } adds a button to the toast (it closes the toast, then runs).
export function toast(msg, { icon: mark = 'ℹ️', type = '', ms = 3500, action = null } = {}) {
  const box = $('#toasts');
  const el = html(`<div class="toast ${type}"><span class="ti">${glyph(mark)}</span><div class="tb">${msg}${action ? ` <button type="button" class="t-act">${esc(action.label)}</button>` : ''}</div>
    <button type="button" class="tx" aria-label="Dismiss">${icon('close')}</button><i class="tt" style="animation-duration:${ms}ms"></i></div>`);
  box.append(el);
  while (box.children.length > 4) box.firstElementChild.remove();
  let left = ms, started = Date.now(), timer = 0;
  const out = () => { clearTimeout(timer); if (el.classList.contains('out')) return; el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  const run = () => { started = Date.now(); clearTimeout(timer); timer = setTimeout(out, Math.max(500, left)); };
  el.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(timer); left -= Date.now() - started; el.classList.add('hold'); });
  el.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse') return; el.classList.remove('hold'); run(); });
  $('.tx', el).addEventListener('click', out);
  el.addEventListener('click', (e) => { if (e.target.closest('a, [data-open-chat]')) out(); });
  if (action) $('.t-act', el).addEventListener('click', () => { out(); action.run(); });
  run();
}
export const toastError = (e) => toast(esc(e.message || e), { icon: '⚠️', type: 'error' });

// --------------------------------- Modal -------------------------------------
// `collect(box)` (optional) reads form values: the promise then resolves to { value, data }.
// Esc closes a dismissable dialog, Tab stays inside it, and focus goes back where it was.
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
export function modal({ icon: mark = '', title = '', body = '', buttons = [{ label: 'OK', cls: 'btn-primary' }], dismissable = true, onOpen = null, collect = null }) {
  return new Promise((resolve) => {
    const root = $('#modal-root');
    const id = 'mt' + Math.random().toString(36).slice(2, 9);
    const el = html(`<div class="modal-backdrop"><div class="modal panel" role="dialog" aria-modal="true" aria-labelledby="${id}">
      ${dismissable ? `<button type="button" class="mx" aria-label="Close">${icon('close')}</button>` : ''}
      ${mark ? `<div class="big">${glyph(mark)}</div>` : ''}<h2 id="${id}">${title}</h2><div>${body}</div><div class="actions"></div></div></div>`);
    const before = document.activeElement;
    let done = false;
    const onKey = (e) => {
      if (done || root.lastElementChild !== el) return; // only the dialog on top
      if (e.key === 'Escape') { if (dismissable) { e.preventDefault(); e.stopPropagation(); close(null); } return; }
      if (e.key !== 'Tab') return;
      const f = $$(FOCUSABLE, el).filter((x) => !x.disabled && x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); } else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    function close(v) {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey, true);
      const data = collect ? collect(el) : undefined;
      if (fx.reduced()) el.remove(); else { el.classList.add('out'); setTimeout(() => el.remove(), 190); }
      if (before && before.isConnected && typeof before.focus === 'function' && !$$('.modal-backdrop:not(.out)', root).length) before.focus({ preventScroll: true });
      resolve(collect ? { value: v, data } : v);
    }
    if (onOpen) setTimeout(() => onOpen(el));
    buttons.forEach((b, i) => {
      const btn = html(`<button class="btn ${b.cls || ''}">${b.label}</button>`);
      btn.onclick = () => close(b.value ?? i);
      $('.actions', el).append(btn);
    });
    if (dismissable) {
      el.addEventListener('click', (e) => { if (e.target === el) close(null); });
      $('.mx', el).addEventListener('click', () => close(null));
    }
    document.addEventListener('keydown', onKey, true);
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

// ------------------------------- Page parts -----------------------------------
// The same heading at the top of every page: an icon, the title, a line under it and buttons.
export const pageHead = ({ ic = '', title, sub = '', actions = '' }) => `<header class="page-head">${ic ? `<span class="ph-ic">${icon(ic)}</span>` : ''}
  <div class="ph-t"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="ph-a">${actions}</div>` : ''}</header>`;

// Grey placeholders in the shape of what's loading.
export function skeleton(kind = 'table', n = 6) {
  const busy = 'aria-busy="true" aria-label="Loading"';
  if (kind === 'cards') return `<div class="sk-grid" ${busy}>${'<div class="sk sk-card"></div>'.repeat(n)}</div>`;
  if (kind === 'block') return `<div class="sk sk-block" ${busy}></div>`;
  if (kind === 'kpis') return `<div class="sk-kpis" ${busy}>${'<div class="sk sk-kpi"></div>'.repeat(n)}</div>`;
  return `<div class="sk-list" ${busy}>${Array.from({ length: n }, (_, i) => `<div class="sk-row"><span class="sk sk-av"></span><span class="sk sk-line" style="width:${62 - ((i * 13) % 30)}%"></span><span class="sk sk-line sk-short"></span></div>`).join('')}</div>`;
}

// Nothing to show yet: an icon, a title, a line of text and (optionally) a button.
export const emptyState = ({ ic = 'info', title = '', text = '', action = '' }) => `<div class="empty"><span class="e-ic">${icon(ic)}</span>${title ? `<h3>${title}</h3>` : ''}${text ? `<p>${text}</p>` : ''}${action}</div>`;

// Loading failed: says why, with a button to try again.
export function errorState(el, e, retry) {
  el.innerHTML = `<div class="empty err" role="alert"><span class="e-ic">${icon('warn')}</span><h3>This didn't load</h3><p>${esc((e && e.message) || e || 'Something went wrong.')}</p>${retry ? '<button type="button" class="btn btn-sm" data-retry>Try again</button>' : ''}</div>`;
  if (retry) $('[data-retry]', el).addEventListener('click', retry);
}

// Figures in stat tiles shrink to fit their tile instead of spilling out (very long numbers on
// phones). Text doesn't scale in exact proportion to its size, so it measures again after each step.
export function fitStats(root = document) {
  const range = document.createRange();
  const need = (v) => { range.selectNodeContents(v); return range.getBoundingClientRect().width; };
  for (const v of $$('.stat .v, .day-grid b', root)) {
    v.style.fontSize = '';
    const room = v.getBoundingClientRect().width;
    let size = parseFloat(getComputedStyle(v).fontSize);
    for (let i = 0, w = need(v); i < 8 && room > 0 && w > room; i++, w = need(v)) {
      size = Math.floor(size * Math.min(room / w, 0.97) * 10) / 10;
      v.style.fontSize = size + 'px';
    }
  }
}

// Numbers that count up when a page opens: <b data-count="1234" data-suffix="%" data-dec="1" data-signed>.
// Their tiles are fitted first, while they still show the final figures.
const fmtNum = (v, dec) => (dec ? Number(v).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : fmt(v));
export function countUp(root = document) {
  fitStats(root);
  for (const el of $$('[data-count]', root)) {
    const to = Number(el.dataset.count);
    const dec = Number(el.dataset.dec || 0);
    const signed = 'signed' in el.dataset;
    const suffix = el.dataset.suffix || '';
    const show = (v) => { el.textContent = (signed ? (to > 0 ? '+' : to < 0 ? '−' : '') : '') + fmtNum(signed ? Math.abs(v) : v, dec) + suffix; };
    el.removeAttribute('data-count');
    if (!Number.isFinite(to)) continue;
    if (fx.reduced() || Math.abs(to) < 2) { show(to); continue; }
    show(0);
    fx.tween(800, (e) => show(to * e));
  }
}

// Tabs with a bar that slides to the one picked. items: [[key, label, icon?]].
export const tabsHtml = (items, active, { label = '', cls = '' } = {}) => `<div class="ptabs ${cls}" role="tablist"${label ? ` aria-label="${esc(label)}"` : ''}>${items.map(([k, text, ic]) => `<button type="button" class="ptab ${k === active ? 'on' : ''}" role="tab" aria-selected="${k === active}" data-k="${esc(k)}">${ic ? icon(ic) : ''}<span>${text}</span></button>`).join('')}<i class="ptab-ink" aria-hidden="true"></i></div>`;
export function wireTabs(el, onPick) {
  const ink = () => {
    const on = $('.ptab.on', el), bar = $('.ptab-ink', el);
    if (!on || !bar) return;
    bar.style.width = on.offsetWidth + 'px';
    bar.style.transform = `translateX(${on.offsetLeft}px)`;
  };
  const pick = (b) => {
    $$('.ptab', el).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
    ink();
    b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    sound.click();
    onPick(b.dataset.k);
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('.ptab'); if (b && !b.classList.contains('on')) pick(b); });
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const all = $$('.ptab', el), i = all.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
    next.focus();
    pick(next);
  });
  requestAnimationFrame(() => { ink(); requestAnimationFrame(() => el.classList.add('ready')); });
  const ro = new ResizeObserver(() => { if (!el.isConnected) ro.disconnect(); else ink(); });
  ro.observe(el);
}

// ------------------------------ Password fields --------------------------------
// A password box with a show/hide button and a Caps Lock warning.
export const pwInput = (name, { ac = 'current-password', label = 'Password', hint = '' } = {}) => `<label class="field"><span>${label}</span>
  <span class="pw-wrap"><input class="input" type="password" name="${name}" autocomplete="${ac}" maxlength="128" required aria-label="${esc(label)}"><button type="button" class="pw-eye" aria-label="Show password" aria-pressed="false">${icon('eye')}</button></span>
  <small class="caps" hidden>${icon('warn')}Caps Lock is on</small>${hint}</label>`;
export function wirePasswords(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.pw-eye');
    if (!b) return;
    const input = b.parentElement.querySelector('input');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.setAttribute('aria-pressed', show);
    b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    b.innerHTML = icon(show ? 'eyeoff' : 'eye');
    input.focus();
  });
  const caps = (e) => {
    const input = e.target;
    if (!input.matches || !input.matches('.pw-wrap input') || !e.getModifierState) return;
    const hint = input.closest('label').querySelector('.caps');
    if (hint) hint.hidden = !e.getModifierState('CapsLock');
  };
  root.addEventListener('keydown', caps);
  root.addEventListener('keyup', caps);
}
// How strong a new password looks: 0 too short, 1 weak, 2 okay, 3 strong.
export function pwStrength(pw) {
  if (pw.length < 8) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  const points = (pw.length >= 12) + (pw.length >= 16) + kinds;
  return points >= 5 ? 3 : points >= 3 ? 2 : 1;
}

// ------------------------------- Popovers -------------------------------------
// One small panel at a time, under the button that opened it: menus, notifications, invites.
// Clicking outside, Esc, or moving to another page closes it. Opening it again closes it.
let pop = null;
export function popover(anchor, build, { cls = '', label = '' } = {}) {
  if (pop) { const again = pop.anchor === anchor; pop.close(); if (again) return null; }
  const el = html(`<div class="pop ${cls}" role="dialog" tabindex="-1"${label ? ` aria-label="${esc(label)}"` : ''}></div>`);
  document.body.append(el);
  build(el);
  const place = () => {
    if (!anchor.isConnected) return close();
    const r = anchor.getBoundingClientRect();
    const narrow = innerWidth < 560;
    el.classList.toggle('narrow', narrow);
    const w = el.offsetWidth, h = el.offsetHeight;
    const left = narrow ? 8 : Math.min(innerWidth - w - 8, Math.max(8, r.right - w));
    let top = r.bottom + 8;
    if (top + h > innerHeight - 8 && r.top - h - 8 > 8) top = r.top - h - 8;
    el.style.left = left + 'px';
    el.style.top = Math.max(8, top) + 'px';
    el.style.setProperty('--ax', Math.round(r.left + r.width / 2 - left) + 'px');
  };
  const onDown = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape' && !$('.modal-backdrop')) { e.preventDefault(); close(); anchor.focus(); } };
  function close() {
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey);
    removeEventListener('resize', place);
    removeEventListener('scroll', place, true);
    removeEventListener('hashchange', close);
    anchor.setAttribute('aria-expanded', 'false');
    if (el.isConnected) {
      if (fx.reduced()) el.remove(); else { el.classList.remove('in'); el.classList.add('out'); setTimeout(() => el.remove(), 160); }
    }
    if (pop && pop.el === el) pop = null;
  }
  place();
  anchor.setAttribute('aria-expanded', 'true');
  requestAnimationFrame(() => el.classList.add('in'));
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onKey);
  addEventListener('resize', place);
  addEventListener('scroll', place, { passive: true, capture: true });
  addEventListener('hashchange', close);
  pop = { anchor, el, close, place };
  return pop;
}
export const closePopover = () => { if (pop) pop.close(); };

// ------------------------------- Tooltips -------------------------------------
// Anything with a title (or data-tip) gets a styled tooltip when pointed at or reached with the
// keyboard. The title moves to data-tip so the browser's own tooltip doesn't pop up as well.
export function installTips() {
  const tip = html('<div class="tip" role="tooltip" hidden></div>');
  document.body.append(tip);
  let cur = null, timer = 0;
  const textOf = (el) => {
    const t = el.getAttribute('title');
    if (t !== null) {
      el.removeAttribute('title');
      if (t) {
        el.dataset.tip = t;
        // An icon-only button keeps a name for screen readers.
        if (!el.hasAttribute('aria-label') && el.textContent.trim().length <= 3) el.setAttribute('aria-label', t);
      }
    }
    return el.dataset.tip || '';
  };
  const show = (el) => {
    const t = textOf(el);
    if (!t || !el.isConnected) return;
    // data-tip-compact: only when the link's own label is hidden (the top bar on narrower screens).
    if (el.hasAttribute('data-tip-compact')) { const l = el.querySelector('.lbl'); if (l && l.getBoundingClientRect().width > 2) return; }
    tip.textContent = t;
    tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let top = r.top - h - 9, below = false;
    if (top < 6) { top = r.bottom + 9; below = true; }
    tip.style.left = Math.min(innerWidth - w - 6, Math.max(6, r.left + r.width / 2 - w / 2)) + 'px';
    tip.style.top = top + 'px';
    tip.classList.toggle('below', below);
    tip.classList.remove('in'); void tip.offsetWidth; tip.classList.add('in');
  };
  const hide = () => { clearTimeout(timer); cur = null; tip.hidden = true; };
  document.addEventListener('pointerover', (e) => {
    const el = e.target.closest && e.target.closest('[title], [data-tip]');
    if (el === cur) return;
    hide();
    if (!el) return;
    textOf(el); // straight away, so the browser's tooltip never shows
    if (e.pointerType !== 'mouse') return;
    cur = el;
    timer = setTimeout(() => show(el), 380);
  });
  document.addEventListener('pointerdown', hide, true);
  addEventListener('scroll', hide, { passive: true, capture: true });
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest && e.target.closest('[title], [data-tip]');
    hide();
    if (el && el.matches(':focus-visible')) { cur = el; show(el); }
  });
  document.addEventListener('focusout', hide);
  addEventListener('hashchange', hide);
}
