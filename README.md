# Token Cemetery

**Where Solana tokens go to rest.** A cinematic 3D cemetery you walk through in first person. Every tombstone is a real Solana token that died, built from CoinGecko market data: when it launched, when it died, its peak market cap, how far it fell, and its cause of death. Visitors read the stones, find the dead coins in their own wallet, and lay flowers that are recorded on Solana.

Built for the CoinGecko x Superteam hackathon (market data track).

**Live:** https://tokencemetery.onrender.com · **Repo:** https://github.com/MELcodes99/TokenCemetery

## Run it

```bash
npm install
cp .env.example .env        # then put your CoinGecko API key in .env
npm run fetch-data          # finds dead Solana tokens -> public/data/graves.json
npm run serve               # builds the site and starts the server on http://localhost:3000
```

`npm run serve` runs the full app: the 3D cemetery plus the small server behind "My dead coins" and the Solana Blinks. For quick visual work, `npm run dev` (Vite, http://localhost:5173) also works; run `npm start` in a second terminal if you want the API there too. Without `graves.json` the app falls back to sample data.

### Features

- **Walk the cemetery** in first person: every tombstone is a dead Solana token, built from CoinGecko data.
- **▶ Tour** (or `T`): a two-minute cinematic flight past the biggest graves and famous fallen tokens (MOTHER, HAWK, TRUMP, MELANIA, LIBRA…), the Keeper of the Ledger and into the **Hall of Legends**, the chapel where SOL and the Solana memecoins that made history (WIF, CHILLGUY, MOODENG, POPCAT, BONK, PNUT, FARTCOIN, CHILLHOUSE, GOAT) hang in gold frames. Any key or tap ends it.
- **My dead coins:** paste any Solana wallet (or connect yours). Every token it still holds is checked against CoinGecko, and the dead ones are buried in **your own fenced plot**, with what the bag was worth at its peak and today. Share it as `/plot/<wallet>`.
- **Lay a flower (1¢ on Solana)** on any grave, from the site or from a **Blink**: every grave has a share link `/grave/<token>` that unfurls as a Solana Action, so people can lay a flower straight from X or dial.to.

### Controls

| Desktop | Phone | Action |
|---|---|---|
| W A S D / arrow keys | thumb on the left half (a joystick appears) | walk; Shift or a full push to run |
| mouse (click to capture, Esc to free) | drag on the right half | look around |
| E | Read | read the grave you're facing: you lean in and its details open |
| N / B | ▶ / ◀ | walk to the next / previous grave |
| / | ⌕ | search a token and walk straight to its grave |
| F | Lay a flower | lay a 1¢ flower on the grave you're reading |
| T | ▶ Tour | cinematic tour (any key or tap ends it) |
| M | Sound | sound on/off |

### The Hall of Legends and the Keeper

At the end of the path stands a walk-in chapel: pews, an altar "In Memoriam · Solana Memecoins" and stained-glass windows set with the Solana logo. Inside, the **Hall of Legends**: gold-framed portraits of SOL (the centrepiece behind the altar) and the Solana memecoins that made history, WIF, CHILLGUY, MOODENG, POPCAT, BONK, PNUT, FARTCOIN, CHILLHOUSE and GOAT, each with its CoinGecko image, ticker, market cap and multiple since launch. Spare frames go to other Solana tokens that did 10x or more.

Beside the chapel, the **Keeper of the Ledger** statue holds a tablet with CoinGecko's logo: a tribute to the API that powers every grave. Brand files are used as-is from `public/brand/` (official CoinGecko and Solana logos, for attribution and theming).

### Sound

The night soundscape (crickets, tree-cricket trills, owl, wolves, a distant church bell, wind, footsteps on gravel and grass) is synthesized with the Web Audio API. Drop real recordings into `public/sfx/` (see `public/sfx/README.md`) and they replace the synthesized layers automatically.

## How it's built

- **Three.js** (pinned to 0.128) with Vite and vanilla JavaScript. Stone, cobblestones, bricks, sky, stars, bark and ground are generated procedurally at startup; the only image files are the two official logos and the share card.
- **First-person walking** with collisions, smooth look, gentle head-bob, footsteps and a carried lantern; auto-walk to any grave along the path.
- **Lighting:** moonlight with static soft shadows, sky fill, contact shadows under every grave, building and tree, candles and lanterns. Only the 8 lights nearest you are real lights and they fade in and out, so nothing pops or flickers.
- **Night sky:** a cloudy moonlit sky with ~4,000 twinkling stars, a faint Milky Way and the occasional shooting star.
- **Post-processing:** HDR render with 4x MSAA, bloom on real light sources only, ACES tone mapping and a filmic grade.
- **Performance:** all candle glows are one draw call, light pools and contact shadows are instanced, shadows render once, grass is one instanced mesh, and resolution adapts slowly to hold the frame rate.
- **Responsive:** desktop, tablets and phones in both orientations (on-screen joystick and buttons on touch screens).
- Up to ~140 real graves in rows along the path; the biggest token gets the hero grave and famous tokens get more candles.

```
src/
  main.js            entry: loading, start screen, search, panel, wallet scan, sharing, input, loop
  player.js          first-person walker: movement, collisions, auto-walk, reading, tour mode
  tour.js            the cinematic tour
  solana.js          wallets, 1¢ flower transactions, reading flower counts from the chain
  polyfill.js        Buffer for @solana/web3.js in the browser
  audio.js           night soundscape (synthesized, or real files from public/sfx)
  post.js            bloom + film grade
  style.css
  world/
    world.js         sky, lights, terrain, path, grass, gate, lanterns, trees, stars, bats
    graves.js        tombstones built from the data
    chapel.js        the chapel, Hall of Legends portraits, mourners and the Keeper statue
    plot.js          "your plot": the fenced plot for a wallet's dead coins
    flowers.js       3D flowers at each grave from onchain flower counts
    fx.js            batched glows, contact shadows, pooled lights, colliders
    textures.js      procedural textures and sky
    noise.js         seeded RNG + value noise
    format.js        date / money / lifespan formatting
server/index.mjs                 serves the site, wallet scans, Solana Actions (Blinks), share cards
scripts/fetch-graves.mjs         CoinGecko data pipeline (npm run fetch-data / fetch-legends)
scripts/watchlist.json           famous tokens and copycat keywords to check
public/data/graves.json          generated real data (committed so the deployed site has data)
public/data/graves.sample.json   fallback sample graves (not real tokens)
```

## How CoinGecko API is used

CoinGecko data is the core of the app, used in three places: the **data pipeline** that finds the dead tokens and builds every grave, the **wallet scan** behind "My dead coins" (see below), and the **SOL/USD price** that sets each flower at exactly 1 US cent.

`scripts/fetch-graves.mjs` (run with `npm run fetch-data`, about a minute) is the data pipeline. The key stays in `.env` on your machine (and in the server's environment for live wallet scans); the browser never sees it. The site loads the generated JSON, and the server calls CoinGecko for wallet scans and Blinks.

**The rule:** a token is **dead** when it is **95%+ below its all-time high** and its **24h volume is under $10k** (both adjustable: `DEAD_DROP`, `MAX_VOLUME`).

1. `/coins/list?include_platform=true` maps every CoinGecko coin to its Solana contract (one call).
2. `/coins/categories/list` picks the Solana meme categories (Solana Meme, Pump.fun Ecosystem, PolitiFi, Celebrity-Themed and similar).
3. `/coins/markets` pages through each category, 250 coins per call, with ATH, % from ATH and 24h volume, and applies the rule.
4. **Famous tokens** from `scripts/watchlist.json` are looked up by symbol (official listing with a Solana contract, so fakes are ignored), with `/search` + `/coins/{id}` and onchain pool search as fallback. They are buried at 80%+ down.
5. Every grave kept gets `/coins/{id}/market_chart?days=max` (full daily price and real market-cap history: launch date, peak, death date, cause of death, the tombstone heartbeat line) and liquidity left from `/onchain/networks/solana/tokens/multi/{addresses}`.
6. **Legends** for the chapel: `/coins/markets?symbols=wif,chillguy,moodeng,popcat,bonk,pnut,fartcoin,chillhouse,goat&include_tokens=all` (the Solana listing with the biggest market cap for each symbol) plus SOL, with `/coins/{id}/market_chart?days=max` for the since-launch multiple. `npm run fetch-legends` refreshes only the chapel. Remaining frames go to **survivors**: `/coins/markets?category=solana-ecosystem` (top 500 by market cap, stablecoins / wrapped / staked tokens excluded) plus SOL, each checked with `/coins/{id}/market_chart?days=max`; kept if the current price is 10x+ the first recorded price.

`DEEP=1 npm run fetch-data` adds slower onchain passes: dead copycats via `/onchain/search/pools` and the long tail via the **Onchain Megafilter**, with token-level OHLCV (`include_inactive_source=true`).

**Status:** *dead* = 95%+ below peak or under $5k liquidity; otherwise *zombie* (still trades, 80–95% down).
**Cause of death** (from the daily candles):
- *liquidity pulled*: a one-day drop of 80%+ and under $1k liquidity left
- *dev dumped*: peaked within 3 days of launch, then a one-day drop of 60%+
- *slow bleed*: declined for 20+ days after the peak with no day worse than -50%
- *hype faded*: everything else

Tombstones show only what the data supports (dates, peak, drawdown, cause); no allegations about people. The output, `public/data/graves.json`, includes each grave's price shape (drawn as its heartbeat line) and stats by cause, status, category and DEX. CoinGecko is credited on screen and in every grave's panel.

## How Solana is used

Every flower in the cemetery is a real Solana transaction.

- **Connect a wallet:** Phantom, Solflare or Backpack (browser extension or the wallet's in-app browser on mobile). On a phone without a wallet, the site offers "Open in Phantom / Solflare" deep links.
- **Lay a flower (1 US cent):** one transaction with two instructions:
  1. `SystemProgram.transfer` of 1¢ worth of SOL to the cemetery wallet `5j2xeNLVZUP9MkoPjcrjEmpVvkGjy1id3xKUw65gFsYA`. The SOL/USD price comes from CoinGecko at the moment you click.
  2. An SPL Memo instruction `tokencemetery:flower:<token mint>` naming the grave.
- **Flowers are read back from the chain:** on load, the site calls `getSignaturesForAddress` on the cemetery wallet, parses the memos and counts flowers per grave. Each grave gets that many 3D flowers at its base, and the panel shows the count with a Solscan link for your own flower.
- **Solana Actions / Blinks:** `GET /actions.json` maps `/grave/*` to `/api/actions/flower/*`. `GET /api/actions/flower/<token>` returns the grave's title, picture and a "Lay a flower · 1¢" button; `POST` with the visitor's `account` returns the same transfer + memo transaction, unsigned, for their wallet to sign. Paste a grave link into [dial.to](https://dial.to) or (once the domain is registered with the Dialect registry) X.
- **Reading wallets:** "My dead coins" calls `getTokenAccountsByOwner` (SPL Token and Token-2022) to list every token a wallet holds.
- No database: Solana is the guestbook.

Optional: set `VITE_SOLANA_RPC_URL` (browser) and `SOLANA_RPC_URL` (server) to your own RPC. Without them, free public RPCs are used.

## How "My dead coins" works

`server/index.mjs` handles `GET /api/wallet/<address>/dead`. The CoinGecko key is only in the server's environment and never reaches the browser.

1. Solana RPC `getTokenAccountsByOwner` lists the wallet's tokens (NFTs and empty accounts skipped).
2. CoinGecko `/onchain/networks/solana/tokens/multi/{addresses}` (30 per call): price, FDV, liquidity, 24h volume, and the CoinGecko listing if there is one.
3. Anything still trading $10k+ a day is alive. For the rest: listed coins get `/coins/markets` (ATH and % from ATH) and `/coins/{id}/market_chart?days=max`; unlisted tokens get onchain `/tokens/{address}/ohlcv/day` with `include_inactive_source=true`.
4. Same rule as the cemetery: **95%+ below peak and under $10k volume**, plus a $50k peak so airdrop spam is ignored. Each dead coin gets a full tombstone (dates, peak, cause of death, heartbeat line) and a brass plaque: *your bag at its peak → today*.

Results are cached for 10 minutes per wallet and scans are rate-limited.

## Deploy (Render)

Create a **Web Service** (not a static site): build command `npm install && npm run build`, start command `npm start`, environment variables `NODE_VERSION=20`, `COINGECKO_API_KEY` (your key, set in the Render dashboard only) and optionally `SOLANA_RPC_URL`.

## Environment

Copy `.env.example` to `.env` and add your keys. Never commit `.env`.

| Variable | Where | What |
|---|---|---|
| `COINGECKO_API_KEY` | `.env` locally, Render dashboard in production | CoinGecko Pro API key (data pipeline and server only, never sent to the browser) |
| `SOLANA_RPC_URL` | server | RPC for wallet scans and Blink transactions (defaults to the public mainnet RPC) |
| `VITE_SOLANA_RPC_URL` | browser build | RPC the site uses for flowers (defaults to free public RPCs) |
| `DEAD_DROP`, `MAX_VOLUME`, `MAX_GRAVES`, `DEEP` | data pipeline | tune the dead rule and how many graves are kept |

## Attribution

Market data by [CoinGecko](https://www.coingecko.com). CoinGecko is credited on screen, in every grave's panel and on the Keeper statue.
