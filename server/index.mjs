// Token Cemetery server
//  - serves the built site (dist/)
//  - GET  /api/wallet/:address/dead   find the dead coins a wallet still holds (CoinGecko + Solana RPC)
//  - GET  /actions.json               Solana Actions discovery (so grave links unfurl as Blinks)
//  - GET  /api/actions/flower/:key    Blink metadata for a grave
//  - POST /api/actions/flower/:key    returns a 1 cent "lay a flower" transaction for the visitor to sign
// The CoinGecko key lives only in this process (env COINGECKO_API_KEY). It is never sent to the browser.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
(function loadEnv() { // .env for local runs; on Render, env vars come from the dashboard
  const f = path.join(ROOT, '.env'); if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
})();

const PORT = +(process.env.PORT || 3000);
const KEY = process.env.COINGECKO_API_KEY;
const CG = process.env.COINGECKO_BASE_URL || 'https://pro-api.coingecko.com/api/v3';
const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const DEAD_DROP = +(process.env.DEAD_DROP || 95) / 100, MAX_VOLUME = +(process.env.MAX_VOLUME || 10000), MIN_PEAK = +(process.env.WALLET_MIN_PEAK || 50000);
const RECIPIENT = new PublicKey('5j2xeNLVZUP9MkoPjcrjEmpVvkGjy1id3xKUw65gFsYA');
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS5EtEyknMn5Ku8NGpTYJh8T'];
const DAY = 864e5;
if (!KEY || KEY === 'your_key_here') console.warn('[warn] COINGECKO_API_KEY is not set: wallet scans and Blinks will not work.');

// ---------- helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cg(p, params = {}) {
  const u = new URL(CG + p);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u, { headers: { 'x-cg-pro-api-key': KEY, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      if (r.status === 429 || r.status >= 500) { await sleep(800 * (i + 1)); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch { await sleep(500); }
  }
  return null;
}
async function rpc(method, params) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) });
      if (r.status === 429) { await sleep(1000 * (i + 1)); continue; }
      const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result;
    } catch (e) { if (i === 2) throw e; await sleep(600); }
  }
}
const num = (v) => (v == null || v === '' ? null : +v);
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const isAddress = (a) => { try { new PublicKey(a); return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a); } catch { return false; } };

// ---------- the cemetery's own graves (for Blink titles) ----------
let cemetery = new Map();
function loadCemetery() {
  for (const f of ['data/graves.json', 'data/graves.sample.json']) {
    const p = path.join(DIST, f); if (!fs.existsSync(p)) continue;
    try {
      const j = JSON.parse(fs.readFileSync(p, 'utf8')); const m = new Map();
      for (const g of j.graves || []) m.set(graveKey(g), g);
      cemetery = m; return;
    } catch { /* try next */ }
  }
}
export const graveKey = (g) => g.address || g.coingeckoId || (g.symbol || '').replace(/[^A-Za-z0-9]/g, '');

// ---------- classification (same rules as the data pipeline) ----------
const EPITAPHS = {
  'liquidity pulled': [['Promised the moon,', 'delivered the floor.'], ['The pool was full.', 'Then it was not.'], ['Gone in one block,', 'like it was never here.']],
  'dev dumped': [['Up only,', 'for a few hours.'], ['The dev sold first.', 'You sold never.'], ['Born a pump,', 'died a dump.']],
  'slow bleed': [['It did not crash.', 'It just faded away.'], ['A little lower', 'every single day.'], ['You held.', 'Nobody else did.']],
  'hype faded': [['Trended for a day,', 'forgotten in a week.'], ['The timeline moved on.', 'So did the buyers.'], ['All attention,', 'no retention.']],
};
function classify(t, candles) {
  candles = candles.filter((k) => k.c > 0).sort((a, b) => a.t - b.t);
  if (candles.length < 3) return null;
  let pi = 0; candles.forEach((k, i) => { if (k.c > candles[pi].c) pi = i; });
  const peak = candles[pi], priceNow = t.priceNow > 0 ? t.priceNow : candles[candles.length - 1].c;
  const drawdown = 1 - priceNow / peak.c;
  if (drawdown < DEAD_DROP) return null;
  if (peak.c / priceNow > 1e7) return null; // broken price data
  const peakFdv = t.peakCap || (t.fdvNow > 0 ? t.fdvNow * (peak.c / priceNow) : 0);
  if (peakFdv < MIN_PEAK) return null; // airdrop spam / dust that never mattered
  let di = candles.length - 1;
  for (let i = pi + 1; i < candles.length; i++) if (candles[i].c <= peak.c * 0.1 && candles.slice(i).every((k) => k.c < peak.c * 0.25)) { di = i; break; }
  let worst = 0; for (let i = Math.max(1, pi); i < candles.length; i++) worst = Math.min(worst, candles[i].c / candles[i - 1].c - 1);
  const daysToPeak = (peak.t - candles[0].t) / DAY, bleed = (candles[di].t - peak.t) / DAY, liq = t.reserveNow;
  let cause, detail;
  if (worst <= -0.8 && liq != null && liq < 1000) { cause = 'liquidity pulled'; detail = `Fell ${Math.round(-worst * 100)}% in a single day; almost no liquidity left`; }
  else if (daysToPeak <= 3 && worst <= -0.6) { cause = 'dev dumped'; detail = `Peaked ${Math.max(0, Math.round(daysToPeak * 24))}h after launch, then dropped ${Math.round(-worst * 100)}% in a day`; }
  else if (bleed >= 20 && worst > -0.5) { cause = 'slow bleed'; detail = `Bled out over ${Math.round(bleed)} days with no single crash`; }
  else { cause = 'hype faded'; detail = `Fell ${Math.round(drawdown * 100)}% from its peak within ${Math.max(1, Math.round(bleed))} days`; }
  const step = Math.max(1, Math.ceil(candles.length / 40));
  const pts = candles.filter((_, i) => i % step === 0 || i === candles.length - 1).map((k) => k.c), mx = Math.max(...pts);
  const sym = (t.symbol || '???').toUpperCase().replace(/^\$/, '').slice(0, 12);
  return {
    id: t.address, address: t.address, symbol: `$${sym}`, name: t.name, image: t.image || null, coingeckoId: t.cgId || null,
    category: 'your bag', status: 'dead', born: iso(candles[0].t), died: iso(candles[di].t), peakDate: iso(peak.t),
    peakMarketCapUsd: Math.round(peakFdv), drawdownPct: +(drawdown * 100).toFixed(1), liquidityNowUsd: liq != null ? Math.round(liq) : null,
    cause, causeDetail: detail, epitaph: EPITAPHS[cause][hash(t.address) % 3], chart: pts.map((p) => +(p / mx).toFixed(3)),
    holding: t.balance, bagPeakUsd: +(t.balance * peak.c).toFixed(2), bagNowUsd: +(t.balance * priceNow).toFixed(2),
    url: t.cgId ? `https://www.coingecko.com/en/coins/${t.cgId}` : `https://www.geckoterminal.com/solana/tokens/${t.address}`,
  };
}
const ohlcv = (j) => (j?.data?.attributes?.ohlcv_list || []).map((k) => ({ t: k[0] * 1000, c: +k[4] }));

// ---------- wallet scan ----------
const scans = new Map(); // address -> { at, result | promise }
async function scanWallet(owner) {
  // 1. every token the wallet holds (classic SPL + Token-2022)
  const holdings = new Map();
  for (const programId of TOKEN_PROGRAMS) {
    const res = await rpc('getTokenAccountsByOwner', [owner, { programId }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
    for (const a of res?.value || []) {
      const info = a.account?.data?.parsed?.info, amt = info?.tokenAmount;
      if (!info || !amt || !(+amt.uiAmount > 0)) continue;
      if (amt.decimals === 0 && +amt.uiAmount <= 1) continue; // NFTs
      holdings.set(info.mint, (holdings.get(info.mint) || 0) + +amt.uiAmount);
    }
  }
  const mints = [...holdings.keys()].slice(0, 300);
  // 2. CoinGecko onchain data for every mint, 30 at a time
  const toks = [];
  for (let i = 0; i < mints.length; i += 30) {
    const j = await cg(`/onchain/networks/solana/tokens/multi/${mints.slice(i, i + 30).join(',')}`);
    for (const d of j?.data || []) {
      const a = d.attributes || {};
      toks.push({ address: a.address, symbol: a.symbol, name: a.name, image: a.image_url && !/missing/.test(a.image_url) ? a.image_url : null,
        priceNow: num(a.price_usd) || 0, fdvNow: num(a.fdv_usd) || num(a.market_cap_usd) || 0, reserveNow: num(a.total_reserve_in_usd),
        vol24: num(a.volume_usd?.h24) || 0, cgId: a.coingecko_coin_id || null, balance: holdings.get(a.address) || 0 });
    }
  }
  // 3. quick filter: still trading a lot = not dead
  const quiet = toks.filter((t) => t.vol24 < MAX_VOLUME);
  // 4. history: CoinGecko coin data when listed, onchain OHLCV otherwise
  const listed = quiet.filter((t) => t.cgId), unlisted = quiet.filter((t) => !t.cgId);
  const athOf = new Map();
  for (let i = 0; i < listed.length; i += 100) {
    const j = await cg('/coins/markets', { vs_currency: 'usd', ids: listed.slice(i, i + 100).map((t) => t.cgId).join(','), per_page: 250 });
    for (const m of Array.isArray(j) ? j : []) athOf.set(m.id, m);
  }
  const dead = []; let calls = 0;
  for (const t of listed) {
    const m = athOf.get(t.cgId);
    if (m) {
      if (m.total_volume >= MAX_VOLUME) continue;
      if (m.ath_change_percentage != null && m.ath_change_percentage > -DEAD_DROP * 100) continue;
      if (m.image) t.image = m.image; if (m.current_price > 0) t.priceNow = m.current_price;
    }
    if (calls++ >= 25) break;
    const ch = await cg(`/coins/${t.cgId}/market_chart`, { vs_currency: 'usd', days: 'max', interval: 'daily' });
    const caps = (ch?.market_caps || []).map((p) => p[1]).filter((v) => v > 0);
    t.peakCap = caps.length ? Math.max(...caps) : 0;
    const g = classify(t, (ch?.prices || []).map((p) => ({ t: p[0], c: p[1] }))); if (g) dead.push(g);
  }
  for (const t of unlisted) {
    if (calls++ >= 40) break;
    const j = await cg(`/onchain/networks/solana/tokens/${t.address}/ohlcv/day`, { limit: 500, currency: 'usd', include_inactive_source: 'true' });
    const g = classify(t, ohlcv(j)); if (g) dead.push(g);
  }
  dead.sort((a, b) => b.bagPeakUsd - a.bagPeakUsd);
  return {
    owner, scannedAt: new Date().toISOString(), tokensHeld: holdings.size, priced: toks.length, dead,
    totals: { bagPeakUsd: +dead.reduce((s, g) => s + g.bagPeakUsd, 0).toFixed(2), bagNowUsd: +dead.reduce((s, g) => s + g.bagNowUsd, 0).toFixed(2) },
    rule: `${Math.round(DEAD_DROP * 100)}%+ below its peak with under $${MAX_VOLUME} traded in 24h`,
  };
}

// ---------- Solana Actions (Blinks) ----------
const ACTION_HEADERS = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': '2.4', 'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
};
let solPrice = { v: 0, at: 0 };
async function getSolPrice() {
  if (Date.now() - solPrice.at < 120000 && solPrice.v) return solPrice.v;
  const j = await cg('/simple/price', { ids: 'solana', vs_currencies: 'usd' });
  if (j?.solana?.usd > 0) solPrice = { v: j.solana.usd, at: Date.now() };
  return solPrice.v || 150;
}
const knownFromScans = new Map(); // mint -> grave found in a wallet scan
async function graveInfo(key) {
  const g = cemetery.get(key) || knownFromScans.get(key);
  if (g) return g;
  if (!isAddress(key)) return null;
  const j = await cg(`/onchain/networks/solana/tokens/${key}`); const a = j?.data?.attributes;
  return a ? { symbol: `$${(a.symbol || '???').toUpperCase()}`, name: a.name, image: a.image_url, address: key } : null;
}
const fmtUsd = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(0)}K` : `$${Math.round(v || 0)}`);

// ---------- http ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain' };
const origin = (req) => `${(req.headers['x-forwarded-proto'] || 'http').split(',')[0]}://${req.headers['x-forwarded-host'] || req.headers.host}`;
const send = (res, code, body, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...headers }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hits = new Map(); // simple rate limit for scans
function limited(ip) { const now = Date.now(), l = (hits.get(ip) || []).filter((t) => now - t < 60000); l.push(now); hits.set(ip, l); return l.length > 8; }

async function indexHtml(req, meta) {
  let html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  const o = origin(req), title = meta?.title || 'Token Cemetery', desc = meta?.desc || 'Walk among the dead tokens of Solana. Data by CoinGecko.';
  const img = meta?.image || `${o}/og.jpg`;
  const tags = `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(img)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(img)}">`;
  return html.replace('</head>', `${tags}</head>`);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
  try {
    // --- Solana Actions ---
    if (p === '/actions.json') return send(res, 200, { rules: [{ pathPattern: '/grave/*', apiPath: '/api/actions/flower/*' }, { pathPattern: '/api/actions/**', apiPath: '/api/actions/**' }] }, ACTION_HEADERS);
    if (p.startsWith('/api/actions/flower/')) {
      if (req.method === 'OPTIONS') return send(res, 200, '', ACTION_HEADERS);
      const key = p.slice('/api/actions/flower/'.length).replace(/[^A-Za-z0-9$_.-]/g, '');
      const g = await graveInfo(key);
      if (!g) return send(res, 404, { message: 'No grave found for that token' }, ACTION_HEADERS);
      const o = origin(req);
      if (req.method === 'GET') {
        const facts = [g.peakMarketCapUsd ? `Peak ${fmtUsd(g.peakMarketCapUsd)}` : null, g.drawdownPct ? `down ${Math.round(g.drawdownPct)}%` : null, g.cause ? `cause of death: ${g.cause}` : null].filter(Boolean).join(' · ');
        return send(res, 200, {
          type: 'action', icon: g.image || `${o}/og.jpg`, title: `R.I.P. ${g.symbol}`,
          description: `${facts ? facts + '. ' : ''}Lay a flower on its grave in the Token Cemetery. Costs 1 US cent in SOL and is recorded onchain.`,
          label: 'Lay a flower · 1¢', links: { actions: [{ type: 'transaction', label: 'Lay a flower · 1¢', href: `/api/actions/flower/${encodeURIComponent(key)}` }] },
        }, ACTION_HEADERS);
      }
      if (req.method === 'POST') {
        let body = ''; for await (const c of req) { body += c; if (body.length > 4096) break; }
        let account; try { account = new PublicKey(JSON.parse(body).account); } catch { return send(res, 400, { message: 'Invalid account' }, ACTION_HEADERS); }
        const price = await getSolPrice(), lamports = Math.max(1000, Math.ceil((0.01 / price) * 1e9));
        const { blockhash } = (await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }])).value;
        const tx = new Transaction({ feePayer: account, recentBlockhash: blockhash }).add(
          SystemProgram.transfer({ fromPubkey: account, toPubkey: RECIPIENT, lamports }),
          new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: account, isSigner: true, isWritable: false }], data: Buffer.from(`tokencemetery:flower:${key}`.slice(0, 120)) }),
        );
        return send(res, 200, { type: 'transaction', transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64'), message: `A flower now rests on ${g.symbol}. R.I.P.` }, ACTION_HEADERS);
      }
      return send(res, 405, { message: 'Method not allowed' }, ACTION_HEADERS);
    }

    // --- wallet scan ---
    const ws = p.match(/^\/api\/wallet\/([1-9A-HJ-NP-Za-km-z]{32,44})\/dead$/);
    if (ws) {
      if (!KEY || KEY === 'your_key_here') return send(res, 503, { error: 'The server has no CoinGecko API key configured.' });
      const owner = ws[1];
      if (!isAddress(owner)) return send(res, 400, { error: 'That is not a Solana address.' });
      const cached = scans.get(owner);
      if (cached && Date.now() - cached.at < 10 * 60000) return send(res, 200, await cached.job);
      if (limited(req.socket.remoteAddress)) return send(res, 429, { error: 'Too many scans. Try again in a minute.' });
      const job = scanWallet(owner).then((r) => { r.dead.forEach((g) => knownFromScans.set(g.address, g)); return r; });
      scans.set(owner, { at: Date.now(), job });
      try { return send(res, 200, await job); } catch (e) { scans.delete(owner); return send(res, 502, { error: 'Could not read that wallet right now. Try again.' }); }
    }
    if (p.startsWith('/api/')) return send(res, 404, { error: 'Not found' });

    // --- static files + share pages ---
    const file = path.join(DIST, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (file.startsWith(DIST) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=300', ...(ext === '.json' ? { 'Access-Control-Allow-Origin': '*' } : {}) });
      return fs.createReadStream(file).pipe(res);
    }
    let meta = null;
    const gm = p.match(/^\/grave\/([A-Za-z0-9$_.-]+)/);
    if (gm) { const g = await graveInfo(gm[1]).catch(() => null); if (g) meta = { title: `R.I.P. ${g.symbol} · Token Cemetery`, desc: g.cause ? `Peak ${fmtUsd(g.peakMarketCapUsd)}, down ${Math.round(g.drawdownPct || 0)}%. Cause of death: ${g.cause}. Lay a flower for 1¢ on Solana.` : 'Lay a flower for 1¢ on Solana.' }; }
    if (p.startsWith('/plot/')) meta = { title: 'My plot in the Token Cemetery', desc: 'Every dead coin this wallet still holds, buried with full honours. Data by CoinGecko.' };
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(await indexHtml(req, meta));
  } catch (e) {
    console.error(e); if (!res.headersSent) send(res, 500, { error: 'Server error' });
  }
});

loadCemetery();
server.listen(PORT, () => console.log(`Token Cemetery on http://localhost:${PORT}  (CoinGecko key ${KEY && KEY !== 'your_key_here' ? 'loaded' : 'MISSING'})`));
