'use strict';

// ----------------------------------------------------------------------------
// Sportsbook (play money): bet VB on REAL upcoming games. Fixtures, live scores and
// results come from ESPN's free public scoreboard feed (no key needed). Money-line odds
// are taken from that feed when it has them, otherwise estimated from team records.
// Bets lock in the odds at the time they're placed and settle automatically when the
// game is final (postponed/cancelled games are refunded).
//
// We only use numbers from the feed: no sportsbook names, links or logos are ever shown.
// ----------------------------------------------------------------------------

const FEED = 'https://site.api.espn.com/apis/site/v2/sports/';
const LEAGUES = [
  { id: 'nfl', path: 'football/nfl', name: 'NFL', icon: '🏈', draw: false },
  { id: 'nba', path: 'basketball/nba', name: 'NBA', icon: '🏀', draw: false },
  { id: 'nhl', path: 'hockey/nhl', name: 'NHL', icon: '🏒', draw: false },
  { id: 'mlb', path: 'baseball/mlb', name: 'MLB', icon: '⚾', draw: false },
  { id: 'ncaaf', path: 'football/college-football', name: 'College Football', icon: '🏈', draw: false },
  { id: 'ncaab', path: 'basketball/mens-college-basketball', name: 'College Basketball', icon: '🏀', draw: false },
  { id: 'epl', path: 'soccer/eng.1', name: 'Premier League', icon: '⚽', draw: true },
  { id: 'laliga', path: 'soccer/esp.1', name: 'La Liga', icon: '⚽', draw: true },
  { id: 'bund', path: 'soccer/ger.1', name: 'Bundesliga', icon: '⚽', draw: true },
  { id: 'seriea', path: 'soccer/ita.1', name: 'Serie A', icon: '⚽', draw: true },
  { id: 'ucl', path: 'soccer/uefa.champions', name: 'Champions League', icon: '⚽', draw: true },
  { id: 'mls', path: 'soccer/usa.1', name: 'MLS', icon: '⚽', draw: true },
];
const BY_LEAGUE = Object.fromEntries(LEAGUES.map((l) => [l.id, l]));
const REFRESH_MS = 3 * 60 * 1000;
const SETTLE_MS = 2 * 60 * 1000;
const DAYS_AHEAD = 3; // today + 2 more (US Eastern dates)
const CLOSE_BEFORE_MS = 60 * 1000; // betting closes 1 minute before start
const MAX_OPEN = 25;
const MAX_LEGS = 5;
const MAX_ODDS = 1000;
const MARGIN = 0.95; // only used when we estimate odds ourselves

function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }
const r2 = (x) => Math.floor(x * 100 + 1e-6) / 100; // epsilon: 1 + 130/100 must be 2.30, not 2.29
// YYYYMMDD in US Eastern time (built from parts: locale formats differ between systems).
const ET_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const etDate = (t) => { const p = Object.fromEntries(ET_FMT.formatToParts(new Date(t)).map((x) => [x.type, x.value])); return `${p.year}${p.month}${p.day}`; };
function americanToDecimal(s) {
  const n = Number(String(s || '').replace('EVEN', '+100'));
  if (!Number.isFinite(n) || n === 0) return null;
  return r2(n > 0 ? 1 + n / 100 : 1 + 100 / -n);
}
const winPct = (rec) => { const m = /^(\d+)-(\d+)(?:-(\d+))?/.exec(rec || ''); if (!m) return 0.5; const w = +m[1], l = +m[2], t = +(m[3] || 0); const g = w + l + t; return g ? (w + t / 2 + 1) / (g + 2) : 0.5; };

// Turn one ESPN event into our compact game object (or null if it's not usable).
function parseEvent(ev, league) {
  try {
    const c = ev.competitions[0];
    const home = c.competitors.find((x) => x.homeAway === 'home');
    const away = c.competitors.find((x) => x.homeAway === 'away');
    if (!home || !away) return null;
    const team = (x) => ({
      name: x.team.displayName || x.team.name, short: x.team.shortDisplayName || x.team.name, abbr: x.team.abbreviation || '',
      color: /^[0-9a-f]{6}$/i.test(x.team.color || '') ? '#' + x.team.color : '#6d28d9',
      record: (x.records && x.records[0] && x.records[0].summary) || '', score: x.score !== undefined ? Number(x.score) : null, winner: !!x.winner,
    });
    const st = ev.status && ev.status.type ? ev.status.type : {};
    const g = {
      id: String(ev.id), league: league.id, start: Date.parse(ev.date), home: team(home), away: team(away),
      state: st.state || 'pre', // pre | in | post
      completed: !!st.completed, statusName: st.name || '', detail: (ev.status && (ev.status.type.shortDetail || ev.status.type.detail)) || '',
      odds: null,
    };
    // Money line from the feed (numbers only).
    const o = (c.odds || [])[0];
    const ml = o && o.moneyline;
    const pickOdds = (side) => ml && ml[side] ? americanToDecimal((ml[side].close || ml[side].open || {}).odds) : null;
    let oh = pickOdds('home'), oa = pickOdds('away'), od = league.draw ? pickOdds('draw') : null;
    if (league.draw && !od && o && o.drawOdds && o.drawOdds.moneyLine) od = americanToDecimal(o.drawOdds.moneyLine);
    if (!(oh && oa && (!league.draw || od))) {
      // Estimate from records (log5 + home edge).
      const a = winPct(g.home.record), b = winPct(g.away.record);
      let ph = (a * (1 - b)) / (a * (1 - b) + b * (1 - a) || 1);
      ph = Math.min(0.85, Math.max(0.15, ph + 0.04));
      if (league.draw) {
        const pd = 0.26;
        oh = r2(MARGIN / (ph * (1 - pd))); oa = r2(MARGIN / ((1 - ph) * (1 - pd))); od = r2(MARGIN / pd);
      } else { oh = r2(MARGIN / ph); oa = r2(MARGIN / (1 - ph)); }
    }
    const clamp = (x) => (x ? Math.min(50, Math.max(1.01, x)) : null);
    g.odds = { home: clamp(oh), away: clamp(oa), draw: league.draw ? clamp(od) : null };
    return g;
  } catch { return null; }
}

function createSports({ engine, cfg, db, settle, sendTo, save, fetchImpl = (...a) => fetch(...a), manual = false }) {
  const games = new Map(); // id -> game
  let updatedAt = 0;
  let lastError = null;
  if (!db.data.sportsBets) db.data.sportsBets = [];
  const bets = () => db.data.sportsBets;

  async function getJson(url) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetchImpl(url, { signal: ctl.signal, headers: { Accept: 'application/json', 'User-Agent': 'VelvetCasinoArcade/1.0' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(to); }
  }

  async function refresh() {
    const dates = Array.from({ length: DAYS_AHEAD }, (_, i) => etDate(Date.now() + i * 86400000));
    const fresh = new Map();
    let ok = 0;
    for (const lg of LEAGUES) {
      for (const d of dates) {
        try {
          const j = await getJson(`${FEED}${lg.path}/scoreboard?dates=${d}&limit=100`);
          for (const ev of j.events || []) { const g = parseEvent(ev, lg); if (g) fresh.set(g.id, g); }
          ok++;
        } catch (e) { lastError = e.message; }
      }
    }
    if (ok) {
      // Keep games that still have open bets, even if they dropped off the scoreboard.
      for (const [id, g] of games) if (!fresh.has(id) && bets().some((b) => b.status === 'open' && b.legs.some((l) => l.game === id))) fresh.set(id, g);
      games.clear();
      for (const [id, g] of fresh) games.set(id, g);
      updatedAt = Date.now();
    }
    await settleAll();
  }

  // Look up results for games with open bets that we don't have a final score for.
  async function settleAll() {
    const open = bets().filter((b) => b.status === 'open');
    if (!open.length) return;
    const need = new Set();
    for (const b of open) for (const l of b.legs) {
      const g = games.get(l.game);
      if (!g || (!g.completed && Date.now() > l.start + 2 * 3600 * 1000 && g.state !== 'post')) need.add(l.game + '|' + l.league);
    }
    let n = 0;
    for (const key of need) {
      if (n++ >= 15) break;
      const [id, lgId] = key.split('|');
      const lg = BY_LEAGUE[lgId];
      try {
        const s = await getJson(`${FEED}${lg.path}/summary?event=${id}`);
        const hc = s.header && s.header.competitions && s.header.competitions[0];
        if (hc) {
          const g = parseEvent({ id, date: hc.date, status: hc.status, competitions: [{ competitors: hc.competitors, odds: [] }] }, lg);
          if (g) { const old = games.get(id); g.odds = old ? old.odds : g.odds; games.set(id, g); }
        }
      } catch (e) { lastError = e.message; }
    }
    let changed = false;
    for (const b of open) if (trySettle(b)) changed = true;
    if (changed) save();
  }

  // Result of one leg: 'won' | 'lost' | 'void' | null (not finished yet).
  function legResult(l) {
    const g = games.get(l.game);
    if (!g) return null;
    if (/POSTPONED|CANCELED|CANCELLED|ABANDONED|FORFEIT/.test(g.statusName)) return 'void';
    if (!g.completed) return null;
    const h = g.home.score, a = g.away.score;
    if (h === null || a === null) return null;
    const res = h > a ? 'home' : a > h ? 'away' : 'draw';
    if (res === 'draw' && !BY_LEAGUE[l.league].draw) return 'void'; // e.g. an NFL tie: refund that leg
    return res === l.pick ? 'won' : 'lost';
  }

  function trySettle(b) {
    const results = b.legs.map(legResult);
    if (results.includes('lost')) return finalize(b, results, 0);
    if (results.includes(null)) return false;
    const odds = b.legs.reduce((a, l, i) => a * (results[i] === 'void' ? 1 : l.odds), 1);
    const allVoid = results.every((r) => r === 'void');
    return finalize(b, results, allVoid ? b.stake : b.stake * Math.min(MAX_ODDS, odds), allVoid);
  }

  function finalize(b, results, payout, voided = false) {
    b.legs.forEach((l, i) => { l.result = results[i]; });
    b.status = voided ? 'void' : payout > 0 ? 'won' : 'lost';
    b.settledAt = Date.now();
    const label = b.legs.length > 1 ? `${b.legs.length}-leg parlay` : `${b.legs[0].pickName} (${b.legs[0].matchup})`;
    if (voided) {
      const u = db.data.users[b.key];
      if (u) { u.balance += b.stake; sendTo(b.key, { type: 'refund', balance: u.balance, reason: `Your bet on ${label} was refunded (game postponed/cancelled).` }); }
      b.payout = b.stake;
    } else {
      const res = settle(b.key, 'sports', b.stake, payout, `Sportsbook: ${label} · ${b.status}`);
      b.payout = res ? res.payout : 0;
      sendTo(b.key, { type: 'sportsbet', bet: publicBet(b) });
    }
    return true;
  }

  // Tidy up: keep each player's last 30 settled bets.
  function prune() {
    const byUser = new Map();
    const keep = [];
    for (const b of [...bets()].sort((x, y) => (y.placedAt || 0) - (x.placedAt || 0))) {
      if (b.status === 'open') { keep.push(b); continue; }
      const n = byUser.get(b.key) || 0;
      if (n < 30) { keep.push(b); byUser.set(b.key, n + 1); }
    }
    db.data.sportsBets = keep;
  }

  const publicBet = (b) => ({ id: b.id, legs: b.legs, stake: b.stake, odds: b.odds, status: b.status, payout: b.payout || 0, placedAt: b.placedAt });
  const publicGame = (g) => ({ ...g, open: g.state === 'pre' && g.start - CLOSE_BEFORE_MS > Date.now() });

  function list() {
    const now = Date.now();
    const leagues = LEAGUES.map((lg) => ({
      id: lg.id, name: lg.name, icon: lg.icon, draw: lg.draw,
      games: [...games.values()].filter((g) => g.league === lg.id && (g.state !== 'post' || now - g.start < 12 * 3600 * 1000))
        .sort((a, b) => (a.state === 'in' ? -1 : 0) - (b.state === 'in' ? -1 : 0) || a.start - b.start).map(publicGame),
    })).filter((l) => l.games.length);
    return { leagues, updatedAt, ok: !!updatedAt, error: updatedAt ? null : lastError };
  }

  let timer1 = null, timer2 = null;
  if (!manual) {
    refresh().catch(() => {});
    timer1 = setInterval(() => refresh().catch(() => {}), REFRESH_MS); timer1.unref();
    timer2 = setInterval(() => { settleAll().catch(() => {}); prune(); }, SETTLE_MS); timer2.unref();
  }

  let nextId = Date.now();
  const actions = {
    'sports/list'() { return list(); },
    'sports/mine'(u, key) { return { bets: bets().filter((b) => b.key === key).sort((a, b) => b.placedAt - a.placedAt).slice(0, 40).map(publicBet) }; },
    'sports/bet'(u, key, b) {
      const legsIn = Array.isArray(b.legs) ? b.legs : [];
      if (!legsIn.length) throw err('Add a pick to your bet slip.');
      if (legsIn.length > MAX_LEGS) throw err(`A parlay can have up to ${MAX_LEGS} picks.`);
      if (bets().filter((x) => x.key === key && x.status === 'open').length >= MAX_OPEN) throw err(`You can have up to ${MAX_OPEN} open bets.`);
      const seen = new Set();
      const legs = [];
      for (const l of legsIn) {
        const g = games.get(String(l && l.game));
        if (!g) throw err('That game is no longer available.');
        if (!(g.state === 'pre' && g.start - CLOSE_BEFORE_MS > Date.now())) throw err(`${g.away.short} @ ${g.home.short} has already started.`);
        if (seen.has(g.id)) throw err('Only one pick per game in a parlay.');
        seen.add(g.id);
        const pick = String(l.pick);
        if (!['home', 'away', 'draw'].includes(pick) || !g.odds[pick]) throw err('Invalid pick.');
        const odds = g.odds[pick];
        // Odds move: if the player saw a better price than we have now, ask them to confirm again.
        if (l.odds && Math.abs(Number(l.odds) - odds) > 0.001) throw err(`The odds for ${g.away.short} @ ${g.home.short} just changed to ${odds}. Check your slip and try again.`, 409);
        legs.push({
          game: g.id, league: g.league, pick, odds, start: g.start,
          matchup: `${g.away.short} @ ${g.home.short}`, pickName: pick === 'draw' ? 'Draw' : g[pick].name,
        });
      }
      const odds = r2(Math.min(MAX_ODDS, legs.reduce((a, l) => a * l.odds, 1)));
      const stake = engine.takeBet(u, b.stake);
      const bet = { id: String(nextId++), key, legs, stake, odds, status: 'open', placedAt: Date.now() };
      bets().push(bet);
      save();
      return { ok: true, balance: u.balance, bet: publicBet(bet) };
    },
  };

  function refundInFlight() { /* bets are stored in the database and settle after a restart */ }

  return { actions, list, refundInFlight, refresh, settleAll, _games: games, parseEvent, americanToDecimal, LEAGUES };
}

module.exports = createSports;
