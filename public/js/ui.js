import { sound } from './sound.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n) => Math.floor((Number(n) || 0) + 1e-7).toLocaleString('en-US');
export const fmtSigned = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function html(str) {
  const t = document.createElement('template');
  t.innerHTML = str.trim();
  return t.content.firstElementChild;
}

// --------------------------------- Toasts ------------------------------------
export function toast(msg, { icon = 'ℹ️', type = '', ms = 3500 } = {}) {
  const el = html(`<div class="toast ${type}"><span class="ti">${icon}</span><div>${msg}</div></div>`);
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, ms);
}
export const toastError = (e) => toast(esc(e.message || e), { icon: '⚠️', type: 'error' });

// --------------------------------- Modal -------------------------------------
export function modal({ icon = '', title = '', body = '', buttons = [{ label: 'OK', cls: 'btn-primary' }], dismissable = true }) {
  return new Promise((resolve) => {
    const root = $('#modal-root');
    const el = html(`<div class="modal-backdrop"><div class="modal panel" role="dialog" aria-modal="true">
      ${icon ? `<div class="big">${icon}</div>` : ''}<h2>${title}</h2><div>${body}</div><div class="actions"></div></div></div>`);
    const close = (v) => { el.remove(); resolve(v); };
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

// -------------------------------- Confetti -----------------------------------
let fxParts = [];
let fxRunning = false;
export function confetti(amount = 120) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('#fx');
  const ctx = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const colors = ['#f5c542', '#8b5cf6', '#a78bfa', '#fde68a', '#22c55e', '#ffffff'];
  for (let i = 0; i < amount; i++) {
    fxParts.push({
      x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.45,
      vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 16 - 4, r: Math.random() * 6 + 3,
      c: colors[(Math.random() * colors.length) | 0], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, life: 1,
    });
  }
  if (fxRunning) return;
  fxRunning = true;
  const step = () => {
    ctx.clearRect(0, 0, c.width, c.height);
    fxParts = fxParts.filter((p) => p.life > 0 && p.y < c.height + 40);
    for (const p of fxParts) {
      p.vy += 0.45; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= 0.008;
      ctx.save(); ctx.globalAlpha = Math.max(0, p.life); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.c; ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore();
    }
    if (fxParts.length) requestAnimationFrame(step);
    else { fxRunning = false; ctx.clearRect(0, 0, c.width, c.height); }
  };
  requestAnimationFrame(step);
}

// ------------------------------- Game shell ----------------------------------
export function gameShell(container, game, { felt = false } = {}) {
  const el = html(`<div>
    <div class="game-head">
      <a class="back" href="#/" aria-label="Back to lobby">←</a>
      <div><h1>${game.icon} ${game.name}</h1><div class="sub">${game.desc}</div></div>
    </div>
    <div class="game-layout">
      <aside class="panel controls"></aside>
      <section class="stage ${felt ? 'felt' : ''}"><div class="result-banner"></div></section>
    </div></div>`);
  container.append(el);
  return { controls: $('.controls', el), stage: $('.stage', el), banner: $('.result-banner', el) };
}

let bannerTimer;
export function showBanner(banner, res, cur, extra = '') {
  clearTimeout(bannerTimer);
  const profit = res.payout - res.bet;
  if (res.payout > 0 && profit >= 0) {
    banner.className = 'result-banner show';
    banner.innerHTML = profit > 0
      ? `<span class="gold">+${fmt(profit)} ${cur}</span><small>${res.mult}x ${extra}</small>`
      : `Push<small>Bet returned ${extra}</small>`;
  } else {
    banner.className = 'result-banner show lose';
    banner.innerHTML = res.payout > 0 ? `<span class="loss">−${fmt(-profit)} ${cur}</span><small>${extra || `returned ${fmt(res.payout)}`}</small>` : `<span class="loss">No win</span><small>${extra || `−${fmt(res.bet)} ${cur}`}</small>`;
  }
  bannerTimer = setTimeout(() => banner.classList.remove('show'), 1900);
}

// Play the right sound/effects for a finished round.
export function celebrate(res) {
  if (!res || !res.done) return;
  if (res.payout > res.bet) {
    if (res.mult >= 10) { sound.bigWin(); confetti(180); } else { sound.win(); if (res.mult >= 3) confetti(70); }
  } else if (res.payout < res.bet) sound.lose();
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
    const s = SUITS[c.s];
    el = html(`<div class="card ${c.s === 1 || c.s === 2 ? 'red' : ''} ${flip ? 'flip' : ''}"><div class="tl">${r}<small>${s}</small></div><div class="c">${s}</div></div>`);
  }
  if (delay) el.style.animationDelay = `${delay}ms`;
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
