'use strict';

// ----------------------------------------------------------------------------
// VIP tiers + Cashback. Your tier depends on how much you've wagered in total.
// Every losing round gives back a % of what you lost (higher tier = bigger %),
// collected in a cashback balance you can claim any time on the Rewards page.
// Reaching a new tier pays a one-time bonus.
// Player-vs-player games are excluded so friends can't farm cashback off each other.
// ----------------------------------------------------------------------------

const TIERS = [
  { id: 'bronze', name: 'Bronze', icon: '🥉', min: 0, cashback: 0.03, bonus: 0 },
  { id: 'silver', name: 'Silver', icon: '🥈', min: 25000, cashback: 0.05, bonus: 2500 },
  { id: 'gold', name: 'Gold', icon: '🥇', min: 100000, cashback: 0.07, bonus: 10000 },
  { id: 'platinum', name: 'Platinum', icon: '💠', min: 500000, cashback: 0.1, bonus: 25000 },
  { id: 'diamond', name: 'Diamond', icon: '💎', min: 2000000, cashback: 0.12, bonus: 100000 },
];
const NO_CASHBACK = new Set(['pokerroom', 'duel']);
const MIN_CLAIM = 1;

function tierIndex(wagered) {
  let i = 0;
  while (i + 1 < TIERS.length && wagered >= TIERS[i + 1].min) i++;
  return i;
}

function ensure(u) {
  if (typeof u.cashback !== 'number') u.cashback = 0;
  if (typeof u.vipTier !== 'number') u.vipTier = tierIndex(u.stats.wagered || 0); // existing players: no back-pay of tier bonuses
  return u;
}

// After every finished round (stats.wagered already includes this bet).
function onRound(u, ev) {
  ensure(u);
  const out = {};
  const tier = TIERS[u.vipTier];
  const lost = (ev.bet || 0) - (ev.payout || 0);
  if (lost > 0 && !NO_CASHBACK.has(ev.game)) u.cashback += lost * tier.cashback;
  const now = tierIndex(u.stats.wagered || 0);
  if (now > u.vipTier) {
    let bonus = 0;
    for (let i = u.vipTier + 1; i <= now; i++) bonus += TIERS[i].bonus;
    u.vipTier = now;
    u.balance += bonus;
    out.vipUp = { ...TIERS[now], bonus };
  }
  return out;
}

function claim(u) {
  ensure(u);
  const amount = Math.floor(u.cashback);
  if (amount < MIN_CLAIM) throw Object.assign(new Error('No cashback to claim yet. It builds up from losing rounds.'), { status: 400, expose: true });
  u.cashback -= amount;
  u.balance += amount;
  u.stats.cashbackClaimed = (u.stats.cashbackClaimed || 0) + amount;
  u.history.unshift({ t: Date.now(), game: 'cashback', bet: 0, payout: amount, details: `Cashback: +${amount}` });
  if (u.history.length > 100) u.history.length = 100;
  return amount;
}

function view(u) {
  ensure(u);
  const i = u.vipTier;
  const t = TIERS[i], next = TIERS[i + 1] || null;
  return {
    tier: { id: t.id, name: t.name, icon: t.icon, cashback: t.cashback },
    next: next ? { name: next.name, icon: next.icon, min: next.min, bonus: next.bonus, cashback: next.cashback } : null,
    wagered: u.stats.wagered || 0,
    progress: next ? Math.min(1, ((u.stats.wagered || 0) - t.min) / (next.min - t.min)) : 1,
    cashback: Math.floor(u.cashback),
  };
}

const badge = (u) => { const t = TIERS[ensure(u).vipTier]; return { id: t.id, icon: t.icon, name: t.name }; };

module.exports = { TIERS, onRound, claim, view, badge, ensure, tierIndex };
