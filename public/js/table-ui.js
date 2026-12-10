// Shared helpers for the live card tables (Live Blackjack, Live Hold'em).
import { cardEl } from './ui.js';
import { sound } from './sound.js';

const sig = (c) => (c ? `${c.r}${c.s}` : 'x');

// Update a row of cards in place: only new cards animate in, face-down cards flip when revealed.
export function syncCards(el, cards, { small = false, stagger = 140, quiet = false } = {}) {
  const prev = (el.dataset.sig || '').split(',').filter(Boolean);
  const next = cards.map(sig);
  // A different hand (new round): start over.
  if (prev.length > next.length || prev.some((p, i) => p !== 'x' && p !== next[i])) { el.innerHTML = ''; prev.length = 0; }
  let delay = 0;
  cards.forEach((c, i) => {
    const old = el.children[i];
    if (i < prev.length) {
      if (prev[i] === 'x' && c) {
        const n = cardEl(c, { flip: true });
        if (small) n.classList.add('tcard');
        old.replaceWith(n);
        if (!quiet) setTimeout(sound.card, delay);
        delay += stagger;
      }
      return;
    }
    const n = cardEl(c, { delay });
    if (small) n.classList.add('tcard');
    el.append(n);
    if (!quiet) setTimeout(sound.card, delay);
    delay += stagger;
  });
  el.dataset.sig = next.join(',');
}

// Countdown bar driven by requestAnimationFrame from a server snapshot.
export function phaseTimer(stage, getState, label, durations) {
  let alive = true;
  const fill = stage.querySelector('.phase-fill');
  const text = stage.querySelector('.phase-bar span');
  function frame() {
    if (!alive) return;
    const s = getState();
    if (s && s.receivedAt !== undefined) {
      const left = Math.max(0, s.remaining - (performance.now() - s.receivedAt));
      const total = durations[s.phase] || 1;
      fill.style.width = Math.min(100, (left / total) * 100) + '%';
      fill.className = 'phase-fill' + (left < 4000 && s.phase !== 'result' ? ' warn' : '');
      text.textContent = label(s, left);
    } else text.textContent = 'Connecting…';
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return () => { alive = false; };
}

// Flying chip from an element to the table (pure eye candy).
export function flyChip(from, to) {
  if (!from || !to) return;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const chip = document.createElement('div');
  chip.className = 'fly-chip';
  chip.style.left = a.left + a.width / 2 - 14 + 'px';
  chip.style.top = a.top + a.height / 2 - 14 + 'px';
  document.body.append(chip);
  requestAnimationFrame(() => {
    chip.style.transform = `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(.8)`;
    chip.style.opacity = '0.2';
  });
  setTimeout(() => chip.remove(), 650);
}
