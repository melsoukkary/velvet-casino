'use strict';

// ----------------------------------------------------------------------------
// Seasons and the Season Pass.
//
// A season has an id, a name and an end date (config.js). When the server starts
// with a higher season id than the saved data, every player starts fresh, once:
// balance, stats, VIP, tasks and level go back to the start. Accounts, friends,
// cosmetics, achievements and the daily streak stay. The season that ended is kept
// in a Hall of Fame first, and its top players get titles.
//
// The Season Pass: 50 tiers of 1,000 XP. XP comes from rounds (capped per day),
// tasks, quests and the daily reward. Every tier has a free reward. The Gold Pass,
// bought with play money, adds a second reward to every tier, back to tier 1.
// After tier 50, every further 1,000 XP is a bonus tier worth a small VB reward.
// When the season ends, XP stops but rewards already earned can still be claimed.
// ----------------------------------------------------------------------------

const TIER_XP = 1000;
const TIERS = 50;
const GOLD_PRICE = 25000;
const BONUS_VB = 500; // each bonus tier after tier 50
const ROUND_XP = 10; // a round of 10+ VB (smaller bets earn 2)
const ROUND_XP_DAY = 1000; // most XP from rounds in one day
const QUICK_XP_DAY = 600; // Quick Quests (40 XP each, see tasks.js): about 15 a day
const DAILY_XP = 100; // the daily login reward
const KEEP = 100; // history rows kept

// Reward cells: vb = Velvet Bucks, tk = free lottery tickets, sp = extra Bonus Wheel spins, it = a season cosmetic.
const vb = (n) => ({ type: 'vb', n });
const tk = (n) => ({ type: 'tickets', n });
const sp = (n) => ({ type: 'spins', n });
const it = (id) => ({ type: 'item', id });
// [free, gold] for tiers 1–50.
const TRACK = [
  [vb(500), it('frame_icicle')], [tk(1), vb(1000)], [it('title_snowbound'), it('av_snowman')], [vb(750), tk(2)], [it('av_snowflake'), vb(1500)],
  [sp(1), sp(1)], [vb(1000), it('name_candy')], [tk(2), vb(1500)], [vb(1000), tk(2)], [it('frame_snowdrift'), it('av_reindeer')],
  [vb(1000), vb(2000)], [it('title_icebreaker'), sp(2)], [sp(1), vb(2000)], [vb(1250), tk(3)], [it('av_icecube'), it('title_frostbite')],
  [tk(2), vb(2000)], [vb(1250), sp(2)], [sp(1), vb(2500)], [vb(1500), tk(3)], [it('name_glacier'), it('frame_aurora')],
  [vb(1500), vb(2500)], [tk(3), sp(2)], [vb(1500), vb(2500)], [sp(2), tk(4)], [it('title_blizzard'), it('av_shredder')],
  [vb(1750), vb(3000)], [tk(3), sp(3)], [vb(1750), vb(3000)], [sp(2), tk(4)], [it('frame_crystal'), it('name_aurora')],
  [vb(2000), vb(3000)], [tk(4), sp(3)], [vb(2000), vb(3500)], [sp(2), tk(5)], [it('av_brrr'), it('title_avalanche')],
  [vb(2000), vb(3500)], [tk(4), sp(3)], [vb(2500), vb(4000)], [sp(3), tk(5)], [vb(2500), it('title_frostroyal')],
  [tk(5), vb(4000)], [vb(2500), sp(4)], [sp(3), vb(4500)], [vb(3000), tk(6)], [tk(5), it('name_frostgold')],
  [vb(3000), vb(5000)], [sp(3), sp(4)], [vb(3500), vb(5000)], [tk(5), tk(6)], [[vb(5000), it('title_legend')], [vb(10000), it('frame_frostcrown')]],
].map(([f, g]) => ({ free: [].concat(f), gold: [].concat(g) }));

// Season 1 Hall of Fame titles, by final rank.
const HALL_TITLES = (n) => [`title_s${n}_champ`, `title_s${n}_second`, `title_s${n}_third`];

const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
const err = (msg, status = 400) => Object.assign(new Error(msg), { status, expose: true });
const tierOf = (xp) => Math.min(TIERS, 1 + Math.floor(xp / TIER_XP));
const bonusOf = (xp) => Math.max(0, Math.floor((xp - (TIERS - 1) * TIER_XP) / TIER_XP));

function createSeason({ db, cfg, shop, isBanned = () => false, getLottery = () => null, clock = Date.now }) {
  const S = cfg.season;
  const ended = () => clock() >= S.endsAt;
  const ITEM = Object.fromEntries(shop.ITEMS.map((i) => [i.id, i]));

  // Where each pass item comes from, so the shop can say "Season Pass · tier 20".
  const SOURCE = {};
  TRACK.forEach((t, i) => { for (const k of ['free', 'gold']) for (const r of t[k]) if (r.type === 'item') SOURCE[r.id] = { tier: i + 1, track: k }; });

  function ensure(u) {
    if (!u.pass || u.pass.season !== S.id) u.pass = { season: S.id, xp: 0, gold: false, free: [], goldClaimed: [], bonus: 0, day: null, roundXp: 0, quickXp: 0 };
    u.level = tierOf(u.pass.xp);
    return u.pass;
  }

  // Adds XP and returns what changed. `kind`: round, quick, task or daily (round and quick have daily caps).
  function addXp(u, amount, kind = 'task') {
    const p = ensure(u);
    if (ended() || !(amount > 0)) return { xpGained: 0, tierUp: null };
    const today = dayKey(clock());
    if (p.day !== today) { p.day = today; p.roundXp = 0; p.quickXp = 0; }
    let n = Math.floor(amount);
    if (kind === 'round') { n = Math.min(n, ROUND_XP_DAY - p.roundXp); p.roundXp += Math.max(0, n); }
    if (kind === 'quick') { n = Math.min(n, QUICK_XP_DAY - p.quickXp); p.quickXp += Math.max(0, n); }
    if (n <= 0) return { xpGained: 0, tierUp: null };
    const before = tierOf(p.xp), bonusBefore = bonusOf(p.xp);
    p.xp += n;
    u.level = tierOf(p.xp);
    const tierUp = u.level > before ? { tier: u.level, from: before } : bonusOf(p.xp) > bonusBefore ? { tier: u.level, bonus: bonusOf(p.xp) } : null;
    return { xpGained: n, tierUp };
  }

  const onRound = (u, ev) => addXp(u, ev.bet >= 10 ? ROUND_XP : ev.bet > 0 ? 2 : 0, 'round');

  // ------------------------------- Rewards ---------------------------------
  const label = (r) => {
    if (r.type === 'vb') return { ...r, name: `${r.n.toLocaleString('en-US')} VB` };
    if (r.type === 'tickets') return { ...r, name: `${r.n} lottery ticket${r.n === 1 ? '' : 's'}` };
    if (r.type === 'spins') return { ...r, name: `${r.n} Bonus Wheel spin${r.n === 1 ? '' : 's'}` };
    const i = ITEM[r.id];
    return { ...r, name: i.name, slot: i.slot, value: i.value || null };
  };

  // Hands out rewards and adds them to `sum`.
  function give(u, list, sum) {
    for (const r of list) {
      if (r.type === 'vb') { u.balance += r.n; sum.vb += r.n; }
      if (r.type === 'tickets') { const l = getLottery(); if (l) l.grant(u, r.n); sum.tickets += r.n; }
      if (r.type === 'spins') { u.bonusWheel = { ...(u.bonusWheel || {}), extra: ((u.bonusWheel && u.bonusWheel.extra) || 0) + r.n }; sum.spins += r.n; }
      if (r.type === 'item') { shop.grant(u, r.id); sum.items.push(label(r)); }
    }
  }
  const newSum = () => ({ vb: 0, tickets: 0, spins: 0, items: [], tiers: 0 });
  function record(u, sum, what) {
    if (!sum.vb && !sum.tickets && !sum.spins && !sum.items.length) return;
    const parts = [sum.vb && `${sum.vb.toLocaleString('en-US')} VB`, sum.tickets && `${sum.tickets} ticket${sum.tickets === 1 ? '' : 's'}`, sum.spins && `${sum.spins} spin${sum.spins === 1 ? '' : 's'}`, ...sum.items.map((i) => i.name)].filter(Boolean);
    u.history.unshift({ t: clock(), game: 'pass', bet: 0, payout: sum.vb, details: `Season Pass ${what}: ${parts.join(', ')}` });
    if (u.history.length > KEEP) u.history.length = KEEP;
  }

  function claimOne(u, track, tier, sum) {
    const p = ensure(u);
    const t = Number(tier);
    if (!Number.isInteger(t) || t < 1 || t > TIERS) throw err('Unknown tier.');
    if (track !== 'free' && track !== 'gold') throw err('Unknown reward.');
    if (t > u.level) throw err(`Reach tier ${t} first.`);
    if (track === 'gold' && !p.gold) throw err('That reward is on the Gold Pass.');
    const done = track === 'gold' ? p.goldClaimed : p.free;
    if (done.includes(t)) throw err('Already claimed.');
    done.push(t);
    give(u, TRACK[t - 1][track], sum);
    sum.tiers++;
  }

  function claim(u, track, tier) {
    const sum = newSum();
    claimOne(u, track, tier, sum);
    record(u, sum, `tier ${tier}`);
    return sum;
  }

  // Everything ready on both tracks, plus bonus tiers.
  function claimAll(u) {
    const p = ensure(u);
    const sum = newSum();
    for (let t = 1; t <= u.level; t++) {
      if (!p.free.includes(t)) claimOne(u, 'free', t, sum);
      if (p.gold && !p.goldClaimed.includes(t)) claimOne(u, 'gold', t, sum);
    }
    const extra = bonusOf(p.xp) - p.bonus;
    if (extra > 0) { p.bonus += extra; u.balance += extra * BONUS_VB; sum.vb += extra * BONUS_VB; sum.tiers += extra; }
    if (!sum.tiers) throw err('Nothing to claim yet. Earn XP to reach the next tier.');
    record(u, sum, 'rewards');
    return sum;
  }

  function buyGold(u) {
    const p = ensure(u);
    if (p.gold) throw err('You already have the Gold Pass.');
    if (ended()) throw err('This season is over.');
    if (u.balance < GOLD_PRICE) throw err(`The Gold Pass costs ${GOLD_PRICE.toLocaleString('en-US')} ${cfg.currencyShort}.`);
    u.balance -= GOLD_PRICE;
    p.gold = true;
    u.history.unshift({ t: clock(), game: 'pass', bet: 0, payout: 0, details: `Unlocked the Gold Pass for ${GOLD_PRICE.toLocaleString('en-US')} VB` });
    if (u.history.length > KEEP) u.history.length = KEEP;
  }

  // How many rewards are waiting (for the nav dot and the lobby).
  function ready(u) {
    const p = ensure(u);
    let n = 0;
    for (let t = 1; t <= u.level; t++) { if (!p.free.includes(t)) n++; if (p.gold && !p.goldClaimed.includes(t)) n++; }
    return n + Math.max(0, bonusOf(p.xp) - p.bonus);
  }

  // Small version for /api/me.
  function summary(u) {
    const p = ensure(u);
    // `into`: XP toward the next tier (after tier 50, toward the next bonus tier).
    return { tier: u.level, xp: p.xp, into: p.xp % TIER_XP, need: TIER_XP, max: TIERS, gold: p.gold, ready: ready(u) };
  }

  function view(u) {
    const p = ensure(u);
    return {
      ...info(u), ...summary(u),
      goldPrice: GOLD_PRICE, bonusVb: BONUS_VB, bonusReady: Math.max(0, bonusOf(p.xp) - p.bonus), bonusClaimed: p.bonus,
      today: { roundXp: p.day === dayKey(clock()) ? p.roundXp : 0, roundCap: ROUND_XP_DAY, quickXp: p.day === dayKey(clock()) ? p.quickXp : 0, quickCap: QUICK_XP_DAY },
      xpFor: { round: ROUND_XP, daily: DAILY_XP },
      tiers: TRACK.map((t, i) => ({ n: i + 1, free: t.free.map(label), gold: t.gold.map(label), freeClaimed: p.free.includes(i + 1), goldClaimed: p.goldClaimed.includes(i + 1) })),
    };
  }

  // ------------------------------ Season info ------------------------------
  function info(u) {
    const s = db.data.season || {};
    return {
      season: { id: S.id, name: S.name, startedAt: s.startedAt || null, endsAt: S.endsAt, ended: ended() },
      welcome: !!u && u.seasonSeen !== S.id && !!(u.past && u.past.length),
      past: (u && u.past) || [],
    };
  }
  function seen(u) { u.seasonSeen = S.id; }
  const hall = () => db.data.seasons || [];

  // ------------------------------- New season ------------------------------
  const needsStart = () => (db.data.season ? db.data.season.id : 1) < S.id;

  // Keeps the season that just ended: top players, biggest wins and lottery winners.
  function archive(id, users, now) {
    const pub = (u) => ({ username: u.username, avatar: u.avatar, ...shop.look(u) });
    const ranked = users.filter((u) => !isBanned(u) && u.stats.rounds > 0).sort((a, b) => b.balance - a.balance);
    const rank = new Map(ranked.map((u, i) => [u, i + 1]));
    const sum = (k) => users.reduce((a, u) => a + (u.stats[k] || 0), 0);
    const entry = {
      id, name: `Season ${id}`, endedAt: now, players: ranked.length, rounds: sum('rounds'), wagered: sum('wagered'),
      top: ranked.slice(0, 10).map((u) => ({ ...pub(u), balance: u.balance, level: u.level || 1, rounds: u.stats.rounds })),
      biggestWins: users.filter((u) => !isBanned(u) && u.stats.biggestWin > 0).sort((a, b) => b.stats.biggestWin - a.stats.biggestWin).slice(0, 5).map((u) => ({ ...pub(u), amount: u.stats.biggestWin })),
      lottery: ((db.data.lottery && db.data.lottery.wins) || []).slice(0, 10).map((w) => ({ username: w.username, avatar: w.avatar, amount: w.amount, round: w.round, t: w.t })),
    };
    db.data.seasons = [entry, ...(db.data.seasons || []).filter((s) => s.id !== id)];
    for (const u of users) {
      const r = rank.get(u) || null;
      u.past = [{ season: id, name: entry.name, balance: u.balance, level: u.level || 1, rounds: u.stats.rounds, wagered: u.stats.wagered, biggestWin: u.stats.biggestWin, rank: r, of: ranked.length }, ...(u.past || []).filter((x) => x.season !== id)];
      // Titles for the top three, the top ten, and everyone who played.
      const titles = [];
      if (r && r <= 3) titles.push(HALL_TITLES(id)[r - 1]);
      if (r && r <= 10) titles.push(`title_s${id}_top10`);
      if (r) titles.push(`title_s${id}_vet`);
      const have = titles.filter((t) => ITEM[t]);
      for (const t of have) shop.grant(u, t);
      if (have.length && !(u.cosmetics && u.cosmetics.title)) u.cosmetics.title = have[0];
    }
    return entry;
  }

  function resetUser(u, now) {
    u.balance = cfg.startingBalance;
    u.stats = { rounds: 0, wagered: 0, won: 0, wins: 0, losses: 0, biggestWin: 0, bestMultiplier: 0, coinStreak: 0, perGame: {}, liveRounds: 0, duelWins: 0, tasksDone: 0, jackpotWon: 0 };
    u.history = [{ t: now, game: 'season', bet: 0, payout: 0, details: `${S.name} (Season ${S.id}) started: every balance is back to ${cfg.startingBalance.toLocaleString('en-US')}` }];
    u.xp = 0;
    u.pass = null;
    ensure(u);
    u.tasks = null;
    u.cashback = 0;
    u.vipTier = 0;
    u.active = {};
    u.gifts = null;
    u.lastRefill = 0;
    delete u.pokerSeat; // chips at a poker table were Season 1 money
    delete u.lotteryNotice;
  }

  // Runs once per season, before the live tables or the lottery start. Returns the archive entry, or null.
  function start(now = clock()) {
    if (!needsStart()) return null;
    const old = db.data.season ? db.data.season.id : 1;
    const users = Object.values(db.data.users);
    const entry = users.length ? archive(old, users, now) : null;
    for (const u of users) resetUser(u, now);
    db.data.duels = [];
    db.data.sportsBets = [];
    delete db.data.lottery; // a fresh lottery with the new pot
    delete db.data.jackpot;
    db.data.season = { id: S.id, name: S.name, startedAt: now, endsAt: S.endsAt };
    return entry;
  }

  return {
    ensure, addXp, onRound, claim, claimAll, buyGold, ready, summary, view, info, seen, hall, needsStart, start,
    source: (id) => SOURCE[id] || null,
    TIER_XP, TIERS, GOLD_PRICE, DAILY_XP, TRACK,
  };
}

module.exports = createSeason;
module.exports.tierOf = tierOf;
