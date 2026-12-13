// The memorial chapel at the end of the path (you can walk inside), its plaza,
// two hooded mourner statues, and the Keeper of the Ledger statue holding a tablet
// with CoinGecko's official logo (public/brand/coingecko.jpg) as a tribute.
import * as THREE from 'three';
import { fmtUsd } from './format.js';

// Chapel placement shared with the rest of the world (floor heights, exclusions)
export const CHAPEL = { x: 3, z: -37, rot: -0.2, FY: 0.6, HW: 4.5, HD: 8.5 };

export function chapelLocal(x, z) {
  const dx = x - CHAPEL.x, dz = z - CHAPEL.z, c = Math.cos(CHAPEL.rot), s = Math.sin(CHAPEL.rot);
  return [dx * c - dz * s, dx * s + dz * c];
}
// true inside the chapel footprint, its steps or its plaza (+margin)
export function inChapelArea(x, z, m = 0) {
  const [lx, lz] = chapelLocal(x, z);
  return (Math.abs(lx) < CHAPEL.HW + 0.6 + m && lz > -CHAPEL.HD - 0.8 - m && lz < 15.5 + m) || Math.hypot(lx - 6.4, lz - 10.6) < 1.6 + m;
}

export function buildChapel(ctx, graves, survivors = []) {
  const { scene, R, T, mats, hgt } = ctx;
  const baseY = hgt(CHAPEL.x, CHAPEL.z), FY = CHAPEL.FY;
  const G = new THREE.Group(); G.position.set(CHAPEL.x, baseY, CHAPEL.z); G.rotation.y = CHAPEL.rot; scene.add(G);
  G.updateMatrixWorld();
  const W = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(G.matrixWorld);
  const add = (geo, mat, x, y, z, ry = 0, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = shadow; m.receiveShadow = true; G.add(m); return m; };
  // box with UVs scaled to its real size so textures keep a constant density (tile = metres per texture repeat)
  const uvBox = (w, h, d, tile) => {
    const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile); }
    return geo;
  };
  const box = (w, h, d, mat, x, y, z, ry, shadow) => add(uvBox(w, h, d, mat.userData.tile || 3), mat, x, y, z, ry, shadow);
  const collideBox = (lx, lz, hw, hd) => { const c = W(lx, 0, lz); ctx.fx.collideBox(c.x, c.z, hw, hd, CHAPEL.rot); };

  // ---------- materials ----------
  const stone = new THREE.MeshStandardMaterial({ color: 0xb0aca4, roughness: 0.88, map: T.ashlar.map, normalMap: T.ashlar.normal, normalScale: new THREE.Vector2(1.1, 1.1), envMapIntensity: 0.45 });
  stone.userData.tile = 4.2;
  const trim = new THREE.MeshStandardMaterial({ color: 0xbdb6a6, roughness: 0.75, map: T.stoneMap('#aaa496'), normalMap: T.stoneNormal, normalScale: new THREE.Vector2(0.45, 0.45), envMapIntensity: 0.6 });
  trim.userData.tile = 2.5;
  const slate = new THREE.MeshStandardMaterial({ color: 0x23262f, roughness: 0.55, envMapIntensity: 0.9 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a2417, roughness: 0.6, map: T.canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#5a3a25'; g.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { g.strokeStyle = `rgba(${30 + R() * 30 | 0},${18 + R() * 15 | 0},10,${0.25 + R() * 0.35})`; g.lineWidth = 1 + R() * 2; g.beginPath(); const y = R() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (R() - 0.5) * 12, w * 0.6, y + (R() - 0.5) * 12, w, y + (R() - 0.5) * 8); g.stroke(); } }) });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.32, metalness: 0.9, envMapIntensity: 1.2 });
  const floorMat = new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0.05, envMapIntensity: 0.8, map: T.canvasTex(512, 512, (g, w, h) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = (x + y) % 2 ? 18 + R() * 8 : 34 + R() * 10; g.fillStyle = `rgb(${v},${v},${v + 6})`; g.fillRect(x * 64, y * 64, 64, 64); }
    for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(200,200,215,${0.03 + R() * 0.05})`; g.lineWidth = 1; g.beginPath(); let px = R() * w, py = R() * h; g.moveTo(px, py); for (let k = 0; k < 6; k++) { px += (R() - 0.5) * 60; py += (R() - 0.5) * 60; g.lineTo(px, py); } g.stroke(); }
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 2; for (let k = 0; k <= 8; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 64); g.lineTo(w, k * 64); g.stroke(); }
  }) });
  floorMat.map.repeat.set(2.2, 4);
  const ledPurple = new THREE.MeshBasicMaterial({ color: 0xa070ff });

  // stained glass: original leaded-glass mosaic in purple / teal / amber
  // the Solana logo (public/brand/solana.jpg, the official file) is set into every window and banner as a medallion
  const logoTargets = [];
  const solanaLogo = new Image();
  const drawLogo = ({ tex, cx, cy, size, frame }) => {
    const g = tex.image.getContext('2d');
    g.save(); g.beginPath(); g.arc(cx, cy, size / 2, 0, Math.PI * 2); g.closePath();
    g.fillStyle = '#000'; g.fill(); g.clip(); g.drawImage(solanaLogo, cx - size / 2, cy - size / 2, size, size); g.restore();
    g.lineWidth = Math.max(3, size * 0.05); g.strokeStyle = frame; g.beginPath(); g.arc(cx, cy, size / 2, 0, Math.PI * 2); g.stroke();
    tex.needsUpdate = true;
  };
  solanaLogo.onload = () => logoTargets.forEach(drawLogo);
  solanaLogo.src = '/brand/solana.jpg';
  const withLogo = (tex, cx, cy, size, frame = '#0a0612') => { const t = { tex, cx, cy, size, frame }; logoTargets.push(t); if (solanaLogo.complete && solanaLogo.naturalWidth) drawLogo(t); return tex; };
  const glassTex = (w, h, rose) => { const tex = makeGlass(w, h, rose); return withLogo(tex, w / 2, rose ? h / 2 : h * 0.55, rose ? w * 0.36 : w * 0.62); };
  const makeGlass = (w, h, rose) => T.canvasTex(w, h, (g) => {
    g.fillStyle = '#0a0612'; g.fillRect(0, 0, w, h);
    const pal = ['#6c2bd9', '#8e4dff', '#4b1ca8', '#19b8a6', '#2a7fd4', '#d9a441', '#b03a8c', '#3a1f7a'];
    const cx = w / 2, cy = h / 2;
    for (let i = 0; i < (rose ? 900 : 700); i++) {
      let x, y;
      if (rose) { const a = R() * Math.PI * 2, r = Math.sqrt(R()) * w * 0.48; x = cx + Math.cos(a) * r; y = cy + Math.sin(a) * r; }
      else { x = R() * w; y = R() * h; }
      const s = 6 + R() * (rose ? 16 : 22);
      g.fillStyle = pal[(R() * pal.length) | 0]; g.globalAlpha = 0.85;
      g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * 0.8, y + s * 0.3); g.lineTo(x - s * 0.6, y + s * 0.7); g.closePath(); g.fill();
    }
    g.globalAlpha = 1; g.strokeStyle = 'rgba(8,6,10,0.9)'; g.lineWidth = rose ? 3 : 4;
    if (rose) { for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * w, cy + Math.sin(a) * w); g.stroke(); } [0.18, 0.34, 0.48].forEach((r) => { g.beginPath(); g.arc(cx, cy, w * r, 0, 7); g.stroke(); }); }
    else { for (let y = 0; y < h; y += h / 9) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke(); }
  });
  const glassMat = (w, h, rose) => new THREE.MeshBasicMaterial({ map: glassTex(w, h, rose), side: THREE.DoubleSide, color: 0xd8c8ff });
  const gothicShape = (w, h) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h - w * 0.75); s.quadraticCurveTo(-w / 2, h - w * 0.08, 0, h); s.quadraticCurveTo(w / 2, h - w * 0.08, w / 2, h - w * 0.75); s.lineTo(w / 2, 0); s.lineTo(-w / 2, 0); return s; };
  const gothicGeo = (w, h) => { const geo = new THREE.ShapeGeometry(gothicShape(w, h), 16); const uv = geo.attributes.uv, p = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h); return geo; };
  const archCurve = (w, h, y0) => { const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24; const side = t < 0.5 ? -1 : 1, k = t < 0.5 ? t * 2 : (1 - t) * 2; const x = side * (w / 2) * (1 - Math.pow(k, 2.2)); const y = y0 + (h - w * 0.75) + (w * 0.75) * Math.sin(k * Math.PI / 2); pts.push(new THREE.Vector3(x, y, 0)); } pts.unshift(new THREE.Vector3(-w / 2, y0, 0)); pts.push(new THREE.Vector3(w / 2, y0, 0)); return new THREE.CatmullRomCurve3(pts); };

  const HW = CHAPEL.HW, HD = CHAPEL.HD, WH = 7, T2 = 0.5;
  // ---------- floor & walls ----------
  box(HW * 2 + 0.6, FY + 0.6, HD * 2 + 0.6, stone, 0, (FY - 0.6) / 2, 0, 0, false);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 - 0.5, HD * 2 - 0.5), floorMat); fl.rotation.x = -Math.PI / 2; fl.position.set(0, FY + 0.005, 0); fl.receiveShadow = true; G.add(fl);
  box(T2, WH, HD * 2, stone, -HW + T2 / 2, FY + WH / 2, 0); box(T2, WH, HD * 2, stone, HW - T2 / 2, FY + WH / 2, 0);
  box(HW * 2, WH, T2, stone, 0, FY + WH / 2, -HD + T2 / 2);
  const DW = 2.4, DH = 4.3;
  box(HW - DW / 2, WH, T2 + 0.2, stone, -(HW + DW / 2) / 2, FY + WH / 2, HD - 0.35); box(HW - DW / 2, WH, T2 + 0.2, stone, (HW + DW / 2) / 2, FY + WH / 2, HD - 0.35);
  box(DW, WH - DH, T2 + 0.2, stone, 0, FY + DH + (WH - DH) / 2, HD - 0.35);
  collideBox(-HW + 0.25, 0, 0.3, HD); collideBox(HW - 0.25, 0, 0.3, HD); collideBox(0, -HD + 0.25, HW, 0.3);
  collideBox(-(HW + DW / 2) / 2, HD - 0.35, (HW - DW / 2) / 2, 0.35); collideBox((HW + DW / 2) / 2, HD - 0.35, (HW - DW / 2) / 2, 0.35);

  // gables + roof
  const gab = new THREE.Shape(); gab.moveTo(-HW, 0); gab.lineTo(0, 4.6); gab.lineTo(HW, 0); gab.lineTo(-HW, 0);
  const gabGeo = new THREE.ExtrudeGeometry(gab, { depth: T2 + 0.2, bevelEnabled: false });
  add(gabGeo, stone, 0, FY + WH, HD - 0.7); add(gabGeo, stone, 0, FY + WH, -HD);
  const slopeLen = Math.hypot(HW + 0.4, 4.6), ang = Math.atan2(4.6, HW);
  [-1, 1].forEach((s) => { const r = box(slopeLen, 0.3, HD * 2 + 0.6, slate, s * (HW / 2), FY + WH + 2.3 + 0.15, 0); r.rotation.z = -s * ang; });
  // interior ribs (pointed arches) and columns
  for (const lz of [-6, -2, 2, 6]) {
    const rib = new THREE.Mesh(new THREE.TubeGeometry(archCurve(HW * 2 - 1.0, 4.2, FY + 5.2), 40, 0.14, 8, false), trim); rib.position.z = lz; G.add(rib);
    [-1, 1].forEach((s) => { add(new THREE.CylinderGeometry(0.22, 0.28, 5.3, 14), trim, s * (HW - 0.55), FY + 2.65, lz); collideBox(s * (HW - 0.55), lz, 0.3, 0.3); });
  }

  // ---------- windows ----------
  for (const lz of [-4, 0, 4]) [-1, 1].forEach((s) => {
    const geo = gothicGeo(1.25, 3.4), m = glassMat(128, 340, false);
    const inner = new THREE.Mesh(geo, m); inner.position.set(s * (HW - T2 - 0.01), FY + 3.0, lz); inner.rotation.y = -s * Math.PI / 2; G.add(inner);
    const outer = new THREE.Mesh(geo, m); outer.position.set(s * (HW + 0.01), FY + 3.0, lz); outer.rotation.y = s * Math.PI / 2; G.add(outer);
    const fr = new THREE.Mesh(new THREE.TubeGeometry(archCurve(1.25, 3.4, 0), 30, 0.06, 6, false), trim); fr.position.copy(inner.position); fr.rotation.y = inner.rotation.y; G.add(fr);
    ctx.glow(W(s * (HW - 0.9), FY + 4.4, lz), 0x8a5cff, 1.4, 0.25);
  });
  { // big window behind the altar
    const geo = gothicGeo(2.8, 5.6), m = glassMat(256, 512, false);
    const w = new THREE.Mesh(geo, m); w.position.set(0, FY + 2.2, -HD + T2 + 0.01); G.add(w);
    const wo = new THREE.Mesh(geo, m); wo.position.set(0, FY + 2.2, -HD - 0.01); wo.rotation.y = Math.PI; G.add(wo);
    const fr = new THREE.Mesh(new THREE.TubeGeometry(archCurve(2.8, 5.6, 0), 40, 0.09, 8, false), trim); fr.position.copy(w.position); G.add(fr);
    ctx.glow(W(0, FY + 4.5, -HD + 1.2), 0x9a6cff, 3.5, 0.35);
    ctx.fx.emitter(W(0, FY + 3, -HD + 1.5), 0x8a5cff, 1.4, 8, false);
  }

  // ---------- facade ----------
  const FZ = HD + 0.02;
  // portal: layered pointed archivolts and the glow from inside
  [0, 0.22, 0.44].forEach((o, i) => { const t = new THREE.Mesh(new THREE.TubeGeometry(archCurve(DW + o * 2, DH + o * 1.1, 0), 40, 0.1 - i * 0.015, 8, false), trim); t.position.set(0, FY, FZ + 0.05 + i * 0.06); G.add(t); });
  [-1, 1].forEach((s) => { const leaf = box(DW / 2, DH - 0.4, 0.08, wood, 0, FY + (DH - 0.4) / 2, 0); leaf.geometry.translate(-s * DW / 4, 0, 0); leaf.position.set(s * DW / 2, FY + (DH - 0.4) / 2, FZ + 0.1); leaf.rotation.y = s * 1.15; });
  // rose window
  const rose = new THREE.Mesh(new THREE.CircleGeometry(1.35, 48), new THREE.MeshBasicMaterial({ map: glassTex(512, 512, true), side: THREE.DoubleSide, color: 0xe0d0ff }));
  rose.position.set(0, FY + 6.0, FZ + 0.06); G.add(rose);
  const roseIn = rose.clone(); roseIn.position.z = HD - 0.71; roseIn.rotation.y = Math.PI; G.add(roseIn);
  const rf = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.12, 10, 48), trim); rf.position.copy(rose.position); G.add(rf);
  ctx.glow(W(0, FY + 6.0, FZ + 0.5), 0x9a5cff, 4.2, 0.4);
  // facade lancets
  [-1, 1].forEach((s) => { const geo = gothicGeo(0.9, 2.8); const m = new THREE.Mesh(geo, glassMat(128, 320, false)); m.position.set(s * 2.75, FY + 2.0, FZ + 0.06); G.add(m); const fr = new THREE.Mesh(new THREE.TubeGeometry(archCurve(0.9, 2.8, 0), 30, 0.06, 6, false), trim); fr.position.copy(m.position); G.add(fr); });
  // buttresses with pinnacles, gable cross, bell spire
  [-1, 1].forEach((s) => {
    box(0.9, 7.6, 1.0, stone, s * (HW + 0.25), FY + 3.8, HD); box(0.7, 2.2, 0.8, stone, s * (HW + 0.25), FY + 8.6, HD);
    const p = add(new THREE.ConeGeometry(0.5, 2.4, 4), stone, s * (HW + 0.25), FY + 10.9, HD); p.rotation.y = Math.PI / 4;
    collideBox(s * (HW + 0.25), HD, 0.5, 0.55);
    // banner
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 2.6), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9, map: T.canvasTex(144, 520, (g, w, h) => {
      g.fillStyle = '#2a0f55'; g.fillRect(0, 0, w, h); g.fillStyle = '#1a0838'; g.fillRect(0, 0, w, 18);
      g.strokeStyle = '#c8a050'; g.lineWidth = 4; g.strokeRect(8, 22, w - 16, h - 60);
      g.beginPath(); g.moveTo(8, h - 38); g.lineTo(w / 2, h); g.lineTo(w - 8, h - 38); g.fill();
    }) }));
    withLogo(ban.material.map, 72, 210, 104, '#c8a050');
    ban.position.set(s * (HW + 0.25), FY + 4.2, HD + 0.52); G.add(ban);
  });
  { const c1 = box(0.12, 1.1, 0.12, trim, 0, FY + WH + 5.1, HD - 0.4); const c2 = box(0.6, 0.12, 0.12, trim, 0, FY + WH + 5.3, HD - 0.4); }
  box(1.6, 3.2, 1.6, stone, 0, FY + WH + 4.0, -HD + 3);
  { const sp = add(new THREE.ConeGeometry(1.15, 5.5, 4), slate, 0, FY + WH + 8.35, -HD + 3); sp.rotation.y = Math.PI / 4; box(0.1, 1.0, 0.1, gold, 0, FY + WH + 11.6, -HD + 3); box(0.5, 0.1, 0.1, gold, 0, FY + WH + 11.7, -HD + 3); }
  // steps with purple LED edges, purple uplights on the facade
  for (let k = 0; k < 4; k++) {
    const depth = (4 - k) * 0.55, h = FY * (k + 1) / 4;
    box(4.4 - k * 0.2, h + 0.3, depth, trim, 0, (h - 0.3) / 2, HD + depth / 2, 0, false);
    const led = box(4.4 - k * 0.2, 0.025, 0.025, ledPurple, 0, h - 0.03, HD + depth + 0.005, 0, false);
  }
  [-1, 1].forEach((s) => {
    ctx.fx.emitter(W(s * 3.2, 0.4, HD + 1.2), 0x8a4dff, 3.2, 11, false);
    ctx.glow(W(s * 3.2, 0.35, HD + 0.9), 0x8a4dff, 1.2, 0.5);
    ctx.fx.decal(W(s * 2.6, FY * 0.5, HD + 0.02), 3.2, 0.45, true, CHAPEL.rot);
  });
  ctx.fx.emitter(W(0, FY + 1.6, HD - 1.2), 0xffa050, 1.4, 7);

  // plaza (cobbles) in front of the steps, linking to the path
  const pl = new THREE.PlaneGeometry(11, 6.6); pl.rotateX(-Math.PI / 2);
  { const u = pl.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 11 / 3.2, u.getY(i) * 6.6 / 3.2); }
  let maxH = -1; for (let lx = -5.5; lx <= 5.5; lx += 1) for (let lz = HD + 2; lz <= HD + 8.6; lz += 1) { const p = W(lx, 0, lz); maxH = Math.max(maxH, hgt(p.x, p.z)); }
  const plaza = new THREE.Mesh(pl, mats.cobble); plaza.position.set(0, maxH - baseY + 0.03, HD + 5.3); plaza.receiveShadow = true; G.add(plaza);
  CHAPEL.plazaY = maxH + 0.03;

  // candles on the steps and by the door
  const cand = (lx, ly, lz, h, light) => { const p = W(lx, 0, lz); ctx.candle(p.x, p.z, h, 0.05, light, baseY + ly); };
  [[-1.9, FY, HD + 0.25, 0.3, true], [-1.6, FY, HD + 0.35, 0.18], [1.8, FY, HD + 0.3, 0.26, true], [1.55, FY, HD + 0.2, 0.15],
    [-2.0, FY * 0.5, HD + 1.3, 0.22], [2.05, FY * 0.5, HD + 1.35, 0.2], [-2.1, FY * 0.25, HD + 1.9, 0.14], [2.15, FY * 0.25, HD + 1.85, 0.24]].forEach((c) => cand(...c));

  // ---------- interior: pews, altar, portraits ----------
  for (let i = 0; i < 7; i++) {
    const lz = 4.6 - i * 1.45;
    [-1, 1].forEach((s) => {
      const cx = s * 2.15;
      box(2.9, 0.08, 0.46, wood, cx, FY + 0.46, lz); box(2.9, 0.62, 0.07, wood, cx, FY + 0.78, lz + 0.24);
      box(0.08, 0.9, 0.55, wood, cx - 1.45, FY + 0.45, lz + 0.05); box(0.08, 0.9, 0.55, wood, cx + 1.45, FY + 0.45, lz + 0.05);
      collideBox(cx, lz + 0.05, 1.5, 0.32);
    });
  }
  // altar
  box(5.2, 0.3, 2.6, trim, 0, FY + 0.15, -HD + 2.2);
  const altarFace = T.canvasTex(512, 220, (g, w, h) => {
    g.fillStyle = '#3c3a37'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c8a050'; g.lineWidth = 6; g.strokeRect(14, 14, w - 28, h - 28);
    g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,0.5)'; g.font = 'bold 46px Georgia, serif'; g.fillText('IN MEMORIAM', w / 2 + 2, 92);
    g.fillStyle = '#d8bd7a'; g.fillText('IN MEMORIAM', w / 2, 90); g.font = '30px Georgia, serif'; g.fillText('SOLANA MEMECOINS', w / 2, 140); g.font = 'italic 24px Georgia, serif'; g.fillStyle = '#a89060'; g.fillText('2021 – forever', w / 2, 182);
  });
  const altar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 1.0), [stone, stone, trim, stone, new THREE.MeshStandardMaterial({ map: altarFace, roughness: 0.6 }), stone]);
  altar.position.set(0, FY + 0.3 + 0.55, -HD + 2.2); altar.castShadow = altar.receiveShadow = true; G.add(altar);
  collideBox(0, -HD + 2.2, 2.6, 1.3);
  for (let i = 0; i < 9; i++) { const lx = -1.2 + i * 0.3; cand(lx, FY + 1.4, -HD + 2.2 + (i % 2 ? 0.2 : -0.15), 0.12 + R() * 0.25, i % 3 === 0); }
  [-1, 1].forEach((s) => { // tall candlesticks + purple flowers
    box(0.08, 1.4, 0.08, gold, s * 1.9, FY + 0.3 + 0.7, -HD + 2.6); cand(s * 1.9, FY + 1.7, -HD + 2.6, 0.3, true);
    const fl = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0x7a3cc8, roughness: 0.6 }), 60), d = new THREE.Object3D();
    for (let i = 0; i < 60; i++) { d.position.set(s * 2.45 + (R() - 0.5) * 0.6, FY + 0.5 + R() * 0.7, -HD + 2.2 + (R() - 0.5) * 0.6); const k = 0.6 + R() * 0.8; d.scale.set(k, k, k); d.updateMatrix(); fl.setMatrixAt(i, d.matrix); }
    fl.position.set(0, 0, 0); G.add(fl); box(0.5, 0.5, 0.5, stone, s * 2.45, FY + 0.25, -HD + 2.2);
  });

  // portraits: the survivors (best-performing Solana tokens, 10x+ since launch), SOL in the place of honour.
  // Without survivor data (older graves.json) it falls back to the most famous dead tokens.
  const hall = survivors.length ? survivors : graves.filter((g) => g.famous).slice(0, 10);
  const famous = hall.slice(0, 11);
  CHAPEL.portraits = [];
  const spots = [];
  for (const lz of [-4, 0, 4]) [-1, 1].forEach((s) => spots.push({ x: s * (HW - T2 - 0.02), z: lz + (s < 0 ? 0 : 0), ry: -s * Math.PI / 2, y: FY + 1.55 }));
  spots.unshift({ x: 0, z: -HD + 1.15, ry: 0, y: FY + 2.75, big: true }); // centrepiece on a gold stand behind the altar: SOL
  [-1, 1].forEach((s) => spots.push({ x: s * 3.0, z: -HD + T2 + 0.02, ry: 0, y: FY + 2.2 }));
  [-1, 1].forEach((s) => spots.push({ x: s * 3.05, z: HD - 0.86, ry: Math.PI, y: FY + 2.2 }));
  const frameShape = (() => { const o = new THREE.Shape(); o.moveTo(-0.6, -0.75); o.lineTo(0.6, -0.75); o.lineTo(0.6, 0.55); o.quadraticCurveTo(0.6, 0.85, 0, 0.95); o.quadraticCurveTo(-0.6, 0.85, -0.6, 0.55); o.lineTo(-0.6, -0.75);
    const hole = new THREE.Path(); hole.moveTo(-0.47, -0.62); hole.lineTo(0.47, -0.62); hole.lineTo(0.47, 0.5); hole.quadraticCurveTo(0.47, 0.73, 0, 0.81); hole.quadraticCurveTo(-0.47, 0.73, -0.47, 0.5); hole.lineTo(-0.47, -0.62); o.holes.push(hole); return o; })();
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
  const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
  famous.forEach((g, i) => {
    const sp = spots[i]; if (!sp) return;
    const P = new THREE.Group(); P.position.set(sp.x, sp.y, sp.z); P.rotation.y = sp.ry; if (sp.big) { P.scale.setScalar(1.3); box(0.08, 1.5, 0.08, gold, sp.x, FY + 0.3 + 0.75, sp.z - 0.05); } G.add(P);
    const live = g.multiple != null || g.legend;
    P.add(new THREE.Mesh(frameGeo, gold));
    const back = new THREE.Mesh(new THREE.ShapeGeometry(frameShape), new THREE.MeshStandardMaterial({ color: 0x120a1e, roughness: 0.8 })); back.position.z = -0.005; P.add(back);
    const fallback = T.canvasTex(256, 256, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2); gr.addColorStop(0, '#3b1a6a'); gr.addColorStop(1, '#120a1e'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.fillStyle = '#d8bd7a'; c.textAlign = 'center'; c.font = `bold ${g.symbol.length > 8 ? 34 : 46}px Georgia, serif`; c.fillText(g.symbol, w / 2, h / 2 + 14); });
    const imgMat = new THREE.MeshStandardMaterial({ map: fallback, roughness: 0.55, emissive: 0xffffff, emissiveMap: fallback, emissiveIntensity: 0.12 });
    const img = new THREE.Mesh(new THREE.CircleGeometry(0.4, 48), imgMat); img.position.set(0, 0.12, 0.04); P.add(img);
    if (g.image) loader.load(g.image, (tex) => { tex.encoding = THREE.sRGBEncoding; imgMat.map = tex; imgMat.emissiveMap = tex; imgMat.needsUpdate = true; }, undefined, () => {});
    const plaque = T.canvasTex(384, 96, (c, w, h) => {
      c.fillStyle = '#2b2416'; c.fillRect(0, 0, w, h); c.strokeStyle = '#c8a050'; c.lineWidth = 4; c.strokeRect(4, 4, w - 8, h - 8); c.textAlign = 'center';
      c.fillStyle = '#e6cf8f'; c.font = 'bold 30px Georgia, serif'; c.fillText(live && g.multiple >= 1.5 ? `${g.symbol}  ▲ ${g.multiple >= 100 ? Math.round(g.multiple) : g.multiple}x` : g.symbol, w / 2, 40);
      c.font = '20px Georgia, serif'; c.fillStyle = live ? '#8fd48a' : '#b9a272';
      c.fillText(live ? `${g.launchDate ? `since ${g.launchDate.slice(0, 4)} · ` : ''}mcap ${fmtUsd(g.marketCapUsd)}` : `peak ${fmtUsd(g.peakMarketCapUsd)} · -${Math.round(g.drawdownPct ?? 99)}% · ${g.status === 'zombie' ? 'zombie' : 'dead'}`, w / 2, 74);
    });
    const pq = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.24), new THREE.MeshStandardMaterial({ map: plaque, roughness: 0.4, metalness: 0.3 })); pq.position.set(0, -0.62, 0.075); P.add(pq);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.22), gold); shelf.position.set(0, -0.86, 0.11); P.add(shelf);
    P.updateMatrixWorld();
    (CHAPEL.portraits ||= []).push({ g, pos: new THREE.Vector3(0, 0.1, 0).applyMatrix4(P.matrixWorld), normal: new THREE.Vector3(0, 0, 1).applyQuaternion(P.getWorldQuaternion(new THREE.Quaternion())), big: !!sp.big });
    [-0.22, 0.2].forEach((ox, k) => { const p = new THREE.Vector3(ox, -0.835, 0.13).applyMatrix4(P.matrixWorld); ctx.candle(p.x, p.z, 0.12 + k * 0.05, 0.035, k === 0, p.y); });
    ctx.fx.decal(new THREE.Vector3(0, 0, 0.03).applyMatrix4(P.matrixWorld), 1.6, 0.22, true, CHAPEL.rot + sp.ry);
  });

  // ---------- statues ----------
  const statueStone = new THREE.MeshStandardMaterial({ color: 0x9a9a92, roughness: 0.9, map: T.stoneMap('#86887c'), normalMap: T.stoneNormal, normalScale: new THREE.Vector2(1.0, 1.0), envMapIntensity: 0.4 });
  // a robed, hooded figure (about 1.9 m) built from a lathed robe, sleeves, hands and a deep hood
  const robe = () => {
    const prof = [[0.5, 0], [0.47, 0.08], [0.4, 0.45], [0.34, 0.85], [0.31, 1.15], [0.33, 1.38], [0.38, 1.52], [0.36, 1.6], [0.2, 1.66], [0.0, 1.68]];
    const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 56); const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), low = Math.max(0, 1 - y / 1.4);
      const k = 1 + 0.07 * Math.sin(a * 11 + y * 1.5) * low + 0.025 * Math.sin(a * 27) * low;
      p.setX(i, x * k); p.setZ(i, z * k * 0.78);
    }
    geo.computeVertexNormals(); return geo;
  };
  const figure = (parent, scale, mat, pose) => {
    const F = new THREE.Group(); F.scale.setScalar(scale); parent.add(F);
    const m = (geo, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; F.add(o); return o; };
    m(robe(), 0, 0, 0);
    // hood: an outer shell open at the front + a dark void for the face
    const hood = m(new THREE.SphereGeometry(0.24, 28, 20, Math.PI * 0.62, Math.PI * 1.76), 0, 1.86, -0.02); hood.scale.set(1.0, 1.22, 1.18); hood.rotation.y = 0;
    const back = m(new THREE.ConeGeometry(0.2, 0.32, 16), 0, 2.02, -0.16); back.rotation.x = -0.9;
    const drape = m(new THREE.CylinderGeometry(0.2, 0.36, 0.3, 24, 1, true), 0, 1.66, -0.02); drape.scale.z = 0.85;
    const voidFace = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshBasicMaterial({ color: 0x020203 })); voidFace.position.set(0, 1.84, 0.07); voidFace.scale.set(1, 1.2, 0.7); F.add(voidFace);
    const sleeve = (from, to, r0, r1) => {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), d = b.clone().sub(a);
      const s = m(new THREE.CylinderGeometry(r1, r0, d.length(), 14), 0, 0, 0); s.position.copy(a).add(b).multiplyScalar(0.5); s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return s;
    };
    const hand = (p) => { const h = m(new THREE.SphereGeometry(0.06, 12, 10), p[0], p[1], p[2]); h.scale.set(1, 1.2, 0.8); return h; };
    if (pose === 'mourn') {
      sleeve([0.32, 1.5, 0.02], [0.08, 1.12, 0.24], 0.1, 0.13); sleeve([-0.32, 1.5, 0.02], [-0.08, 1.12, 0.24], 0.1, 0.13);
      hand([0.04, 1.1, 0.3]); hand([-0.04, 1.1, 0.3]);
    }
    if (pose === 'keeper') {
      sleeve([0.32, 1.52, 0.02], [0.46, 1.95, 0.14], 0.1, 0.12); sleeve([0.46, 1.95, 0.14], [0.5, 2.25, 0.18], 0.08, 0.1); hand([0.5, 2.3, 0.18]);
      sleeve([-0.32, 1.5, 0.02], [-0.2, 1.2, 0.3], 0.1, 0.12); hand([-0.2, 1.16, 0.36]);
    }
    return F;
  };
  // hooded mourners flanking the steps
  [-1, 1].forEach((s) => {
    const p = new THREE.Group(); p.position.set(s * 2.95, 0, HD + 2.6); G.add(p);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.9), trim); ped.position.y = 0.4; ped.castShadow = true; p.add(ped);
    const f = figure(p, 0.95, statueStone, 'mourn'); f.position.y = 0.8; f.rotation.y = -s * 0.25; f.rotation.x = 0.06;
    collideBox(s * 2.95, HD + 2.6, 0.5, 0.5);
  });

  // The Keeper of the Ledger: tribute statue holding CoinGecko's official logo
  {
    const K = new THREE.Group(); K.position.set(6.4, 0, 10.6 + HD - 8.5); K.rotation.y = -0.55; G.add(K);
    const tier = (w, h, y, mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat); b.position.y = y; b.castShadow = b.receiveShadow = true; K.add(b); };
    tier(1.9, 0.35, 0.17, trim); tier(1.5, 1.25, 0.95, statueStone); tier(1.75, 0.2, 1.67, trim);
    const pedText = T.canvasTex(512, 384, (c, w, h) => { c.fillStyle = '#5d5f56'; c.fillRect(0, 0, w, h); c.textAlign = 'center'; c.fillStyle = 'rgba(0,0,0,0.55)';
      ['THE KEEPER', 'OF THE LEDGER'].forEach((t, i) => { c.font = 'bold 54px Georgia, serif'; c.fillText(t, w / 2 + 2, 110 + i * 70 + 2); });
      c.fillStyle = '#d9dccb'; ['THE KEEPER', 'OF THE LEDGER'].forEach((t, i) => { c.font = 'bold 54px Georgia, serif'; c.fillText(t, w / 2, 110 + i * 70); });
      c.font = 'italic 30px Georgia, serif'; c.fillStyle = '#b8c2a0'; c.fillText('every grave here is counted by', w / 2, 270); c.font = 'bold 34px Georgia, serif'; c.fillStyle = '#9be27a'; c.fillText('CoinGecko API', w / 2, 316); });
    const pt = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.97), new THREE.MeshStandardMaterial({ map: pedText, roughness: 0.85 })); pt.position.set(0, 0.95, 0.752); K.add(pt);
    const S = 1.25, Y = 1.77;
    const F = figure(K, S, statueStone, 'keeper'); F.position.y = Y;
    const crystal = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.09), new THREE.MeshBasicMaterial({ color: 0x8dff6a })); crystal.position.set(0.5 * S, Y + 2.56 * S, 0.18 * S); K.add(crystal);
    K.updateMatrixWorld();
    const cpos = crystal.getWorldPosition(new THREE.Vector3());
    ctx.glow(cpos, 0x6aff48, 0.7, 0.9); ctx.glow(cpos, 0x3cff2a, 2.4, 0.18);
    ctx.fx.emitter(cpos, 0x7cff60, 1.3, 6, true);
    ctx.fx.emitter(new THREE.Vector3(0, 0.25, 1.5).applyMatrix4(K.matrixWorld), 0x7cff60, 0.55, 4, false);
    // tablet held at the chest, showing the official logo file
    const tabCanvas = document.createElement('canvas'); tabCanvas.width = 512; tabCanvas.height = 640;
    const tc = tabCanvas.getContext('2d');
    const drawTablet = (logo) => {
      tc.fillStyle = '#4f5249'; tc.fillRect(0, 0, 512, 640);
      for (let i = 0; i < 4000; i++) { const v = 50 + R() * 60 | 0; tc.fillStyle = `rgba(${v},${v + 4},${v},${R() * 0.3})`; tc.fillRect(R() * 512, R() * 640, 3, 3); }
      tc.strokeStyle = '#2b2d27'; tc.lineWidth = 14; tc.strokeRect(18, 18, 476, 604);
      tc.textAlign = 'center'; tc.fillStyle = '#d6dccb'; tc.font = 'bold 52px Georgia, serif'; tc.fillText('POWERED BY', 256, 110);
      if (logo) { tc.save(); tc.beginPath(); tc.arc(256, 300, 150, 0, Math.PI * 2); tc.clip(); tc.drawImage(logo, 106, 150, 300, 300); tc.restore(); tc.lineWidth = 8; tc.strokeStyle = '#2b2d27'; tc.beginPath(); tc.arc(256, 300, 150, 0, Math.PI * 2); tc.stroke(); }
      else { tc.font = 'italic 40px Georgia, serif'; tc.fillStyle = '#b8c2a0'; tc.fillText('the ledger', 256, 290); tc.fillText('remembers', 256, 340); }
      tc.fillStyle = '#8de86a'; tc.font = 'bold 60px Georgia, serif'; tc.fillText('CoinGecko', 256, 530); tc.font = 'bold 44px Georgia, serif'; tc.fillStyle = '#d6dccb'; tc.fillText('API', 256, 585);
      tabTex.needsUpdate = true;
    };
    const tabTex = new THREE.CanvasTexture(tabCanvas); tabTex.encoding = THREE.sRGBEncoding; tabTex.anisotropy = 8;
    drawTablet(null);
    const logoImg = new Image(); logoImg.onload = () => drawTablet(logoImg); logoImg.src = '/brand/coingecko.jpg';
    const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.98, 0.1), [statueStone, statueStone, statueStone, statueStone, new THREE.MeshStandardMaterial({ map: tabTex, roughness: 0.75, emissive: 0xffffff, emissiveMap: tabTex, emissiveIntensity: 0.08 }), statueStone]);
    tablet.position.set(-0.02 * S, Y + 1.3 * S, 0.4 * S); tablet.rotation.set(-0.16, 0.08, 0); tablet.scale.setScalar(0.82); tablet.castShadow = true; K.add(tablet);
    // moss creeping up the pedestal
    const moss = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), ctx.mats.moss, 160), d = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < 160; i++) { const side = (R() * 4) | 0, t = (R() - 0.5) * 1.5, r = 0.76; const px0 = side < 2 ? (side ? r : -r) : t, pz0 = side < 2 ? t : (side === 2 ? -r : (Math.abs(t) > 0.45 ? r : -r)); d.position.set(px0, R() * R() * 0.5, pz0); d.scale.set(1 + R(), 0.4 + R() * 0.4, 1 + R()); d.updateMatrix(); moss.setMatrixAt(i, d.matrix); c.setRGB(0.12 + R() * 0.1, 0.22 + R() * 0.12, 0.06); moss.setColorAt(i, c); }
    K.add(moss);
    const kp = new THREE.Vector3().applyMatrix4(K.matrixWorld); ctx.fx.collide(kp.x, kp.z, 1.15);
    CHAPEL.keeper = kp;
  }
  return { baseY };
}

// floor height inside the chapel / on its steps / plaza (null = outside)
export function chapelFloor(x, z, hgt) {
  const [lx, lz] = chapelLocal(x, z), { HW, HD, FY } = CHAPEL, base = hgt(CHAPEL.x, CHAPEL.z);
  if (Math.abs(lx) < HW && lz > -HD && lz < HD) return base + FY;
  if (Math.abs(lx) < 2.2 && lz >= HD && lz < HD + 2.2) { const k = Math.floor((lz - HD) / 0.55); return base + FY * (4 - Math.min(3, k)) / 4; }
  if (Math.abs(lx) < 5.5 && lz >= HD + 2 && lz < HD + 8.6 && CHAPEL.plazaY != null) return CHAPEL.plazaY;
  return null;
}
