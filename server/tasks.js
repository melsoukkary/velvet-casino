'use strict';
const crypto = require('crypto');

// ----------------------------------------------------------------------------
// XP / levels and daily + weekly tasks.
// ----------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
const pick = (arr) => arr[crypto.randomInt(arr.length)];

const GAME_NAMES = {
  slots: 'Slots', blackjack: 'Blackjack', roulette: 'Roulette', crash: 'Crash', mines: 'Mines', plinko: 'Plinko',
  poker: 'Poker', baccarat: 'Baccarat', dice: 'Dice', coinflip: 'Coin Flip', keno: 'Keno', hilo: 'Hi-Lo',
  limbo: 'Limbo', wheel: 'Lucky Wheel', tower: 'Tower', chicken: 'Chicken Dash', pump: 'Balloon Pump', scratch: 'Scratch Cards',
  dragontiger: 'Dragon Tiger', livecrash: 'Live Crash', liveroulette: 'Live Roulette', duel: 'Coin Flip Duels',
  liveblackjack: 'Live Blackjack', liveholdem: "Live Hold'em",
};
const LIVE_GAMES = new Set(['livecrash', 'liveroulette', 'duel', 'liveblackjack', 'liveholdem']);

// ------------------------------- Levels --------------------------------------
const xpToNext = (level) => 100 + 60 * (level - 1);
const levelReward = (level) => Math.min(5000, 250 * level);
const xpForRound = (bet) => 10 + Math.min(90, Math.floor(bet / 50));

function addXp(user, amount) {
  user.xp += amount;
  let levelUp = null;
  while (user.xp >= xpToNext(user.level)) {
    user.xp -= xpToNext(user.level);
    user.level++;
    const reward = levelReward(user.level);
    user.balance += reward;
    levelUp = { level: user.level, reward: (levelUp ? levelUp.reward : 0) + reward };
  }
  return levelUp;
}

// ------------------------------- Tasks ---------------------------------------
// Each kind has daily and weekly difficulty tiers: [target or threshold, reward].
const KINDS = {
  rounds: { daily: [[15, 300], [25, 450], [40, 700]], weekly: [[100, 2500], [175, 4000]] },
  wins: { daily: [[5, 350], [10, 600]], weekly: [[40, 3000], [70, 5000]] },
  wager: { daily: [[2000, 300], [5000, 600], [10000, 900]], weekly: [[25000, 2500], [60000, 5000]] },
  game: { daily: [[5, 300], [10, 500]], weekly: [[30, 2500], [50, 4000]] },
  variety: { daily: [[3, 350], [5, 600]], weekly: [[8, 3000], [12, 5000]] },
  multi: { daily: [[3, 350], [5, 500], [10, 900]], weekly: [[25, 3500], [50, 6000]] },
  live: { daily: [[3, 400], [6, 700]], weekly: [[20, 3500], [40, 6000]] },
  bigwin: { daily: [[500, 400], [1500, 800]], weekly: [[5000, 3500], [15000, 6000]] },
};
const THRESHOLD_KINDS = new Set(['multi', 'bigwin']);
const fmt = (n) => Number(n).toLocaleString('en-US');

function describe(t) {
  switch (t.kind) {
    case 'rounds': return `Play ${fmt(t.target)} rounds of any game`;
    case 'wins': return `Win ${fmt(t.target)} rounds`;
    case 'wager': return `Wager ${fmt(t.target)} in total`;
    case 'game': return `Play ${fmt(t.target)} rounds of ${GAME_NAMES[t.game]}`;
    case 'variety': return `Play ${fmt(t.target)} different games`;
    case 'multi': return `Win a round at ${t.threshold}x or higher`;
    case 'live': return `Play ${fmt(t.target)} rounds of live multiplayer games`;
    case 'bigwin': return `Win ${fmt(t.threshold)}+ profit in a single round`;
    default: return 'Task';
  }
}

function makeTask(kind, scope) {
  const [value, reward] = pick(KINDS[kind][scope]);
  const t = { kind, reward, progress: 0, claimed: false, done: false };
  if (THRESHOLD_KINDS.has(kind)) { t.threshold = value; t.target = 1; } else t.target = value;
  if (kind === 'game') t.game = pick(Object.keys(GAME_NAMES));
  if (kind === 'variety') t.seen = [];
  t.text = describe(t);
  return t;
}

function makeSet(scope) {
  const kinds = Object.keys(KINDS);
  const chosen = [];
  while (chosen.length < 3) {
    const k = pick(kinds);
    if (!chosen.includes(k)) chosen.push(k);
  }
  return chosen.map((k) => makeTask(k, scope));
}

const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
function weekStart(t = Date.now()) {
  const d = new Date(dayKey(t) + 'T00:00:00.000Z');
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return d.getTime() - dow * DAY;
}
const weekKey = (t = Date.now()) => dayKey(weekStart(t));

// Make sure the user has this period's tasks (generating new ones when a day/week rolls over).
function ensure(user) {
  const d = dayKey(), w = weekKey();
  if (!user.tasks) user.tasks = {};
  const T = user.tasks;
  if (T.day !== d) { T.day = d; T.daily = makeSet('daily'); T.dailyBonus = false; }
  if (T.week !== w) { T.week = w; T.weekly = makeSet('weekly'); T.weeklyBonus = false; }
  return T;
}

const DAILY_BONUS = 1000;
const WEEKLY_BONUS = 5000;

function progressTask(t, ev) {
  if (t.done) return false;
  const win = ev.payout > ev.bet;
  switch (t.kind) {
    case 'rounds': t.progress++; break;
    case 'wins': if (win) t.progress++; break;
    case 'wager': t.progress += ev.bet; break;
    case 'game': if (ev.game === t.game) t.progress++; break;
    case 'variety': if (!t.seen.includes(ev.game)) { t.seen.push(ev.game); t.progress = t.seen.length; } break;
    case 'multi': if (win && ev.mult >= t.threshold) t.progress = 1; break;
    case 'live': if (LIVE_GAMES.has(ev.game)) t.progress++; break;
    case 'bigwin': if (ev.payout - ev.bet >= t.threshold) t.progress = 1; break;
  }
  if (t.progress >= t.target) { t.progress = t.target; t.done = true; return true; }
  return false;
}

// Called for every finished round.
function track(user, ev) {
  const T = ensure(user);
  const completed = [];
  for (const t of [...T.daily, ...T.weekly]) if (progressTask(t, ev)) completed.push({ text: t.text, reward: t.reward });
  if (LIVE_GAMES.has(ev.game)) user.stats.liveRounds = (user.stats.liveRounds || 0) + 1;
  const xp = xpForRound(ev.bet);
  const levelUp = addXp(user, xp);
  return { xpGained: xp, levelUp, tasksCompleted: completed };
}

function claim(user, scope, index) {
  const T = ensure(user);
  const list = scope === 'weekly' ? T.weekly : T.daily;
  if (index === 'bonus') {
    const key = scope === 'weekly' ? 'weeklyBonus' : 'dailyBonus';
    if (T[key]) throw Object.assign(new Error('Bonus already claimed.'), { status: 400, expose: true });
    if (!list.every((t) => t.claimed)) throw Object.assign(new Error('Claim all three tasks first.'), { status: 400, expose: true });
    T[key] = true;
    const reward = scope === 'weekly' ? WEEKLY_BONUS : DAILY_BONUS;
    user.balance += reward;
    return reward;
  }
  const t = list[Number(index)];
  if (!t) throw Object.assign(new Error('Unknown task.'), { status: 400, expose: true });
  if (!t.done) throw Object.assign(new Error('That task is not finished yet.'), { status: 400, expose: true });
  if (t.claimed) throw Object.assign(new Error('Already claimed.'), { status: 400, expose: true });
  t.claimed = true;
  user.balance += t.reward;
  user.stats.tasksDone = (user.stats.tasksDone || 0) + 1;
  return t.reward;
}

function view(user) {
  const T = ensure(user);
  const strip = (t) => ({ text: t.text, kind: t.kind, progress: t.progress, target: t.target, reward: t.reward, done: t.done, claimed: t.claimed });
  return {
    level: user.level, xp: user.xp, xpToNext: xpToNext(user.level), nextLevelReward: levelReward(user.level + 1),
    daily: T.daily.map(strip), dailyBonus: { amount: DAILY_BONUS, claimed: T.dailyBonus },
    weekly: T.weekly.map(strip), weeklyBonus: { amount: WEEKLY_BONUS, claimed: T.weeklyBonus },
    dailyResetAt: new Date(T.day + 'T00:00:00.000Z').getTime() + DAY,
    weeklyResetAt: weekStart() + 7 * DAY,
  };
}

// Anything waiting to be claimed? (for the nav badge)
function claimable(user) {
  const T = ensure(user);
  const any = (l) => l.some((t) => t.done && !t.claimed);
  return any(T.daily) || any(T.weekly) || (!T.dailyBonus && T.daily.every((t) => t.claimed)) || (!T.weeklyBonus && T.weekly.every((t) => t.claimed));
}

module.exports = { track, claim, view, claimable, ensure, xpToNext, GAME_NAMES, LIVE_GAMES };
