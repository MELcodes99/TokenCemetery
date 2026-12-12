# Token Cemetery

A cinematic 3D graveyard for dead Solana tokens. Every grave is a token that died: its tombstone shows when it launched, when it died, its peak market cap and its cause of death (liquidity pulled, dev dumped, slow bleed, hype faded). Visitors walk the cemetery, read the stones and lay flowers.

Built for the CoinGecko x Superteam hackathon (market data track).

> **Status: step 2 of 5.** 3D world, real CoinGecko data pipeline, search, walking between graves and night ambience are in. Solana wallet and flowers come next.

## Run it

```bash
npm install
cp .env.example .env        # then put your CoinGecko API key in .env
npm run fetch-data          # finds dead Solana tokens -> public/data/graves.json
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173). Without `graves.json` the app falls back to sample data.

### Controls

You walk through the cemetery in first person.

| Desktop | Phone | Action |
|---|---|---|
| W A S D / arrow keys | left joystick | walk (Shift to run) |
| mouse | drag on screen | look around (click to capture the mouse, Esc to free it) |
| E | Read | read the grave you're facing (you lean in, the details open) |
| N / B | ▶ / ◀ | walk to the next / previous grave (famous graves first) |
| / | ⌕ | search a token; you walk straight to its grave |
| M | Sound | sound on/off |

### The chapel and the Keeper

At the end of the path stands a walk-in memorial chapel: pews, an altar "In Memoriam · Solana Memecoins", stained-glass windows set with the Solana logo, and a **Hall of Survivors**: gold-framed portraits of the best-performing Solana tokens, the ones worth at least 10x their first CoinGecko price, with SOL as the centrepiece behind the altar (token images, multiple, launch year and market cap on each plaque). Beside it, the **Keeper of the Ledger** statue holds a tablet with CoinGecko's logo: a tribute to the API that powers every grave.

Brand files used as-is: `public/brand/coingecko.jpg` and `public/brand/solana.jpg` (official logos, used for attribution and theming).

### Sound

The night soundscape (crickets, tree-cricket trills, owl, wolves, distant church bell, wind gusts, footsteps on gravel and grass) is synthesized with the Web Audio API. Real recordings sound better: drop files into `public/sfx/` (see `public/sfx/README.md`) and they replace the synthesized layers automatically.

## How it's built

- **Three.js** (pinned to 0.128) with Vite, no image assets: stone, cobblestones, bricks, sky, bark and ground are all generated procedurally at startup.
- **First-person walking** with collisions, head-bob, footsteps and a carried lantern.
- **Wet cobblestones** with environment reflections.
- **Performance:** all candle glows are one draw call, light pools are instanced, only the 8 lights nearest you are real lights, shadows render once, and resolution adapts to keep the frame rate up.
- **~1,200 graves** in six styles, ~1,800 candles in clusters of 1 to 7, using GPU instancing.
- **Post-processing:** HDR render, bloom, ACES tone mapping, teal/orange grade, vignette and film grain.
- Up to ~140 real graves in four rows along the path; famous tokens nearest the gate, the biggest gets the hero grave; famous and bigger tokens get more candles.
- Walk between graves with the keyboard or the on-screen pad on phones; search jumps the camera to any grave.
- Night ambience is generated with the Web Audio API: no sound files.

```
src/
  main.js            entry: loading, start screen, search, panel, input, loop
  player.js          first-person walker: movement, collisions, auto-walk, reading
  audio.js           night soundscape (synthesized, or real files from public/sfx)
  post.js            bloom + film grade
  style.css
  world/
    noise.js         seeded RNG + value noise
    textures.js      procedural textures and sky
    world.js         terrain, path, puddles, rose, candles, gate, chapel, trees, mist
    graves.js        named graves (from data) + the grave field with candle clusters
    fx.js            batched glows/decals, pooled lights, colliders
    format.js        date / money / lifespan formatting
scripts/fetch-graves.mjs         CoinGecko data pipeline
scripts/watchlist.json           famous tokens and copycat keywords to check
public/data/graves.json          generated real data (commit it so the deployed site has data)
public/data/graves.sample.json   fallback sample graves (not real tokens)
```

## How CoinGecko API is used

`scripts/fetch-graves.mjs` (run with `npm run fetch-data`, about a minute) is the data pipeline. The key stays in `.env` on your machine; the browser only ever loads the generated JSON.

**The rule:** a token is **dead** when it is **95%+ below its all-time high** and its **24h volume is under $10k** (both adjustable: `DEAD_DROP`, `MAX_VOLUME`).

1. `/coins/list?include_platform=true` maps every CoinGecko coin to its Solana contract (one call).
2. `/coins/categories/list` picks the Solana meme categories (Solana Meme, Pump.fun Ecosystem, PolitiFi, Celebrity-Themed and similar).
3. `/coins/markets` pages through each category, 250 coins per call, with ATH, % from ATH and 24h volume, and applies the rule.
4. **Famous tokens** from `scripts/watchlist.json` are looked up by symbol (official listing with a Solana contract, so fakes are ignored), with `/search` + `/coins/{id}` and onchain pool search as fallback. They are buried at 80%+ down.
6. **Survivors** for the chapel: `/coins/markets?category=solana-ecosystem` (top 500 by market cap, stablecoins / wrapped / staked tokens excluded) plus SOL, each checked with `/coins/{id}/market_chart?days=max`; kept if the current price is 10x+ the first recorded price.
5. Every grave kept gets `/coins/{id}/market_chart?days=max` (full daily price and real market-cap history: launch date, peak, death date, cause of death, the tombstone heartbeat line) and liquidity left from `/onchain/networks/solana/tokens/multi/{addresses}`.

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
- No backend and no database: Solana is the guestbook.

Optional: set `VITE_SOLANA_RPC_URL` (see `.env.example`) to use your own RPC. Without it, free public RPCs are used.

## Screenshots

_Add 2 to 4 screenshots or GIFs here before submitting._

## Environment

Copy `.env.example` to `.env` and add your keys. Never commit `.env`.
