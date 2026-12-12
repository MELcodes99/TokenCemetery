// Flowers on Solana: each flower is a 1 US cent SOL tip to the cemetery wallet,
// with an onchain memo naming the grave. Counts are read back from the chain.
import './polyfill.js';
import { Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';

export const RECIPIENT = new PublicKey('5j2xeNLVZUP9MkoPjcrjEmpVvkGjy1id3xKUw65gFsYA');
export const FLOWER_USD = 0.01;
const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const TAG = 'tokencemetery:flower:';
const RPCS = [import.meta.env.VITE_SOLANA_RPC_URL, 'https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'].filter(Boolean);

let conn = null;
async function rpc(fn) {
  let last;
  for (const url of conn ? [conn.rpcEndpoint, ...RPCS.filter((u) => u !== conn.rpcEndpoint)] : RPCS) {
    try { const c = new Connection(url, 'confirmed'); const r = await fn(c); conn = c; return r; } catch (e) { last = e; }
  }
  throw last;
}

// ---------- SOL price (CoinGecko) ----------
let solPrice = null;
export async function getSolPrice(fallback) {
  if (solPrice) return solPrice;
  try {
    const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd', { signal: AbortSignal.timeout(8000) });
    const j = await r.json(); if (j?.solana?.usd > 0) return (solPrice = j.solana.usd);
  } catch { /* fall through */ }
  return (solPrice = fallback > 0 ? fallback : 150);
}
export const flowerLamports = (price) => Math.max(1000, Math.ceil((FLOWER_USD / price) * 1e9));

// ---------- wallets ----------
export function findWallet() {
  const w = window;
  if (w.phantom?.solana?.isPhantom) return { name: 'Phantom', p: w.phantom.solana };
  if (w.solflare?.isSolflare) return { name: 'Solflare', p: w.solflare };
  if (w.backpack?.solana) return { name: 'Backpack', p: w.backpack.solana };
  if (w.solana) return { name: 'Wallet', p: w.solana };
  return null;
}
export function walletDeepLinks() {
  const url = encodeURIComponent(location.href), ref = encodeURIComponent(location.origin);
  return { phantom: `https://phantom.app/ul/browse/${url}?ref=${ref}`, solflare: `https://solflare.com/ul/v1/browse/${url}?ref=${ref}` };
}
let wallet = null;
export async function connect() {
  const found = findWallet(); if (!found) throw new Error('NO_WALLET');
  const res = await found.p.connect();
  const pk = res?.publicKey || found.p.publicKey;
  wallet = { ...found, publicKey: new PublicKey(pk.toString()) };
  return wallet;
}
export const connected = () => wallet;
export const short = (pk) => { const s = pk.toString(); return `${s.slice(0, 4)}…${s.slice(-4)}`; };

// ---------- lay a flower ----------
export async function layFlower(graveKey, priceFallback) {
  if (!wallet) await connect();
  const price = await getSolPrice(priceFallback), lamports = flowerLamports(price);
  const memo = `${TAG}${graveKey}`.slice(0, 120);
  const tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: RECIPIENT, lamports }),
    new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: wallet.publicKey, isSigner: true, isWritable: false }], data: new TextEncoder().encode(memo) }),
  );
  tx.feePayer = wallet.publicKey;
  const { blockhash } = await rpc((c) => c.getLatestBlockhash('confirmed'));
  tx.recentBlockhash = blockhash;
  let signature;
  if (wallet.p.signAndSendTransaction) {
    const r = await wallet.p.signAndSendTransaction(tx); signature = r?.signature || r;
  } else {
    const signed = await wallet.p.signTransaction(tx);
    signature = await rpc((c) => c.sendRawTransaction(signed.serialize()));
  }
  // wait for confirmation (don't fail the flower if the RPC is slow; the tx is already sent)
  for (let i = 0; i < 20; i++) { // poll (no websockets): up to ~30 s
    try { const st = (await rpc((c) => c.getSignatureStatuses([String(signature)]))).value[0]; if (st?.err) throw new Error('Transaction failed'); if (st && st.confirmationStatus) break; }
    catch (e) { if (e.message === 'Transaction failed') throw e; }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { signature: String(signature), lamports, price };
}
export const explorer = (sig) => `https://solscan.io/tx/${sig}`;

// ---------- read flower counts from the chain ----------
export async function fetchFlowerCounts(pages = 3) {
  const counts = {}; let before;
  for (let i = 0; i < pages; i++) {
    const sigs = await rpc((c) => c.getSignaturesForAddress(RECIPIENT, { limit: 1000, before }));
    for (const s of sigs) {
      if (s.err || !s.memo) continue;
      const m = s.memo.match(/tokencemetery:flower:([A-Za-z0-9$_.-]+)/);
      if (m) counts[m[1]] = (counts[m[1]] || 0) + 1;
    }
    if (sigs.length < 1000) break;
    before = sigs[sigs.length - 1].signature;
  }
  return counts;
}
