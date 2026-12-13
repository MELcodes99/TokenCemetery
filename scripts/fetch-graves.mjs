#!/usr/bin/env node
// Token Cemetery data pipeline (fast mode).
// A token is DEAD when it is 95%+ below its all-time high and its 24h volume is low.
// 1. /coins/markets pages through whole CoinGecko categories (Solana memes, pump.fun,
//    PolitiFi, celebrity...) 250 coins per call, with ATH, % from ATH and volume.
// 2. Famous tokens from scripts/watchlist.json are looked up in one call; they are buried
//    if 80%+ down (95%+ or low volume = dead, otherwise "zombie").
// 3. The graves kept get their full history (/coins/{id}/market_chart) for dates, cause of
//    death and the tombstone heartbeat line, plus liquidity left from the onchain API.
// DEEP=1 also runs the slow onchain passes (copycats + Megafilter long tail).
// Writes public/data/graves.json.
//
// Usage:  npm run fetch-data          (or: DEEP=1 npm run fetch-data)
// Options (env or .env): DEAD_DROP=95  MAX_VOLUME=10000  MIN_PEAK_FDV=100000  MAX_GRAVES=140  MAX_MARKET_PAGES=12  DEBUG=1
// The API key is read from .env (COINGECKO_API_KEY) and never leaves this machine.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- config ----------
(function loadEnv() {
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
})();
const KEY = process.env.COINGECKO_API_KEY;
if (!KEY || KEY === 'your_key_here') { console.error('Missing COINGECKO_API_KEY. Copy .env.example to .env and add your key.'); process.exit(1); }
const BASE = process.env.COINGECKO_BASE_URL || 'https://pro-api.coingecko.com/api/v3';
const MAX_PAGES = +(process.env.MAX_PAGES || 60);
const MIN_PEAK_FDV = +(process.env.MIN_PEAK_FDV || 100000);
const DEAD_DROP = +(process.env.DEAD_DROP || 95);
const MAX_VOLUME = +(process.env.MAX_VOLUME || 10000);
const MAX_MARKET_PAGES = +(process.env.MAX_MARKET_PAGES || 12);
const DEEP = process.env.DEEP === '1';
const CATEGORY_HINTS = ['solana-meme-coins', 'pump-fun', 'politifi', 'celebrity', 'moonshot', 'believe', 'bonk', 'letsbonk', 'memorial', 'cat-themed', 'dog-themed', 'frog-themed', 'ai-meme'];
const MAX_GRAVES = +(process.env.MAX_GRAVES || 140);
const DEBUG = process.env.DEBUG === '1';
const OUT = path.join(ROOT, 'public/data/graves.json');
const WATCH = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/watchlist.json'), 'utf8'));
const SKIP_SYMBOLS = new Set(['SOL', 'WSOL', 'USDC', 'USDT', 'PYUSD', 'JUP', 'BONK', 'JTO', 'RAY', 'WIF', 'MSOL', 'JITOSOL', 'BSOL', 'POPCAT']);
const DAY = 86400000;

// ---------- http ----------
let calls = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(pathname, params = {}) {
  const url = new URL(BASE + pathname);
  Object.entries(params).forEach(([k, v]) => v !== undefined && url.searchParams.set(k, v));
  for (let attempt = 1; attempt <= 5; attempt++) {
    calls++; await sleep(140); // ~430 calls/min, under the Analyst limit
    let res;
    try { res = await fetch(url, { headers: { 'x-cg-pro-api-key': KEY, accept: 'application/json' }, signal: AbortSignal.timeout(20000) }); }
    catch (e) { console.warn(`\n  ${e.name === 'TimeoutError' ? 'request timed out' : 'network error (' + e.message + ')'}, retry ${attempt}/5`); await sleep(1500 * attempt); continue; }
    if (res.status === 429 || res.status >= 500) { console.warn(`  HTTP ${res.status}, retry ${attempt}/5`); await sleep(3000 * attempt); continue; }
    const text = await res.text();
    if (!res.ok) { const err = new Error(`HTTP ${res.status} for ${url.pathname}\n${text.slice(0, 300)}`); err.status = res.status; throw err; }
    return JSON.parse(text);
  }
  throw new Error(`Gave up on ${url.pathname}`);
}
const tryApi = async (...a) => { try { return await api(...a); } catch (e) { if (DEBUG) console.log(`\n[debug] ${e.message.split('\n')[0]}`); return null; } };

// ---------- price history ----------
const parseOhlcv = (j) => (j?.data?.attributes?.ohlcv_list || []).map(([t, o, h, l, c, v]) => ({ t: t * 1000, o: +o, h: +h, l: +l, c: +c, v: +v }));
// Token-level daily candles across all pools (incl. inactive ones), paging back `windows` × 180 days.
async function tokenHistory(address, windows = 1) {
  let all = [], before;
  for (let w = 0; w < windows; w++) {
    const j = await tryApi(`/onchain/networks/solana/tokens/${address}/ohlcv/day`, { limit: 180, currency: 'usd', include_inactive_source: 'true', before_timestamp: before });
    const list = parseOhlcv(j); if (!list.length) break;
    all = all.concat(list);
    before = Math.min(...list.map((k) => k.t)) / 1000 - 1;
    if (list.length < 170) break;
  }
  const seen = new Set();
  return all.filter((k) => !seen.has(k.t) && seen.add(k.t)).sort((a, b) => a.t - b.t);
}
async function poolHistory(pool) {
  return parseOhlcv(await tryApi(`/onchain/networks/solana/pools/${pool}/ohlcv/day`, { limit: 180, currency: 'usd' })).sort((a, b) => a.t - b.t);
}
async function liquidityOf(address) {
  const j = await tryApi(`/onchain/networks/solana/tokens/${address}`);
  const v = j?.data?.attributes?.total_reserve_in_usd;
  return v != null ? +v : null;
}

// ---------- classification ----------
const EPITAPHS = {
  'liquidity pulled': [['Promised the moon,', 'delivered the floor.'], ['The pool was full.', 'Then it was not.'], ['Gone in one block,', 'like it was never here.'], ['They took the liquidity', 'and our hopes with it.']],
  'dev dumped': [['Up only,', 'for a few hours.'], ['The dev sold first.', 'We sold never.'], ['Born a pump,', 'died a dump.'], ['Trust me bro,', 'said the deployer.']],
  'slow bleed': [['It did not crash.', 'It just faded away.'], ['A little lower', 'every single day.'], ['He held.', 'Nobody else did.'], ['Death by', 'a thousand red candles.']],
  'hype faded': [['Trended for a day,', 'forgotten in a week.'], ['The timeline moved on.', 'So did the buyers.'], ['Viral on Monday,', 'buried by Friday.'], ['All attention,', 'no retention.']],
};
const ZOMBIE_EPITAPHS = [['Not quite dead.', 'Not quite alive.'], ['Still twitching,', 'still down bad.'], ['It walks among us,', 'a shadow of its peak.']];
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const reject = {}, rejectEx = {};
function no(reason, c, info = '') { reject[reason] = (reject[reason] || 0) + 1; (rejectEx[reason] ||= []).length < 4 && rejectEx[reason].push(`${c.symbol}${info ? ' (' + info + ')' : ''}`); return null; }

// opts: { minDrop, peakCap, category, famous }
function classify(c, candles, opts = {}) {
  const minDrop = opts.minDrop ?? 0.9;
  candles = candles.filter((k) => k.c > 0);
  if (candles.length < 3) return no('no price history', c, `${candles.length} candles`);
  let peakI = 0; candles.forEach((k, i) => { if (k.c > candles[peakI].c) peakI = i; });
  const peak = candles[peakI], last = candles[candles.length - 1];
  const priceNow = last.c, priceRef = c.priceNow > 0 ? c.priceNow : priceNow;
  const drawdown = 1 - priceNow / peak.c;
  if (drawdown < minDrop) return no(opts.famous ? 'still alive (famous, <80% down)' : 'not dead enough (<90% down)', c, `${Math.round(drawdown * 100)}% down`);
  const peakFdv = opts.peakCap || (c.fdvNow > 0 ? c.fdvNow * (peak.c / priceRef) : 0);
  if (!opts.famous && peakFdv < MIN_PEAK_FDV) return no(`peak too small (<$${MIN_PEAK_FDV})`, c, `peak ~$${Math.round(peakFdv)}`);
  if (opts.minPeak && peakFdv < opts.minPeak) return no('famous: no notable match (unlisted, peak <$1M)', c, `peak ~$${Math.round(peakFdv)}`);
  if (peakFdv > 2e11 || peak.c / priceNow > 1e6) return no('absurd price data', c, `peak ~$${Math.round(peakFdv)}`);

  const liq = c.reserveNow;
  const status = drawdown >= 0.95 || (liq != null && liq < 5000) ? 'dead' : 'zombie';
  const [lo, hi] = status === 'dead' ? [0.1, 0.25] : [0.2, 0.5];
  let diedI = candles.length - 1;
  for (let i = peakI + 1; i < candles.length; i++) {
    if (candles[i].c <= peak.c * lo && candles.slice(i).every((k) => k.c < peak.c * hi)) { diedI = i; break; }
  }
  let worst = 0;
  for (let i = Math.max(1, peakI); i < candles.length; i++) { const d = candles[i].c / candles[i - 1].c - 1; if (d < worst) worst = d; }
  const born = c.createdAt ? Math.min(new Date(c.createdAt).getTime(), candles[0].t) : candles[0].t;
  const daysToPeak = (peak.t - born) / DAY, bleedDays = (candles[diedI].t - peak.t) / DAY;

  let cause, detail;
  if (worst <= -0.8 && liq != null && liq < 1000) { cause = 'liquidity pulled'; detail = `Fell ${Math.round(-worst * 100)}% in a single day; almost no liquidity left`; }
  else if (daysToPeak <= 3 && worst <= -0.6) { cause = 'dev dumped'; detail = `Peaked ${Math.max(0, Math.round(daysToPeak * 24))}h after launch, then dropped ${Math.round(-worst * 100)}% in a day`; }
  else if (bleedDays >= 20 && worst > -0.5) { cause = 'slow bleed'; detail = `Bled out over ${Math.round(bleedDays)} days with no single crash`; }
  else { cause = 'hype faded'; detail = `Fell ${Math.round(drawdown * 100)}% from its peak within ${Math.max(1, Math.round(bleedDays))} days`; }
  if (status === 'zombie') detail += `. Still trades, ${Math.round(drawdown * 100)}% below its peak`;

  const step = Math.max(1, Math.ceil(candles.length / 40));
  const pts = candles.filter((_, i) => i % step === 0 || i === candles.length - 1).map((k) => k.c);
  const mx = Math.max(...pts);
  const ep = status === 'zombie' ? ZOMBIE_EPITAPHS[hash(c.address) % 3] : EPITAPHS[cause][hash(c.address) % 4];
  const sym = (c.symbol || '???').toUpperCase().replace(/^\$/, '').slice(0, 12);
  return {
    id: c.address, symbol: `$${sym}`, name: c.name, address: c.address, pool: c.pool || null, dex: c.dex || null, image: c.image || null,
    category: opts.category || 'unknown', famous: !!opts.famous, status, coingeckoId: c.cgId || null,
    born: new Date(born).toISOString().slice(0, 10), died: new Date(candles[diedI].t).toISOString().slice(0, 10),
    peakDate: new Date(peak.t).toISOString().slice(0, 10), peakMarketCapUsd: Math.round(peakFdv), drawdownPct: +(drawdown * 100).toFixed(1),
    liquidityNowUsd: liq != null ? Math.round(liq) : null, cause, causeDetail: detail, worstDayPct: +(worst * 100).toFixed(1),
    epitaph: ep, chart: pts.map((p) => +(p / mx).toFixed(3)),
    url: c.cgId ? `https://www.coingecko.com/en/coins/${c.cgId}` : c.pool ? `https://www.geckoterminal.com/solana/pools/${c.pool}` : `https://www.geckoterminal.com/solana/tokens/${c.address}`,
  };
}

// ---------- 1. famous graves ----------
function poolToCandidate(p, inc) {
  const a = p.attributes || {};
  const tokId = p.relationships?.base_token?.data?.id;
  const tok = inc.get(tokId)?.attributes || {};
  const dexId = p.relationships?.dex?.data?.id;
  return {
    address: tok.address || (tokId || '').replace(/^solana_/, ''), pool: a.address, name: tok.name || a.name,
    symbol: tok.symbol || (a.name || '').split(' / ')[0], cgId: tok.coingecko_coin_id || null,
    image: tok.image_url && tok.image_url !== 'missing.png' ? tok.image_url : null,
    dex: inc.get(dexId)?.attributes?.name || dexId || null, createdAt: a.pool_created_at,
    fdvNow: +a.fdv_usd || +a.market_cap_usd || 0, priceNow: +a.base_token_price_usd || 0, reserveNow: a.reserve_in_usd != null ? +a.reserve_in_usd : null,
  };
}

async function famous(sym, category, usedAddresses) {
  // a) official CoinGecko listing with a Solana contract
  const s = await tryApi('/search', { query: sym });
  const coins = (s?.coins || []).filter((x) => (x.symbol || '').toUpperCase() === sym).sort((a, b) => (a.market_cap_rank || 1e9) - (b.market_cap_rank || 1e9)).slice(0, 3);
  for (const coin of coins) {
    const d = await tryApi(`/coins/${coin.id}`, { localization: 'false', tickers: 'false', community_data: 'false', developer_data: 'false', sparkline: 'false' });
    const address = d?.platforms?.solana;
    if (!address || usedAddresses.has(address)) continue;
    const chart = await tryApi(`/coins/${coin.id}/market_chart`, { vs_currency: 'usd', days: 'max', interval: 'daily' });
    const prices = chart?.prices || [];
    if (prices.length < 3) continue;
    const candles = prices.map(([t, p], i) => ({ t, o: i ? prices[i - 1][1] : p, h: p, l: p, c: p, v: chart.total_volumes?.[i]?.[1] || 0 }));
    const peakCap = Math.max(0, ...(chart.market_caps || []).map((m) => m[1] || 0));
    const md = d.market_data || {};
    const c = {
      address, cgId: coin.id, name: d.name, symbol: d.symbol, image: d.image?.small || null, createdAt: d.genesis_date || null,
      fdvNow: md.fully_diluted_valuation?.usd || md.market_cap?.usd || 0, priceNow: md.current_price?.usd || 0,
      reserveNow: await liquidityOf(address), dex: null,
    };
    const g = classify(c, candles, { minDrop: 0.8, peakCap: peakCap > 0 ? peakCap : null, category, famous: true });
    return g ? { g, address } : { g: null, address };
  }
  // b) no official listing: use the deepest Solana pool for that symbol
  const ps = await tryApi('/onchain/search/pools', { query: sym, network: 'solana', include: 'base_token,dex' });
  const inc = new Map((ps?.included || []).map((o) => [o.id, o]));
  const cands = (ps?.data || []).map((p) => poolToCandidate(p, inc)).filter((c) => (c.symbol || '').toUpperCase() === sym && !usedAddresses.has(c.address))
    .sort((a, b) => (b.reserveNow || 0) - (a.reserveNow || 0) || b.fdvNow - a.fdvNow);
  if (!cands.length) { no('not found on CoinGecko', { symbol: sym }); return { g: null }; }
  const c = cands[0];
  const g = classify(c, await tokenHistory(c.address, 3), { minDrop: 0.8, category, famous: true, minPeak: 1e6 });
  return { g, address: c.address };
}

// ---------- 2. copycats ----------
async function copycats(keyword, usedAddresses) {
  const out = [];
  for (let page = 1; page <= 3; page++) {
    const j = await tryApi('/onchain/search/pools', { query: keyword, network: 'solana', include: 'base_token,dex', page });
    if (!j?.data?.length) break;
    const inc = new Map((j.included || []).map((o) => [o.id, o]));
    for (const p of j.data) {
      const c = poolToCandidate(p, inc);
      if (!c.address || usedAddresses.has(c.address) || !(c.symbol || '').toUpperCase().includes(keyword)) continue;
      if ((c.reserveNow ?? 0) > 3000) continue; // still liquid: not a corpse
      usedAddresses.add(c.address); out.push(c);
    }
    if (j.data.length < 20) break;
  }
  return out;
}

// ---------- 3. the long tail (megafilter) ----------
async function megafilterCandidates(usedAddresses) {
  const found = [];
  const common = { networks: 'solana', include: 'base_token,dex', reserve_in_usd_max: 3000, h24_volume_usd_max: 1000, pool_created_hour_min: 24 * 7 };
  const sweeps = [
    { label: '1000+ holders', holder_count_min: 1000, fdv_usd_max: 5e6, sort: 'fdv_usd_desc' },
    { label: '300+ holders', holder_count_min: 300, fdv_usd_max: 2e6, sort: 'fdv_usd_desc' },
    { label: '100+ holders', holder_count_min: 100, fdv_usd_max: 1e6, sort: 'fdv_usd_desc' },
    { label: '100+ holders, busiest', holder_count_min: 100, fdv_usd_max: 2e6, sort: 'h24_tx_count_desc' },
  ];
  const pagesPer = Math.max(1, Math.ceil(MAX_PAGES / sweeps.length));
  for (const { label, ...extra } of sweeps) {
    for (let page = 1; page <= pagesPer; page++) {
      let j;
      try { j = await api('/onchain/pools/megafilter', { ...common, ...extra, page }); }
      catch (e) { console.warn(`\n  megafilter (${label}) page ${page} failed: ${e.message.split('\n')[0]}`); break; }
      const inc = new Map((j.included || []).map((o) => [o.id, o]));
      for (const p of j.data || []) {
        const c = poolToCandidate(p, inc);
        if (!c.address || usedAddresses.has(c.address) || SKIP_SYMBOLS.has((c.symbol || '').toUpperCase())) continue;
        usedAddresses.add(c.address); found.push(c);
      }
      process.stdout.write(`\r  ${label}: page ${page}/${pagesPer}, ${found.length} candidates   `);
      if ((j.data || []).length < 20) break;
    }
  }
  process.stdout.write('\n');
  return found;
}

// ---------- fast pass: whole categories via /coins/markets ----------
async function solanaPlatformMap() {
  const list = await api('/coins/list', { include_platform: 'true' });
  const m = new Map();
  for (const c of list) if (c.platforms?.solana) m.set(c.id, c.platforms.solana);
  return m;
}
async function pickCategories() {
  const cats = (await tryApi('/coins/categories/list')) || [];
  const extra = (WATCH.categories || []).map((x) => x.toLowerCase());
  const picked = cats.filter((c) => {
    const id = (c.category_id || '').toLowerCase(), name = (c.name || '').toLowerCase();
    const solanaish = id.includes('solana') || name.includes('solana') || id.includes('pump') || name.includes('pump.fun');
    return extra.includes(id) || (solanaish && (id.includes('meme') || id.includes('pump'))) || ['politifi', 'celebrity-themed-coins'].includes(id) ||
      (CATEGORY_HINTS.some((h) => id.startsWith(h)) && (id.includes('meme') || id.includes('pump') || id.includes('politifi') || id.includes('celebrity') || id.includes('fun')));
  }).map((c) => ({ id: c.category_id, name: c.name }));
  if (!picked.length) return [{ id: 'solana-meme-coins', name: 'Solana Meme' }, { id: 'pump-fun', name: 'Pump.fun Ecosystem' }, { id: 'politifi', name: 'PolitiFi' }];
  return picked;
}
async function marketsByCategory(cat) {
  const out = [];
  for (let page = 1; page <= MAX_MARKET_PAGES; page++) {
    const j = await tryApi('/coins/markets', { vs_currency: 'usd', category: cat.id, per_page: 250, page, order: 'market_cap_desc' });
    if (!Array.isArray(j) || !j.length) break;
    out.push(...j);
    process.stdout.write(`\r  ${cat.name}: ${out.length} coins   `);
    if (j.length < 250) break;
  }
  process.stdout.write('\n');
  return out;
}
const peakOf = (m) => {
  if (!(m.ath > 0) || !(m.current_price > 0)) return 0;
  const base = m.market_cap > 0 ? m.market_cap : m.fully_diluted_valuation || 0;
  return base * (m.ath / m.current_price);
};
async function liquidityMap(addresses) {
  const m = new Map();
  for (let i = 0; i < addresses.length; i += 30) {
    const j = await tryApi(`/onchain/networks/solana/tokens/multi/${addresses.slice(i, i + 30).join(',')}`);
    for (const t of j?.data || []) { const a = t.attributes || {}; if (a.address) m.set(a.address, a.total_reserve_in_usd != null ? +a.total_reserve_in_usd : null); }
  }
  return m;
}
async function enrich(m, address, category, famousFlag, status, liq) {
  const chart = await tryApi(`/coins/${m.id}/market_chart`, { vs_currency: 'usd', days: 'max', interval: 'daily' });
  const prices = chart?.prices || [];
  const c = { address, cgId: m.id, name: m.name, symbol: m.symbol, image: m.image || null, createdAt: null, fdvNow: m.fully_diluted_valuation || m.market_cap || 0, priceNow: m.current_price || 0, reserveNow: liq ?? null, dex: null };
  if (prices.length < 3) return no('no price history', c, 'chart unavailable');
  const candles = prices.map(([t, p], i) => ({ t, o: i ? prices[i - 1][1] : p, h: p, l: p, c: p, v: chart.total_volumes?.[i]?.[1] || 0 }));
  const capPeak = Math.max(0, ...(chart.market_caps || []).map((x) => x[1] || 0));
  const g = classify(c, candles, { minDrop: 0, peakCap: capPeak > 0 ? capPeak : peakOf(m) || null, category, famous: famousFlag });
  if (!g) return null;
  // trust CoinGecko's ATH figures for the headline numbers
  g.status = status; g.drawdownPct = +(-m.ath_change_percentage).toFixed(1);
  if (m.ath_date) g.peakDate = m.ath_date.slice(0, 10);
  g.volume24hUsd = Math.round(m.total_volume || 0);
  g.causeDetail = g.causeDetail.replace(/\. Still trades.*$/, '');
  if (status === 'zombie') g.causeDetail += `. Still trades, ${Math.round(g.drawdownPct)}% below its peak`;
  if (status === 'zombie') g.epitaph = ZOMBIE_EPITAPHS[hash(address) % 3];
  return g;
}

// ---------- survivors: best-performing Solana tokens for the chapel ----------
const NOT_A_SURVIVOR = /(^|-)(usd|usdc|usdt|pyusd|eur|wrapped|bridged|staked|liquid-staking|wormhole|msol|jitosol|bsol|jupsol|inf|wbtc|weth|cbbtc|tbtc|lst)(-|$)/;
async function survivors(sol) {
  const rows = [];
  for (let page = 1; page <= 2; page++) {
    const j = await tryApi('/coins/markets', { vs_currency: 'usd', category: 'solana-ecosystem', per_page: 250, page, order: 'market_cap_desc' });
    if (!Array.isArray(j) || !j.length) break; rows.push(...j);
  }
  const solRow = await tryApi('/coins/markets', { vs_currency: 'usd', ids: 'solana' });
  if (Array.isArray(solRow) && solRow[0] && !rows.some((r) => r.id === 'solana')) rows.unshift(solRow[0]);
  const cands = rows.filter((m) => (m.id === 'solana' || sol.has(m.id)) && m.market_cap > 0 && !NOT_A_SURVIVOR.test(m.id) && !NOT_A_SURVIVOR.test((m.symbol || '').toLowerCase()) && !/usd|eur/i.test(m.symbol || ''))
    .sort((a, b) => (a.id === 'solana' ? -1 : b.id === 'solana' ? 1 : b.market_cap - a.market_cap)).slice(0, 40);
  const out = [];
  for (const m of cands) {
    if (out.length >= 10) break;
    const chart = await tryApi(`/coins/${m.id}/market_chart`, { vs_currency: 'usd', days: 'max', interval: 'daily' });
    const prices = (chart?.prices || []).filter((p) => p[1] > 0);
    if (prices.length < 30) continue;
    const launch = prices[0][1], now = m.current_price || prices[prices.length - 1][1], mult = now / launch;
    if (!(mult >= 10)) { no('survivor: under 10x since launch', { symbol: (m.symbol || '').toUpperCase() }, `${mult.toFixed(1)}x`); continue; }
    out.push({ id: m.id, symbol: `$${(m.symbol || '').toUpperCase()}`, name: m.name, image: m.image || null, marketCapUsd: Math.round(m.market_cap),
      launchDate: new Date(prices[0][0]).toISOString().slice(0, 10), launchPriceUsd: launch, priceUsd: now, multiple: Math.round(mult * 10) / 10,
      url: `https://www.coingecko.com/en/coins/${m.id}` });
    process.stdout.write(`\r  ${out.length} survivors found   `);
  }
  process.stdout.write('\n');
  return out;
}

// ---------- legends: the famous Solana memecoins honoured in the chapel ----------
const LEGENDS = ['wif', 'chillguy', 'moodeng', 'popcat', 'bonk', 'pnut', 'fartcoin', 'chillhouse', 'goat'];
async function legendsHall(sol) {
  const rows = await tryApi('/coins/markets', { vs_currency: 'usd', symbols: LEGENDS.join(','), include_tokens: 'all', per_page: 250 });
  const out = [];
  for (const sym of LEGENDS) {
    const m = (Array.isArray(rows) ? rows : []).filter((r) => (r.symbol || '').toLowerCase() === sym && sol.has(r.id)).sort((a, b) => (b.market_cap || 0) - (a.market_cap || 0))[0];
    if (!m) { console.log(`  legend not found on Solana: ${sym.toUpperCase()}`); continue; }
    const chart = await tryApi(`/coins/${m.id}/market_chart`, { vs_currency: 'usd', days: 'max', interval: 'daily' });
    const prices = (chart?.prices || []).filter((p) => p[1] > 0);
    const launch = prices.length ? prices[0][1] : null, now = m.current_price || (prices.length ? prices[prices.length - 1][1] : 0);
    out.push({ id: m.id, symbol: `$${(m.symbol || '').toUpperCase()}`, name: m.name, image: m.image || null, marketCapUsd: Math.round(m.market_cap || 0), legend: true,
      launchDate: prices.length ? new Date(prices[0][0]).toISOString().slice(0, 10) : null, launchPriceUsd: launch, priceUsd: now,
      multiple: launch ? Math.round((now / launch) * 10) / 10 : null, athUsd: m.ath || null, athDate: m.ath_date ? m.ath_date.slice(0, 10) : null,
      url: `https://www.coingecko.com/en/coins/${m.id}` });
  }
  return out;
}
async function solRow() {
  const j = await tryApi('/coins/markets', { vs_currency: 'usd', ids: 'solana' }); const m = Array.isArray(j) && j[0]; if (!m) return null;
  const chart = await tryApi('/coins/solana/market_chart', { vs_currency: 'usd', days: 'max', interval: 'daily' });
  const prices = (chart?.prices || []).filter((p) => p[1] > 0); const launch = prices.length ? prices[0][1] : null;
  return { id: 'solana', symbol: '$SOL', name: 'Solana', image: m.image, marketCapUsd: Math.round(m.market_cap), launchDate: prices.length ? new Date(prices[0][0]).toISOString().slice(0, 10) : null,
    launchPriceUsd: launch, priceUsd: m.current_price, multiple: launch ? Math.round((m.current_price / launch) * 10) / 10 : null, url: 'https://www.coingecko.com/en/coins/solana' };
}
// chapel portraits: SOL first, then the legends, then other 10x survivors
function chapelHall(survivorList, legendList, sol0) {
  const hall = [], seen = new Set();
  for (const x of [sol0 || survivorList.find((s) => s.id === 'solana'), ...legendList, ...survivorList]) if (x && !seen.has(x.id)) { seen.add(x.id); hall.push(x); }
  return hall.slice(0, 11);
}

// ---------- main ----------
async function main() {
  console.log(`Token Cemetery data pipeline (base ${BASE})`);
  console.log(`Rule: dead = ${DEAD_DROP}%+ below all-time high and 24h volume under $${MAX_VOLUME.toLocaleString()}`);

  console.log('1/5 Loading Solana contract addresses…');
  const sol = await solanaPlatformMap();
  if (process.env.LEGENDS_ONLY) { // quick refresh of the chapel portraits only
    if (!fs.existsSync(OUT)) { console.error('No graves.json yet: run npm run fetch-data first.'); process.exit(1); }
    const cur = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    const leg = await legendsHall(sol), s0 = await solRow();
    cur.survivors = chapelHall((cur.survivors || []).filter((x) => !x.legend), leg, s0);
    fs.writeFileSync(OUT, JSON.stringify(cur, null, 2));
    console.log(`Chapel updated: ${cur.survivors.map((x) => x.symbol).join(', ')}`);
    return;
  }
  console.log(`  ${sol.size.toLocaleString()} coins on Solana`);

  console.log('2/5 Scanning categories…');
  const cats = await pickCategories();
  console.log('  categories:', cats.map((c) => c.name).join(', '));
  const coins = new Map(), catOf = new Map();
  for (const cat of cats) {
    for (const m of await marketsByCategory(cat)) {
      if (!coins.has(m.id)) { coins.set(m.id, m); catOf.set(m.id, cat.name); }
    }
  }

  console.log('3/5 Looking up famous tokens…');
  const famousSyms = (WATCH.groups || []).flatMap((g) => g.symbols.map((s) => [s.toUpperCase(), g.category]));
  const famousRows = [];
  for (let i = 0; i < famousSyms.length; i += 50) {
    const chunk = famousSyms.slice(i, i + 50);
    const j = await tryApi('/coins/markets', { vs_currency: 'usd', symbols: chunk.map(([s]) => s.toLowerCase()).join(','), include_tokens: 'all', per_page: 250 });
    if (Array.isArray(j)) famousRows.push(...j);
  }
  const famousPick = new Map(), famousMissing = [];
  for (const [sym, category] of famousSyms) {
    const best = famousRows.filter((m) => (m.symbol || '').toUpperCase() === sym && sol.has(m.id)).sort((a, b) => (b.market_cap || 0) - (a.market_cap || 0) || peakOf(b) - peakOf(a))[0];
    if (!best) { famousMissing.push([sym, category]); continue; }
    famousPick.set(best.id, { m: best, category });
  }

  // apply the rule
  const graves = [];
  const famousCands = [], deadCands = [];
  for (const { m, category } of famousPick.values()) {
    const drop = -(m.ath_change_percentage ?? 0);
    if (drop < 80) { no('famous: still alive (<80% from ATH)', { symbol: m.symbol.toUpperCase() }, `${Math.round(drop)}% down`); continue; }
    const status = drop >= DEAD_DROP && (m.total_volume || 0) < MAX_VOLUME ? 'dead' : 'zombie'; // your rule: deep drop AND low volume
    famousCands.push({ m, category, status, famous: true });
  }
  for (const m of coins.values()) {
    if (famousPick.has(m.id) || !sol.has(m.id)) continue;
    const drop = -(m.ath_change_percentage ?? 0), vol = m.total_volume || 0, peak = peakOf(m);
    if (drop < DEAD_DROP) { no(`not dead (<${DEAD_DROP}% from ATH)`, { symbol: (m.symbol || '').toUpperCase() }, `${Math.round(drop)}% down`); continue; }
    if (vol >= MAX_VOLUME) { no(`still trading (volume ≥ $${MAX_VOLUME})`, { symbol: (m.symbol || '').toUpperCase() }, `$${Math.round(vol)}`); continue; }
    if (peak < MIN_PEAK_FDV) { no(`peak too small (<$${MIN_PEAK_FDV})`, { symbol: (m.symbol || '').toUpperCase() }, `~$${Math.round(peak)}`); continue; }
    deadCands.push({ m, category: catOf.get(m.id) || 'memecoin', status: 'dead', famous: false });
  }
  // famous symbols the quick lookup missed: slower search (official listing, then deepest Solana pool)
  const extraFamous = [];
  if (famousMissing.length) {
    const used = new Set([...famousPick.values()].map(({ m }) => sol.get(m.id)));
    let n = 0;
    for (const [sym, category] of famousMissing) {
      const { g, address } = await famous(sym, category, used);
      if (address) used.add(address);
      if (g) extraFamous.push(g);
      n++; process.stdout.write(`\r  deeper lookup: ${n}/${famousMissing.length}, ${extraFamous.length} found   `);
    }
    process.stdout.write('\n');
  }
  const byPk = (a, b) => peakOf(b.m) - peakOf(a.m);
  const selected = [...famousCands.sort(byPk), ...deadCands.sort(byPk)].slice(0, MAX_GRAVES);
  console.log(`  ${coins.size} coins scanned, ${deadCands.length} dead, ${famousCands.length + extraFamous.length} famous fallen; keeping ${selected.length + extraFamous.length}`);

  console.log(`4/5 Reading full history for ${selected.length} graves…`);
  const liq = await liquidityMap(selected.map((x) => sol.get(x.m.id)));
  let k = 0;
  for (const x of selected) {
    const addr = sol.get(x.m.id);
    const g = await enrich(x.m, addr, x.category, x.famous, x.status, liq.get(addr));
    if (g) graves.push(g);
    k++; process.stdout.write(`\r  ${k}/${selected.length}   `);
  }
  process.stdout.write('\n');
  graves.push(...extraFamous.filter((g) => !graves.some((x) => x.address === g.address)));

  let cloneGraves = [];
  if (DEEP) {
    console.log('DEEP: copycats and the Megafilter long tail…');
    const used = new Set(graves.map((g) => g.address));
    const cloneCands = [];
    for (const kw of WATCH.clones || []) cloneCands.push(...(await copycats(kw.toUpperCase(), used)));
    for (const c of [...cloneCands, ...(await megafilterCandidates(used))]) {
      let hist = await tokenHistory(c.address);
      if (hist.length < 3 && c.pool) hist = await poolHistory(c.pool);
      const g = classify(c, hist, { category: cloneCands.includes(c) ? 'copycat' : 'memecoin' });
      if (g) (cloneCands.includes(c) ? cloneGraves : graves).push(g);
    }
  }

  console.log('Survivors for the chapel (10x+ since launch)…');
  const tenX = await survivors(sol);
  console.log('  ' + (tenX.map((l) => `${l.symbol} ${l.multiple}x`).join(', ') || 'none'));
  console.log('Legends for the chapel…');
  const legends = chapelHall(tenX, await legendsHall(sol), null);
  console.log('  ' + legends.map((l) => l.symbol).join(', '));

  console.log('\nWhy tokens were skipped:');
  for (const [r, n] of Object.entries(reject).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${r}   e.g. ${rejectEx[r].join(', ')}`);

  const famousGraves = graves.filter((g) => g.famous).sort((a, b) => b.peakMarketCapUsd - a.peakMarketCapUsd);
  const rest = [...graves.filter((g) => !g.famous), ...cloneGraves.slice(0, 30)].sort((a, b) => b.peakMarketCapUsd - a.peakMarketCapUsd);
  const kept = [...famousGraves, ...rest].slice(0, MAX_GRAVES);
  if (!kept.length) { console.error('\nNothing confirmed, so graves.json was not changed. Paste the lines above to get the filters tuned.'); process.exit(1); }

  console.log('5/5 Writing graves.json…');
  const count = (key) => kept.reduce((m, g) => ((m[g[key]] = (m[g[key]] || 0) + 1), m), {});
  const lifespans = kept.map((g) => (new Date(g.died) - new Date(g.born)) / DAY).sort((a, b) => a - b);
  const out = {
    generatedAt: new Date().toISOString(), source: 'CoinGecko API', network: 'solana',
    method: `Dead = ${DEAD_DROP}%+ below all-time high with 24h volume under $${MAX_VOLUME} (CoinGecko /coins/markets, Solana categories). Famous tokens from the watchlist: buried at 80%+ down; dead if ${DEAD_DROP}%+ down and low volume, otherwise zombie (still trades). Peak market cap from CoinGecko market-cap history.`,
    stats: { graves: kept.length, coinsScanned: coins.size, deadFound: deadCands.length, famous: famousGraves.length, byCause: count('cause'), byStatus: count('status'), byCategory: count('category'), medianLifespanDays: lifespans.length ? Math.round(lifespans[lifespans.length >> 1]) : null },
    graves: kept,
    survivors: legends,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(`Done: ${kept.length} graves (${famousGraves.length} famous) from ${coins.size} coins scanned, ${deadCands.length} dead found, ${calls} API calls.`);
  console.log('Famous:', famousGraves.map((g) => `${g.symbol} -${Math.round(g.drawdownPct)}% (${g.status})`).join(', ') || 'none');
  console.log('Causes:', out.stats.byCause);
}

main().catch((e) => { console.error('\nPipeline failed:\n' + e.message); process.exit(1); });
