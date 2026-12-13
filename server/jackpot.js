'use strict';

// ----------------------------------------------------------------------------
// Progressive Jackpot: one sitewide prize pool, paid for by the house.
// Every round of 10+ VB grows the pool by 1% of the bet (the player still gets
// their full normal payout) and has a small chance, proportional to the bet,
// to win the whole pool. After a win the pool resets to the seed amount.
// ----------------------------------------------------------------------------

const crypto = require('crypto');

const SEED = 25000;
const MIN_BET = 10;
const CONTRIB = 0.01; // pool grows by 1% of each qualifying bet
const BET_PER_CHANCE = 400000; // chance per round = bet / 400,000 ...
const MAX_CHANCE = 1 / 150; // ... capped for very big bets
const HISTORY = 10;

function createJackpot({ db, onWin = () => {}, onPool = () => {}, noWins = false }) {
  const J = () => {
    if (!db.data.jackpot) db.data.jackpot = { pool: SEED, wins: [] };
    return db.data.jackpot;
  };
  let poolTimer = null;
  const poolChanged = () => {
    if (poolTimer) return;
    poolTimer = setTimeout(() => { poolTimer = null; onPool(J().pool); }, 3000);
    if (poolTimer.unref) poolTimer.unref();
  };

  // Called after every finished round. Returns the jackpot amount won (or 0).
  function onRound(user, ev, rand = () => crypto.randomInt(1e9) / 1e9) {
    const bet = Math.floor(ev.bet || 0);
    if (bet < MIN_BET) return 0;
    const j = J();
    j.pool += Math.max(1, Math.floor(bet * CONTRIB));
    const chance = Math.min(MAX_CHANCE, bet / BET_PER_CHANCE);
    if (noWins || rand() >= chance) { poolChanged(); return 0; }
    const amount = j.pool;
    user.balance += amount;
    user.stats.jackpots = (user.stats.jackpots || 0) + 1;
    user.stats.jackpotWon = (user.stats.jackpotWon || 0) + amount;
    user.history.unshift({ t: Date.now(), game: 'jackpot', bet: 0, payout: amount, details: `JACKPOT! Won ${amount} on ${ev.game}` });
    const win = { username: user.username, avatar: user.avatar, amount, game: ev.game, t: Date.now() };
    j.wins.unshift(win);
    if (j.wins.length > HISTORY) j.wins.length = HISTORY;
    j.pool = SEED;
    onWin(win);
    onPool(j.pool);
    return amount;
  }

  const info = () => ({ pool: J().pool, wins: J().wins, minBet: MIN_BET });
  return { onRound, info, SEED, MIN_BET };
}

module.exports = createJackpot;
