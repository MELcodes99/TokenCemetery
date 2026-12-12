// Token Cemetery: first-person walk through a cemetery of dead Solana tokens.
import * as THREE from 'three';
import { makeRng, makeNoise } from './world/noise.js';
import { makeTextures } from './world/textures.js';
import { makeMaterials, buildWorld } from './world/world.js';
import { buildNamedGraves, namedPlots } from './world/graves.js';
import { buildChapel, inChapelArea, chapelFloor } from './world/chapel.js';
import { installHeightFog } from './world/fog.js';
import { makeFx } from './world/fx.js';
import { makeComposer } from './post.js';
import { createAmbience } from './audio.js';
import { createPlayer } from './player.js';
import { makeFlowerBeds } from './world/flowers.js';
import { fmtUsd, fmtDates, fmtLifespan } from './world/format.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isTouch = matchMedia('(pointer: coarse)').matches;
const isSmall = window.innerWidth < 760;
const quality = params.get('q') || (isTouch || isSmall ? 'low' : 'high');
if (isTouch) document.body.classList.add('touch');
installHeightFog({ base: 0.0, falloff: 1.1, density: 0.08 });
const status = (t) => { const el = $('loader-status'); if (el) el.textContent = t; return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); };

async function loadGraves() {
  for (const [url, live] of [['/data/graves.json', true], ['/data/graves.sample.json', false]]) {
    try { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) continue; const j = await r.json(); if (j.graves?.length) return { ...j, live }; } catch (e) { /* next */ }
  }
  return { graves: [], live: false };
}

async function main() {
  const maxPR = Math.min(window.devicePixelRatio, isTouch ? 2 : 1.5);
  const minPR = isTouch ? Math.min(window.devicePixelRatio, 1.25) : 0.85;
  let pixelRatio = isTouch ? Math.min(maxPR, 1.6) : maxPR;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // the world is static: render shadows once
  renderer.toneMapping = THREE.NoToneMapping;
  $('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1c2439, 0.024);
  const camera = new THREE.PerspectiveCamera(isSmall ? 70 : 62, window.innerWidth / window.innerHeight, 0.05, 400);
  scene.add(camera);

  await status('Carving tombstones…');
  const R = makeRng(21), N = makeNoise(R), T = makeTextures({ R, N });
  const ctx = {
    scene, renderer, R, N, T, quality,
    mats: makeMaterials(T), dummy: new THREE.Object3D(), col: new THREE.Color(),
    flickers: [], uniforms: {}, PADY: 0.15, PATH_HALF_WIDTH: 1.05,
    hgt: (x, z) => 0.14 * Math.sin(x * 0.35) * Math.cos(z * 0.27) + 0.07 * Math.sin(x * 1.1 + z * 0.6),
    px: (z) => -2.6 + Math.sin(z * 0.09) * 1.1,
    onPad: (x, z) => Math.abs(x) < 1.7 && z > 0.05 && z < 3.65,
    MAUSOLEUMS: [[-17, -12, 0.45, 1.0], [16, -16, -0.5, 1.1], [-17.8, -27, 0.2, 1.25]],
    fxScale: { value: 600 },
  };
  ctx.fx = makeFx(ctx);
  ctx.glow = (...a) => ctx.fx.glow(...a);
  ctx.plots = namedPlots(ctx);
  ctx.inChapel = (x, z, m = 0) => inChapelArea(x, z, m);
  ctx.floorAt = (x, z) => chapelFloor(x, z, ctx.hgt);
  ctx.reserved = (x, z, r) => inChapelArea(x, z, r + 0.5) || Math.abs(x - ctx.px(z)) < 1.6 + r || (Math.abs(x) < 2.2 + r && z > -1.5 && z < 4) || ctx.plots.some((p) => Math.hypot(p.x - x, p.z - z) < r + 0.9);

  await status('Lighting candles…');
  const world = buildWorld(ctx);

  await status('Reading the obituaries…');
  const data = await loadGraves();
  $('data-label').textContent = data.live ? `updated ${new Date(data.generatedAt).toLocaleDateString()}` : 'sample data';
  const { pickables, nav } = buildNamedGraves(ctx, data.graves);
  await status('Lighting the chapel…');
  buildChapel(ctx, data.graves, data.survivors || []);
  const fxStats = ctx.fx.finalize();
  console.log(`[cemetery] ${nav.length} graves, ${fxStats.glows} glows, ${fxStats.emitters} light sources, quality=${quality}`);

  await status('Opening the gates…');
  const player = createPlayer(ctx, camera, renderer.domElement);
  // the lantern you carry: a warm light just below and right of your eyes
  const lantern = new THREE.PointLight(0xffb066, 0.85, 7, 2); lantern.position.set(0.28, -0.3, -0.25); camera.add(lantern);
  const post = makeComposer(renderer, scene, camera, quality);
  const applySize = () => {
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio); renderer.setSize(window.innerWidth, window.innerHeight); post.setSize(window.innerWidth, window.innerHeight);
    ctx.fx.setScale(camera, window.innerHeight * pixelRatio); ctx.fxScale.value = window.innerHeight * pixelRatio / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  };
  window.addEventListener('resize', applySize); applySize();

  // ---------- panel ----------
  const panel = $('panel');
  function showPanel(g) {
    $('p-name').textContent = g.symbol;
    $('p-full').textContent = g.name && g.name.toUpperCase() !== g.symbol.replace('$', '').toUpperCase() ? g.name : '';
    const img = $('p-img'); if (g.image) { img.src = g.image; img.classList.remove('hidden'); } else img.classList.add('hidden');
    $('p-dates').textContent = fmtDates(g);
    $('p-peak').textContent = fmtUsd(g.peakMarketCapUsd);
    $('p-down').textContent = g.drawdownPct != null ? `-${g.drawdownPct}%` : '—';
    $('p-life').textContent = fmtLifespan(g);
    $('p-liq').textContent = g.liquidityNowUsd != null ? fmtUsd(g.liquidityNowUsd) : '—';
    $('p-status').textContent = g.status === 'zombie' ? 'Zombie (still trades)' : 'Dead';
    $('p-cat').textContent = g.category && g.category !== 'unknown' ? g.category : '—';
    $('p-cause').textContent = g.cause;
    $('p-detail').textContent = g.causeDetail || '';
    $('p-epitaph').textContent = (g.epitaph || []).join(' ');
    const link = $('p-link'); if (g.url) { link.href = g.url; link.classList.remove('hidden'); } else link.classList.add('hidden');
    const svg = $('p-chart');
    if (g.chart && g.chart.length > 1) {
      const n = g.chart.length, pts = g.chart.map((v, i) => `${(i / (n - 1)) * 250},${56 - v * 50}`).join(' ');
      svg.innerHTML = `<polyline points="${pts} 280,56" fill="none" stroke="#c0303a" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
      svg.classList.remove('hidden');
    } else svg.classList.add('hidden');
    panel.classList.remove('hidden');
  }
  $('panel-close').addEventListener('click', () => { panel.classList.add('hidden'); player.leaveSpecial(); });

  // ---------- flowers on Solana ----------
  const graveKey = (g) => g.address || g.coingeckoId || (g.symbol || '').replace(/[^A-Za-z0-9]/g, '');
  const beds = makeFlowerBeds(ctx, nav);
  let flowerCounts = {}, solMod = null, shown = null;
  const solPriceFallback = (data.survivors || []).find((s) => s.id === 'solana')?.priceUsd;
  const sol = () => (solMod ||= import('./solana.js'));
  const renderCount = () => {
    if (!shown) return; const n = flowerCounts[graveKey(shown)] || 0;
    $('p-fcount').textContent = n ? `❀ ${n} flower${n === 1 ? '' : 's'} laid onchain` : 'No flowers yet. Be the first.';
  };
  const refreshFlowers = async () => {
    try { flowerCounts = await (await sol()).fetchFlowerCounts(); beds.update((g) => flowerCounts[graveKey(g)]); renderCount(); }
    catch (e) { console.warn('flower counts unavailable', e?.message || e); }
  };
  const walletBtn = $('wallet');
  const showWalletHelp = async () => {
    const l = (await sol()).walletDeepLinks(); $('w-phantom').href = l.phantom; $('w-solflare').href = l.solflare;
    document.exitPointerLock?.(); $('wallets').classList.remove('hidden');
  };
  $('w-close').addEventListener('click', () => $('wallets').classList.add('hidden'));
  const connectWallet = async () => {
    const S = await sol();
    if (!S.findWallet()) { showWalletHelp(); return null; }
    const w = await S.connect(); walletBtn.textContent = S.short(w.publicKey); walletBtn.classList.add('on'); return w;
  };
  walletBtn.addEventListener('click', () => { document.exitPointerLock?.(); connectWallet().catch((e) => console.warn(e)); });
  const flowerBtn = $('p-flower');
  const layFlower = async () => {
    if (!shown || flowerBtn.classList.contains('busy')) return;
    const g = shown, tx = $('p-tx'); tx.textContent = '';
    try {
      const S = await sol();
      if (!S.connected() && !(await connectWallet())) return;
      flowerBtn.classList.add('busy'); flowerBtn.textContent = 'Confirm in wallet…';
      const r = await S.layFlower(graveKey(g), solPriceFallback);
      flowerCounts[graveKey(g)] = (flowerCounts[graveKey(g)] || 0) + 1;
      beds.update((x) => flowerCounts[graveKey(x)]); renderCount(); amb.bell?.();
      tx.innerHTML = `<a href="${S.explorer(r.signature)}" target="_blank" rel="noopener">View on Solscan</a>`;
      setTimeout(refreshFlowers, 15000);
    } catch (e) {
      const msg = String(e?.message || e);
      tx.textContent = /reject|cancel|denied/i.test(msg) ? 'Cancelled' : /insufficient|0x1\b/i.test(msg) ? 'Not enough SOL for the tip + fee' : 'Could not send. Try again';
      console.warn(e);
    } finally { flowerBtn.classList.remove('busy'); flowerBtn.textContent = 'Lay a flower · 1¢ (F)'; }
  };
  flowerBtn.addEventListener('click', layFlower);
  setTimeout(refreshFlowers, 1500);

  // ---------- grave navigation ----------
  let cur = -1;
  const read = (e) => { cur = e.index; player.readGrave(e); showPanel(e.grave); shown = e.grave; $('p-tx').textContent = ''; renderCount(); if (!isTouch) document.exitPointerLock?.(); };
  const goTo = (i) => { if (!nav.length) return; cur = (i + nav.length) % nav.length; panel.classList.add('hidden'); player.walkTo(nav[cur]); };
  player.on('arrive', (e) => read(e));
  player.on('step', (surface, run) => amb.step(surface, run));

  // which grave am I facing?
  const fwd = new THREE.Vector3(), toG = new THREE.Vector3();
  let facing = null;
  function updateFacing() {
    camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    let best = null, bestScore = -1;
    for (const e of nav) {
      toG.set(e.pos.x - camera.position.x, 0, e.pos.z - camera.position.z);
      const d = toG.length(); if (d > 4.2) continue;
      const dot = toG.normalize().dot(fwd); if (dot < 0.72) continue;
      const score = dot - d * 0.12; if (score > bestScore) { bestScore = score; best = e; }
    }
    facing = best;
    const p = $('prompt');
    if (best && player.mode === 'walk') { p.innerHTML = isTouch ? `<b>${best.grave.symbol}</b>` : `<b>E</b> read ${best.grave.symbol}`; p.classList.remove('hidden'); }
    else p.classList.add('hidden');
    $('m-read').disabled = !(best || player.mode === 'read');
    $('m-read').textContent = player.mode === 'read' ? 'Back' : 'Read';
  }
  const toggleRead = () => {
    if (player.mode === 'read') { player.leaveSpecial(); panel.classList.add('hidden'); }
    else if (facing) read(facing);
  };

  // ---------- search ----------
  const input = $('search'), results = $('results');
  let sel = 0, matches = [];
  const norm = (s) => (s || '').toLowerCase().replace(/^\$/, '');
  function runSearch() {
    const q = norm(input.value.trim());
    if (!q) { results.classList.add('hidden'); return; }
    matches = nav.filter((e) => norm(e.grave.symbol).includes(q) || norm(e.grave.name).includes(q) || (e.grave.address || '').toLowerCase() === q)
      .sort((a, b) => (norm(a.grave.symbol).startsWith(q) ? 0 : 1) - (norm(b.grave.symbol).startsWith(q) ? 0 : 1)).slice(0, 10);
    sel = 0;
    results.innerHTML = matches.length
      ? matches.map((e, i) => `<li data-i="${e.index}" class="${i === 0 ? 'sel' : ''}"><span>${e.grave.symbol}</span><span class="r-meta">${e.grave.famous ? '★ ' : ''}${e.grave.status === 'zombie' ? 'zombie' : e.grave.cause} · ${fmtUsd(e.grave.peakMarketCapUsd)}</span></li>`).join('')
      : `<li class="empty">No grave for “${input.value.trim()}”. It might still be alive… for now.</li>`;
    results.classList.remove('hidden');
  }
  const closeSearch = () => { input.value = ''; results.classList.add('hidden'); input.blur(); document.body.classList.remove('searching'); };
  const pick = (i) => { closeSearch(); goTo(i); lockPointer(); };
  input.addEventListener('input', runSearch);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!matches.length) return;
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      [...results.children].forEach((li, i) => li.classList.toggle('sel', i === sel));
    } else if (e.key === 'Enter' && matches[sel]) pick(matches[sel].index);
    else if (e.key === 'Escape') closeSearch();
    e.stopPropagation();
  });
  results.addEventListener('click', (e) => { const li = e.target.closest('li[data-i]'); if (li) pick(+li.dataset.i); });

  // ---------- sound ----------
  const amb = createAmbience();
  let wantSound = localStorage.getItem('tc-sound') !== 'off';
  const soundBtn = $('sound');
  const updateSoundBtn = () => { soundBtn.textContent = wantSound ? 'Sound on' : 'Sound off'; };
  updateSoundBtn();
  soundBtn.addEventListener('click', (e) => {
    e.stopPropagation(); wantSound = !wantSound; localStorage.setItem('tc-sound', wantSound ? 'on' : 'off');
    if (wantSound) { amb.start(); amb.setMuted(false); } else amb.setMuted(true);
    updateSoundBtn();
  });

  // ---------- entering / pointer lock ----------
  const canvas = renderer.domElement;
  const lockPointer = () => { if (!isTouch && canvas.requestPointerLock) canvas.requestPointerLock(); };
  const startEl = $('start');
  $('start-count').textContent = `${nav.length} graves · ${data.graves.filter((g) => g.famous).length} famous · data from CoinGecko`;
  $('enter').addEventListener('click', () => {
    startEl.classList.add('hidden'); player.enabled = true;
    if (wantSound) { amb.start(); amb.setMuted(false); }
    lockPointer();
    if (isTouch) { $('joy').classList.remove('hidden'); $('mbtns').classList.remove('hidden'); }
  });
  canvas.addEventListener('click', () => { if (player.enabled && document.pointerLockElement !== canvas && player.mode !== 'read') lockPointer(); });

  // ---------- keyboard ----------
  window.addEventListener('keydown', (e) => {
    if (document.activeElement === input || !player.enabled) return;
    switch (e.code) {
      case 'KeyE': case 'Enter': e.preventDefault(); toggleRead(); break;
      case 'KeyN': case 'Tab': e.preventDefault(); goTo(cur + 1); break;
      case 'KeyB': e.preventDefault(); goTo(cur < 0 ? nav.length - 1 : cur - 1); break;
      case 'Slash': e.preventDefault(); document.exitPointerLock?.(); input.focus(); break;
      case 'KeyM': soundBtn.click(); break;
      case 'KeyF': if (player.mode === 'read') layFlower(); break;
    }
    if (player.mode === 'walk' && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) panel.classList.add('hidden');
  });

  // ---------- touch controls: floating joystick on the left half, look on the right half ----------
  {
    const joy = $('joy'), knob = $('joy-knob'); let jid = null, cx = 0, cy = 0; const looks = new Map();
    const R0 = 52;
    const setJoy = (x, y) => {
      const d = Math.hypot(x, y), k = d > R0 ? R0 / d : 1; knob.style.transform = `translate(${x * k}px, ${y * k}px)`;
      let nx = (x * k) / R0, ny = (y * k) / R0; const m = Math.hypot(nx, ny);
      if (m < 0.12) { nx = 0; ny = 0; } else { const c = (m - 0.12) / 0.88 / m; nx *= c; ny *= c; } // dead zone
      player.setJoystick(nx, ny);
    };
    canvas.addEventListener('touchstart', (e) => {
      if (!player.enabled) return; e.preventDefault();
      for (const t of e.changedTouches) {
        if (jid === null && t.clientX < window.innerWidth * 0.45) {
          jid = t.identifier; cx = t.clientX; cy = t.clientY;
          joy.style.left = `${cx - 64}px`; joy.style.top = `${cy - 64}px`; joy.style.bottom = 'auto'; joy.classList.add('active'); setJoy(0, 0); panel.classList.add('hidden');
        } else looks.set(t.identifier, [t.clientX, t.clientY]);
      }
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === jid) setJoy(t.clientX - cx, t.clientY - cy);
        else { const p = looks.get(t.identifier); if (p) { player.addLook(t.clientX - p[0], t.clientY - p[1], 0.0052); looks.set(t.identifier, [t.clientX, t.clientY]); } }
      }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === jid) { jid = null; knob.style.transform = ''; player.setJoystick(0, 0); joy.classList.remove('active'); joy.style.left = ''; joy.style.top = ''; joy.style.bottom = ''; }
        looks.delete(t.identifier);
      }
    };
    canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
    $('m-read').addEventListener('click', toggleRead);
    $('m-next').addEventListener('click', () => goTo(cur + 1));
    $('m-prev').addEventListener('click', () => goTo(cur < 0 ? nav.length - 1 : cur - 1));
    $('m-search').addEventListener('click', () => { document.body.classList.toggle('searching'); if (document.body.classList.contains('searching')) input.focus(); });
  }

  // ---------- test hooks: ?grave=N reads a grave, ?at=x,z,yaw places the player ----------
  if (params.get('at')) { const [x, z, y] = params.get('at').split(',').map(Number); player.teleport(x, z, y); }
  if (params.get('grave')) { const e = nav[+params.get('grave')]; if (e) { const s = e.pos.clone().addScaledVector(e.dir, 1.55); player.teleport(s.x, s.z, Math.atan2(e.dir.x, e.dir.z)); read(e); } }

  // ---------- loop ----------
  const clock = new THREE.Clock();
  let lightTimer = 0, frames = 0, perfTime = 0, first = true, lastNow = performance.now();
  const frame = () => {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    player.update(dt, t);
    lightTimer -= dt;
    ctx.fx.updateLights(camera.position, t, dt, lightTimer <= 0);
    if (lightTimer <= 0) lightTimer = 0.3;
    for (const f of ctx.flickers) {
      const k = 0.82 + 0.12 * Math.sin(t * 17 + f.phase) + 0.08 * Math.sin(t * 31 + f.phase * 2) + 0.05 * Math.random();
      if (f.flame) { f.flame.scale.y = 2.6 * (0.9 + 0.15 * k); f.flame2.scale.y = 2.5 * (0.9 + 0.18 * k); }
    }
    if (ctx.uniforms.time) ctx.uniforms.time.value = t;
    world.updaters.forEach((u) => u(t, dt, camera));
    if (frames % 6 === 0) updateFacing();
    const lt = (player.mode === 'read' ? 1.6 : 0.85) * (0.94 + 0.04 * Math.sin(t * 9) + 0.02 * Math.random());
    lantern.intensity += (lt - lantern.intensity) * Math.min(1, dt * 4);
    if (first) { renderer.shadowMap.needsUpdate = true; first = false; }
    post.render(t);

    // keep it smooth: lower resolution if frames are slow, raise it when there is headroom
    const nowMs = performance.now(); frames++; perfTime += (nowMs - lastNow) / 1000; lastNow = nowMs;
    if (frames % 90 === 0 && !params.get('fixed')) {
      const fps = 90 / perfTime; perfTime = 0;
      if (fps < 40 && pixelRatio > minPR) { pixelRatio = Math.max(minPR, pixelRatio - 0.1); applySize(); }
      else if (fps > 56 && pixelRatio < maxPR) { pixelRatio = Math.min(maxPR, pixelRatio + 0.1); applySize(); }
    }
    requestAnimationFrame(frame);
  };
  frame();

  $('hud').classList.remove('hidden');
  startEl.classList.remove('hidden');
  const loader = $('loader'); loader.classList.add('fade'); setTimeout(() => loader.remove(), 900);
  window.__cemetery = { nav, player, amb, goTo, read, camera };
}

main().catch((e) => { console.error(e); status('Something went wrong: ' + e.message); });
