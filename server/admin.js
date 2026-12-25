'use strict';

// ----------------------------------------------------------------------------
// Admin tools: ban / unban players. Only usernames listed in cfg.admins can use them.
// A ban is stored on the user: { by, reason, at, until } (until = null means permanent).
// ----------------------------------------------------------------------------

const DURATIONS = { '1h': 3600e3, '1d': 86400e3, '3d': 3 * 86400e3, '7d': 7 * 86400e3, '30d': 30 * 86400e3, perm: null };
const LOG_MAX = 100;

function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }

function createAdmin({ db, cfg, getLive }) {
  const admins = new Set((cfg.admins || []).map((a) => String(a).toLowerCase()));
  const keyOf = (u) => u.username.toLowerCase();
  const isAdmin = (u) => !!u && admins.has(keyOf(u));

  // Active ban or null (expired bans are cleared automatically).
  function banInfo(u) {
    const b = u && u.ban;
    if (!b) return null;
    if (b.until !== null && b.until <= Date.now()) { delete u.ban; return null; }
    return { reason: b.reason, until: b.until, at: b.at, by: b.by };
  }

  function addLog(entry) {
    if (!Array.isArray(db.data.adminLog)) db.data.adminLog = [];
    db.data.adminLog.unshift({ t: Date.now(), ...entry });
    if (db.data.adminLog.length > LOG_MAX) db.data.adminLog.length = LOG_MAX;
  }

  function target(name) {
    const key = String(name || '').trim().toLowerCase();
    const u = /^[a-z0-9_]{3,16}$/.test(key) ? db.data.users[key] : null;
    if (!u) throw err('No player with that username.', 404);
    return u;
  }

  function row(u) {
    const live = getLive();
    return {
      username: u.username, avatar: u.avatar, level: u.level || 1, balance: u.balance,
      createdAt: u.createdAt, lastSeen: u.lastSeen || null, rounds: u.stats.rounds, wagered: u.stats.wagered,
      online: !!(live && live.isOnline(keyOf(u))), admin: isAdmin(u), ban: banInfo(u),
    };
  }

  function list({ q = '', filter = 'all' } = {}) {
    const query = String(q).trim().toLowerCase().slice(0, 16);
    let users = Object.values(db.data.users);
    if (query) users = users.filter((u) => keyOf(u).includes(query));
    let rows = users.map(row);
    if (filter === 'banned') rows = rows.filter((r) => r.ban);
    if (filter === 'online') rows = rows.filter((r) => r.online);
    rows.sort((a, b) => (b.online - a.online) || ((b.lastSeen || b.createdAt) - (a.lastSeen || a.createdAt)));
    const totals = {
      players: Object.keys(db.data.users).length,
      banned: Object.values(db.data.users).filter((u) => banInfo(u)).length,
      online: getLive() ? getLive().onlineCount() : 0,
    };
    return { rows: rows.slice(0, 60), matches: rows.length, totals };
  }

  function ban(admin, name, duration, reason) {
    const u = target(name);
    if (u === admin) throw err("You can't ban yourself.");
    if (isAdmin(u)) throw err("You can't ban another admin.");
    if (!(duration in DURATIONS)) throw err('Pick a ban length.');
    const why = String(reason || '').trim().slice(0, 200) || 'No reason given';
    const len = DURATIONS[duration];
    u.ban = { by: admin.username, reason: why, at: Date.now(), until: len === null ? null : Date.now() + len };
    // Sign them out everywhere and close their live connections.
    const key = keyOf(u);
    for (const [k, s] of Object.entries(db.data.sessions)) if (s.u === key) delete db.data.sessions[k];
    const live = getLive();
    if (live) live.kick(key, { type: 'banned', ban: banInfo(u) });
    addLog({ action: 'ban', by: admin.username, user: u.username, duration, reason: why });
    return row(u);
  }

  function unban(admin, name) {
    const u = target(name);
    if (!u.ban) throw err("That player isn't banned.");
    delete u.ban;
    addLog({ action: 'unban', by: admin.username, user: u.username });
    return row(u);
  }

  const log = () => db.data.adminLog || [];

  // Numbers for the dashboard at the top of the admin page. extra: counts from other modules.
  function stats(extra = {}) {
    const now = Date.now();
    const users = Object.values(db.data.users);
    const perGame = {};
    let rounds = 0, wagered = 0, circulation = 0, activeToday = 0, newThisWeek = 0, banned = 0;
    for (const u of users) {
      const s = u.stats || {};
      circulation += u.balance || 0;
      rounds += s.rounds || 0;
      wagered += s.wagered || 0;
      if ((u.lastSeen || u.createdAt || 0) > now - 86400e3) activeToday++;
      if ((u.createdAt || 0) > now - 7 * 86400e3) newThisWeek++;
      if (banInfo(u)) banned++;
      for (const [id, g] of Object.entries(s.perGame || {})) perGame[id] = (perGame[id] || 0) + (g.rounds || 0);
    }
    const topGames = Object.entries(perGame).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => ({ id, rounds: n }));
    const live = getLive();
    return { players: users.length, online: live ? live.onlineCount() : 0, banned, activeToday, newThisWeek, rounds, wagered, circulation, topGames, ...extra };
  }

  return { isAdmin, banInfo, list, ban, unban, log, stats, note: addLog, DURATIONS };
}

module.exports = createAdmin;
