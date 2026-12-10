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
  maxBet: 100000,

  // Daily login reward: base + streakBonus * (streak - 1), streak capped at dailyStreakMax.
  dailyBase: 1000,
  dailyStreakBonus: 250,
  dailyStreakMax: 7,

  // "Out of chips" refill so nobody gets stuck at zero.
  refillAmount: 1000,
  refillThreshold: 100,
  refillCooldownMs: 60 * 60 * 1000,

  minAge: 13,
  sessionDays: 30,

  // Set SECURE_COOKIES=1 when serving over HTTPS (any real deployment).
  secureCookies: process.env.SECURE_COOKIES === '1',
  // Set TRUST_PROXY=1 when running behind a reverse proxy (Render, Railway, Nginx...).
  trustProxy: process.env.TRUST_PROXY === '1',

  dataFile: process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json'),
};
