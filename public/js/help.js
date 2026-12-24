// How to play (a window on every game), and the Help page: rules for every game, the odds,
// common questions and play-smart tools.
import * as ui from './ui.js';
import { $, $$, esc, fmt, html } from './ui.js';
import { art, artColors, icon } from './art.js';

// Short, exact rules for every game. Payout multipliers include the bet unless they say "to 1".
export const RULES = {
  sicbo: ['Three dice are rolled. Put chips on as many spots as you like before the roll.', 'Small (total 4 to 10) and Big (11 to 17) pay 2x, and so do Odd and Even. All four lose on any triple.', 'An exact total pays 7.8x to 70x (the rarer the total, the more it pays). A single number pays 2x, 3x or 15x if it shows on 1, 2 or 3 dice.', 'Any triple pays 35x, a chosen triple pays 210x.'],
  darts: ['Pick a bet and a risk level, then throw one dart.', 'The ring it lands in decides the payout: bullseye, outer bull, treble, double, single, or a miss.', 'Low risk pays something on most throws. High risk pays nothing on singles and misses, but the bullseye pays 100x.', 'The table next to the board shows every payout and its chance for the risk you picked.'],
  reddog: ['Place a bet. Two cards are dealt face up. Aces are high.', 'The spread is how many ranks fit between them. Spread 1 pays 5:1, 2 pays 4:1, 3 pays 2:1, and 4 or more pays 1:1.', 'Before the third card, call (keep your bet) or raise (double it). The third card wins if its rank is strictly between the first two.', 'Cards next to each other (like 7 and 8) are a push. A pair is a push too, unless the third card makes three of a kind, which pays 11:1.'],
  fish: ['Each dive gives you a set number of harpoons for your bet. A harpoon is only used up when it hits a fish, so missing costs nothing.', 'Every fish shows its payout (x) and the chance that a hit lands it (%). Bigger fish pay more but are harder to land.', 'Click or hold to fire. The dive ends when your harpoons run out.'],
  penalty: ['Pick one of the six targets to shoot. Every target has the same chance of beating the keeper.', 'Each goal raises your multiplier. Cash out any time after a goal, or keep shooting.', 'A save ends the round and the bet is lost. A full run of goals cashes out on its own.', 'Harder modes have a keeper who saves more often and multipliers that grow faster.'],
  chicken: ['Move the chicken across the road one lane at a time. Each lane it crosses raises the multiplier.', 'Get hit and the round is lost. Cash out any time to keep what you have.', 'Harder modes are more dangerous and pay more for every lane.'],
  slots: ['Spin three reels with one payline.', 'Three matching symbols pay from 10x (cherries) up to 500x (sevens). Any two cherries pay 1.5x.', 'The paytable next to the reels lists every symbol.'],
  blackjack: ['Get closer to 21 than the dealer without going over. Picture cards count 10, Aces 1 or 11.', 'Hit to take a card, stand to stop, double to double your bet for exactly one more card, split a matching pair into two hands (once).', 'The dealer draws to 16 and stands on every 17. Blackjack pays 3:2, a normal win pays 1:1, a tie returns your bet.', 'Played with 6 decks. Split Aces get one card each.'],
  roulette: ['A single-zero European wheel with 37 pockets: 0 to 36.', 'A single number pays 35:1. A dozen or a column pays 2:1. Red or black, odd or even, and 1 to 18 or 19 to 36 pay 1:1.', 'When the ball lands on 0, every outside bet loses.'],
  crash: ['Place a bet and the multiplier starts climbing from 1.00x.', 'Cash out before it crashes to win your bet times the multiplier. If it crashes first, the bet is lost.', 'It can crash at any moment, even at 1.00x. Set an auto cash-out to lock in a target.'],
  mines: ['A 5×5 grid hides gems and mines. Choose how many mines (1 to 24) before you start.', 'Each gem you uncover raises the multiplier. More mines means a faster-growing multiplier.', 'Hit a mine and the round is lost. Cash out any time after a gem.'],
  plinko: ['Drop a ball through the pegs. It bounces left or right at every row and lands in a slot at the bottom.', 'The edge slots pay the most, the middle ones the least. Higher risk spreads the payouts further.', 'Drop as many balls as you like; extra balls wait in line.'],
  pump: ['The balloon holds 25 pumps of air. Some of them pop it: 1 on Low, 3 on Medium, 5 on High, 10 on Extreme.', 'Every pump that doesn\'t pop raises the multiplier. Cash out before it pops.', 'The pop chance rises as the balloon fills.'],
  poker: ['Video poker, Jacks or Better. You get five cards.', 'Tap the cards you want to keep, then draw to replace the rest.', 'Your final hand pays from a pair of Jacks or better (1x your bet back) up to a royal flush. The paytable is on the game page.'],
  scratch: ['Buy a card and scratch off the silver coating.', 'Three matching symbols win that symbol\'s prize. Each card can win only once.'],
  baccarat: ['Bet on the Player, the Banker or a Tie. Both hands get two or three cards by the standard drawing rules.', 'The hand closest to 9 wins (only the last digit of the total counts).', 'Player pays 1:1, Banker pays 0.95:1, Tie pays 8:1. On a tie, Player and Banker bets are returned.'],
  dragontiger: ['One card for the Dragon, one for the Tiger. The higher card wins. Aces are low.', 'Dragon and Tiger pay 1:1. On a tie you get half of those bets back.', 'A bet on the Tie pays 11:1.'],
  keno: ['Pick 1 to 10 numbers from 1 to 40. Then 10 numbers are drawn.', 'The more of your numbers come up, the bigger the payout. The table on the game page shows each payout for how many you picked.'],
  hilo: ['A card is shown. Guess whether the next one is higher or lower (a card of the same rank counts for both).', 'Each right guess raises the multiplier. Riskier guesses raise it more.', 'Skip a card for free. A wrong guess loses the round; cash out after at least one right guess. Aces are low, Kings are high.'],
  tower: ['Climb the tower by picking one tile on each floor.', 'Easy floors hide 1 trap in 4 tiles, Medium 1 in 3, Hard 1 in 2.', 'Each safe floor raises the multiplier. Hit a trap and the round is lost; cash out any time.'],
  limbo: ['Choose a target multiplier, from 1.01x up.', 'A random result is drawn. If it reaches your target, you win your bet times the target.', 'The higher the target, the lower the chance: a 2x target wins about 49.5% of the time.'],
  wheel: ['Spin a wheel of 30 segments. The segment it stops on is your multiplier.', 'Low risk: 21 segments pay 1.2x or 1.5x. Medium: 14 segments pay 1.5x to 4x. High: one segment pays 29.4x and the other 29 pay nothing.'],
  dice: ['Pick a target number and roll over or under it.', 'The smaller your chance of winning, the bigger the payout. The game shows both before you roll.'],
  coinflip: ['Pick heads or tails and flip.', 'Call it right and you get 1.96x your bet.'],
  pokerroom: ['No-limit Texas Hold\'em against other players at real tables. Bring chips from your balance and cash out when you leave.', 'Everyone gets two cards; five shared cards come in three rounds. Make the best five-card hand or get everyone else to fold.', 'You have 20 seconds to act. No rake: every chip stays with the players.'],
  sports: ['Bet play money on real games. Odds come from real-world bookmaker lines.', 'Pick one result for a single bet, or several results from different games for a parlay (every pick must win; the odds multiply).', 'Bets settle with the real final scores.'],
  horses: ['A new race every minute. Everyone bets on the same race and watches it together.', 'Bet on a horse to win (finish first) or to place (finish first or second). The odds board shows what each bet pays.'],
  livecrash: ['Everyone rides the same rocket. Bets open for 8 seconds before each launch.', 'Cash out before it blows up to win your bet times the multiplier. Set an auto cash-out if you like.', 'It can crash at any moment, even at 1.00x.'],
  liveblackjack: ['Up to 7 players share one shoe and play against the same dealer.', 'Everyone bets, then everyone plays their hand at the same time before the timer runs out (no answer means stand).', 'Same table rules as Blackjack: 6 decks, the dealer stands on 17, blackjack pays 3:2.'],
  liveroulette: ['One shared European table for everyone. Place chips before the timer runs out.', 'You can add more chips as many times as you like until betting closes.', 'Same payouts as Roulette: a single number pays 35:1, red or black 1:1.'],
  duel: ['Challenge another player to a coin flip for the same bet. Your bet is held until someone joins.', 'The winner gets 1.96x their bet (the pot minus 2%).', 'Challenge a friend privately, or let the house take your duel if nobody joins.'],
};

// Returns of games that aren't in the server's table (live and player-vs-player games).
const LIVE_RTP = {
  livecrash: '99%', liveroulette: '97.3%', duel: '98%',
  liveblackjack: 'About the same as Blackjack (99.6% with the best play)',
  pokerroom: 'No rake: all chips stay with the players',
  horses: 'About 94%: the odds are set with a 6% margin',
  sports: 'Set by real-world bookmaker odds',
};
const LABELS = { low: 'Low', medium: 'Medium', high: 'High' };
const label = (k, e) => (e.label === 'numbers picked' ? `${k} pick${k === '1' ? '' : 's'}` : LABELS[k] || k);
export function rtpText(id, cfg, { long = false } = {}) {
  const e = cfg.games.rtp?.[id];
  if (!e) return LIVE_RTP[id] || '';
  if (e.by) {
    if (!long) return e.min === e.max ? `${e.min}%` : `${e.min}% to ${e.max}%`;
    return Object.entries(e.by).map(([k, v]) => `${esc(label(k, e))}: <b>${v}%</b>`).join(' · ');
  }
  return `${e.upTo ? 'Up to ' : ''}${e.rtp}%${e.best ? ' with the best play' : ''}`;
}

// The window behind the ⓘ button on every game.
export function showRules(game, cfg) {
  const steps = RULES[game.id] || [game.desc];
  const e = cfg.games.rtp?.[game.id];
  ui.modal({
    title: `<span class="rules-art" style="${artColors(game.id)}">${art(game.id)}</span>${esc(game.name)}`,
    body: `<div class="rules">
      <h3>How to play</h3><ol>${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      <h3>Return to player</h3><p class="rules-rtp">${rtpText(game.id, cfg, { long: true })}</p>
      ${e && e.note ? `<p class="muted">${esc(e.note)}.</p>` : ''}
      <p class="muted rules-foot">${icon('shield')}<span>The return is what a game pays back on average over a very large number of rounds. Results are decided on the server before any animation plays. <a href="#/help/odds">All the odds</a></span></p>
    </div>`,
    buttons: [{ label: 'Got it', cls: 'btn-primary' }],
  });
}

// --------------------------------- Help page ---------------------------------
const TABS = [['games', 'How to play'], ['odds', 'Odds & fair play'], ['faq', 'Questions'], ['smart', 'Play smart']];
const FAQ = (cfg) => [
  [`Is ${cfg.currencyName} real money?`, `No. ${cfg.currencyName} (${cfg.currencyShort}) are a fictional currency. They can't be bought, sold, withdrawn or exchanged for money or prizes. You can only play with them and gift them to other players.`],
  [`How do I get more ${cfg.currencyShort}?`, 'Claim the daily reward (it grows with your streak), finish tasks and quick quests on the Rewards page, spin the free Bonus Wheel, claim Season Pass tiers, and take the free refill when your balance runs low.'],
  ['Why did my balance go back to the start?', `A new season started. Every season everyone starts again with the same balance, so the leaderboards are fair. Your final place from the last season is kept in the Hall of Fame, along with your titles.`],
  ['What is the Season Pass?', 'Every round you play earns Pass XP. Each tier unlocks rewards on the free track, and the Gold Pass adds a second track of rewards. Pass tiers never change your odds.'],
  ['How does the lottery work?', 'Buy as many tickets as you like before the draw. Each ticket is one equal chance. One ticket wins the whole pot, which starts at a set amount and grows with every ticket sold. If no tickets are sold, the pot carries over.'],
  ['What is Rain in the chat?', 'A player can share their own VB with the chat. It is split evenly between everyone who sent a message in the last 15 minutes and is still online.'],
  ['What is VIP rakeback?', 'A small slice of every bet on house games (0.05% to 0.2%, depending on your VIP tier) goes into a rakeback balance you can claim on the Rewards page. It is always smaller than the house edge, so it softens losses but can never make betting profitable.'],
  ['Can the site see my password?', 'No. Passwords are stored only as a salted scrypt hash, which can\'t be turned back into the password. Never share your password with anyone, including in the chat.'],
];

export function renderHelp(root, { state, tab = 'games', games, liveGames }) {
  const cfg = state.config;
  if (!TABS.some(([k]) => k === tab)) tab = 'games';
  const all = [...games, ...liveGames];
  const el = html(`<div class="help">
    <div class="help-hero panel"><span class="help-ic">${icon('info')}</span><div><h1>Help center</h1><p class="muted">Rules for every game, the real odds, and answers to common questions.</p></div></div>
    <div class="tabs help-tabs">${TABS.map(([k, v]) => `<a class="btn btn-sm ${k === tab ? 'btn-primary' : ''}" href="#/help/${k}">${v}</a>`).join('')}</div>
    <div class="help-body"></div></div>`);
  root.append(el);
  const body = $('.help-body', el);

  if (tab === 'games') {
    body.append(html(`<div><label class="finder-search help-search">${icon('search')}<input type="search" placeholder="Find a game" aria-label="Find a game"></label>
      <div class="help-games">${all.map((g) => `<details class="panel help-game" data-name="${esc(g.name.toLowerCase())}">
        <summary><span class="mini-art" style="${artColors(g.id)}">${art(g.id)}</span><b class="grow">${esc(g.name)}</b><span class="muted help-rtp">${rtpText(g.id, cfg)}</span></summary>
        <ol>${(RULES[g.id] || [g.desc]).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
        <a class="btn btn-sm btn-primary" href="#/play/${g.id}">Play ${esc(g.name)}</a></details>`).join('')}</div></div>`));
    $('input', body).addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      $$('.help-game', body).forEach((d) => { d.hidden = !!q && !d.dataset.name.includes(q); });
    });
  }

  if (tab === 'odds') {
    const house = games.filter((g) => cfg.games.rtp?.[g.id]).sort((a, b) => a.name.localeCompare(b.name));
    body.append(html(`<div class="help-odds">
      <div class="panel help-card"><h2>${icon('shield')} How results are decided</h2>
        <ul class="help-list">
          <li>Every result is decided on the server with a cryptographically secure random number generator, the moment you play. The animation only shows what was already decided.</li>
          <li>Your Season Pass tier, VIP level, balance, streak or how long you've played never change the odds.</li>
          <li>Every house game keeps a small edge. Over many rounds every player ends up with a little less than they bet, so treat ${esc(cfg.currencyName)} as points for fun, not something to win.</li>
        </ul></div>
      <div class="panel table-wrap"><table class="table help-table"><thead><tr><th>Game</th><th>Return to player</th><th>Details</th></tr></thead><tbody>
        ${house.map((g) => { const e = cfg.games.rtp[g.id]; return `<tr><td><a href="#/play/${g.id}"><span class="mini-art" style="${artColors(g.id)}">${art(g.id)}</span>${esc(g.name)}</a></td>
          <td class="gold"><b>${rtpText(g.id, cfg)}</b></td><td class="muted">${e.by ? rtpText(g.id, cfg, { long: true }) : ''}${e.note ? esc(e.note) : ''}${e.upTo ? 'About the same whenever you cash out (rounding can make it a little lower).' : ''}</td></tr>`; }).join('')}
      </tbody></table></div>
      <div class="panel table-wrap"><h2 style="padding:14px 16px 0">Live and multiplayer</h2><table class="table help-table"><tbody>
        ${liveGames.map((g) => `<tr><td><a href="#/play/${g.id}"><span class="mini-art" style="${artColors(g.id)}">${art(g.id)}</span>${esc(g.name)}</a></td><td>${esc(LIVE_RTP[g.id] || '')}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="panel help-card"><h2>${ui.glyph('🎟️')} Rewards, rakeback and the lottery</h2>
        <ul class="help-list">
          <li>Free rewards (daily, tasks, Season Pass, the Bonus Wheel, refills) are separate from the games and never change their odds.</li>
          <li>VIP rakeback returns 0.05% to 0.2% of every bet on house games. That's less than every game's edge, so it can't make betting profitable.</li>
          <li>Each lottery ticket is one equal chance at the whole pot. The pot is a starting amount plus every ticket sold.</li>
        </ul></div></div>`));
  }

  if (tab === 'faq') {
    body.append(html(`<div class="help-faq">${FAQ(cfg).map(([q, a]) => `<details class="panel help-q"><summary><b>${esc(q)}</b></summary><p>${esc(a)}</p></details>`).join('')}</div>`));
  }

  if (tab === 'smart') {
    body.append(html(`<div class="help-smart">
      <div class="panel help-card"><h2>${ui.glyph('⏰')} Play smart</h2>
        <ul class="help-list">
          <li>Set a break reminder in <a href="#/profile/settings">Settings</a>. It shows how long you've played and your result for the session.</li>
          <li>Decide before you start how much you're happy to play with, and stop when it's gone. There's always tomorrow's daily reward.</li>
          <li>Chasing losses, playing to feel better, or playing for longer than you meant to are signs to take a break.</li>
          <li>Never share your password or personal details (like your address, school or phone number) with anyone, including in the chat.</li>
        </ul></div>
      <div class="panel help-card"><h2>${icon('warn')} Real gambling is different</h2>
        <p>This site uses play money only. Real-money gambling can be addictive and is only legal for adults. If gambling is affecting you or someone you know, talk to a trusted adult or contact a local support service. In the US you can call or text 1-800-GAMBLER, any time.</p></div></div>`));
  }
}
