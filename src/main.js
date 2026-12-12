// Token Cemetery: entry point. Builds the 3D world, then wires up walking between
// graves (keyboard + mobile pad), search, the info panel, sound and camera shots.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { makeRng, makeNoise } from './world/noise.js';
import { makeTextures } from './world/textures.js';
import { makeMaterials, buildWorld } from './world/world.js';
import { buildNamedGraves, buildGraveField } from './world/graves.js';
import { makeComposer } from './post.js';
import { createAmbience } from './audio.js';
import { fmtUsd, fmtDates, fmtLifespan } from './world/format.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isTouch = matchMedia('(pointer: coarse)').matches;
const isSmall = window.innerWidth < 760;
const quality = params.get('q') || (isTouch || isSmall ? 'low' : 'high');
if (isTouch) document.body.classList.add('touch');

const status = (t) => { const el = $('loader-status'); if (el) el.textContent = t; return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); };

// Overview shots: [position, target]
const SHOTS = {
  gate: [[-1.65, 1.45, 14.6], [-2.15, 1.95, 0]],
  field: [[8.5, 4.2, 4.5], [-2, 0.2, -13]],
  chapel: [[0.2, 2.1, -16], [3.2, 3.8, -36]],
};

async function loadGraves() {
  for (const [url, live] of [['/data/graves.json', true], ['/data/graves.sample.json', false]]) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) continue;
      const j = await r.json();
      if (j.graves && j.graves.length) return { ...j, live };
    } catch (e) { /* try next */ }
  }
  return { graves: [], live: false };
}

async function main() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'low' ? 1.25 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping; // tone mapping happens in the grade pass
  $('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1c2439, 0.032);
  const camera = new THREE.PerspectiveCamera(isSmall ? 60 : 50, window.innerWidth / window.innerHeight, 0.05, 400);

  await status('Carving tombstones…');
  const R = makeRng(21), N = makeNoise(R), T = makeTextures({ R, N });
  const ctx = {
    scene, renderer, R, N, T, quality,
    mats: makeMaterials(T), dummy: new THREE.Object3D(), col: new THREE.Color(),
    flickers: [], uniforms: {}, PADY: 0.15, PATH_HALF_WIDTH: 1.05,
    hgt: (x, z) => 0.14 * Math.sin(x * 0.35) * Math.cos(z * 0.27) + 0.07 * Math.sin(x * 1.1 + z * 0.6),
    px: (z) => -2.6 + Math.sin(z * 0.09) * 1.1,
    onPad: (x, z) => Math.abs(x) < 1.7 && z > 0.05 && z < 3.65,
    glow: (pos, color, s, op) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glowTex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      sp.scale.set(s, s, 1); sp.position.copy(pos); scene.add(sp); return sp;
    },
  };

  await status('Lighting candles…');
  const world = buildWorld(ctx);

  await status('Reading the obituaries…');
  const data = await loadGraves();
  $('data-label').textContent = data.live ? `updated ${new Date(data.generatedAt).toLocaleDateString()}` : 'sample data';
  const { pickables, nav } = buildNamedGraves(ctx, data.graves);
  const field = buildGraveField(ctx);
  console.log(`[cemetery] ${nav.length} named graves, ${field.count} field graves, ${field.candles} candles, quality=${quality}`);

  // ---------- camera, controls, tweening ----------
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.06;
  controls.minDistance = 0.6; controls.maxDistance = 40; controls.maxPolarAngle = Math.PI * 0.49;
  let tween = null;
  const flyTo = (p, t, instant) => {
    p = p instanceof THREE.Vector3 ? p : new THREE.Vector3(...p); t = t instanceof THREE.Vector3 ? t : new THREE.Vector3(...t);
    if (instant) { camera.position.copy(p); controls.target.copy(t); controls.update(); tween = null; return; }
    const dist = camera.position.distanceTo(p);
    tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: p, t1: t, k: 0, dur: Math.min(2.4, 0.9 + dist * 0.06) };
  };
  const setActiveShot = (name) => document.querySelectorAll('.shots button[data-shot]').forEach((b) => b.classList.toggle('active', b.dataset.shot === name));
  const goShot = (name, instant) => { setActiveShot(name); flyTo(...SHOTS[name], instant); };
  document.querySelectorAll('.shots button[data-shot]').forEach((b) => b.addEventListener('click', () => goShot(b.dataset.shot)));

  // ---------- walking between graves ----------
  const focusLight = new THREE.PointLight(0xffa050, 0, 3.2, 2); scene.add(focusLight);
  const ZOOM = [{ d: 1.45, y: 0.15 }, { d: 2.5, y: 0.55 }, { d: 4.8, y: 1.9 }];
  let cur = 0; // walking starts at the grave nearest the gate
  let zoom = 1, walking = false;
  const panel = $('panel');

  function graveView(e, z) {
    const Z = ZOOM[z], side = e.hero ? 0.25 : 0.2;
    const right = new THREE.Vector3(e.dir.z, 0, -e.dir.x);
    const p = e.pos.clone().addScaledVector(e.dir, Z.d * (e.hero ? 1.15 : 1)).addScaledVector(right, side * Z.d).add(new THREE.Vector3(0, e.height * 0.62 + Z.y, 0));
    const t = e.pos.clone().add(new THREE.Vector3(0, e.height * (z === 2 ? 0.4 : 0.58), 0));
    return [p, t];
  }
  function goToGrave(i, opts = {}) {
    if (!nav.length) return;
    cur = (i + nav.length) % nav.length; walking = true; setActiveShot(null);
    const e = nav[cur];
    flyTo(...graveView(e, zoom), opts.instant);
    focusLight.position.copy(e.pos).addScaledVector(e.dir, 0.9).add(new THREE.Vector3(0, 0.6, 0)); focusLight.intensity = e.hero ? 0 : 0.9;
    $('walker-count').textContent = `${cur + 1} / ${nav.length}`;
    $('walker-name').textContent = e.grave.symbol;
    if (opts.panel !== false && (!isSmall || opts.panel)) showPanel(e.grave);
  }
  const step = (d) => { if (!walking) goToGrave(cur); else goToGrave(cur + d); };
  const zoomBy = (d) => { zoom = Math.max(0, Math.min(2, zoom + d)); if (!walking) goToGrave(cur); else flyTo(...graveView(nav[cur], zoom)); };

  // ---------- info panel ----------
  function showPanel(g) {
    $('p-name').textContent = g.symbol;
    $('p-full').textContent = g.name && g.name.toUpperCase() !== g.symbol.replace('$', '').toUpperCase() ? g.name : '';
    const img = $('p-img'); if (g.image) { img.src = g.image; img.classList.remove('hidden'); } else img.classList.add('hidden');
    $('p-dates').textContent = fmtDates(g);
    $('p-peak').textContent = fmtUsd(g.peakMarketCapUsd);
    $('p-down').textContent = g.drawdownPct != null ? `-${g.drawdownPct}%` : '—';
    $('p-life').textContent = fmtLifespan(g);
    $('p-liq').textContent = g.liquidityNowUsd != null ? fmtUsd(g.liquidityNowUsd) : '—';
    $('p-dex').textContent = g.dex || '—';
    $('p-cause').textContent = g.cause;
    $('p-status').textContent = g.status === 'zombie' ? 'Zombie (still trades)' : 'Dead';
    $('p-cat').textContent = g.category && g.category !== 'unknown' ? g.category : '—';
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
  $('panel-close').addEventListener('click', () => panel.classList.add('hidden'));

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
  const pick = (i) => { input.value = ''; results.classList.add('hidden'); input.blur(); document.body.classList.remove('searching'); goToGrave(i, { panel: true }); };
  input.addEventListener('input', runSearch);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!matches.length) return;
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      [...results.children].forEach((li, i) => li.classList.toggle('sel', i === sel));
    } else if (e.key === 'Enter' && matches[sel]) pick(matches[sel].index);
    else if (e.key === 'Escape') { input.value = ''; results.classList.add('hidden'); input.blur(); document.body.classList.remove('searching'); }
    e.stopPropagation();
  });
  results.addEventListener('click', (e) => { const li = e.target.closest('li[data-i]'); if (li) pick(+li.dataset.i); });
  $('pad-search').addEventListener('click', () => { document.body.classList.toggle('searching'); if (document.body.classList.contains('searching')) input.focus(); });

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
  const firstGesture = () => { if (wantSound) { amb.start(); amb.setMuted(false); } window.removeEventListener('pointerdown', firstGesture); window.removeEventListener('keydown', firstGesture); };
  window.addEventListener('pointerdown', firstGesture); window.addEventListener('keydown', firstGesture);

  // ---------- keyboard ----------
  window.addEventListener('keydown', (e) => {
    if (document.activeElement === input) return;
    switch (e.key) {
      case 'ArrowRight': e.preventDefault(); step(1); break;
      case 'ArrowLeft': e.preventDefault(); step(-1); break;
      case 'ArrowUp': e.preventDefault(); zoomBy(-1); break;
      case 'ArrowDown': e.preventDefault(); zoomBy(1); break;
      case '/': e.preventDefault(); input.focus(); break;
      case 'Escape': panel.classList.add('hidden'); break;
      case 'm': case 'M': soundBtn.click(); break;
      case 'i': case 'I': if (walking) showPanel(nav[cur].grave); break;
    }
  });

  // ---------- mobile pad ----------
  if (isTouch || isSmall) { $('pad').classList.remove('hidden'); $('pad-search').classList.remove('hidden'); }
  $('pad').addEventListener('click', (e) => {
    const k = e.target.closest('button')?.dataset.k; if (!k) return;
    if (k === 'left') step(-1); else if (k === 'right') step(1); else if (k === 'up') zoomBy(-1); else if (k === 'down') zoomBy(1);
    else if (k === 'info') { if (!walking) goToGrave(cur); if (panel.classList.contains('hidden')) showPanel(nav[cur].grave); else panel.classList.add('hidden'); }
  });

  // ---------- picking ----------
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    mouse.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(pickables, false)[0];
    if (hit) goToGrave(hit.object.userData.nav.index, { panel: true });
  });

  // ---------- render loop ----------
  const post = makeComposer(renderer, scene, camera, quality);
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight); post.setSize(window.innerWidth, window.innerHeight);
  });

  $('walker-count').textContent = `${nav.length} graves`; $('walker-name').textContent = isTouch ? '▶ to walk' : '→ to walk';
  const start = params.get('shot');
  if (start && SHOTS[start]) goShot(start, true);
  else if (params.get('grave')) goToGrave(+params.get('grave'), { instant: true, panel: false });
  else goShot('gate', true);

  const clock = new THREE.Clock();
  const frame = () => {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (tween) {
      tween.k = Math.min(1, tween.k + dt / tween.dur); const k = tween.k, e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
      camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (tween.k >= 1) tween = null;
    }
    controls.update();
    for (const f of ctx.flickers) {
      const k = 0.82 + 0.12 * Math.sin(t * 17 + f.phase) + 0.08 * Math.sin(t * 31 + f.phase * 2) + 0.05 * Math.random();
      if (f.light) f.light.intensity = f.base * k;
      if (f.flame) { f.flame.scale.y = 2.6 * (0.9 + 0.15 * k); f.flame2.scale.y = 2.5 * (0.9 + 0.18 * k); }
    }
    if (focusLight.intensity > 0) focusLight.intensity = 0.9 * (0.85 + 0.1 * Math.sin(t * 13) + 0.05 * Math.random());
    if (ctx.uniforms.time) ctx.uniforms.time.value = t;
    world.updaters.forEach((u) => u(t, dt));
    post.render(t);
    requestAnimationFrame(frame);
  };
  frame();

  $('hud').classList.remove('hidden');
  const loader = $('loader'); loader.classList.add('fade'); setTimeout(() => loader.remove(), 900);
  window.__cemetery = { goToGrave, goShot, nav, amb };
}

main().catch((e) => { console.error(e); status('Something went wrong: ' + e.message); });
