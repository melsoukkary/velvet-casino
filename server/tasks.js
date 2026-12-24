'use strict';
const crypto = require('crypto');

// ----------------------------------------------------------------------------
// Daily, weekly and Quick Quest tasks. Each claim pays VB and Season Pass XP
// (the XP itself is added by season.js).
// ----------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
const pick = (arr) => arr[crypto.randomInt(arr.length)];

const GAME_NAMES = {
  slots: 'Slots', blackjack: 'Blackjack', roulette: 'Roulette', crash: 'Crash', mines: 'Mines', plinko: 'Plinko',
  poker: 'Poker', baccarat: 'Baccarat', dice: 'Dice', coinflip: 'Coin Flip', keno: 'Keno', hilo: 'Hi-Lo',
  limbo: 'Limbo', wheel: 'Lucky Wheel', tower: 'Tower', chicken: 'Chicken Dash', pump: 'Balloon Pump', scratch: 'Scratch Cards',
  dragontiger: 'Dragon Tiger', fish: 'Deep Sea Hunter', penalty: 'Penalty Shootout', sicbo: 'Sic Bo', darts: 'Darts', reddog: 'Red Dog',
  livecrash: 'Live Crash', liveroulette: 'Live Roulette', duel: 'Coin Flip Duels',
  liveblackjack: 'Live Blackjack', pokerroom: 'Poker Room', horses: 'Horse Racing', sports: 'Sportsbook',
};
const LIVE_GAMES = new Set(['livecrash', 'liveroulette', 'duel', 'liveblackjack', 'pokerroom', 'horses']);

// ------------------------------- Tasks ---------------------------------------
// Each kind has daily and weekly difficulty tiers: [target or threshold, reward].
// "quick" = repeatable Quick Quests: small, replaced by a fresh one as soon as you claim it.
// Season 2 amounts: about half of Season 1, so balances stay meaningful.
const KINDS = {
  rounds: { daily: [[8, 300], [12, 400], [20, 500]], weekly: [[100, 1500], [175, 2500]], quick: [[5, 100], [8, 150]] },
  wins: { daily: [[3, 300], [5, 450]], weekly: [[40, 2000], [70, 3000]], quick: [[2, 125], [3, 175]] },
  wager: { daily: [[1000, 300], [2500, 450], [5000, 600]], weekly: [[25000, 1500], [60000, 3000]], quick: [[300, 100], [600, 150]] },
  game: { daily: [[3, 300], [6, 450]], weekly: [[30, 1500], [50, 2500]], quick: [[2, 100], [3, 150]] },
  variety: { daily: [[2, 300], [3, 400]], weekly: [[8, 2000], [12, 3000]], quick: [[2, 125]] },
  multi: { daily: [[2, 300], [3, 400], [5, 600]], weekly: [[25, 2000], [50, 3000]], quick: [[2, 150], [3, 200]] },
  live: { daily: [[2, 350], [4, 500]], weekly: [[20, 2000], [40, 3000]], quick: [[1, 125], [2, 175]] },
  bigwin: { daily: [[300, 400], [800, 600]], weekly: [[5000, 2000], [15000, 3000]], quick: [[100, 200]] },
};
// Season Pass XP for a claim: half the VB reward for daily and weekly tasks, a flat amount for quick ones.
const QUICK_XP = 40;
const xpFor = (scope, reward) => (scope === 'quick' ? QUICK_XP : Math.round(reward / 2));
const QUICK_SLOTS = 3;
// Quick Quests are unlimited. Every 10th one claimed in a day also pays a streak bonus.
const QUICK_STREAK = 10;
const QUICK_STREAK_BONUS = 750;
const QUICK_MIN_BET = 10; // rounds below this don't count for Quick Quests (stops 1-VB farming)
const THRESHOLD_KINDS = new Set(['multi', 'bigwin']);
const fmt = (n) => Number(n).toLocaleString('en-US');
const rnd = (n) => (n === 1 ? 'round' : 'rounds');

function describe(t) {
  switch (t.kind) {
    case 'rounds': return `Play ${fmt(t.target)} ${rnd(t.target)} of any game`;
    case 'wins': return `Win ${fmt(t.target)} ${rnd(t.target)}`;
    case 'wager': return `Wager ${fmt(t.target)} in total`;
    case 'game': return `Play ${fmt(t.target)} ${rnd(t.target)} of ${GAME_NAMES[t.game]}`;
    case 'variety': return `Play ${fmt(t.target)} different games`;
    case 'multi': return `Win a round at ${t.threshold}x or higher`;
    case 'live': return `Play ${fmt(t.target)} ${rnd(t.target)} of live multiplayer games`;
    case 'bigwin': return `Win ${fmt(t.threshold)}+ profit in a single round`;
    default: return 'Task';
  }
}

function makeTask(kind, scope) {
  const [value, reward] = pick(KINDS[kind][scope]);
  const t = { kind, reward, progress: 0, claimed: false, done: false };
  if (THRESHOLD_KINDS.has(kind)) { t.threshold = value; t.target = 1; } else t.target = value;
  if (kind === 'game') t.game = pick(Object.keys(GAME_NAMES).filter((g) => !['duel', 'pokerroom', 'sports'].includes(g) &&(scope !== 'quick' || !LIVE_GAMES.has(g))));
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
  if (T.quickDay !== d || !Array.isArray(T.quick)) { T.quickDay = d; T.quickClaims = 0; T.quick = makeSet('quick'); }
  return T;
}

const DAILY_BONUS = 600;
const WEEKLY_BONUS = 3000;
const DAILY_BONUS_XP = 300;
const WEEKLY_BONUS_XP = 1500;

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
  if (ev.bet >= QUICK_MIN_BET) {
    for (const t of T.quick) if (progressTask(t, ev)) completed.push({ text: t.text, reward: t.reward, quick: true });
  }
  if (LIVE_GAMES.has(ev.game)) user.stats.liveRounds = (user.stats.liveRounds || 0) + 1;
  return { tasksCompleted: completed };
}

// Returns { reward (VB), xp (Season Pass XP), kind }.
function claim(user, scope, index) {
  const T = ensure(user);
  if (scope === 'quick') {
    const i = Number(index);
    const t = T.quick[i];
    if (!t) throw Object.assign(new Error('Unknown quest.'), { status: 400, expose: true });
    if (!t.done) throw Object.assign(new Error('That quest is not finished yet.'), { status: 400, expose: true });
    T.quickClaims++;
    const bonus = T.quickClaims % QUICK_STREAK === 0 ? QUICK_STREAK_BONUS : 0;
    user.balance += t.reward + bonus;
    user.stats.tasksDone = (user.stats.tasksDone || 0) + 1;
    // Replace it straight away with a fresh quest of a different kind.
    const used = T.quick.map((q) => q.kind);
    const kinds = Object.keys(KINDS).filter((k) => !used.includes(k));
    T.quick[i] = makeTask(pick(kinds), 'quick');
    return { reward: t.reward + bonus, xp: QUICK_XP, kind: 'quick' };
  }
  const list = scope === 'weekly' ? T.weekly : T.daily;
  if (index === 'bonus') {
    const key = scope === 'weekly' ? 'weeklyBonus' : 'dailyBonus';
    if (T[key]) throw Object.assign(new Error('Bonus already claimed.'), { status: 400, expose: true });
    if (!list.every((t) => t.claimed)) throw Object.assign(new Error('Claim all three tasks first.'), { status: 400, expose: true });
    T[key] = true;
    const reward = scope === 'weekly' ? WEEKLY_BONUS : DAILY_BONUS;
    user.balance += reward;
    return { reward, xp: scope === 'weekly' ? WEEKLY_BONUS_XP : DAILY_BONUS_XP, kind: 'task' };
  }
  const t = list[Number(index)];
  if (!t) throw Object.assign(new Error('Unknown task.'), { status: 400, expose: true });
  if (!t.done) throw Object.assign(new Error('That task is not finished yet.'), { status: 400, expose: true });
  if (t.claimed) throw Object.assign(new Error('Already claimed.'), { status: 400, expose: true });
  t.claimed = true;
  user.balance += t.reward;
  user.stats.tasksDone = (user.stats.tasksDone || 0) + 1;
  return { reward: t.reward, xp: xpFor(scope, t.reward), kind: 'task' };
}

function view(user) {
  const T = ensure(user);
  const strip = (scope) => (t) => ({ text: t.text, kind: t.kind, progress: t.progress, target: t.target, reward: t.reward, xp: xpFor(scope, t.reward), done: t.done, claimed: t.claimed });
  return {
    daily: T.daily.map(strip('daily')), dailyBonus: { amount: DAILY_BONUS, xp: DAILY_BONUS_XP, claimed: T.dailyBonus },
    weekly: T.weekly.map(strip('weekly')), weeklyBonus: { amount: WEEKLY_BONUS, xp: WEEKLY_BONUS_XP, claimed: T.weeklyBonus },
    quick: T.quick.map(strip('quick')), quickClaims: T.quickClaims, quickStreak: QUICK_STREAK, quickStreakBonus: QUICK_STREAK_BONUS, quickMinBet: QUICK_MIN_BET,
    dailyResetAt: new Date(T.day + 'T00:00:00.000Z').getTime() + DAY,
    weeklyResetAt: weekStart() + 7 * DAY,
  };
}

// Anything waiting to be claimed? (for the nav badge)
function claimable(user) {
  const T = ensure(user);
  const any = (l) => l.some((t) => t.done && !t.claimed);
  return any(T.daily) || any(T.weekly) || any(T.quick) || (!T.dailyBonus && T.daily.every((t) => t.claimed)) || (!T.weeklyBonus && T.weekly.every((t) => t.claimed));
}

module.exports = { track, claim, view, claimable, ensure, GAME_NAMES, LIVE_GAMES };
