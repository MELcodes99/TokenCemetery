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

| Desktop | Phone | Action |
|---|---|---|
| ← → | ◀ ▶ | walk to the previous / next grave |
| ↑ ↓ | ▲ ▼ | move closer / step back |
| `/` | ⌕ | search a token by symbol, name or address |
| I or click a grave | ⓘ or tap a grave | open the grave's details |
| M | Sound button | night ambience on/off (crickets, wind, distant wolves) |
| drag / scroll | drag / pinch | look around freely |

- `?q=low` forces low quality (fewer grass blades, no puddle reflections), which is the default on phones.
- `?shot=gate|grave|close|chapel|field` opens on a specific camera shot.

## How it's built

- **Three.js** (pinned to 0.128) with Vite, no image assets: stone, cobblestones, bricks, sky, bark and ground are all generated procedurally at startup.
- **Wet cobblestones** with real-time reflective puddles (`Reflector`).
- **~1,200 graves** in six styles, ~1,800 candles in clusters of 1 to 7, using GPU instancing.
- **Post-processing:** HDR render, bloom, ACES tone mapping, teal/orange grade, vignette and film grain.
- Up to ~140 real graves in four rows along the path; famous tokens nearest the gate, the biggest gets the hero grave; famous and bigger tokens get more candles.
- Walk between graves with the keyboard or the on-screen pad on phones; search jumps the camera to any grave.
- Night ambience is generated with the Web Audio API: no sound files.

```
src/
  main.js            entry: renderer, walking, search, panel, picking, loop
  audio.js           procedural crickets, wind and wolf howls
  post.js            bloom + film grade
  style.css
  world/
    noise.js         seeded RNG + value noise
    textures.js      procedural textures and sky
    world.js         terrain, path, puddles, rose, candles, gate, chapel, trees, mist
    graves.js        named graves (from data) + the grave field with candle clusters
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

_Coming in step 4._ Plan: connect a Solana wallet to lay a flower on a grave (a small onchain memo transaction), and share any grave as a Blink.

## Screenshots

_Add 2 to 4 screenshots or GIFs here before submitting._

## Environment

Copy `.env.example` to `.env` and add your keys. Never commit `.env`.
