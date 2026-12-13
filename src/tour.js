// Cinematic tour: a scripted camera flight with captions. Any key, click or tap ends it.
import * as THREE from 'three';
import { CHAPEL } from './world/chapel.js';
import { fmtUsd } from './world/format.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// chapel-local coordinates -> world
const CW = (lx, ly, lz) => { const c = Math.cos(CHAPEL.rot), s = Math.sin(CHAPEL.rot); return V(CHAPEL.x + lx * c + lz * s, ly, CHAPEL.z - lx * s + lz * c); };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function makeTour({ ctx, camera, player, nav, getPlot, onStart, onEnd }) {
  const cap = document.getElementById('caption'), title = document.getElementById('cap-title'), sub = document.getElementById('cap-sub');
  const fade = document.createElement('div');
  Object.assign(fade.style, { position: 'fixed', inset: '0', background: '#000', opacity: '0', pointerEvents: 'none', transition: 'opacity .55s', zIndex: '8' });
  document.body.appendChild(fade);
  const { px } = ctx;
  let shots = [], i = 0, t = 0, active = false, lookNow = new THREE.Vector3();

  function graveShot(e, label, dur = 5.5) {
    const g = e.grave, side = V(e.dir.z, 0, -e.dir.x);
    const top = e.pos.clone().add(V(0, e.height * 0.62 + 0.15, 0));
    const near = e.hero ? 2.3 : 1.7;
    return {
      dur, from: e.pos.clone().addScaledVector(e.dir, near + 1.4).addScaledVector(side, 1.1).setY(e.pos.y + 1.9),
      to: e.pos.clone().addScaledVector(e.dir, near).addScaledVector(side, -0.25).setY(e.pos.y + (e.hero ? 1.45 : 1.2)),
      lookFrom: top.clone(), lookTo: top.clone(),
      title: g.symbol, sub: `${label}Peak ${fmtUsd(g.peakMarketCapUsd)} · down ${Math.round(g.drawdownPct || 0)}% · ${g.cause}`,
    };
  }

  function build() {
    const S = [];
    const gate = V(px(9), 0, 9);
    S.push({ dur: 8, from: V(px(17) + 1.5, 7.5, 18), to: V(px(11), 1.75, 11.5), lookFrom: V(0, 1, -12), lookTo: V(px(0), 1.2, -2), title: 'TOKEN CEMETERY', sub: 'Where Solana tokens go to rest' });
    const hero = nav.find((e) => e.hero);
    if (hero) { const h = graveShot(hero, 'The biggest grave · ', 7); h.from = V(gate.x, 1.7, 7); S.push(h); }
    // the famous fallen: the ones people ask about first, then the biggest of the rest
    const PRIORITY = ['MOTHER', 'HAWK', 'TRUMP', 'MELANIA', 'LIBRA', 'JENNER', 'BODEN', 'DADDY', 'SLERF', 'MYRO'];
    const fam = nav.filter((e) => e.grave.famous && !e.hero && !e.plot);
    const sym = (e) => e.grave.symbol.replace('$', '').toUpperCase();
    const picked = [...PRIORITY.map((p) => fam.find((e) => sym(e) === p)).filter(Boolean), ...fam.sort((a, b) => b.grave.peakMarketCapUsd - a.grave.peakMarketCapUsd)];
    [...new Set(picked)].slice(0, 6).forEach((e) => S.push(graveShot(e, 'Famous · ', 5)));
    const count = nav.filter((e) => !e.plot).length;
    S.push({ dur: 8, from: V(px(-6) + 1, 3.2, -4), to: V(px(-24) + 1, 5.5, -22), lookFrom: V(px(-14), 0.6, -14), lookTo: CW(0, 4, 4), title: `${count} graves`, sub: 'Every tombstone is built from real CoinGecko market data' });
    const k = CHAPEL.keeper || CW(6.4, 0, 10.6);
    S.push({ dur: 7, orbit: { c: k.clone().setY(2.7), r: 4.3, a0: CHAPEL.rot - 0.55 - 0.6, a1: CHAPEL.rot - 0.55 + 0.35, y0: 2.3, y1: 3.0 }, title: 'The Keeper of the Ledger', sub: 'Data powered by the CoinGecko API' });
    S.push({ dur: 10, path: [CW(0, 2.0, 17), CW(0, 1.9, 9.6), CW(0, 2.2, 3), CW(0, 2.4, -3.2)], lookFrom: CW(0, 2.6, 0), lookTo: CW(0, CHAPEL.FY + 2.75, -CHAPEL.HD + 1.15), title: 'The Hall of Legends', sub: 'The Solana memecoins that made history' });
    // walk past the portraits
    const ports = (CHAPEL.portraits || []).filter((p) => !p.big).slice(0, 9);
    for (const p of ports) {
      const g = p.g, side = V(p.normal.z, 0, -p.normal.x);
      const facts = [g.multiple >= 1.5 ? `▲ ${g.multiple >= 100 ? Math.round(g.multiple) : g.multiple}x since launch` : null, g.marketCapUsd ? `market cap ${fmtUsd(g.marketCapUsd)}` : null].filter(Boolean).join(' · ');
      const aim = p.pos.clone().add(V(0, -0.45, 0));
      S.push({ dur: 3.6, from: p.pos.clone().addScaledVector(p.normal, 2.3).addScaledVector(side, 0.5).add(V(0, -0.15, 0)), to: p.pos.clone().addScaledVector(p.normal, 1.95).addScaledVector(side, -0.3).add(V(0, -0.15, 0)), lookFrom: aim, lookTo: aim, title: g.symbol, sub: facts || g.name || '' });
    }
    const solP = (CHAPEL.portraits || []).find((p) => p.big);
    if (solP) S.push({ dur: 5, from: solP.pos.clone().addScaledVector(solP.normal, 4.2).setY(solP.pos.y - 0.4), to: solP.pos.clone().addScaledVector(solP.normal, 2.4).setY(solP.pos.y - 0.1), lookFrom: solP.pos.clone(), lookTo: solP.pos.clone(), title: solP.g.symbol, sub: solP.g.multiple ? `▲ ${Math.round(solP.g.multiple)}x since launch · the chain they all live on` : 'The chain they all live on' });
    const plot = getPlot && getPlot();
    if (plot && plot.entries.length) {
      const e = plot.entries[0];
      S.push({ dur: 7, from: V(9.5, 6.5, 10.5), to: V(11.2, 3.4, 7.2), lookFrom: V(17, 0.6, -1.6), lookTo: V(17.4, 0.7, -2.2), title: 'Your plot', sub: `${plot.entries.length} of your own coins, buried with honours` });
    }
    S.push({ dur: 9, from: V(px(2) + 0.5, 3, 3), to: V(px(6), 1.62, 6.5), lookFrom: V(px(2) - 6, 40, -60), lookTo: V(px(-6), 1.4, -6), title: 'Lay a flower', sub: '1¢ on Solana, recorded onchain forever' });
    return S;
  }

  function setCaption(s) {
    cap.classList.remove('hidden', 'fade'); title.textContent = s.title || ''; sub.textContent = s.sub || '';
  }
  function pose(s, k) {
    const e = ease(k);
    if (s.orbit) {
      const o = s.orbit, a = o.a0 + (o.a1 - o.a0) * e;
      camera.position.set(o.c.x + Math.sin(a) * o.r, o.y0 + (o.y1 - o.y0) * e, o.c.z + Math.cos(a) * o.r);
      lookNow.copy(o.c);
    } else if (s.path) {
      s.curve ||= new THREE.CatmullRomCurve3(s.path);
      camera.position.copy(s.curve.getPoint(e));
      lookNow.lerpVectors(s.lookFrom, s.lookTo, Math.min(1, e * 1.3));
    } else {
      camera.position.lerpVectors(s.from, s.to, e);
      lookNow.lerpVectors(s.lookFrom, s.lookTo, e);
    }
    camera.lookAt(lookNow);
  }

  const stopKeys = (e) => { if (active && !['ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); stop(); } };
  const stopPointer = (e) => { if (active && Date.now() - startedAt > 400) { e.preventDefault?.(); stop(); } };
  let startedAt = 0;

  function start() {
    if (active) return;
    shots = build(); i = 0; t = 0; active = true; startedAt = Date.now();
    player.setCinema(true); document.body.classList.add('touring'); onStart && onStart();
    setCaption(shots[0]); pose(shots[0], 0);
    window.addEventListener('keydown', stopKeys, true);
    window.addEventListener('pointerdown', stopPointer, true);
    window.addEventListener('touchstart', stopPointer, true);
  }
  function stop() {
    if (!active) return; active = false;
    window.removeEventListener('keydown', stopKeys, true);
    window.removeEventListener('pointerdown', stopPointer, true);
    window.removeEventListener('touchstart', stopPointer, true);
    // make sure we hand control back somewhere walkable
    const p = camera.position;
    if (p.y > 2.4) camera.position.set(px(6), 1.62, 6.5);
    fade.style.opacity = '0'; cap.classList.add('hidden'); document.body.classList.remove('touring');
    player.setCinema(false); onEnd && onEnd();
  }
  let cutting = false;
  function update(dt) {
    if (!active) return;
    const s = shots[i];
    t += dt; const k = Math.min(1, t / s.dur);
    pose(s, k);
    if (s.dur - t < 0.6 && !cutting && i < shots.length - 1) { cutting = true; fade.style.opacity = '1'; cap.classList.add('fade'); }
    if (k >= 1) {
      i++; t = 0; cutting = false;
      if (i >= shots.length) { stop(); return; }
      pose(shots[i], 0); setCaption(shots[i]); fade.style.opacity = '0';
    }
  }
  const seek = (n, k) => { if (!active) start(); i = Math.min(n, shots.length - 1); t = shots[i].dur * k; pose(shots[i], k); setCaption(shots[i]); fade.style.opacity = '0'; return shots.length; };
  return { start, stop, update, seek, get active() { return active; } };
}
