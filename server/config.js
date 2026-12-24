'use strict';
const path = require('path');

// All tunable settings live here. Most can be overridden with environment variables.
module.exports = {
  port: Number(process.env.PORT) || 3000,
  host: process.env.HOST || '0.0.0.0',

  // Fictional currency. It has no cash value and cannot be bought or sold.
  currencyName: process.env.CURRENCY_NAME || 'Velvet Bucks',
  currencyShort: process.env.CURRENCY_SHORT || 'VB',

  startingBalance: 10000,
  minBet: 1,
  // No real bet limit: you can bet your whole balance. This is just the largest whole
  // number JavaScript can count exactly, so huge bets never round wrong.
  maxBet: Number.MAX_SAFE_INTEGER,

  // Seasons. Starting the server with a higher id than the saved data resets every
  // balance once and starts a new Season Pass (see server/season.js). The season ends
  // at 00:00 UTC on a Monday, which is Sunday evening in the US.
  season: { id: 2, name: 'Frostfall', endsAt: Date.parse('2027-03-01T00:00:00Z') },

  // Velvet Lottery: one winner takes the whole pot. The pot starts at the seed and every
  // ticket bought adds its price. Drawn every week when Sunday ends (UTC), which is
  // Sunday evening in the US. The offset is what makes the week end on a Sunday.
  lotterySeed: 50000,
  lotteryTicketPrice: 500,
  lotteryEveryMs: Number(process.env.LOTTERY_EVERY_MS) || 7 * 24 * 60 * 60 * 1000,
  lotteryOffsetMs: 4 * 24 * 60 * 60 * 1000,

  // Daily login reward: base + streakBonus * (streak - 1), streak capped at dailyStreakMax.
  dailyBase: 1000,
  dailyStreakBonus: 250,
  dailyStreakMax: 7,

  // "Out of chips" refill so nobody gets stuck at zero.
  refillAmount: 2500,
  refillThreshold: 500,
  refillCooldownMs: 15 * 60 * 1000,

  // Free Bonus Wheel spin (anyone, any balance).
  bonusWheelCooldownMs: 3 * 60 * 60 * 1000,

  // Gifting VB to other players (play money only, never exchangeable for anything real).
  // No daily caps: send as much of your own balance as you like.
  giftMin: 1,

  // Accounts that can open the Admin panel (ban / unban). Comma-separated usernames.
  admins: (process.env.ADMIN_USERS || 'momoney').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),

  minAge: 13,
  sessionDays: 30,

  // Set SECURE_COOKIES=1 when serving over HTTPS (any real deployment).
  secureCookies: process.env.SECURE_COOKIES === '1',
  // Set TRUST_PROXY=1 when running behind a reverse proxy (Render, Railway, Nginx...).
  trustProxy: process.env.TRUST_PROXY === '1',

  dataFile: process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json'),
};
