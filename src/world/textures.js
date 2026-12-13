// Procedural textures: sky, stone, cobblestones, bricks, bark, ground, glows.
// Everything is generated in code so the repo ships no image assets.
// To go further, swap these for CC0 photo-scanned textures from polyhaven.com.
import * as THREE from 'three';

export function makeTextures({ R, N }) {
  const { hsh, sm, fbm } = N;

  function canvasTex(w, h, draw, srgb = true) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  function dataTex(w, h, fn, srgb = true) {
    return canvasTex(w, h, (g) => {
      const im = g.createImageData(w, h), d = im.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4, c = fn(x, y);
        d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    }, srgb);
  }
  function normalFromHeight(H, w, h, str) {
    return dataTex(w, h, (x, y) => {
      const l = H[y * w + ((x - 1 + w) % w)], r = H[y * w + ((x + 1) % w)];
      const u = H[((y - 1 + h) % h) * w + x], d = H[((y + 1) % h) * w + x];
      const nx = (l - r) * str, ny = (d - u) * str, L = Math.hypot(nx, ny, 1);
      return [(nx / L * 0.5 + 0.5) * 255, (ny / L * 0.5 + 0.5) * 255, (1 / L * 0.5 + 0.5) * 255];
    }, false);
  }

  const glowTex = canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  });

  // ---- sky (equirectangular): gradient, moon halo, clouds, stars, mountains ----
  const SW = 2048, SH = 1024, MU = 0.2815, MV = 0.583;
  const mtn = (u) => 0.518 + 0.045 * fbm(u * 9, 3.3, 4) + 0.03 * Math.pow(Math.max(0, Math.sin(u * Math.PI * 6 + 1)), 3);
  const cloudDensity = (u, v) => {
    if (v <= 0.5) return 1;
    const n = fbm(u * 7, v * 16, 6), n2 = fbm(u * 22 + 5, v * 40, 4);
    const band = Math.min(1, Math.max(0, (v - 0.505) / 0.05)) * Math.min(1, Math.max(0, (0.93 - v) / 0.15));
    return Math.min(1, Math.max(0, (n - 0.42) / 0.22)) * band * (0.75 + 0.5 * n2);
  };
  // faint Milky Way: a tilted band of soft noise across the sky
  const milky = (u, v) => { const d = Math.abs(v - (0.78 + 0.12 * Math.sin(u * Math.PI * 2 + 1.2))); return Math.max(0, 1 - d / 0.07) * (0.4 + 0.6 * fbm(u * 30, v * 30, 4)); };
  const sky = dataTex(SW, SH, (x, y) => {
    const u = x / SW, v = 1 - y / SH;
    const du = Math.min(Math.abs(u - MU), 1 - Math.abs(u - MU)) * 2, dv = v - MV, dm = Math.hypot(du, dv);
    const hz = Math.pow(Math.min(1, Math.max(0, (v - 0.5) / 0.5)), 0.6);
    let r = 28 - 24 * hz, g = 38 - 30 * hz, b = 64 - 42 * hz;
    const halo = Math.exp(-dm / 0.06) * 0.9 + Math.exp(-dm / 0.2) * 0.35;
    r += 70 * halo; g += 82 * halo; b += 110 * halo;
    if (v > 0.55) { const mw = milky(u, v) * (1 - cloudDensity(u, v)); r += 22 * mw; g += 24 * mw; b += 34 * mw; }
    if (v > 0.5) {
      const n = fbm(u * 7, v * 16, 6), n2 = fbm(u * 22 + 5, v * 40, 4);
      const band = Math.min(1, Math.max(0, (v - 0.505) / 0.05)) * Math.min(1, Math.max(0, (0.93 - v) / 0.15));
      let dens = Math.min(1, Math.max(0, (n - 0.42) / 0.22)) * band * (0.75 + 0.5 * n2);
      const lit = Math.exp(-dm / 0.09) * 1.3 + Math.exp(-dm / 0.3) * 0.4, edge = Math.min(1, Math.max(0, (0.62 - n) / 0.2));
      const k = lit * (0.4 + edge);
      r = r * (1 - dens) + (22 + 150 * k) * dens; g = g * (1 - dens) + (28 + 160 * k) * dens; b = b * (1 - dens) + (46 + 185 * k) * dens;
    }
    const m = mtn(u);
    if (v < m && v > 0.48) {
      const rim = Math.max(0, 1 - (m - v) / 0.006) * Math.exp(-Math.abs(du) / 0.6), t = (m - v) / (m - 0.5);
      r = 18 + rim * 40 + t * 10; g = 22 + rim * 46 + t * 14; b = 38 + rim * 60 + t * 22;
      const mist = Math.max(0, 1 - (v - 0.5) / 0.03);
      r = r * (1 - mist) + 28 * mist; g = g * (1 - mist) + 36 * mist; b = b * (1 - mist) + 57 * mist;
    }
    if (v <= 0.5) { r = 28; g = 36; b = 57; }
    return [Math.min(255, r), Math.min(255, g), Math.min(255, b)];
  });
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.wrapT = THREE.ClampToEdgeWrapping;
  const moonDir = new THREE.Vector3(
    Math.cos((MU - 0.5) * 2 * Math.PI) * Math.cos((MV - 0.5) * Math.PI),
    Math.sin((MV - 0.5) * Math.PI),
    Math.sin((MU - 0.5) * 2 * Math.PI) * Math.cos((MV - 0.5) * Math.PI));

  const moon = canvasTex(512, 256, (g) => {
    g.fillStyle = '#f2efe4'; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(150,148,138,${0.15 + R() * 0.35})`; g.beginPath(); g.ellipse(R() * 512, R() * 256, 4 + R() * 46, 4 + R() * 26, R() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(120,118,110,${R() * 0.2})`; g.fillRect(R() * 512, R() * 256, 2, 2); }
  });

  // ---- weathered stone ----
  const stoneH = new Float32Array(512 * 512);
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++)
    stoneH[y * 512 + x] = fbm(x / 40, y / 40, 5) * 0.7 + (hsh(x * 3, y * 5) > 0.975 ? -0.2 * hsh(x, y) : 0) + fbm(x / 6, y / 6, 2) * 0.3;
  const stoneNormal = normalFromHeight(stoneH, 512, 512, 6);
  const stoneMap = (base) => canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40000; i++) { const v = 60 + R() * 110 | 0; g.fillStyle = `rgba(${v},${v},${v},${R() * 0.12})`; g.fillRect(R() * w, R() * h, R() * 2.5 + 0.5, R() * 2.5 + 0.5); }
    for (let i = 0; i < 80; i++) { g.fillStyle = `rgba(15,15,18,${0.05 + R() * 0.12})`; g.fillRect(R() * w, R() * h * 0.5, 2 + R() * 8, h * (0.2 + R() * 0.6)); }
    for (let i = 0; i < 90; i++) {
      g.fillStyle = R() < 0.55 ? `rgba(${130 + R() * 40 | 0},${135 + R() * 30 | 0},${100 + R() * 20 | 0},${0.25 + R() * 0.3})` : `rgba(55,72,30,${0.35 + R() * 0.35})`;
      g.beginPath(); g.arc(R() * w, R() * h, 2 + R() * 12, 0, 7); g.fill();
    }
  });

  // ---- wet cobblestones (voronoi) ----
  const CW = 1024, CN = 18, cell = CW / CN, seeds = [];
  for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) seeds.push([(i + 0.2 + R() * 0.6) * cell, (j + 0.2 + R() * 0.6) * cell, R()]);
  const cobH = new Float32Array(CW * CW), cobC = new Float32Array(CW * CW), cobE = new Float32Array(CW * CW);
  for (let y = 0; y < CW; y++) for (let x = 0; x < CW; x++) {
    const ci = Math.floor(x / cell), cj = Math.floor(y / cell); let f1 = 1e9, f2 = 1e9, id = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = (ci + di + CN) % CN, jj = (cj + dj + CN) % CN, s = seeds[jj * CN + ii];
      const d = Math.hypot(x - (s[0] + (ci + di - ii) * cell), y - (s[1] + (cj + dj - jj) * cell));
      if (d < f1) { f2 = f1; f1 = d; id = jj * CN + ii; } else if (d < f2) f2 = d;
    }
    const k = y * CW + x, e = f2 - f1; cobE[k] = e; cobC[k] = seeds[id][2];
    cobH[k] = sm(Math.min(1, e / (cell * 0.32))) * (0.75 + 0.25 * seeds[id][2]) + fbm(x / 25, y / 25, 3) * 0.25;
  }
  const cobble = {
    map: dataTex(CW, CW, (x, y) => {
      const k = y * CW + x, e = cobE[k], c = cobC[k], n = fbm(x / 18, y / 18, 3);
      if (e < 5) return fbm(x / 9, y / 9, 2) > 0.55 ? [34, 44, 20] : [26, 23, 20];
      const b = 52 + c * 48 + n * 36; return [b * 1.02, b * 0.98, b * 0.93];
    }),
    rough: dataTex(CW, CW, (x, y) => {
      const k = y * CW + x, wet = fbm(x / 90 + 3, y / 90, 3), r = cobE[k] < 5 ? 0.85 : 0.42 + 0.28 * (1 - wet); // damp sheen, not black mirror puddles
      return [r * 255, r * 255, r * 255];
    }, false),
    normal: normalFromHeight(cobH, CW, CW, 9),
  };

  // ---- bricks ----
  const BW = 512, brH = new Float32Array(BW * BW);
  const brickMap = dataTex(BW, BW, (x, y) => {
    const row = Math.floor(y / 32), off = (row % 2) * 32, bx = Math.floor((x + off) / 64);
    const lx = (x + off) % 64, ly = y % 32, mortar = lx < 4 || ly < 4, k = y * BW + x;
    brH[k] = mortar ? 0 : Math.min(1, Math.min(lx - 4, 64 - lx, ly - 4, 32 - ly) / 4) * 0.8 + fbm(x / 10, y / 10, 2) * 0.2;
    if (mortar) return [52, 50, 46];
    const b = 75 + hsh(bx * 7 + row, row * 3 + bx) * 45 + fbm(x / 8, y / 8, 3) * 35; return [b, b * 0.97, b * 0.92];
  });
  const brick = { map: brickMap, normal: normalFromHeight(brH, BW, BW, 5) };

  // ---- ground, bark, mist, bats ----
  const ground = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#1f2117'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = R() < 0.5 ? `rgba(48,38,26,${0.2 + R() * 0.3})` : `rgba(36,50,26,${0.2 + R() * 0.3})`; g.beginPath(); g.arc(R() * w, R() * h, 8 + R() * 40, 0, 7); g.fill(); }
    for (let i = 0; i < 60000; i++) { const c = R(); g.fillStyle = c < 0.4 ? `rgba(60,76,38,${R() * 0.5})` : c < 0.7 ? `rgba(80,64,40,${R() * 0.4})` : `rgba(12,12,8,${R() * 0.5})`; g.fillRect(R() * w, R() * h, R() * 2 + 0.5, R() * 4 + 1); }
  });
  const bark = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#1b1712'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const x = R() * w; g.strokeStyle = `rgba(${R() < 0.5 ? 6 : 48},${R() < 0.5 ? 5 : 42},${R() < 0.5 ? 4 : 34},${0.4 + R() * 0.5})`; g.lineWidth = 1 + R() * 3;
      g.beginPath(); g.moveTo(x, 0); let y = 0, xx = x; while (y < h) { y += 10 + R() * 30; xx += (R() - 0.5) * 6; g.lineTo(xx, y); } g.stroke();
    }
  });
  // drifting mist wisp: soft fbm noise, stretched wide, faded at the edges
  const mist = canvasTex(512, 160, (g, w, h) => {
    const im = g.createImageData(w, h), d = im.data, ox = R() * 100;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h, o = (y * w + x) * 4;
      const edge = Math.sin(Math.PI * u) * Math.pow(Math.sin(Math.PI * v), 1.6);
      const n = fbm(u * 5 + ox, v * 2.2, 5), wisp = Math.max(0, n - 0.38) * 2.2;
      d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.min(255, 255 * edge * wisp * 0.9);
    }
    g.putImageData(im, 0, 0);
  });
  const bat = canvasTex(64, 32, (g) => {
    g.fillStyle = '#050508'; g.beginPath(); g.moveTo(32, 14); g.quadraticCurveTo(20, 2, 2, 8); g.quadraticCurveTo(10, 12, 8, 20); g.quadraticCurveTo(18, 14, 26, 22); g.lineTo(32, 18); g.lineTo(38, 22); g.quadraticCurveTo(46, 14, 56, 20); g.quadraticCurveTo(54, 12, 62, 8); g.quadraticCurveTo(44, 2, 32, 14); g.fill();
  });

  // ashlar masonry (cut stone blocks) for the chapel
  const AW = 1024, ahH = new Float32Array(AW * AW), rowH = 64;
  const rowsOff = []; for (let r = 0; r < AW / rowH; r++) { const cuts = [0]; let x = 0; while (x < AW) { x += 110 + R() * 120; cuts.push(Math.min(AW, x)); } rowsOff.push(cuts); }
  const ashlarMap = dataTex(AW, AW, (x, y) => {
    const r = Math.floor(y / rowH), cuts = rowsOff[r], ly = y % rowH; let ci = 0; while (cuts[ci + 1] <= x) ci++;
    const lx = x - cuts[ci], bw = cuts[ci + 1] - cuts[ci], k = y * AW + x;
    const edge = Math.min(lx, bw - lx, ly, rowH - ly), mortar = edge < 3;
    const n = fbm(x / 30, y / 30, 4), chip = fbm(x / 7, y / 7, 2);
    ahH[k] = mortar ? 0 : Math.min(1, edge / 6) * (0.75 + 0.25 * n) - (chip > 0.72 ? 0.25 : 0);
    if (mortar) return [48, 46, 44];
    const tone = hsh(r * 13 + ci, ci * 7 + r), b = 92 + tone * 34 + n * 34 - (chip > 0.72 ? 16 : 0);
    const moss = fbm(x / 60 + 9, y / 60, 3) > 0.62 && y > AW * 0.75 ? 1 : 0;
    return moss ? [b * 0.62, b * 0.72, b * 0.5] : [b, b * 0.985, b * 0.95];
  });
  const ashlar = { map: ashlarMap, normal: normalFromHeight(ahH, AW, AW, 5) };

  return { canvasTex, glowTex, ashlar, cloudDensity, milky, MU, MV, sky, moonDir, moon, stoneNormal, stoneMap, cobble, brick, ground, bark, mist, bat };
}
