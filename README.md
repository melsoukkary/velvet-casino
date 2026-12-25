# ♛ Velvet Casino Arcade

A free, browser-based casino-style arcade played **only** with a fictional currency, **Velvet Bucks (VB)**.
No real money, no purchases, no withdrawals, no prizes, and no payment processors of any kind.

- **24 solo games:** Sic Bo, Darts, Red Dog, Deep Sea Hunter (aim and shoot), Penalty Shootout, Chicken Dash, Slots, Blackjack, Roulette (European), Crash, Mines, Plinko, Balloon Pump, Poker (Jacks or Better video poker), Scratch Cards, Baccarat, Dragon Tiger, Keno, Hi-Lo, Tower, Limbo, Lucky Wheel, Dice, Coin Flip
- **Live multiplayer (7 games):** Poker Room (real No-Limit Texas Hold'em, player vs player, 2–6 per table, public tables plus private tables for friends), Sportsbook (bet play money on real NFL/NBA/NHL/MLB/college/soccer games; settles with the real final scores), Horse Racing (a shared race every minute, Win and Place bets), Live Crash, Live Blackjack (up to 7 seats against one dealer), Live Roulette and Coin Flip Duels. Preset emoji reactions at every table. The lobby shows who's online and a live big-wins feed. Uses Server-Sent Events, so there are still no dependencies.
- **Live chat:** one public room for every signed-in player, opened from the chat button at the top of every page (docked on the right on wide screens, full screen on phones). Players type whatever they like; there is no word filter. Messages are always shown as plain text (never as page code), links aren't clickable, and invisible or text-flipping characters are removed. Limits only stop flooding: 300 characters, a short gap between messages and no repeating the same line. Extras: @mentions (with a pop-up for the player you mention), **Rain** (split 500+ VB between everyone who chatted in the last 15 minutes and is still online, up to 25 players), **Share a round** from your history, automatic posts for very big wins and lottery winners, an Online tab showing what everyone is playing, and Hide or Report on any player. Admins can delete messages, clear the room, pin a message, mute players (10 minutes to permanent) and work through reports, from the ⋯ menu or with `/pin`, `/unpin`, `/mute name 1h`, `/unmute name` and `/clear`.
- **Season 2: Frostfall** (ends 1 March 2027): a fresh start and a winter look. When a server with a new season id first starts, every balance goes back to 10,000 VB once, along with stats, VIP, tasks and Pass progress. Accounts, friends, cosmetics, achievements and the daily streak stay. The season that ended goes into a **Hall of Fame**, and its top players get titles. The **Season Pass** has 50 tiers of 1,000 XP with a free reward on every tier; the Gold Pass (25,000 VB of play money) adds a second reward to every tier, back to tier 1. After tier 50, every 1,000 XP is a bonus tier worth 500 VB. Change the season in `server/config.js`; the look lives in `public/css/season.css`, and `public/css/premium.css` (the newest pages and parts) is written for the same winter colours.
- **Favorites, help and fair play:** star any game to pin it to a "Your favorites" row, and a "Jump back in" row shows what you played last. Every game has a How to play button with its rules and return to player, and the Help center has rules for every game, a full odds table, common questions and play-smart tips.
- **Around the site:** a notification bell (gifts, friend requests, invites, @mentions, achievements, rewards that are ready), search for games, pages and players (Ctrl K), and an account menu with the sound and animation switches and how long you've played this session. The lobby has a first-steps checklist for new players, a featured game and a "Your day" summary, and every game shows this session's rounds and result. Loading, empty and error states on every page, tooltips, player cards on hover, and confirmations before shop purchases and big lottery buys. The top bar fits every screen: on narrower screens the least-needed buttons step aside, and each of them is also in the account menu or the bell.
- **Profile and settings:** stats with a running-result chart, wins and losses, most-played games and a table for every game; achievements with filters; history filtered by wins, losses, rewards and gifts, or by game; settings for avatar, sound and volume, animations, break reminders and your password.
- **Friends:** add players by username, accept or decline requests, see who's online, challenge a friend to a private coin flip duel, or invite them to any live table (they get a pop-up to join)
- **Profiles & shop:** public player profiles (stats, favourite game, achievements, add/challenge buttons) and a cosmetics shop where VB buys avatar frames (some animated), name colours and rare avatars. Cosmetics show up everywhere your name does.
- **Animations:** card dealing and flipping, flying chips, a full-screen BIG / MEGA / LEGENDARY WIN moment with a coin shower for 10x+ wins, a particle engine shared by every game, and a lobby curtain. The sparkle button turns them on or off; devices set to "reduce motion" start with them off and are asked once
- **Tasks & rewards:** 3 daily and 3 weekly tasks, plus unlimited Quick Quests (100–200 VB each; a new quest appears after each claim and every 10th claim in a day pays a +750 streak bonus), and a free Bonus Wheel every 3 hours (100–7,500 VB). Everything also earns Season Pass XP, all on the Rewards page
- **Velvet Lottery:** one sitewide draw. The pot starts at 50,000 VB and every ticket bought (500 VB, no limit) adds its price to the pot. One ticket is picked at random every week, when Sunday ends in UTC (Sunday evening in the US), and wins the whole pot; every ticket has the same chance. If nobody bought a ticket, the pot rolls over. Free tickets from the Season Pass are real entries but add nothing to the pot. The lobby ticket shows a live countdown. Change the starting pot, price or schedule with `lotterySeed`, `lotteryTicketPrice` and `lotteryEveryMs` in `server/config.js`.
- **VIP tiers & Rakeback:** your tier depends on how much you've wagered this season: 🥉 Bronze → 🥈 Silver (50k) → 🥇 Gold (250k) → 💠 Platinum (1M) → 💎 Diamond (5M). Every house-game bet puts 0.05%–0.2% of it (higher tier, bigger slice) into a rakeback balance you can claim any time on the Rewards page, and each new tier pays a one-time bonus of up to 25,000 VB. The biggest slice is smaller than every house edge, so rakeback can't turn betting into a way to make VB. Poker Room, Duels and the Sportsbook don't earn rakeback. Your tier icon shows in the nav bar, on your profile and on the leaderboard.
- **Admin panel (moderation):** admins get a 🛡️ Admin page with site totals (players, online, active today, rounds, VB wagered and held, bans, chat reports) and the most-played games, a sortable, searchable player table, a filterable moderation log, and they can ban (1 hour to permanent, with a reason the player sees) or unban them. A ban signs the player out everywhere at once, blocks logging in, hides them from leaderboards and blocks gifts to them. Chat moderation (delete, clear, pin, mute, reports) works from the chat itself. Every action is kept in a moderation log. Only usernames in `ADMIN_USERS` are admins (default: `momoney`). Admins can't ban themselves or each other.
- **Gifting:** send any amount of VB to other players from their profile or the Friends page, with no daily limits. VB stays play money.
- **Player features:** accounts with secure login, avatars, persistent balance, daily login rewards with streaks, a free refill when you run low, leaderboards (balance, wins, level and more), game history, per-game statistics, 28 achievements with VB rewards, synthesized sound effects and animations
- **Responsible design:** fictional-currency notices on every page, 13+ age check at sign-up (birth year is checked, never stored), a required "this is fictional" confirmation, optional break reminders showing play time and session result, no purchase flow anywhere
- **Zero dependencies:** plain Node.js (18+) server plus vanilla HTML/CSS/JS. No `npm install` and no build step. No image files either: every illustration is drawn in code.

---

## Quick start (local)

1. Install **Node.js 18 or newer** from https://nodejs.org (free).
2. Open a terminal in this folder and run:

   ```bash
   npm start
   ```
   (or `node server.js`)

3. Open **http://localhost:3000**, create an account and play.

Data is saved to `data/db.json` (created automatically). Delete that file to reset everything.

### Run the tests

```bash
npm test
```

This runs unit tests (hand evaluation, blackjack totals, mines maths), payout simulations that check every game's
house edge is sane (e.g. slots ≈ 96%, dice ≈ 99%), and an end-to-end test that starts a real server and plays every game over HTTP.

---

## Configuration

Everything is in [`server/config.js`](server/config.js). Common settings can also be set with environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `HOST` | `0.0.0.0` | Interface to bind |
| `DATA_FILE` | `./data/db.json` | Where accounts and balances are stored |
| `SECURE_COOKIES` | off | Set to `1` when served over **HTTPS** (required for real deployments) |
| `TRUST_PROXY` | off | Set to `1` behind a reverse proxy (Render, Railway, Fly, Nginx) so rate limiting sees real IPs |
| `ADMIN_USERS` | `momoney` | Comma-separated usernames that can use the Admin panel |
| `CURRENCY_NAME` / `CURRENCY_SHORT` | `Velvet Bucks` / `VB` | Rename the fictional currency |

Starting balance (10,000), daily reward amounts, refill rules, min/max bet and minimum age are in `config.js`.

> **About the currency name:** "V-Bucks" is Epic Games' trademarked Fortnite currency, and "win V-Bucks" sites are a common
> scam aimed at kids. Using that name could confuse players into thinking they can win real V-Bucks, and could cause trademark
> trouble if published, so this project uses an original name.

---

## Deployment

The app is one Node process with one JSON data file. Any host that runs Node and has a **persistent disk** works.

### Option A (free): Render + Upstash
Render's free plan has no persistent disk and wipes files whenever the service sleeps, so the free setup stores
data in **Upstash Redis** (free tier, no credit card) instead of a file.

1. Create a free database at https://upstash.com (Redis, any region near your Render region). Copy its
   **REST URL** and **REST Token** (the "REST API" section of the database page).
2. Put this project in a GitHub repository (do **not** upload the `data/` folder).
3. On https://render.com choose **New → Blueprint**, pick the repo. Render reads `render.yaml` and asks for
   `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`: paste them in.
4. After the deploy finishes, your site is at `https://<service-name>.onrender.com`.

Free Render services sleep after ~15 minutes idle; the first visit after that takes up to a minute to wake up.
Data is safe in Upstash during sleeps and redeploys.

### Option B: Render with a paid disk
1. Push this folder to a GitHub repository.
2. On https://render.com create a **Web Service** from the repo.
   - Build command: *(leave empty)*
   - Start command: `node server.js`
3. Environment variables: `SECURE_COOKIES=1`, `TRUST_PROXY=1`, `DATA_FILE=/var/data/db.json`.
4. Add a **Persistent Disk** mounted at `/var/data`. Without a disk, accounts reset on every deploy or restart.

### Option C: Railway / Fly.io
Same idea: start command `node server.js`, set the three environment variables above, and attach a volume for `DATA_FILE`.

### Option D: Your own server (VPS / Raspberry Pi)
```bash
# on the server
git clone <your repo> velvet && cd velvet
SECURE_COOKIES=1 TRUST_PROXY=1 PORT=3000 node server.js
```
Put it behind **Caddy** or **Nginx** for HTTPS (Caddy gets a free Let's Encrypt certificate automatically):
```
yourdomain.com {
    reverse_proxy localhost:3000
}
```
Use `pm2` or a systemd service to keep it running and restart on reboot.

**Backups:** copy `db.json` regularly. Writes are atomic (temp file + rename), so a copy is always consistent.

**Scale:** the JSON store is fine for a hobby site with hundreds of players. For thousands of concurrent players, swap
`server/store.js` for SQLite or Postgres.

---

## Security notes

- Passwords are hashed with **scrypt** (random 16-byte salt per user) and compared in constant time.
- Sessions use random 256-bit tokens; only a SHA-256 hash is stored server-side. Cookies are `HttpOnly`, `SameSite=Strict`, and `Secure` when `SECURE_COOKIES=1`.
- CSRF defence: state-changing requests must be JSON and carry a custom header, plus SameSite cookies.
- Rate limits on login, registration, password changes, game actions and overall API traffic.
- Strict Content-Security-Policy (no inline scripts, no third-party resources), `X-Frame-Options: DENY`, `nosniff`, no referrer.
- Static file serving is protected against path traversal; request bodies are capped at 16 KB.
- **All game outcomes are decided on the server** with `crypto.randomInt`. The browser only animates results, so players can't edit their balance or rig games from DevTools. Hidden information (mine positions, crash point, the dealer's hole card, the remaining deck) never leaves the server until it is revealed.
- Usernames are restricted to letters, numbers and underscores, with a basic blocklist for offensive names.
- Chat messages are escaped and shown as plain text, so they can't run code or draw on the page; links in them aren't clickable; invisible, control and text-direction characters are removed, and stacked accent marks are capped so a message can't spill over others. Sending is rate limited. Chat has no word filter by design: players can hide anyone, report messages, and admins moderate.

## Game rules & payouts

| Game | Rules | Return to player |
|---|---|---|
| Slots | 3 reels, 1 payline. 3× 7 = 500x … 3× cherry = 10x; any two cherries = 1.5x | ≈ 96% |
| Blackjack | 6 decks, dealer stands on all 17s, BJ pays 3:2, double on any 2 cards, split once (split aces get one card) | ≈ 99% |
| Roulette | European single zero. Straight 35:1, dozens/columns 2:1, even-money bets 1:1 | 97.3% |
| Crash | Multiplier grows exponentially; P(reaching m) = 0.99 / m. Optional auto cash-out | 99% |
| Mines | 5×5 grid, 1–24 mines, multiplier = 0.99 × fair odds | 99% |
| Plinko | 12 rows, low/medium/high risk tables (up to 170x) | ≈ 99% |
| Poker | Jacks or Better video poker, 9/6 paytable | ≈ 99% |
| Baccarat | Standard third-card rules. Player 1:1, Banker 0.95:1, Tie 8:1 | ≈ 98.9% (banker) |
| Dice | Roll 0–99.99 over/under a target. Multiplier = 99 / win chance | 99% |
| Coin Flip | 50/50, pays 1.96x | 98% |
| Keno | Pick 1–10 of 40 numbers, 10 are drawn. Paytable depends on picks and hits | ≈ 97% |
| Hi-Lo | Guess whether the next card is higher/lower (or the same). Each step pays 0.99 / chance; skip or cash out any time | 99% |
| Tower | 8 floors. Easy: 4 tiles, 1 trap; Medium: 3 tiles, 1 trap; Hard: 2 tiles, 1 trap. Multiplier = 0.99 × fair odds | 99% |
| Limbo | Pick a target multiplier; win if the result reaches it. Win chance = 0.99 / target | 99% |
| Lucky Wheel | 30 segments, low/medium/high risk layouts (up to 29.4x) | 96% / 98.3% / 98% |
| Deep Sea Hunter | A dive is 20 harpoons (bet / 20 each). A fish worth N pays N harpoons and is caught with chance 0.97 / N. Shots that hit nothing are free | 97% |
| Penalty Shootout | Pick one of six spots. The keeper saves 1/6 (Rookie), 1/3 (Pro) or 1/2 (Legend) of shots. Multiplier = 0.97 / chance of getting this far; 10 goals cashes out | 97% |
| Chicken Dash | Cross lanes one at a time; each lane has a fixed hit chance (easy 4% … daredevil 35%). Multiplier = 0.99 / survival chance | 99% |
| Balloon Pump | 25 slots with 1/3/5/10 pops. Multiplier = 0.99 × fair odds; cash out any time | 99% |
| Scratch Cards | 9 cells; three matching symbols win 1x–100x | 96% |
| Dragon Tiger | One card each, higher wins (ace low). Dragon/Tiger 1:1 (half back on a tie), Tie 11:1 | 96.2% / tie 92.3% |
| Sic Bo | Three dice. Small/Big (4–10 / 11–17) and Odd/Even 1:1, all lose on a triple. Any triple 34:1, one exact triple 209:1, totals 4–17 from 69:1 down to 6.8:1, a single number 1:1 / 2:1 / 14:1 for one, two or three dice. Up to 40 spots per roll | 97.22% (totals 10 and 11: 97.5%) |
| Darts | One dart lands on the board (bull, outer bull, treble, double, single or a miss). Low / medium / high risk tables pay up to 10x / 20x / 100x | 98.3% / 98.1% / 98.4% |
| Red Dog | Two cards are dealt (aces high); win if the third card's rank lands strictly between them. Spread 1 pays 5:1, 2 pays 4:1, 3 pays 2:1, 4–11 pays 1:1. Raise (double the bet) before the third card. Touching cards push; a pair pushes unless the third card makes three of a kind (11:1) | 97.41% raising on spreads of 7+ (92.4% never raising) |
| Live Blackjack | 6 decks per hand, dealer peeks and stands on all 17s, BJ 3:2, double on first two cards, no split. 12 s to bet, 15 s to act (timeout = stand) | ≈ 99% |
| Poker Room | No-Limit Texas Hold'em between players. Blinds 5/10, 25/50, 100/200, 500/1,000; buy-in 20–100 big blinds; side pots; 20 s to act (timeout = check/fold). Chips at the table come back to your balance when you leave | 100% (no rake) |
| Horse Racing | 8 horses, a new race every minute. Win (1st) or Place (1st/2nd). Finishing order is drawn from the same chances the odds are built from | ≈ 94% |
| Sportsbook | Moneyline bets on real games from a public scoreboard feed (odds shown as decimals; estimated from team records when the feed has none). Parlays up to 5 picks; postponed games are refunded | depends on the feed's odds |
| Live Crash | Same rules as Crash, shared round: 8 s betting window, everyone sees the same rocket | 99% |
| Live Roulette | Same rules as Roulette, shared table: 15 s to place chips, then one spin for everyone | 97.3% |
| Coin Flip Duels | Create a duel (pick a side) or join one. Winner gets 1.96× their bet. You can play the house or cancel for a full refund | 98% |

**XP & tasks:** XP fills the Season Pass (1,000 XP a tier). A settled round of 10 VB or more gives 10 XP (smaller bets give 2), up to 1,000 XP a day from rounds. A task gives XP worth half its VB reward, a Quick Quest 40 XP (up to 600 XP a day), and the daily reward 100 XP. Daily tasks reset at midnight UTC, weekly tasks on Monday UTC. Finishing all 3 pays a bonus: 600 VB + 300 XP daily and 3,000 VB + 1,500 XP weekly.

## Project structure

```
server.js              HTTP server, auth, sessions, API routes, static files
server/config.js       All settings
server/games.js        Game engine: every outcome is decided here
server/achievements.js Achievement definitions + unlock checks
server/tasks.js        XP, levels, daily/weekly tasks
server/live.js         Live multiplayer: SSE hub, Live Crash, Live Roulette, Duels
server/tables.js       Live Blackjack shared table
server/poker.js        Poker Room: player-vs-player Texas Hold'em tables
server/horses.js       Horse Racing
server/sports.js       Sportsbook (real games via a public scoreboard feed)
server/jackpot.js      Old Progressive Jackpot (removed; only past winners are still read)
server/lottery.js      Velvet Lottery (weekly draw)
server/season.js       Seasons: the one-time reset, Hall of Fame, Season Pass
server/chat.js         Live chat: messages, mentions, rain, shares, moderation
server/vip.js          VIP tiers + rakeback
server/admin.js        Admin tools: ban / unban, moderation log
server/friends.js      Friends list, requests, game invites
server/shop.js         Cosmetics shop (frames, name colours, rare avatars)
server/store.js        Atomic JSON-file or Upstash Redis storage
public/index.html      App shell
public/css/style.css   Theme (wine-red velvet, brass, ivory), animations, responsive layout
public/css/polish.css  Finishing touches on the theme
public/css/features.css Live chat, the newest games, Help center, favorites, footer
public/css/season.css  The Season 2 winter look
public/css/premium.css Page headers, menus, notifications, loading states, the newest pages (loaded last)
public/js/app.js       Router, auth screens, lobby, safeguards
public/js/profile.js   Your profile: stats, achievements, history, settings
public/js/leaders.js   Leaderboard
public/js/admin.js     Admin page
public/js/notify.js    Notification bell    public/js/account.js  Account menu
public/js/palette.js   Search (Ctrl K)      public/js/peek.js  Player cards on hover
public/js/charts.js    Small charts (SVG)
public/js/chat.js      Live chat panel
public/js/help.js      How to play windows and the Help center
public/js/pass.js      Season Pass and Hall of Fame pages
public/js/ui.js        Shared UI helpers (bet control, cards, toasts, modals, confetti)
public/js/fx.js        Animation engine (tweens, wheel spins, particles, motion setting)
public/js/art.js       Every game illustration and icon, drawn as SVG
public/js/sound.js     Web Audio sound effects (no audio files)
public/js/live.js      Shared live connection (EventSource) and live state
public/js/rewards.js   Rewards page (level, tasks, claims)
public/js/friends.js   Friends page    public/js/shop.js  Shop    public/js/player.js  Public profiles
public/js/emotes.js    Emoji reactions in live games
public/js/table-ui.js  Shared helpers for the live card tables
public/js/games/*.js   One file per game (rendering and animation)
test/run-tests.js      Tests
```

## Disclaimer

Velvet Casino Arcade is a free game for entertainment only. Velvet Bucks have no monetary value and cannot be purchased,
redeemed, transferred or exchanged for money, goods, or anything of value. This project does not offer real-money gambling.
If gambling is affecting you or someone you know, talk to a trusted adult or contact a support service (US: 1-800-GAMBLER).

License: MIT
