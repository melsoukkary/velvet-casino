'use strict';

// ----------------------------------------------------------------------------
// VIP tiers + Rakeback. Your tier depends on how much you've wagered this season.
// Every bet on a house game puts a small slice of it (higher tier = bigger slice)
// into a rakeback balance you can claim any time on the Rewards page. Reaching a
// new tier pays a one-time bonus.
// The biggest slice (0.2%) is smaller than the house edge of every house game, so
// rakeback can soften losses but can never turn betting into a way to make VB.
// Player-vs-player games are left out so friends can't farm it off each other, and
// the Sportsbook too, because its odds come from real bookmakers.
// (The saved field is still called `cashback`.)
// ----------------------------------------------------------------------------

const TIERS = [
  { id: 'bronze', name: 'Bronze', icon: '🥉', min: 0, rake: 0.0005, bonus: 0 },
  { id: 'silver', name: 'Silver', icon: '🥈', min: 50000, rake: 0.0008, bonus: 1000 },
  { id: 'gold', name: 'Gold', icon: '🥇', min: 250000, rake: 0.0012, bonus: 3000 },
  { id: 'platinum', name: 'Platinum', icon: '💠', min: 1000000, rake: 0.0016, bonus: 10000 },
  { id: 'diamond', name: 'Diamond', icon: '💎', min: 5000000, rake: 0.002, bonus: 25000 },
];
const NO_RAKE = new Set(['pokerroom', 'duel', 'sports']);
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
  if (ev.bet > 0 && !NO_RAKE.has(ev.game)) u.cashback += ev.bet * tier.rake;
  const now = tierIndex(u.stats.wagered || 0);
  if (now > u.vipTier) {
    let bonus = 0;
    for (let i = u.vipTier + 1; i <= now; i++) bonus += TIERS[i].bonus;
    u.vipTier = now;
    u.balance += bonus;
    out.vipUp = { ...pub(TIERS[now]), bonus };
  }
  return out;
}

function claim(u) {
  ensure(u);
  const amount = Math.floor(u.cashback);
  if (amount < MIN_CLAIM) throw Object.assign(new Error('No rakeback to claim yet. It builds up from every bet on house games.'), { status: 400, expose: true });
  u.cashback -= amount;
  u.balance += amount;
  u.stats.cashbackClaimed = (u.stats.cashbackClaimed || 0) + amount;
  u.history.unshift({ t: Date.now(), game: 'cashback', bet: 0, payout: amount, details: `Rakeback: +${amount}` });
  if (u.history.length > 100) u.history.length = 100;
  return amount;
}

const pub = (t) => ({ id: t.id, name: t.name, icon: t.icon, rake: t.rake, min: t.min, bonus: t.bonus });

function view(u) {
  ensure(u);
  const i = u.vipTier;
  const t = TIERS[i], next = TIERS[i + 1] || null;
  return {
    tier: pub(t),
    next: next ? pub(next) : null,
    tiers: TIERS.map(pub),
    wagered: u.stats.wagered || 0,
    progress: next ? Math.min(1, ((u.stats.wagered || 0) - t.min) / (next.min - t.min)) : 1,
    cashback: Math.floor(u.cashback),
  };
}

const badge = (u) => { const t = TIERS[ensure(u).vipTier]; return { id: t.id, icon: t.icon, name: t.name }; };

module.exports = { TIERS, NO_RAKE, onRound, claim, view, badge, ensure, tierIndex };
