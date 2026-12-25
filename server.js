'use strict';
// Velvet Casino Arcade: zero-dependency Node.js server (Node 18+).
// Play-money only. No payments, no cash value, no real-money gambling.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');

const CONFIG = require('./server/config');
const Store = require('./server/store');
const achievements = require('./server/achievements');
const createEngine = require('./server/games');
const tasks = require('./server/tasks');
const createLive = require('./server/live');
const createFriends = require('./server/friends');
const shop = require('./server/shop');
const createSeason = require('./server/season');
const createLottery = require('./server/lottery');
const createAdmin = require('./server/admin');
const createChat = require('./server/chat');
const vip = require('./server/vip');

const scrypt = promisify(crypto.scrypt);
const db = new Store(CONFIG.dataFile);
let live = null; // created after the database loads
let lottery = null; // same
let chat = null; // created once the helpers it uses are defined (below)
// Seasons and the Season Pass (every round earns pass XP).
const season = createSeason({ db, cfg: CONFIG, shop, isBanned: (u) => !!admin.banInfo(u), getLottery: () => lottery });
const engine = createEngine(CONFIG, achievements, {
  // Runs after every finished round, solo or live.
  onFinish(user, ev) {
    if (ev.duelWin) user.stats.duelWins = (user.stats.duelWins || 0) + 1;
    const extra = tasks.track(user, ev);
    Object.assign(extra, season.onRound(user, ev));
    Object.assign(extra, vip.onRound(user, ev));
    if (live) live.onRound(user, ev);
    if (chat && !(isLuckUser(user) && user.alwaysWin === true)) chat.onRound(user, ev);
    return extra;
  },
});
const friends = createFriends({ db, getLive: () => live });
const admin = createAdmin({ db, cfg: CONFIG, getLive: () => live });
const PUBLIC_DIR = path.join(__dirname, 'public');
const DAY = 24 * 60 * 60 * 1000;

// ------------------------------- Helpers -------------------------------------
class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; this.expose = true; }
}

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

function sendJson(res, status, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 16 * 1024) { reject(new HttpError(413, 'Request too large.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(v && typeof v === 'object' ? v : {});
      } catch { reject(new HttpError(400, 'Invalid JSON.')); }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const clientIp = (req) => (CONFIG.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
const todayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

// ------------------------------ Rate limiting --------------------------------
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.start > windowMs) { b = { start: now, n: 0 }; buckets.set(key, b); }
  b.n++;
  if (b.n > max) throw new HttpError(429, 'Too many requests. Please slow down and try again shortly.');
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now - b.start > 60 * 60 * 1000) buckets.delete(k);
}, 10 * 60 * 1000).unref();

// ------------------------------- Auth ----------------------------------------
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
async function hashPassword(pw, saltHex) {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const hash = await scrypt(pw, salt, 64, SCRYPT_OPTS);
  return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}
async function verifyPassword(pw, user) {
  const { hash } = await hashPassword(pw, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.passHash, 'hex'));
}

const BLOCKED_NAME_PARTS = ['admin', 'moderator', 'support', 'staff', 'fuck', 'shit', 'bitch', 'cunt', 'nigg', 'fag', 'rape', 'nazi', 'whore', 'slut', 'dick', 'pussy', 'porn'];
function validateUsername(name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new HttpError(400, 'Username must be 3–16 letters, numbers or underscores.');
  const lower = name.toLowerCase();
  if (BLOCKED_NAME_PARTS.some((w) => lower.includes(w))) throw new HttpError(400, 'Please choose a different username.');
}
function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8 || pw.length > 128) throw new HttpError(400, 'Password must be 8–128 characters.');
}

function createSession(res, username) {
  const token = crypto.randomBytes(32).toString('hex');
  db.data.sessions[sha256(token)] = { u: username, exp: Date.now() + CONFIG.sessionDays * DAY };
  db.save();
  setSessionCookie(res, token, CONFIG.sessionDays * 24 * 3600);
}
function setSessionCookie(res, token, maxAge) {
  const parts = [`sid=${token}`, 'HttpOnly', 'SameSite=Strict', 'Path=/', `Max-Age=${maxAge}`];
  if (CONFIG.secureCookies) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
function currentUser(req) {
  const token = parseCookies(req).sid;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const key = sha256(token);
  const s = db.data.sessions[key];
  if (!s) return null;
  if (s.exp < Date.now()) { delete db.data.sessions[key]; db.save(); return null; }
  const user = db.data.users[s.u];
  if (user) user.lastSeen = Date.now(); // saved with the next write (admin panel only)
  return user ? { user, sessionKey: key } : null;
}
setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const [k, s] of Object.entries(db.data.sessions)) if (s.exp < now) { delete db.data.sessions[k]; changed = true; }
  if (changed) db.save();
}, 60 * 60 * 1000).unref();

// ------------------------------ User model -----------------------------------
const AVATARS = ['🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🦄', '🐲', '🦉', '🐺', '🤖', '👾', '🎩', '💎', '🔥', '⭐'];

function newUser(username, pass) {
  return {
    username,
    passHash: pass.hash,
    salt: pass.salt,
    createdAt: Date.now(),
    avatar: AVATARS[crypto.randomInt(AVATARS.length)],
    balance: CONFIG.startingBalance,
    stats: { rounds: 0, wagered: 0, won: 0, wins: 0, losses: 0, biggestWin: 0, bestMultiplier: 0, coinStreak: 0, perGame: {} },
    history: [],
    achievements: {},
    daily: { last: null, streak: 0 },
    lastRefill: 0,
    active: {},
    xp: 0,
    level: 1,
    tasks: null,
    friends: [],
    friendReqIn: [],
    friendReqOut: [],
    cosmetics: { owned: [], frame: null, color: null },
  };
}

// Bring accounts created by older versions up to date.
function migrateUser(u) {
  if (u.xp === undefined) u.xp = 0;
  if (u.level === undefined) u.level = 1;
  if (u.tasks === undefined) u.tasks = null;
  u.active = u.active || {};
  friends.ensure(u);
  shop.ensure(u);
  for (const k of ['liveRounds', 'duelWins', 'tasksDone']) if (u.stats[k] === undefined) u.stats[k] = 0;
  vip.ensure(u);
  if (u.alwaysWin && u.username.toLowerCase() !== createEngine.LUCK_USER) delete u.alwaysWin;
  // The Progressive Jackpot is gone; wins from before still count in the net result.
  if (u.stats.jackpotWon === undefined) u.stats.jackpotWon = 0;
  return u;
}

// Everything won back minus everything put in: games, jackpots, lottery and rakeback.
// Free rewards (daily, quests, the Season Pass, wheel) and gifts aren't results of playing, so they don't count.
function netResult({ stats: s }) {
  return s.won - s.wagered + (s.jackpotWon || 0) + (s.lotteryWon || 0) - (s.lotterySpent || 0) + (s.cashbackClaimed || 0);
}

function dailyInfo(u) {
  const today = todayKey();
  const yesterday = todayKey(Date.now() - DAY);
  const available = u.daily.last !== today;
  const nextStreak = u.daily.last === yesterday ? u.daily.streak + 1 : available ? 1 : u.daily.streak;
  const reward = CONFIG.dailyBase + CONFIG.dailyStreakBonus * (Math.min(nextStreak, CONFIG.dailyStreakMax) - 1);
  const midnight = new Date(today + 'T00:00:00.000Z').getTime() + DAY;
  return { available, streak: u.daily.streak, reward, nextAt: available ? null : midnight };
}
function refillInfo(u) {
  const readyAt = (u.lastRefill || 0) + CONFIG.refillCooldownMs;
  return { eligible: u.balance < CONFIG.refillThreshold, available: u.balance < CONFIG.refillThreshold && Date.now() >= readyAt, nextAt: readyAt, amount: CONFIG.refillAmount };
}
// Bonus Wheel segments: value + weight (out of 10,000). Average ≈ 590 VB per spin.
const BONUS_WHEEL = [
  { v: 100, w: 3000 }, { v: 250, w: 2800 }, { v: 500, w: 1700 }, { v: 750, w: 1200 },
  { v: 1500, w: 800 }, { v: 3000, w: 400 }, { v: 7500, w: 100 },
];
// One free spin every few hours, plus any extra spins won on the Season Pass.
function bonusWheelInfo(u) {
  const bw = u.bonusWheel || {};
  const nextAt = (bw.last || 0) + CONFIG.bonusWheelCooldownMs;
  const free = Date.now() >= nextAt;
  const extra = bw.extra || 0;
  return { available: free || extra > 0, free, nextAt, extra };
}
function giftDay(u) {
  const d = todayKey();
  if (!u.gifts || u.gifts.day !== d) u.gifts = { day: d, sent: 0, received: 0 };
  return u.gifts;
}

// Favourite games (shown first in the lobby) and the games played most recently.
const GAME_IDS = new Set(Object.keys(tasks.GAME_NAMES));
const MAX_FAVS = 24;
const recentGames = (u) => [...new Set((u.history || []).map((h) => h.game).filter((g) => GAME_IDS.has(g)))].slice(0, 8);

chat = createChat({
  db, cfg: CONFIG, getLive: () => live, gameIds: GAME_IDS, giftDay,
  isAdmin: (u) => admin.isAdmin(u), banInfo: (u) => admin.banInfo(u), log: (e) => admin.note(e),
});

function publicUser(u) {
  const pass = season.summary(u); // also keeps u.level (the pass tier) up to date
  return {
    username: u.username,
    avatar: u.avatar,
    balance: u.balance,
    createdAt: u.createdAt,
    stats: u.stats,
    net: netResult(u),
    achievements: u.achievements,
    daily: dailyInfo(u),
    refill: refillInfo(u),
    active: Object.keys(u.active || {}),
    level: u.level,
    xp: pass.into,
    xpToNext: pass.need,
    pass,
    ...season.info(u),
    tasksClaimable: tasks.claimable(u),
    friendRequests: friends.pendingCount(u),
    cosmetics: shop.view(u),
    bonusWheel: bonusWheelInfo(u),
    gifts: { sentToday: giftDay(u).sent, receivedToday: giftDay(u).received, min: CONFIG.giftMin },
    vip: vip.view(u),
    favs: (u.favs || []).filter((g) => GAME_IDS.has(g)),
    recent: recentGames(u),
    chatMute: chat.muteInfo(u),
    isAdmin: admin.isAdmin(u),
    // Only the owner's own account is ever told about the switch.
    ...(isLuckUser(u) ? { alwaysWin: u.alwaysWin === true } : {}),
  };
}
const isLuckUser = (u) => !!u && u.username.toLowerCase() === createEngine.LUCK_USER;

// Error for banned players: the client shows a "banned" screen from the extra data.
function bannedError(info) {
  const until = info.until === null ? 'permanently' : `until ${new Date(info.until).toUTCString()}`;
  return Object.assign(new HttpError(403, `Your account is banned ${until}. Reason: ${info.reason}`), { extra: { banned: info } });
}

// -------------------------------- Routes -------------------------------------
const routes = {};
const route = (method, p, fn, opts = {}) => { routes[`${method} ${p}`] = { fn, ...opts }; };

route('GET', '/api/config', () => ({
  currencyName: CONFIG.currencyName,
  currencyShort: CONFIG.currencyShort,
  startingBalance: CONFIG.startingBalance,
  minBet: CONFIG.minBet,
  maxBet: CONFIG.maxBet,
  minAge: CONFIG.minAge,
  avatars: AVATARS,
  achievements: achievements.DEFS,
  games: engine.info,
  gameNames: tasks.GAME_NAMES,
  // Season Pass items say where they come from.
  shop: shop.ITEMS.map((i) => { const src = season.source(i.id); return src ? { ...i, passTier: src.tier, passTrack: src.track } : i; }),
  emotes: live ? live.EMOTES : [],
  bonusWheel: BONUS_WHEEL.map((s) => s.v),
  refill: { amount: CONFIG.refillAmount, threshold: CONFIG.refillThreshold },
  season: { id: CONFIG.season.id, name: CONFIG.season.name, endsAt: CONFIG.season.endsAt },
}));

route('GET', '/api/tasks', (req, res, body, ctx) => {
  const v = tasks.view(ctx.user);
  db.save();
  return v;
}, { auth: true });

route('POST', '/api/tasks/claim', (req, res, body, ctx) => {
  const scope = body.scope === 'weekly' || body.scope === 'quick' ? body.scope : 'daily';
  const index = body.index === 'bonus' ? 'bonus' : Number(body.index);
  const got = tasks.claim(ctx.user, scope, index);
  const xp = season.addXp(ctx.user, got.xp, got.kind);
  const unlocked = achievements.check(ctx.user, {});
  db.save();
  return { reward: got.reward, xp: xp.xpGained, tierUp: xp.tierUp, unlocked, tasks: tasks.view(ctx.user), user: publicUser(ctx.user) };
}, { auth: true });

// Season Pass: the tiers, claiming rewards, the Gold Pass, and the Hall of Fame.
route('GET', '/api/pass', (req, res, body, ctx) => ({ pass: season.view(ctx.user) }), { auth: true });
route('POST', '/api/pass/claim', (req, res, body, ctx) => {
  rateLimit('pass:' + ctx.user.username, 30, 10000);
  const got = body.all === true ? season.claimAll(ctx.user) : season.claim(ctx.user, body.track, body.tier);
  const unlocked = achievements.check(ctx.user, {});
  db.save();
  return { got, unlocked, pass: season.view(ctx.user), user: publicUser(ctx.user) };
}, { auth: true });
route('POST', '/api/pass/gold', (req, res, body, ctx) => {
  rateLimit('pass:' + ctx.user.username, 30, 10000);
  season.buyGold(ctx.user);
  db.save();
  return { pass: season.view(ctx.user), user: publicUser(ctx.user) };
}, { auth: true });
route('POST', '/api/season/seen', (req, res, body, ctx) => {
  season.seen(ctx.user);
  db.save();
  return { ok: true };
}, { auth: true });
route('GET', '/api/season/hall', () => ({ seasons: season.hall() }), { auth: true });

// Friends: list, requests, invites.
route('GET', '/api/friends', (req, res, body, ctx) => friends.list(ctx.user), { auth: true });
for (const action of ['request', 'accept', 'decline', 'cancel', 'remove', 'invite']) {
  route('POST', `/api/friends/${action}`, (req, res, body, ctx) => {
    rateLimit('friends:' + ctx.user.username, 20, 10000);
    const out = action === 'invite' ? friends.invite(ctx.user, body.username, body.game) : friends[action](ctx.user, body.username);
    const unlocked = achievements.check(ctx.user, {});
    db.save();
    return { ...out, ...friends.list(ctx.user), unlocked, balance: ctx.user.balance };
  }, { auth: true });
}

// Cosmetics shop.
route('GET', '/api/shop', (req, res, body, ctx) => ({ shop: shop.view(ctx.user) }), { auth: true });
route('POST', '/api/shop/buy', (req, res, body, ctx) => {
  rateLimit('shop:' + ctx.user.username, 20, 10000);
  const item = shop.buy(ctx.user, body.id);
  const unlocked = achievements.check(ctx.user, {});
  db.save();
  return { item, unlocked, shop: shop.view(ctx.user), user: publicUser(ctx.user) };
}, { auth: true });
route('POST', '/api/shop/equip', (req, res, body, ctx) => {
  rateLimit('shop:' + ctx.user.username, 20, 10000);
  shop.equip(ctx.user, body.slot, body.id);
  db.save();
  return { shop: shop.view(ctx.user), user: publicUser(ctx.user) };
}, { auth: true });

// Public player profile.
route('GET', '/api/player', (req, res, body, ctx, url) => {
  const name = String(url.searchParams.get('u') || '');
  const p = /^[A-Za-z0-9_]{3,16}$/.test(name) ? db.data.users[name.toLowerCase()] : null;
  if (!p) throw new HttpError(404, 'No player with that username.');
  friends.ensure(p);
  const me = ctx.user;
  const pk = p.username.toLowerCase();
  const relation = me === p ? 'self'
    : me.friends.includes(pk) ? 'friend'
    : me.friendReqIn.includes(pk) ? 'incoming'
    : me.friendReqOut.includes(pk) ? 'outgoing' : 'none';
  const games = Object.entries(p.stats.perGame || {}).sort((a, b) => b[1].rounds - a[1].rounds);
  const pass = season.summary(p);
  return {
    player: {
      username: p.username, avatar: p.avatar, ...shop.look(p), level: p.level || 1, gold: pass.gold, createdAt: p.createdAt,
      online: live ? live.isOnline(pk) : false,
      stats: { rounds: p.stats.rounds, wins: p.stats.wins, biggestWin: p.stats.biggestWin, bestMultiplier: p.stats.bestMultiplier, duelWins: p.stats.duelWins || 0, friends: p.friends.length },
      favoriteGame: games.length ? games[0][0] : null,
      achievements: Object.keys(p.achievements),
      past: (p.past || []).map((x) => ({ season: x.season, name: x.name, rank: x.rank, of: x.of, balance: x.balance, level: x.level })),
      relation,
    },
  };
}, { auth: true });

// Live multiplayer event stream (Server-Sent Events).
route('GET', '/api/live/stream', (req, res, body, ctx) => {
  live.addClient(req, res, ctx.user.username.toLowerCase());
}, { auth: true, raw: true });

route('POST', '/api/register', async (req, res, body) => {
  rateLimit('reg:' + clientIp(req), 10, 60 * 60 * 1000);
  const { username, password, birthYear, acceptTerms } = body;
  validateUsername(username);
  validatePassword(password);
  const year = Number(birthYear);
  const nowYear = new Date().getUTCFullYear();
  if (!Number.isInteger(year) || year < 1900 || year > nowYear) throw new HttpError(400, 'Please enter a valid birth year.');
  // Birth year is only checked, never stored.
  if (nowYear - year < CONFIG.minAge) throw new HttpError(403, `You must be at least ${CONFIG.minAge} to play.`);
  if (acceptTerms !== true) throw new HttpError(400, 'Please confirm you understand the currency is fictional.');
  const key = username.toLowerCase();
  if (db.data.users[key]) throw new HttpError(409, 'That username is taken.');
  const pass = await hashPassword(password);
  if (db.data.users[key]) throw new HttpError(409, 'That username is taken.');
  db.data.users[key] = newUser(username, pass);
  db.save();
  createSession(res, key);
  return { user: publicUser(db.data.users[key]) };
});

route('POST', '/api/login', async (req, res, body) => {
  rateLimit('login:' + clientIp(req), 20, 15 * 60 * 1000);
  const { username, password } = body;
  if (typeof username !== 'string' || typeof password !== 'string' || password.length > 128) throw new HttpError(400, 'Invalid username or password.');
  const user = db.data.users[username.toLowerCase()];
  if (!user) {
    await hashPassword(password); // equalize timing
    throw new HttpError(401, 'Invalid username or password.');
  }
  if (!(await verifyPassword(password, user))) throw new HttpError(401, 'Invalid username or password.');
  const ban = admin.banInfo(user);
  if (ban) throw bannedError(ban);
  createSession(res, username.toLowerCase());
  return { user: publicUser(user) };
});

route('POST', '/api/logout', (req, res, body, ctx) => {
  delete db.data.sessions[ctx.sessionKey];
  db.save();
  setSessionCookie(res, '', 0);
  return { ok: true };
}, { auth: true });

route('GET', '/api/me', (req, res, body, ctx) => ({ user: publicUser(ctx.user) }), { auth: true });

route('POST', '/api/profile', (req, res, body, ctx) => {
  if (!AVATARS.includes(body.avatar) && !shop.ownedAvatars(ctx.user).includes(body.avatar)) throw new HttpError(400, 'Invalid avatar.');
  ctx.user.avatar = body.avatar;
  db.save();
  return { user: publicUser(ctx.user) };
}, { auth: true });

route('POST', '/api/password', async (req, res, body, ctx) => {
  rateLimit('pw:' + ctx.user.username, 10, 15 * 60 * 1000);
  if (typeof body.current !== 'string' || !(await verifyPassword(body.current, ctx.user))) throw new HttpError(401, 'Current password is incorrect.');
  validatePassword(body.next);
  const pass = await hashPassword(body.next);
  ctx.user.passHash = pass.hash;
  ctx.user.salt = pass.salt;
  // Sign out every other session.
  const key = ctx.user.username.toLowerCase();
  for (const [k, s] of Object.entries(db.data.sessions)) if (s.u === key && k !== ctx.sessionKey) delete db.data.sessions[k];
  db.save();
  return { ok: true };
}, { auth: true });

route('POST', '/api/daily', (req, res, body, ctx) => {
  const u = ctx.user;
  const info = dailyInfo(u);
  if (!info.available) throw new HttpError(400, 'Daily reward already claimed. Come back tomorrow!');
  const yesterday = todayKey(Date.now() - DAY);
  u.daily.streak = u.daily.last === yesterday ? u.daily.streak + 1 : 1;
  u.daily.last = todayKey();
  u.balance += info.reward;
  const xp = season.addXp(u, season.DAILY_XP, 'daily');
  const unlocked = achievements.check(u, {});
  db.save();
  return { reward: info.reward, xp: xp.xpGained, tierUp: xp.tierUp, unlocked, user: publicUser(u) };
}, { auth: true });

route('POST', '/api/refill', (req, res, body, ctx) => {
  const u = ctx.user;
  const info = refillInfo(u);
  if (!info.eligible) throw new HttpError(400, `Refills are only for balances under ${CONFIG.refillThreshold}.`);
  if (!info.available) throw new HttpError(400, 'Refill is on cooldown.');
  u.balance += CONFIG.refillAmount;
  u.lastRefill = Date.now();
  db.save();
  return { reward: CONFIG.refillAmount, user: publicUser(u) };
}, { auth: true });

// Velvet Lottery: the current draw, your tickets and recent winners.
route('GET', '/api/lottery', (req, res, body, ctx) => {
  const view = lottery.view(ctx.user);
  return { lottery: view, notice: lottery.takeNotice(ctx.user), balance: ctx.user.balance };
}, { auth: true });
route('POST', '/api/lottery/buy', (req, res, body, ctx) => {
  rateLimit('lottery:' + ctx.user.username, 20, 10000);
  const bought = lottery.buy(ctx.user, body.count);
  return { ...bought, lottery: lottery.view(ctx.user), user: publicUser(ctx.user) };
}, { auth: true });

// Free Bonus Wheel: one spin every few hours, any balance. Extra spins from the Season Pass
// are used only when the free one isn't ready.
route('POST', '/api/bonus-wheel', (req, res, body, ctx) => {
  const u = ctx.user;
  const info = bonusWheelInfo(u);
  if (!info.available) throw new HttpError(400, `Your next free spin is ready in ${Math.ceil((info.nextAt - Date.now()) / 60000)} min.`);
  let x = crypto.randomInt(10000);
  let index = 0;
  for (; index < BONUS_WHEEL.length - 1; index++) { if (x < BONUS_WHEEL[index].w) break; x -= BONUS_WHEEL[index].w; }
  const prize = BONUS_WHEEL[index].v;
  u.balance += prize;
  u.bonusWheel = info.free ? { ...u.bonusWheel, last: Date.now() } : { ...u.bonusWheel, extra: info.extra - 1 };
  u.history.unshift({ t: Date.now(), game: 'bonuswheel', bet: 0, payout: prize, details: `Bonus Wheel${info.free ? '' : ' (extra spin)'}: +${prize}` });
  if (u.history.length > 100) u.history.length = 100;
  const unlocked = achievements.check(u, {});
  db.save();
  return { prize, index, unlocked, user: publicUser(u) };
}, { auth: true });

// Send VB to another player (play money only).
route('POST', '/api/gift', (req, res, body, ctx) => {
  const u = ctx.user;
  rateLimit('gift:' + u.username, 30, 60000); // only stops click-spam; there's no limit on amounts
  const name = String(body.username || '').trim().toLowerCase();
  const to = /^[a-z0-9_]{3,16}$/.test(name) ? db.data.users[name] : null;
  if (!to) throw new HttpError(404, 'No player with that username.');
  if (to === u) throw new HttpError(400, "You can't send VB to yourself.");
  if (admin.banInfo(to)) throw new HttpError(400, 'That player is banned.');
  const amount = Math.floor(Number(body.amount));
  if (!Number.isFinite(amount) || amount < CONFIG.giftMin) throw new HttpError(400, `The smallest gift is ${CONFIG.giftMin} VB.`);
  if (amount > u.balance) throw new HttpError(400, `Not enough ${CONFIG.currencyName}.`);
  const g = giftDay(u), tg = giftDay(to);
  u.balance -= amount;
  to.balance += amount;
  g.sent += amount;
  tg.received += amount;
  const now = Date.now();
  u.history.unshift({ t: now, game: 'gift', bet: 0, payout: 0, details: `Sent ${amount} to ${to.username}` });
  to.history.unshift({ t: now, game: 'gift', bet: 0, payout: 0, details: `Received ${amount} from ${u.username}` });
  for (const x of [u, to]) if (x.history.length > 100) x.history.length = 100;
  u.stats.giftsSent = (u.stats.giftsSent || 0) + amount;
  const unlocked = achievements.check(u, {});
  db.save();
  if (live) live.notify(name, { type: 'gift', amount, balance: to.balance, from: { username: u.username, avatar: u.avatar, ...shop.look(u) } });
  return { amount, to: to.username, unlocked, user: publicUser(u) };
}, { auth: true });

route('GET', '/api/history', (req, res, body, ctx) => ({ history: ctx.user.history }), { auth: true });

// VIP rakeback: claim what has built up from bets on house games.
route('POST', '/api/cashback', (req, res, body, ctx) => {
  const amount = vip.claim(ctx.user);
  db.save();
  return { amount, user: publicUser(ctx.user) };
}, { auth: true });

// ------------------------------- Admin (bans) --------------------------------
// Only accounts listed in CONFIG.admins get through; everyone else gets a plain 404.
route('GET', '/api/admin/users', (req, res, body, ctx, url) => admin.list({ q: url.searchParams.get('q') || '', filter: url.searchParams.get('filter') || 'all' }), { auth: true, admin: true });
route('GET', '/api/admin/log', () => ({ log: admin.log() }), { auth: true, admin: true });
route('GET', '/api/admin/stats', () => admin.stats({ chatReports: chat.reports().reports.length }), { auth: true, admin: true });
route('POST', '/api/admin/ban', (req, res, body, ctx) => {
  const row = admin.ban(ctx.user, body.username, body.duration, body.reason);
  db.save();
  return { user: row };
}, { auth: true, admin: true });
route('POST', '/api/admin/unban', (req, res, body, ctx) => {
  const row = admin.unban(ctx.user, body.username);
  db.save();
  return { user: row };
}, { auth: true, admin: true });

// Live chat: one public room. Players type what they like; the cooldowns live in server/chat.js.
route('GET', '/api/chat', (req, res, body, ctx) => chat.view(ctx.user), { auth: true });
route('GET', '/api/chat/online', (req, res, body, ctx) => { rateLimit('online:' + ctx.user.username, 30, 60000); return chat.online(ctx.user); }, { auth: true });
route('POST', '/api/chat/send', (req, res, body, ctx) => chat.send(ctx.user, body), { auth: true });
route('POST', '/api/chat/share', (req, res, body, ctx) => chat.share(ctx.user, body), { auth: true });
route('POST', '/api/chat/report', (req, res, body, ctx) => { rateLimit('report:' + ctx.user.username, 10, 60000); return chat.report(ctx.user, body); }, { auth: true });
route('POST', '/api/chat/rain', (req, res, body, ctx) => {
  rateLimit('rain:' + ctx.user.username, 10, 60000);
  const out = chat.rain(ctx.user, body);
  const unlocked = achievements.check(ctx.user, {});
  db.save();
  return { ...out, unlocked, user: publicUser(ctx.user) };
}, { auth: true });
// Admin chat tools (everyone else gets a plain 404).
route('GET', '/api/chat/reports', () => chat.reports(), { auth: true, admin: true });
for (const a of ['delete', 'clear', 'mute', 'unmute', 'pin', 'dismiss']) {
  route('POST', `/api/chat/${a}`, (req, res, body, ctx) => chat.admin[a](ctx.user, body), { auth: true, admin: true });
}

// Star a game to keep it at the top of the lobby.
route('POST', '/api/prefs/fav', (req, res, body, ctx) => {
  const id = String(body.id || '');
  if (!GAME_IDS.has(id)) throw new HttpError(400, 'Unknown game.');
  const favs = (ctx.user.favs || []).filter((g) => g !== id && GAME_IDS.has(g));
  if (body.on === true) {
    if (favs.length >= MAX_FAVS) throw new HttpError(400, `You can keep up to ${MAX_FAVS} favorites.`);
    favs.unshift(id);
  }
  ctx.user.favs = favs;
  db.save();
  return { favs };
}, { auth: true });

// The owner's "always win" switch (solo games only). Any other account gets a plain 404.
route('POST', '/api/prefs/coin', (req, res, body, ctx) => {
  if (!isLuckUser(ctx.user)) throw new HttpError(404, 'Not found.');
  ctx.user.alwaysWin = body.on === true;
  db.save();
  return { on: ctx.user.alwaysWin };
}, { auth: true });

route('GET', '/api/leaderboard', (req, res, body, ctx, url) => {
  const type = url.searchParams.get('type');
  // "level" ranks by Season Pass XP and shows the tier.
  const passXp = (u) => (u.pass && u.pass.season === CONFIG.season.id ? u.pass.xp : 0);
  const pick = {
    balance: (u) => u.balance,
    biggestWin: (u) => u.stats.biggestWin,
    wagered: (u) => u.stats.wagered,
    achievements: (u) => Object.keys(u.achievements).length,
    level: passXp,
  }[type] || ((u) => u.balance);
  const players = Object.values(db.data.users).filter((u) => !admin.banInfo(u)); // banned players are hidden
  const rows = players
    .map((u) => ({ username: u.username, avatar: u.avatar, ...shop.look(u), vip: vip.badge(u), key: pick(u), value: type === 'level' ? createSeason.tierOf(passXp(u)) : pick(u) }))
    .sort((a, b) => b.key - a.key)
    .slice(0, 25)
    .map(({ key, ...r }) => r);
  const me = ctx.user.username;
  const all = players.map(pick).sort((a, b) => b - a);
  const myRank = all.indexOf(pick(ctx.user)) + 1;
  return { type: type || 'balance', rows, me, myRank, players: all.length };
}, { auth: true });

// Game actions: POST /api/game/<game>/<action>
// "status"/"state" only read a running round (Crash checks 4 times a second), so they have their own
// roomy limit, and cash-outs are never blocked: a player must always be able to take their winnings.
const READ_ACTIONS = new Set(['status', 'state']);
async function gameRoute(req, res, body, ctx, game, action) {
  const name = ctx.user.username;
  if (READ_ACTIONS.has(action)) rateLimit('peek:' + name, 60, 5000);
  else if (action !== 'cashout') rateLimit('game:' + name, 60, 5000);
  const result = engine.handle(ctx.user, game, action, body);
  // A read that finished nothing changed nothing, so it doesn't need a database write.
  if (!READ_ACTIONS.has(action) || result.done) db.save();
  return result;
}

// Live multiplayer actions: POST /api/live/<crash|roulette|duel>/<action>
function liveRoute(req, res, body, ctx, area, action) {
  if (action !== 'cashout') rateLimit('live:' + ctx.user.username, 40, 5000);
  return live.handle(ctx.user, ctx.user.username.toLowerCase(), `${area}/${action}`, body);
}

// ------------------------------ Static files ---------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};
function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { rel = '/'; }
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403, SECURITY_HEADERS); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(file);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': MIME[ext] || 'application/octet-stream',
      // Files are tiny; always revalidate so players get updates immediately after a deploy.
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

// -------------------------------- Server -------------------------------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  if (!p.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SECURITY_HEADERS); return res.end(); }
    return serveStatic(req, res, p);
  }
  try {
    // A whole school can share one IP address, so this is only a flood guard. Each account has
    // its own, tighter limits above.
    rateLimit('ip:' + clientIp(req), 6000, 60 * 1000);
    let r = routes[`${req.method} ${p}`];
    let gameParams = null, liveParams = null;
    const gm = p.match(/^\/api\/game\/([a-z]+)\/([a-z]+)$/);
    const lm = p.match(/^\/api\/live\/(crash|roulette|duel|emote|blackjack|poker|horses|sports)\/([a-z]+)$/);
    if (!r && gm && req.method === 'POST') { r = { auth: true }; gameParams = [gm[1], gm[2]]; }
    if (!r && lm && req.method === 'POST') { r = { auth: true }; liveParams = [lm[1], lm[2]]; }
    if (!r) throw new HttpError(404, 'Not found.');

    let body = {};
    if (req.method === 'POST') {
      // CSRF defence: JSON only + custom header (cannot be sent cross-site without CORS) + SameSite=Strict cookie.
      if (!String(req.headers['content-type'] || '').startsWith('application/json') || req.headers['x-requested-with'] !== 'velvet') {
        throw new HttpError(403, 'Forbidden.');
      }
      body = await readJson(req);
    }
    const ctx = currentUser(req) || {};
    if (r.auth && !ctx.user) throw new HttpError(401, 'Please log in.');
    if (ctx.user && p !== '/api/logout') {
      const ban = admin.banInfo(ctx.user);
      if (ban) throw bannedError(ban);
    }
    if (r.admin && !admin.isAdmin(ctx.user)) throw new HttpError(404, 'Not found.');
    if (r.raw) return r.fn(req, res, body, ctx, url); // handler writes its own response (event stream)
    const out = gameParams ? await gameRoute(req, res, body, ctx, ...gameParams)
      : liveParams ? liveRoute(req, res, body, ctx, ...liveParams)
        : await r.fn(req, res, body, ctx, url);
    sendJson(res, 200, out);
  } catch (err) {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    sendJson(res, status, { error: err.expose ? err.message : 'Something went wrong.', ...(err.extra || {}) });
  }
});

async function shutdown() {
  try {
    if (live) live.refundInFlight(); // live rounds that haven't finished get their bets back
    db.dirty = true;
    await db.flush();
  } catch (e) { console.error('Failed to save data:', e); }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

db.init().then(async () => {
  Object.values(db.data.users).forEach(migrateUser);
  // A new season: keep a copy of everything first, then reset every player once.
  // This runs before the live tables start, so old poker chips aren't handed back.
  if (season.needsStart()) {
    const old = db.data.season ? db.data.season.id : 1;
    const players = Object.keys(db.data.users).length;
    if (players) console.log(`   Saved a copy of Season ${old} as ${await db.backup('season' + old)}`);
    season.start();
    db.dirty = true;
    await db.flush();
    console.log(`❄️  ${CONFIG.season.name} (Season ${CONFIG.season.id}) has started. ${players} player(s) start fresh.`);
    // During a deploy the old server can still write its copy one last time as it shuts down.
    // Writing ours again afterwards makes sure the new season is what stays saved.
    for (const ms of [20e3, 60e3, 180e3, 420e3]) setTimeout(() => { db.dirty = true; db.save(); }, ms).unref();
  }
  Object.values(db.data.users).forEach((u) => season.ensure(u));
  live = createLive({ db, engine, cfg: CONFIG, extraHello: (key) => chat.hello(key) });
  // Lottery winners are announced in the chat too.
  const lotteryBroadcast = (m) => { live.broadcast(m); if (m.type === 'lotterydraw' && m.win) chat.lotteryWin(m.win); };
  lottery = createLottery({ db, cfg: CONFIG, isBanned: (u) => !!admin.banInfo(u), broadcast: lotteryBroadcast, save: () => db.save() });
  server.listen(CONFIG.port, CONFIG.host, () => {
    console.log(`🎰 Velvet Casino Arcade running at http://localhost:${CONFIG.port}`);
    console.log(`   Data stored in: ${db.mode}`);
    console.log('   Play-money only: no real currency, no payments.');
  });
}).catch((e) => {
  console.error('Could not load data:', e.message);
  process.exit(1);
});
