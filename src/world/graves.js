// Tombstones: the named (clickable) graves built from data, and the field of
// anonymous graves with candle clusters of varying size.
import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fmtUsd, fmtDates, fmtLifespan } from './format.js';
import { inChapelArea } from './chapel.js';

export function stoneGeo(w, h, d) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true); s.lineTo(w / 2, 0); s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 4, curveSegments: 40 });
  g.translate(0, 0, -d / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
  // weathering: damp, dirty foot fading up to clean stone, slightly sun-bleached top
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / h, foot = Math.min(1, Math.max(0, y / 0.32)), k = (0.5 + 0.5 * foot * foot * (3 - 2 * foot)) * (1 + 0.06 * Math.max(0, y - 0.75));
    col[i * 3] = k * 0.97; col[i * 3 + 1] = k; col[i * 3 + 2] = k * 0.95;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
// tombstone materials that use the weathering colours (cached per scene)
export function graveMats(ctx) {
  if (!ctx._graveMats) {
    const a = ctx.mats.stone.clone(), b = ctx.mats.darkStone.clone(); a.vertexColors = b.vertexColors = true;
    ctx._graveMats = { stone: a, darkStone: b };
  }
  return ctx._graveMats;
}

export function faceTexture(ctx, grave, crack, scale = 1) {
  return ctx.T.canvasTex(Math.round(512 * scale), Math.round(736 * scale), (g) => {
    g.scale(scale, scale);
    g.textAlign = 'center';
    const eng = (t, y, f, col) => {
      g.font = f;
      g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillText(t, 257.5, y + 1.5);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillText(t, 255, y - 1);
      g.fillStyle = col || 'rgba(24,22,22,0.92)'; g.fillText(t, 256, y);
    };
    const name = grave.symbol;
    if (grave.status === 'zombie') eng('R.I.P. (mostly)', 150, 'bold 44px Georgia, serif'); else eng('R.I.P.', 150, 'bold 60px Georgia, serif');
    eng(name, 232, `bold ${name.length > 11 ? 44 : 54}px Georgia, serif`);
    eng(fmtDates(grave), 288, '30px Georgia, serif');
    eng(`Peak ${fmtUsd(grave.peakMarketCapUsd)} · lived ${fmtLifespan(grave)}`, 332, '28px Georgia, serif');
    // heartbeat: the token's real price history if we have it, then a flatline
    let pts;
    if (grave.chart && grave.chart.length > 2) {
      const c = grave.chart, n = c.length;
      pts = c.map((v, i) => [80 + (i / (n - 1)) * 270, 430 - v * 80]);
      pts.push([360, 430], [432, 430]);
    } else {
      pts = [[80, 400], [170, 400], [192, 372], [212, 430], [232, 350], [254, 400], [300, 400], [316, 384], [330, 412], [344, 400], [432, 400]];
    }
    [[1.5, 'rgba(255,255,255,0.16)'], [0, 'rgba(120,10,14,0.95)']].forEach(([of, c]) => {
      g.strokeStyle = c; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0] + of, p[1] + of) : g.moveTo(p[0] + of, p[1] + of))); g.stroke();
    });
    eng('Cause of death:', 470, 'italic 26px Georgia, serif');
    eng(grave.cause, 508, 'bold 32px Georgia, serif', 'rgba(120,12,16,0.95)');
    eng(grave.epitaph[0] || '', 584, 'italic 26px Georgia, serif');
    eng(grave.epitaph[1] || '', 620, 'italic 26px Georgia, serif');
    if (crack) {
      const cr = [[300, 40], [286, 110], [312, 170], [280, 250], [298, 300], [270, 372], [288, 420], [276, 520]];
      [[1.5, 'rgba(255,255,255,0.14)', 2], [0, 'rgba(8,8,8,0.95)', 3]].forEach(([of, c, wd]) => {
        g.strokeStyle = c; g.lineWidth = wd; g.beginPath();
        cr.forEach((p, i) => (i ? g.lineTo(p[0] + of, p[1] + of) : g.moveTo(p[0] + of, p[1] + of))); g.stroke();
        g.beginPath(); g.moveTo(312 + of, 170 + of); g.lineTo(352 + of, 198 + of); g.lineTo(366 + of, 240 + of); g.stroke();
      });
    }
  });
}

// Ivy up the right edge and over the arch, plus moss clumps along the top.
function overgrow(ctx, stone, w, h, d, amount) {
  const { R, dummy, col } = ctx;
  const leaf = new THREE.Shape();
  leaf.moveTo(0, 0); leaf.bezierCurveTo(0.03, 0.01, 0.035, 0.045, 0, 0.06); leaf.bezierCurveTo(-0.035, 0.045, -0.03, 0.01, 0, 0);
  const pts = [], N = Math.floor(420 * amount);
  for (let i = 0; i < N; i++) {
    const t = R(); let lx, ly, nx, ny;
    if (t < 0.45) { ly = (t / 0.45) * (h - w / 2); lx = w / 2 + 0.02; nx = 1; ny = 0; }
    else { const a = ((t - 0.45) / 0.55) * Math.PI * 0.75; lx = Math.cos(a) * (w / 2 + 0.02); ly = h - w / 2 + Math.sin(a) * (w / 2 + 0.02); nx = Math.cos(a); ny = Math.sin(a); }
    lx += (R() - 0.5) * 0.06; ly += (R() - 0.5) * 0.06;
    const front = R() < 0.45;
    pts.push([lx - (front ? R() * 0.12 * nx : 0), ly - (front ? R() * 0.12 * ny : 0), front ? d / 2 + 0.03 : (R() - 0.5) * (d + 0.06), nx, front]);
  }
  const ivy = new THREE.InstancedMesh(new THREE.ShapeGeometry(leaf, 6), ctx.mats.ivy, pts.length);
  pts.forEach(([x, y, z, nx, front], i) => {
    dummy.position.set(x, y, z);
    if (front) dummy.rotation.set((R() - 0.5) * 0.8, (R() - 0.5) * 0.8, R() * 6.28);
    else dummy.rotation.set((R() - 0.5) * 0.6, Math.atan2(nx, 0) + (R() - 0.5) * 0.8, R() * 6.28);
    const s = (w < 1 ? 0.45 : 0.7) + R() * (w < 1 ? 0.5 : 0.8); dummy.scale.set(s, s, s); dummy.updateMatrix(); ivy.setMatrixAt(i, dummy.matrix);
    col.setRGB(0.05 + R() * 0.06, 0.12 + R() * 0.1, 0.03 + R() * 0.03); ivy.setColorAt(i, col);
  });
  ivy.castShadow = true; stone.add(ivy);

  const M = Math.floor(160 * amount);
  const moss = new THREE.InstancedMesh(new THREE.SphereGeometry(0.025, 8, 6), ctx.mats.moss, M);
  for (let i = 0; i < M; i++) {
    const a = Math.PI * (0.1 + R() * 0.8), r = w / 2 + 0.02;
    dummy.position.set(Math.cos(a) * r, h - w / 2 + Math.sin(a) * r - 0.005, (R() - 0.5) * (d + 0.05));
    dummy.rotation.set(R(), R(), R()); const s = 0.6 + R() * 1.4; dummy.scale.set(s * 1.4, s * 0.5, s);
    dummy.updateMatrix(); moss.setMatrixAt(i, dummy.matrix); col.setRGB(0.12 + R() * 0.12, 0.2 + R() * 0.12, 0.05); moss.setColorAt(i, col);
  }
  stone.add(moss);

  const r0 = w / 2 + 0.02;
  const vine = new THREE.CatmullRomCurve3([
    new THREE.Vector3(r0, 0, 0.02), new THREE.Vector3(r0 + 0.01, (h - w / 2) * 0.5, 0.05), new THREE.Vector3(r0, h - w / 2, 0.03),
    new THREE.Vector3(Math.cos(0.8) * r0, h - w / 2 + Math.sin(0.8) * r0, 0), new THREE.Vector3(Math.cos(1.9) * r0, h - w / 2 + Math.sin(1.9) * r0, -0.03)]);
  stone.add(new THREE.Mesh(new THREE.TubeGeometry(vine, 60, 0.008, 5, false), ctx.mats.vine));
}

// Plots along the cemetery path: two rows on each side, facing the path.
// The biggest token gets the hero grave; the next ones line the path from the gate inward.
export const LANE_Z = -1.6; // walkway from the path to the personal plot
export function namedPlots(ctx) {
  const { px } = ctx, plots = [];
  const rows = [[0, 2.7, 7], [1, 4.8, 5.5], [2, 6.9, 7], [3, 9.0, 5.5], [4, 11.1, 7]];
  for (const [row, off, z0] of rows) {
    for (let z = z0; z > -43; z -= 3.0) {
      for (const side of [-1, 1]) {
        if (side === 1 && off < 5 && z > -3.2 && z < 5.2) continue; // hero plot
        if (side === 1 && off > 5 && Math.abs(z - LANE_Z) < 1.0) continue; // lane to the personal plot
        const x = px(z) + side * off;
        if (inChapelArea(x, z, 1.4)) continue; // chapel, its plaza and the Keeper statue
        plots.push({ x, z, side, row });
      }
    }
  }
  // fill order: inner rows first, nearest the gate first
  return plots.sort((a, b) => a.row - b.row || b.z - a.z || a.side - b.side);
}

export function buildNamedGraves(ctx, graves) {
  const { scene, hgt, R, dummy, T, mats } = ctx;
  const pickables = [], nav = [], candles = [];
  const small = ctx.quality === 'low' ? 0.5 : 0.6;
  const addPick = (mesh, entry) => { mesh.userData.nav = entry; pickables.push(mesh); };

  // hero
  if (graves[0]) {
    const g = graves[0], w = 1.5, h = 2.1, d = 0.28, y0 = hgt(0, -0.05);
    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.24, d + 0.4), mats.stone);
    base.position.set(0, y0 + 0.08, -0.05); base.castShadow = base.receiveShadow = true; scene.add(base);
    const stone = new THREE.Mesh(stoneGeo(w, h, d), graveMats(ctx).stone);
    stone.position.set(0, y0 + 0.2, -0.05); stone.rotation.set(-0.03, 0, 0.03); stone.castShadow = stone.receiveShadow = true;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.907, h * 0.933),
      new THREE.MeshStandardMaterial({ map: faceTexture(ctx, g, true), transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, envMapIntensity: 0.3 }));
    face.position.set(0, h * 0.505, d / 2 + 0.036); stone.add(face);
    overgrow(ctx, stone, w, h, d, 1);
    scene.add(stone);
    const entry = { grave: g, pos: new THREE.Vector3(0, y0, -0.05), dir: new THREE.Vector3(0, 0, 1), height: h, hero: true };
    addPick(stone, entry); addPick(face, entry); nav.push(entry);
  }

  // rows
  const plots = ctx.plots || namedPlots(ctx);
  const geo = stoneGeo(0.85, 1.25, 0.2);
  graves.slice(1, plots.length + 1).forEach((g, i) => {
    const p = plots[i];
    const y0 = hgt(p.x, p.z), ry = -p.side * Math.PI / 2 + (R() - 0.5) * 0.12;
    const dir = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 0.5), mats.darkStone);
    base.position.set(p.x, y0 + 0.06, p.z); base.rotation.y = ry; base.receiveShadow = true; scene.add(base);
    const stone = new THREE.Mesh(geo, graveMats(ctx).darkStone);
    stone.position.set(p.x, y0 + 0.15, p.z); stone.rotation.set((R() - 0.5) * 0.05, ry, (R() - 0.5) * 0.1);
    stone.castShadow = stone.receiveShadow = true;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.85 * 0.907, 1.25 * 0.933),
      new THREE.MeshStandardMaterial({ map: faceTexture(ctx, g, R() < 0.15, small), transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, envMapIntensity: 0.3 }));
    face.position.set(0, 1.25 * 0.505, 0.1 + 0.036); stone.add(face);
    if (R() < 0.35) overgrow(ctx, stone, 0.85, 1.25, 0.2, 0.3);
    scene.add(stone);
    const entry = { grave: g, pos: new THREE.Vector3(p.x, y0, p.z), dir, height: 1.25, order: i };
    addPick(stone, entry); addPick(face, entry); nav.push(entry);
    ctx.fx.collide(p.x, p.z, 0.62);
    // candles: bigger tokens get more mourners
    const n = g.famous ? 5 + Math.floor(R() * 3) : Math.max(1, Math.min(6, Math.round(Math.log10(Math.max(g.peakMarketCapUsd, 1e4)) - 3.6 + R() * 1.5)));
    for (let k = 0; k < n; k++) {
      const lx = (R() - 0.5) * 0.8, off = 0.38 + R() * 0.2;
      const cx = p.x + dir.x * off + Math.cos(ry) * lx, cz = p.z + dir.z * off - Math.sin(ry) * lx;
      candles.push([cx, hgt(cx, cz) - 0.01, cz, 0.06 + R() * 0.18]);
    }
    entry.candles = n;
    const front = new THREE.Vector3(p.x, y0, p.z).addScaledVector(dir, 0.48);
    ctx.fx.emitter(front.clone().setY(y0 + 0.35), 0xff9040, 0.18 + 0.05 * n, 3.2);
    ctx.fx.decal(front.clone().setY(y0 + 0.03), 1.0 + 0.15 * n, 0.25 + 0.05 * n);
    ctx.fx.decal(new THREE.Vector3(p.x, y0 + 0.5, p.z).addScaledVector(dir, 0.112), 0.9 + 0.08 * n, 0.18 + 0.04 * n, true, ry);
  });

  if (candles.length) {
    const body = new THREE.CylinderGeometry(0.03, 0.034, 1, 12); body.translate(0, 0.5, 0);
    const bodies = new THREE.InstancedMesh(body, mats.wax, candles.length);
    const flames = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc060, fog: false }), candles.length);
    candles.forEach(([x, y, z, h], i) => {
      dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, h, 1); dummy.updateMatrix(); bodies.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y + h + 0.028, z); dummy.scale.set(0.012, 0.03, 0.012); dummy.updateMatrix(); flames.setMatrixAt(i, dummy.matrix);
      ctx.glow(new THREE.Vector3(x, y + h + 0.03, z), 0xff7a1a, 0.45, 0.85);
    });
    bodies.castShadow = true; bodies.frustumCulled = flames.frustumCulled = false; scene.add(bodies, flames);
  }

  // walking order: from the gate inward
  nav.sort((a, b) => (a.hero ? -1 : a.order) - (b.hero ? -1 : b.order));
  nav.forEach((e, i) => (e.index = i));
  return { pickables, nav };
}

// Field of anonymous graves in several styles, ~60% of them with 1–7 candles.
export function buildGraveField(ctx) {
  const { scene, R, hgt, px, dummy, col, mats, T } = ctx;
  const obstacles = [...ctx.MAUSOLEUMS.map(([x, z, , s]) => [x, z, 3.2 * s]), [3, -36, 7.5]];
  const free = (x, z) => !(Math.abs(x - px(z)) < (z > -45 ? 12.4 : 1.6) || (x > -2.6 && x < 5.8 && z > -6 && z < 3.6) || z > 8.2 || obstacles.some(([ox, oz, r]) => Math.hypot(x - ox, z - oz) < r));
  const placed = [], graves = [];

  function scatter(geo, n, smin, smax, tilt, type, front) {
    const m = new THREE.InstancedMesh(geo, mats.darkStone, n); let i = 0, tries = 0;
    while (i < n && tries < n * 30) {
      tries++;
      const x = (R() - 0.5) * 52, z = 7.8 - R() * 52;
      if (!free(x, z) || placed.some(([a, b]) => Math.abs(a - x) < 0.6 && Math.abs(b - z) < 0.6)) continue;
      placed.push([x, z]);
      dummy.position.set(x, hgt(x, z) - 0.06, z); dummy.rotation.set((R() - 0.5) * tilt * 0.5, (R() - 0.5) * 0.5, (R() - 0.5) * tilt);
      const s = smin + R() * (smax - smin); dummy.scale.set(s, s, s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      graves.push({ x, z, ry: dummy.rotation.y, s, type, front });
      ctx.fx.collide(x, z, (type === 'slab' ? 0.55 : 0.38) * s);
      col.setHSL(0.1, 0.04, 0.5 + R() * 0.4); m.setColorAt(i, col); i++;
    }
    m.count = i; m.castShadow = m.receiveShadow = true; scene.add(m);
  }
  const q = ctx.quality === 'low' ? 0.6 : 1;
  scatter(stoneGeo(0.8, 1.15, 0.18), 440 * q, 0.7, 1.3, 0.3, 'stone', 0.24);
  scatter(stoneGeo(0.8, 0.55, 0.18), 80 * q, 0.8, 1.2, 0.6, 'broken', 0.22);
  const flat = new THREE.BoxGeometry(0.75, 1.0, 0.16, 2, 2, 1); flat.translate(0, 0.5, 0);
  scatter(flat, 220 * q, 0.7, 1.2, 0.25, 'flat', 0.2);
  const ob = new THREE.CylinderGeometry(0.04, 0.17, 2.0, 4); ob.rotateY(Math.PI / 4); ob.translate(0, 1.0, 0);
  const obB = new THREE.BoxGeometry(0.5, 0.25, 0.5); obB.translate(0, 0.12, 0);
  scatter(BufferGeometryUtils.mergeBufferGeometries([ob, obB]), 80 * q, 0.8, 1.4, 0.06, 'ob', 0.34);
  const vB = new THREE.BoxGeometry(0.09, 0.95, 0.09); vB.translate(0, 0.47, 0);
  const hB = new THREE.BoxGeometry(0.5, 0.09, 0.09); hB.translate(0, 0.68, 0);
  scatter(BufferGeometryUtils.mergeBufferGeometries([vB, hB]), 220 * q, 0.8, 1.3, 0.25, 'cross', 0.16);
  const cv = new THREE.BoxGeometry(0.12, 1.3, 0.12); cv.translate(0, 0.65, 0);
  const ch = new THREE.BoxGeometry(0.62, 0.12, 0.12); ch.translate(0, 0.95, 0);
  const ring = new THREE.TorusGeometry(0.17, 0.035, 8, 24); ring.translate(0, 0.95, 0);
  const cb = new THREE.BoxGeometry(0.4, 0.2, 0.3); cb.translate(0, 0.1, 0);
  scatter(BufferGeometryUtils.mergeBufferGeometries([cv, ch, ring, cb]), 90 * q, 0.9, 1.4, 0.12, 'celtic', 0.2);
  const slab = new THREE.BoxGeometry(0.8, 0.12, 1.7); slab.translate(0, 0.06, 0);
  scatter(slab, 140 * q, 0.8, 1.2, 0.05, 'slab', 0.0);

  // candle clusters
  const body = new THREE.CylinderGeometry(0.03, 0.034, 1, 12); body.translate(0, 0.5, 0);
  const pts = [], clusters = [];
  graves.forEach((g) => {
    if (Math.hypot(g.x - 1, g.z + 8) > 34 || R() < 0.4) return;
    const n = [1, 1, 1, 2, 2, 2, 3, 3, 4, 5, 7][(R() * 11) | 0], cl = { x: 0, y: 0, z: 0, n, g };
    for (let i = 0; i < n; i++) {
      const lx = (R() - 0.5) * 0.62 * g.s, off = g.front * g.s + 0.06 + R() * 0.16, sy = Math.sin(g.ry), cy = Math.cos(g.ry);
      let wx = g.x + sy * off + cy * lx, wz = g.z + cy * off - sy * lx, y = hgt(wx, wz) - 0.01;
      if (g.type === 'slab') { wx = g.x + cy * lx + sy * (R() - 0.5) * 1.2 * g.s; wz = g.z - sy * lx + cy * (R() - 0.5) * 1.2 * g.s; y = hgt(g.x, g.z) + 0.06 + 0.12 * g.s; }
      const h = 0.05 + R() * 0.2; pts.push([wx, y, wz, h]); cl.x += wx / n; cl.z += wz / n; cl.y += y / n;
    }
    clusters.push(cl);
  });
  const bodies = new THREE.InstancedMesh(body, mats.wax, pts.length);
  const flames = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc060, fog: false }), pts.length);
  pts.forEach(([x, y, z, h], i) => {
    dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, h, 1); dummy.updateMatrix(); bodies.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, y + h + 0.028, z); dummy.scale.set(0.012, 0.03, 0.012); dummy.updateMatrix(); flames.setMatrixAt(i, dummy.matrix);
    ctx.glow(new THREE.Vector3(x, y + h + 0.03, z), 0xff7a1a, 0.5, 0.85);
  });
  bodies.castShadow = bodies.receiveShadow = true; scene.add(bodies, flames);

  clusters.forEach((c) => {
    ctx.fx.decal(new THREE.Vector3(c.x, c.y + 0.03, c.z), 0.9 + 0.25 * c.n, Math.min(0.8, 0.3 + 0.07 * c.n));
    if (c.g.type !== 'slab') {
      const off = c.g.front * c.g.s + 0.012;
      ctx.fx.decal(new THREE.Vector3(c.g.x + Math.sin(c.g.ry) * off, hgt(c.g.x, c.g.z) + 0.25 * c.g.s, c.g.z + Math.cos(c.g.ry) * off), 0.9 * c.g.s + 0.1 * c.n, Math.min(0.55, 0.2 + 0.05 * c.n), true, c.g.ry);
    }
    ctx.fx.emitter(new THREE.Vector3(c.x, c.y + 0.3, c.z), 0xff8a35, 0.22 + 0.06 * c.n, 3.4);
  });
  return { count: graves.length, candles: pts.length };
}
