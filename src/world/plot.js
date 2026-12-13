// "Your plot": a fenced family plot east of the path where a visitor's own dead coins are buried.
// The fence and gate are always there; the graves are built after a wallet scan.
import * as THREE from 'three';
import { stoneGeo, faceTexture, LANE_Z, graveMats } from './graves.js';
import { fmtUsd } from './format.js';

export const PLOT = { x0: 12.6, x1: 22.2, z0: -8.6, z1: 5.4, gateZ: LANE_Z };
const COLS = [15.2, 17.9, 20.6], ROWS = [LANE_Z - 6, LANE_Z - 4, LANE_Z - 2, LANE_Z + 2, LANE_Z + 4, LANE_Z + 6];
export const PLOT_CAPACITY = COLS.length * ROWS.length;
export const inPlot = (x, z, m = 0) => x > PLOT.x0 - m && x < PLOT.x1 + m && z > PLOT.z0 - m && z < PLOT.z1 + m;
export const inLane = (x, z, m = 0) => Math.abs(z - LANE_Z) < 0.9 + m && x > -1 && x < PLOT.x0 + 0.5;

const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function makePlot(ctx) {
  const { scene, hgt, mats, T } = ctx;
  const fixed = new THREE.Group(); scene.add(fixed);
  const iron = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.45, metalness: 0.85 });

  // ---- low iron fence with a gate on the west side ----
  {
    const posts = [], rails = [];
    const side = (ax, az, bx, bz, skip) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / 0.32);
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        if (skip && skip(x, z)) continue;
        posts.push([x, z, i % 6 === 0]);
      }
      rails.push([ax, az, bx, bz, skip]);
    };
    const gate = (x, z) => Math.abs(z - PLOT.gateZ) < 0.95;
    side(PLOT.x0, PLOT.z0, PLOT.x1, PLOT.z0); side(PLOT.x0, PLOT.z1, PLOT.x1, PLOT.z1);
    side(PLOT.x1, PLOT.z0, PLOT.x1, PLOT.z1); side(PLOT.x0, PLOT.z0, PLOT.x0, PLOT.z1, gate);
    const pg = new THREE.CylinderGeometry(0.018, 0.018, 0.95, 6); pg.translate(0, 0.475, 0);
    const big = new THREE.BoxGeometry(0.09, 1.15, 0.09); big.translate(0, 0.575, 0);
    const spear = new THREE.ConeGeometry(0.035, 0.12, 6); spear.translate(0, 1.0, 0);
    const im = new THREE.InstancedMesh(pg, iron, posts.length), sp = new THREE.InstancedMesh(spear, iron, posts.length), bm = new THREE.InstancedMesh(big, iron, posts.length);
    const d = ctx.dummy; let nb = 0;
    posts.forEach(([x, z, b], i) => {
      d.position.set(x, hgt(x, z), z); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix();
      im.setMatrixAt(i, d.matrix); sp.setMatrixAt(i, d.matrix); if (b) bm.setMatrixAt(nb++, d.matrix);
    });
    bm.count = nb; [im, sp, bm].forEach((m) => { m.castShadow = true; fixed.add(m); });
    const railGeo = new THREE.BoxGeometry(1, 0.03, 0.03);
    for (const [ax, az, bx, bz, skip] of rails) for (const y of [0.22, 0.8]) {
      const segs = skip ? [[az, PLOT.gateZ - 0.95], [PLOT.gateZ + 0.95, bz]] : [[az, bz]];
      for (const [s0, s1] of segs) {
        const x0 = skip ? ax : ax, x1 = skip ? bx : bx, z0 = skip ? s0 : az, z1 = skip ? s1 : bz;
        const r = new THREE.Mesh(railGeo, iron), len = Math.hypot(x1 - x0, z1 - z0);
        r.scale.x = len; r.position.set((x0 + x1) / 2, hgt((x0 + x1) / 2, (z0 + z1) / 2) + y, (z0 + z1) / 2); r.rotation.y = -Math.atan2(z1 - z0, x1 - x0); fixed.add(r);
      }
    }
    // colliders: four boxes, west side split by the gate
    const t = 0.08, cx = (PLOT.x0 + PLOT.x1) / 2, cz = (PLOT.z0 + PLOT.z1) / 2, hw = (PLOT.x1 - PLOT.x0) / 2, hd = (PLOT.z1 - PLOT.z0) / 2;
    ctx.fx.collideBox(cx, PLOT.z0, hw, t); ctx.fx.collideBox(cx, PLOT.z1, hw, t); ctx.fx.collideBox(PLOT.x1, cz, t, hd);
    const sA = (PLOT.gateZ - 0.95 + PLOT.z0) / 2, sB = (PLOT.gateZ + 0.95 + PLOT.z1) / 2;
    ctx.fx.collideBox(PLOT.x0, sA, t, (PLOT.gateZ - 0.95 - PLOT.z0) / 2); ctx.fx.collideBox(PLOT.x0, sB, t, (PLOT.z1 - PLOT.gateZ - 0.95) / 2);
  }

  // ---- stone gate pillars, an iron arch and a sign ----
  const gy = hgt(PLOT.x0, PLOT.gateZ);
  for (const s of [-1, 1]) {
    const z = PLOT.gateZ + s * 1.1;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.9, 0.42), mats.darkStone); p.position.set(PLOT.x0, gy + 0.95, z); p.castShadow = p.receiveShadow = true; fixed.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.55), mats.stone); cap.position.set(PLOT.x0, gy + 1.96, z); fixed.add(cap);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.16), new THREE.MeshStandardMaterial({ color: 0x221a10, emissive: 0xffb45a, emissiveIntensity: 1.6 }));
    lamp.position.set(PLOT.x0, gy + 2.15, z); fixed.add(lamp);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glowTex, color: 0xffb060, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(1.6); glow.position.copy(lamp.position); fixed.add(glow);
    ctx.fx.collide(PLOT.x0, z, 0.32);
  }
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.03, 6, 32, Math.PI), iron);
  arch.position.set(PLOT.x0, gy + 2.0, PLOT.gateZ); arch.rotation.y = Math.PI / 2; fixed.add(arch);
  const signMat = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.8, side: THREE.DoubleSide });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.48), signMat);
  sign.position.set(PLOT.x0 - 0.02, gy + 2.55, PLOT.gateZ); sign.rotation.y = -Math.PI / 2; fixed.add(sign);
  const setSign = (top, bottom) => {
    if (signMat.map) signMat.map.dispose();
    signMat.map = T.canvasTex(760, 192, (g, w, h) => {
      g.fillStyle = '#1b1712'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a7444'; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);
      g.textAlign = 'center'; g.fillStyle = '#d8bd7a'; g.font = 'bold 54px Georgia, serif'; g.fillText(top, w / 2, 86);
      g.fillStyle = '#b9ad94'; g.font = 'italic 34px Georgia, serif'; g.fillText(bottom, w / 2, 146);
    });
    signMat.needsUpdate = true;
  };
  setSign('YOUR PLOT', 'Scan your wallet to bury your bags');

  // ---- graves (rebuilt on every scan) ----
  let group = null, colliders = [], entries = [];
  const geo = stoneGeo(0.85, 1.25, 0.2);
  const area = (x, z) => inPlot(x, z, -0.2);
  const via = [new THREE.Vector3(PLOT.x0 - 1.0, 0, PLOT.gateZ), new THREE.Vector3(PLOT.x0 + 1.0, 0, PLOT.gateZ)];

  function clear() {
    if (!group) return;
    group.traverse((o) => { if (o.userData.shared) return; if (o.geometry && o.geometry !== geo) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose?.(); } });
    scene.remove(group); group = null; entries = []; colliders = [];
  }

  function build(owner, graves, totals) {
    clear();
    group = new THREE.Group(); scene.add(group);
    const pickables = [];
    setSign(`THE PLOT OF ${short(owner)}`, graves.length ? `${graves.length} dead coin${graves.length === 1 ? '' : 's'} · ${fmtUsd(totals?.bagPeakUsd || 0)} at peak` : 'No dead coins found. Yet.');
    const ry = -Math.PI / 2, dir = new THREE.Vector3(-1, 0, 0);
    const wax = new THREE.MeshStandardMaterial({ color: 0xe9e0cc, roughness: 0.7, emissive: 0x3a2a10, emissiveIntensity: 0.5 });
    const flameMat = new THREE.SpriteMaterial({ map: T.glowTex, color: 0xffb456, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    graves.slice(0, PLOT_CAPACITY).forEach((g, i) => {
      const x = COLS[i % COLS.length], z = ROWS[[2, 3, 1, 4, 0, 5][Math.floor(i / COLS.length)]];
      const y0 = hgt(x, z);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 1.2), mats.darkStone); base.position.set(x, y0 + 0.06, z); base.receiveShadow = true; group.add(base);
      const stone = new THREE.Mesh(geo, graveMats(ctx).stone); stone.position.set(x, y0 + 0.15, z); stone.rotation.set(0, ry, (i % 3 - 1) * 0.03); stone.castShadow = true;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.85 * 0.907, 1.25 * 0.933),
        new THREE.MeshStandardMaterial({ map: faceTexture(ctx, g, i % 4 === 1, ctx.quality === 'low' ? 0.5 : 0.6), transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, envMapIntensity: 0.3 }));
      face.position.set(0, 1.25 * 0.505, 0.136); stone.add(face); group.add(stone);
      // brass plaque on the base: what this wallet's bag was worth
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.14), new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.6, map: T.canvasTex(512, 116, (c, w, h) => {
        c.fillStyle = '#6b5428'; c.fillRect(0, 0, w, h); c.fillStyle = '#e2c77e'; c.textAlign = 'center'; c.font = 'bold 34px Georgia, serif';
        c.fillText(`Your bag: ${fmtUsd(g.bagPeakUsd)} → ${fmtUsd(g.bagNowUsd)}`, w / 2, 48); c.font = 'italic 26px Georgia, serif'; c.fillText('at its peak → today', w / 2, 88);
      }) }));
      plaque.position.set(x - 0.255, y0 + 0.1, z); plaque.rotation.y = ry; group.add(plaque);
      for (const s of [-1, 1]) {
        const cz = z + s * 0.36, h = 0.12 + ((i * 7 + s * 3) % 5) * 0.03;
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, h, 10), wax); c.position.set(x - 0.42, y0 + h / 2, cz); group.add(c);
        const f = new THREE.Sprite(flameMat); f.scale.set(0.12, 0.2, 1); f.position.set(x - 0.42, y0 + h + 0.07, cz); group.add(f);
      }
      const entry = { grave: g, pos: new THREE.Vector3(x, y0, z), dir: dir.clone(), height: 1.25, plot: true, via, area };
      stone.userData.nav = entry; face.userData.nav = entry; pickables.push(stone, face);
      entries.push(entry); colliders.push({ x, z, r: 0.62 }); group.add(ctx.fx.aoMesh(x, z, 0.62));
    });
    if (!graves.length) {
      const st = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.6), new THREE.MeshStandardMaterial({ transparent: true, map: T.canvasTex(640, 240, (c, w, h) => {
        c.fillStyle = 'rgba(30,28,26,0.9)'; c.fillRect(0, 0, w, h); c.fillStyle = '#d8d0bf'; c.textAlign = 'center';
        c.font = 'bold 46px Georgia, serif'; c.fillText('Nothing buried here.', w / 2, 100); c.font = 'italic 34px Georgia, serif'; c.fillText('Your bags are alive. For now.', w / 2, 160);
      }) }));
      const y = hgt(16, LANE_Z); st.position.set(16.5, y + 0.7, LANE_Z); st.rotation.y = -Math.PI / 2; group.add(st);
    }
    return { entries, pickables, colliders };
  }
  const entrance = () => new THREE.Vector3(PLOT.x0 - 2.2, 0, PLOT.gateZ);
  return { build, clear, entrance, setSign };
}
