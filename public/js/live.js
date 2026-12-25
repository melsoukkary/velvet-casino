// Live multiplayer connection (Server-Sent Events). One shared stream for the whole app.
const listeners = new Map(); // type -> Set<fn>
let es = null;

// Latest known state, so pages that open later can render immediately.
export const liveState = { online: 0, feed: [], crash: null, roulette: null, duels: { open: [], recent: [] }, blackjack: null, pokerLobby: [], poker: null, horses: null, connected: false };

function emit(type, msg) {
  for (const fn of listeners.get(type) || []) { try { fn(msg); } catch (e) { console.error(e); } }
  for (const fn of listeners.get('*') || []) { try { fn(msg); } catch (e) { console.error(e); } }
}

function apply(msg) {
  switch (msg.type) {
    case 'hello':
      Object.assign(liveState, { online: msg.online, feed: msg.feed, crash: msg.crash, roulette: msg.roulette, duels: msg.duels });
      if (liveState.crash) liveState.crash.receivedAt = performance.now();
      if (liveState.roulette) liveState.roulette.receivedAt = performance.now();
      for (const k of ['blackjack', 'horses']) { liveState[k] = msg[k] || null; if (liveState[k]) liveState[k].receivedAt = performance.now(); }
      liveState.pokerLobby = msg.pokerLobby || [];
      break;
    case 'blackjack':
    case 'horses':
      liveState[msg.type] = { ...msg.state, receivedAt: performance.now() };
      break;
    case 'pokerlobby': liveState.pokerLobby = msg.tables; break;
    case 'poker': liveState.poker = { ...msg.table, receivedAt: performance.now() }; break;
    case 'presence': liveState.online = msg.online; break;
    case 'feed': liveState.feed = [msg.item, ...liveState.feed].slice(0, 15); break;
    case 'duels':
      if (msg.ev === 'list') liveState.duels = { open: msg.open, recent: msg.recent };
      break;
    case 'crash': {
      const c = liveState.crash || (liveState.crash = { bets: [], history: [] });
      if (msg.ev === 'betting') Object.assign(c, { phase: 'betting', round: msg.round, remaining: msg.remaining, bets: [], history: msg.history, crashPoint: null, receivedAt: performance.now() });
      if (msg.ev === 'bet') c.bets = msg.bets;
      if (msg.ev === 'start') Object.assign(c, { phase: 'running', elapsed: 0, receivedAt: performance.now() });
      if (msg.ev === 'cashout') { const b = c.bets.find((x) => x.username === msg.username); if (b) { b.cashedAt = msg.mult; b.payout = msg.payout; } }
      if (msg.ev === 'crashed') { Object.assign(c, { phase: 'ended', crashPoint: msg.crashPoint, bets: msg.bets }); c.history = [msg.crashPoint, ...(c.history || [])].slice(0, 20); }
      break;
    }
    case 'roulette': {
      const r = liveState.roulette || (liveState.roulette = { bets: [], history: [] });
      if (msg.ev === 'betting') Object.assign(r, { phase: 'betting', round: msg.round, remaining: msg.remaining, bets: [], number: null, receivedAt: performance.now() });
      if (msg.ev === 'bets') r.bets = msg.bets;
      if (msg.ev === 'spin') Object.assign(r, { phase: 'spinning', number: msg.number, remaining: msg.remaining, receivedAt: performance.now() });
      if (msg.ev === 'result') Object.assign(r, { phase: 'result', bets: msg.bets, history: msg.history });
      break;
    }
  }
}

let wanted = false, retry = 0, backoff = 2000;
export const live = {
  connect() {
    wanted = true;
    if (es) return;
    clearTimeout(retry);
    es = new EventSource('/api/live/stream');
    es.onopen = () => { backoff = 2000; liveState.connected = true; emit('status', { connected: true }); };
    es.onerror = () => {
      liveState.connected = false;
      emit('status', { connected: false });
      // The browser retries by itself, except when the server answered with an error page (during
      // a redeploy, say): then the stream is closed for good, so start a new one after a pause.
      if (es && es.readyState === 2) {
        es = null;
        clearTimeout(retry);
        retry = setTimeout(() => { if (wanted) live.connect(); }, backoff);
        backoff = Math.min(backoff * 2, 30000);
      }
    };
    es.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      apply(msg);
      emit(msg.type, msg);
    };
  },
  disconnect() { wanted = false; clearTimeout(retry); if (es) { es.close(); es = null; liveState.connected = false; } },
  on(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
    return () => listeners.get(type).delete(fn);
  },
};
