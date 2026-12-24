'use strict';

// ----------------------------------------------------------------------------
// Velvet Lottery: one sitewide draw at a time. The pot starts at a seed amount
// and every ticket bought adds its whole price to it. Anyone can buy as many
// tickets as they can afford until the draw closes; then one ticket is picked at
// random, so every ticket has exactly the same chance, and it wins the whole pot.
// If no tickets were sold, the pot rolls over to the next draw.
// Free tickets (Season Pass rewards) are real entries but add nothing to the pot.
// Draws close on a fixed clock (weekly, see config.js). The deadline is saved, so
// if the server was asleep or restarting, the draw runs as soon as it is back.
// ----------------------------------------------------------------------------

const crypto = require('crypto');

const HISTORY = 10;
const HOUSE_KEEP = 100; // rows kept in a player's history

function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }

function createLottery({ db, cfg, isBanned = () => false, broadcast = () => {}, save = () => {}, manual = false, clock = Date.now }) {
  const SEED = cfg.lotterySeed, PRICE = cfg.lotteryTicketPrice, EVERY = cfg.lotteryEveryMs, OFFSET = cfg.lotteryOffsetMs || 0;
  const nextClose = (now) => (Math.floor((now - OFFSET) / EVERY) + 1) * EVERY + OFFSET;
  const sum = (tickets) => Object.values(tickets).reduce((a, n) => a + n, 0);
  // The very first draw is never a short one: with under half a period left, it runs on to the next close.
  const firstClose = (now) => { const end = nextClose(now); return end - now < EVERY / 2 ? end + EVERY : end; };
  const L = () => {
    if (!db.data.lottery) db.data.lottery = { round: 1, endsAt: firstClose(clock()), tickets: {}, free: {}, pot: SEED, last: null, wins: [] };
    const l = db.data.lottery;
    if (l.pot === undefined) l.pot = SEED + sum(l.tickets) * PRICE; // saved before the pot existed
    if (!l.free) l.free = {};
    return l;
  };

  const publicState = () => {
    const l = L();
    return { round: l.round, remaining: Math.max(0, l.endsAt - clock()), sold: sum(l.tickets), players: Object.keys(l.tickets).length, pot: l.pot };
  };
  let timer = null;
  const changed = () => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; broadcast({ type: 'lottery', ...publicState() }); }, 800);
    if (timer.unref) timer.unref();
  };

  const addHistory = (user, row) => {
    user.history.unshift(row);
    if (user.history.length > HOUSE_KEEP) user.history.length = HOUSE_KEEP;
  };

  function draw(now, rand) {
    const l = L();
    // Banned players' tickets don't count.
    const entries = Object.entries(l.tickets).filter(([k]) => db.data.users[k] && !isBanned(db.data.users[k]));
    const sold = entries.reduce((a, [, n]) => a + n, 0);
    let win = null;
    if (sold) {
      let x = rand(sold);
      let i = 0;
      while (x >= entries[i][1]) x -= entries[i++][1];
      const [key, count] = entries[i];
      const u = db.data.users[key];
      const prize = l.pot;
      u.balance += prize;
      u.stats.lotteryWon = (u.stats.lotteryWon || 0) + prize;
      // Shown the next time they open the site, even if they were offline for the draw.
      u.lotteryNotice = { amount: ((u.lotteryNotice && u.lotteryNotice.amount) || 0) + prize };
      addHistory(u, { t: now, game: 'lottery', bet: 0, payout: prize, details: `Won lottery draw #${l.round} with ${count} of ${sold} tickets` });
      win = { round: l.round, username: u.username, avatar: u.avatar, amount: prize, count, sold, players: entries.length, t: now };
      l.wins.unshift(win);
      if (l.wins.length > HISTORY) l.wins.length = HISTORY;
      l.last = { round: l.round, tickets: l.tickets };
      l.pot = SEED;
    }
    // No winner: the pot carries over to the next draw.
    l.round++;
    l.tickets = {};
    l.free = {};
    l.endsAt = nextClose(now);
    save();
    broadcast({ type: 'lotterydraw', win });
    return win;
  }

  function tick(rand = (n) => crypto.randomInt(n)) {
    const now = clock();
    return now >= L().endsAt ? draw(now, rand) : null;
  }

  function buy(user, count) {
    tick(); // a draw that is due always runs before new tickets are sold
    const n = Number(count);
    if (!Number.isSafeInteger(n) || n < 1) throw err('Choose how many tickets to buy.');
    const cost = n * PRICE;
    if (cost > user.balance) throw err(`Not enough ${cfg.currencyName}.`);
    const l = L();
    const key = user.username.toLowerCase();
    user.balance -= cost;
    user.stats.lotterySpent = (user.stats.lotterySpent || 0) + cost;
    l.tickets[key] = (l.tickets[key] || 0) + n;
    l.pot += cost;
    // Several purchases in a row share one history row.
    const top = user.history[0];
    if (top && top.game === 'lottery' && top.draw === l.round) {
      top.bet += cost;
      top.t = clock();
      top.details = `${top.bet / PRICE} tickets for lottery draw #${l.round}`;
    } else {
      addHistory(user, { t: clock(), game: 'lottery', bet: cost, payout: 0, draw: l.round, details: `${n} ticket${n === 1 ? '' : 's'} for lottery draw #${l.round}` });
    }
    save();
    changed();
    return { bought: n, cost };
  }

  // Free tickets for the current draw (Season Pass rewards).
  function grant(user, count) {
    tick();
    const n = Math.floor(Number(count));
    if (!(n > 0)) return 0;
    const l = L();
    const key = user.username.toLowerCase();
    l.tickets[key] = (l.tickets[key] || 0) + n;
    l.free[key] = (l.free[key] || 0) + n;
    save();
    changed();
    return n;
  }

  function view(user) {
    tick();
    const l = L();
    const key = user.username.toLowerCase();
    return {
      ...publicState(), prize: l.pot, seed: SEED, price: PRICE, everyMs: EVERY, mine: l.tickets[key] || 0, free: l.free[key] || 0, wins: l.wins,
      lastMine: l.last ? { round: l.last.round, count: l.last.tickets[key] || 0 } : null,
    };
  }

  // One-time "you won" message.
  function takeNotice(user) {
    const n = user.lotteryNotice || null;
    if (n) { delete user.lotteryNotice; save(); }
    return n;
  }

  if (!manual) setInterval(() => { try { tick(); } catch (e) { console.error('Lottery draw failed:', e); } }, 1000).unref();
  return { buy, grant, view, takeNotice, tick };
}

module.exports = createLottery;
