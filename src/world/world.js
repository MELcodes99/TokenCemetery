// Builds the cemetery: sky, lights, terrain, wet cobblestones with reflective
// puddles, the hero grave dressing, grass, gate, lanterns, chapel, trees and mist.
import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function makeMaterials(T) {
  const stone = new THREE.MeshStandardMaterial({ color: 0x8e8c88, roughness: 0.9, map: T.stoneMap('#9c9a94'), normalMap: T.stoneNormal, normalScale: new THREE.Vector2(1.4, 1.4), envMapIntensity: 0.5 });
  const darkStone = new THREE.MeshStandardMaterial({ color: 0x9a9a9e, roughness: 0.92, map: T.stoneMap('#76767a'), normalMap: T.stoneNormal, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 0.45 });
  T.brick.map.repeat.set(1, 4); T.brick.normal.repeat.set(1, 4);
  return {
    stone, darkStone,
    iron: new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.35, metalness: 0.8, envMapIntensity: 0.8 }),
    cobble: new THREE.MeshStandardMaterial({ map: T.cobble.map, normalMap: T.cobble.normal, normalScale: new THREE.Vector2(1.3, 1.3), roughnessMap: T.cobble.rough, roughness: 1, metalness: 0, envMapIntensity: 0.55 }),
    brick: new THREE.MeshStandardMaterial({ map: T.brick.map, normalMap: T.brick.normal, normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.85, envMapIntensity: 0.5 }),
    wax: new THREE.MeshStandardMaterial({ color: 0xf0e6d2, roughness: 0.5, emissive: 0x3a1c06, emissiveIntensity: 0.5, envMapIntensity: 0.3 }),
    ivy: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.6 }),
    moss: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, envMapIntensity: 0.3 }),
    vine: new THREE.MeshStandardMaterial({ color: 0x2a2216, roughness: 0.9 }),
    stem: new THREE.MeshStandardMaterial({ color: 0x1d3a18, roughness: 0.6 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x1a3818, roughness: 0.5, side: THREE.DoubleSide }),
    petal: new THREE.MeshPhysicalMaterial({ color: 0x8a0610, roughness: 0.42, side: THREE.DoubleSide, sheen: new THREE.Color(0x5a1018), envMapIntensity: 0.4 }),
    bark: new THREE.MeshStandardMaterial({ map: T.bark, roughness: 1, bumpMap: T.bark, bumpScale: 0.05, envMapIntensity: 0.3 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x2a2d36, roughness: 0.6, envMapIntensity: 0.8 }),
    glass: new THREE.MeshBasicMaterial({ color: 0xffd08a }),
    window: new THREE.MeshBasicMaterial({ color: 0xffa548 }),
  };
}

export function buildWorld(ctx) {
  const { scene, renderer, R, N, T, mats, hgt, px, PADY, onPad, dummy, col, glow } = ctx;
  const BGU = BufferGeometryUtils;
  const updaters = [];

  // ---- sky, environment, moon ----
  scene.background = T.sky;
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromEquirectangular(T.sky).texture;
  const moon = new THREE.Mesh(new THREE.SphereGeometry(4.2, 64, 32), new THREE.MeshBasicMaterial({ fog: false, map: T.moon }));
  moon.position.copy(T.moonDir.clone().multiplyScalar(95)); moon.rotation.y = -1.2; scene.add(moon);
  glow(moon.position, 0xbfd0ff, 22, 0.6);

  // ---- lights ----
  scene.add(new THREE.HemisphereLight(0x46557f, 0x14100c, 0.42)); // sky fill: night shadows are deep blue, never pure black
  scene.add(new THREE.AmbientLight(0x2c3858, 0.3)); // a little bounce light
  const sun = new THREE.DirectionalLight(0xa6bcef, 1.6);
  // shadows cover the whole cemetery including the chapel (centre the light on the middle of the path)
  const focus = new THREE.Vector3(0, 0, -16);
  sun.position.copy(focus).add(T.moonDir.clone().multiplyScalar(45)); sun.target.position.copy(focus); scene.add(sun.target); sun.castShadow = true;
  const sm = ctx.quality === 'low' ? 2048 : 4096; sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 110 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; scene.add(sun);

  // ---- terrain ----
  const gg = new THREE.PlaneGeometry(160, 160, 240, 240); gg.rotateX(-Math.PI / 2);
  const gp = gg.attributes.position;
  const PWd = ctx.PATH_HALF_WIDTH + 0.5;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i); let y = hgt(x, z); if (z < -48) y += 0.6 * N.fbm(x * 0.08, z * 0.08, 3);
    if (z < 15 && z > -45 && Math.abs(x - px(z)) < PWd) y -= 0.12; // sink the soil under the path so it never pokes through the cobbles
    gp.setY(i, y);
  }
  gg.computeVertexNormals();
  { // the field darkens gently away from the cemetery (no fog, just less moonlit ground)
    const cols = new Float32Array(gp.count * 3);
    for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), z = gp.getZ(i) + 16, d = Math.hypot(x * 1.1, z * 0.8); const k = 1 - 0.55 * Math.min(1, Math.max(0, (d - 26) / 40)); cols[i * 3] = cols[i * 3 + 1] = cols[i * 3 + 2] = k; }
    gg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  T.ground.repeat.set(46, 46);
  const ground = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ map: T.ground, color: 0xc4c4ba, vertexColors: true })); // Lambert: no grazing-angle sheen on the field
  ground.receiveShadow = true; scene.add(ground);

  // ---- cobble path ----
  const PW = ctx.PATH_HALF_WIDTH;
  const pv = [], pu = [], pi = []; let k = 0;
  for (let z = 14; z >= -44; z -= 0.35) {
    const x = px(z);
    [[-PW, 0], [PW, 1]].forEach(([o, u]) => { pv.push(x + o, hgt(x + o, z) + 0.02, z); pu.push(u * PW * 2 / 3.2, z / 3.2); });
    if (k > 0) { const a = (k - 1) * 2; pi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } k++;
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pv, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2));
  pg.setIndex(pi); pg.computeVertexNormals();
  const path = new THREE.Mesh(pg, mats.cobble); path.receiveShadow = true; scene.add(path);

  const padG = new THREE.PlaneGeometry(3.4, 3.6); padG.rotateX(-Math.PI / 2);
  { const u = padG.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 3.4 / 3.2, u.getY(i) * 3.6 / 3.2); }
  const pad = new THREE.Mesh(padG, mats.cobble); pad.position.set(0, PADY, 1.85); pad.receiveShadow = true; scene.add(pad);
  const linkG = new THREE.PlaneGeometry(1.4, 1.2); linkG.rotateX(-Math.PI / 2);
  const link = new THREE.Mesh(linkG, mats.cobble); link.position.set(-1.9, PADY - 0.01, 1.4); link.receiveShadow = true; scene.add(link);

  // ---- hero dressing: rose, petals, candles ----
  buildRose(ctx); buildCandles(ctx);

  // ---- grass ----
  const blade = new THREE.PlaneGeometry(0.02, 0.34, 1, 5); blade.translate(0, 0.17, 0);
  { const p = blade.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 0.34; p.setX(i, p.getX(i) * (1 - y * 0.92)); p.setZ(i, p.getZ(i) + y * y * 0.1); } blade.computeVertexNormals(); }
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  // gentle wind sway
  const windU = { value: 0 }; ctx.uniforms.time = windU;
  grassMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windU;
    sh.vertexShader = 'uniform float uTime;\nvarying float vGH;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfloat hgtW=position.y/0.34;vGH=hgtW;vec4 wp=instanceMatrix*vec4(0.0,0.0,0.0,1.0);transformed.x+=sin(uTime*1.3+wp.x*0.7+wp.z*0.5)*0.04*hgtW*hgtW;transformed.z+=cos(uTime*1.1+wp.z*0.6)*0.03*hgtW*hgtW;');
    // self-shadowed roots, lighter tips: grass looks dense instead of flat
    sh.fragmentShader = 'varying float vGH;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.32, 1.08, smoothstep(0.0, 0.9, vGH));');
  };
  const NG = ctx.quality === 'low' ? 50000 : 140000;
  const gm = new THREE.InstancedMesh(blade, grassMat, NG); let gi = 0;
  for (let t = 0; t < NG * 3 && gi < NG; t++) {
    let x, z; if (t % 3 < 2) { x = (R() - 0.5) * 16; z = 13 - R() * 22; } else { x = (R() - 0.5) * 44; z = 8.6 - R() * 36; }
    if (Math.abs(x - px(z)) < PW + 0.02 || onPad(x, z) || (Math.abs(x) < 1.7 && z > 0 && z < 3.6) || ctx.inChapel(x, z, 0.3)) continue;
    if (x > -2.6 && x < -1.0 && z > 0.4 && z < 1.6) continue;
    if (Math.abs(x) < 0.95 && z > -0.35 && z < 0.3) continue;
    const mown = (z > -45 && Math.abs(x - px(z)) < 12.6) || (ctx.inPlot && (ctx.inPlot(x, z, 0.4) || ctx.inLane(x, z))); // tended strip along the path where the named graves stand
    if (mown && R() < 0.45) continue;
    const s = mown ? 0.25 + R() * 0.35 : R() < 0.18 ? 1.7 + R() * 0.9 : 0.6 + R() * 0.9;
    dummy.position.set(x, hgt(x, z) - 0.01, z); dummy.rotation.set((R() - 0.5) * 0.5, R() * 6.28, (R() - 0.5) * 0.5); dummy.scale.set(1, s, 1);
    dummy.updateMatrix(); gm.setMatrixAt(gi, dummy.matrix);
    const c = R(); if (c < 0.5) col.setRGB(0.13 + R() * 0.06, 0.22 + R() * 0.08, 0.07); else if (c < 0.8) col.setRGB(0.3 + R() * 0.1, 0.3 + R() * 0.08, 0.1); else col.setRGB(0.42, 0.38, 0.16);
    gm.setColorAt(gi, col); gi++;
  }
  gm.count = gi; gm.receiveShadow = true; scene.add(gm);

  // ---- fallen leaves ----
  const leafG = new THREE.PlaneGeometry(0.05, 0.035); leafG.rotateX(-Math.PI / 2);
  const lm = new THREE.InstancedMesh(leafG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.6 }), 2600);
  for (let i = 0; i < 2600; i++) {
    let x, z; if (i < 1800) { z = 14 - R() * 16; x = px(z) + (R() - 0.5) * 2 * PW; } else { x = (R() - 0.5) * 2.6; z = 0.1 + R() * 1.9; }
    if (ctx.inChapel(x, z, 0)) { x = px(z); }
    dummy.position.set(x, (onPad(x, z) ? PADY : hgt(x, z) + 0.02) + 0.004, z); dummy.rotation.set((R() - 0.5) * 0.3, R() * 6.28, (R() - 0.5) * 0.3);
    const s = 0.6 + R() * 0.8; dummy.scale.set(s, 1, s); dummy.updateMatrix(); lm.setMatrixAt(i, dummy.matrix);
    const c = R(); col.setRGB(c < 0.4 ? 0.3 : c < 0.7 ? 0.2 : 0.36, c < 0.4 ? 0.12 : c < 0.7 ? 0.09 : 0.2, 0.03); lm.setColorAt(i, col);
  }
  lm.receiveShadow = true; scene.add(lm);

  buildBuildings(ctx);
  buildLanterns(ctx);
  buildGate(ctx);
  buildTrees(ctx);

  // ---- mist + bats ----
  const mists = [];
  for (let i = 0; i < 0; i++) { // mist removed
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.mist, color: 0x9aa6c8, transparent: true, opacity: 0.1 + R() * 0.16, depthWrite: false }));
    const sc = 5 + R() * 11; s.scale.set(sc, sc * 0.3, 1); s.material.rotation = (R() - 0.5) * 0.12;
    let x = (R() - 0.5) * 50; const z = 12 - R() * 55; if (Math.hypot(x, z - 1) < 2.5) x += 4; if (ctx.inChapel(x, z, 0)) x += 14;
    s.position.set(x, hgt(x, z) + 0.15 + R() * R() * 1.1, z); s.userData.v = 0.05 + R() * 0.12; scene.add(s); mists.push(s);
  }
  updaters.push((t, dt) => mists.forEach((s) => { s.position.x += s.userData.v * dt; if (s.position.x > 25) s.position.x = -25; }));
  const bats = [];
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.bat, transparent: true, fog: false, depthWrite: false }));
    const s = 0.9 + R() * 0.6; b.scale.set(s, s * 0.5, 1); b.userData = { o: R() * 6, r: 6 + R() * 6, s }; scene.add(b); bats.push(b);
  }
  updaters.push((t) => bats.forEach((b, i) => {
    const a = t * 0.25 + b.userData.o;
    b.position.copy(moon.position).add(new THREE.Vector3(Math.cos(a) * b.userData.r, Math.sin(a * 2) * 3, 8 + Math.sin(a) * b.userData.r * 0.5));
    b.scale.y = b.userData.s * 0.5 * (0.4 + 0.6 * Math.abs(Math.sin(t * 9 + i)));
  }));

  // ---- stars: thousands of twinkling points, hidden where clouds are thick, denser in the Milky Way ----
  {
    const P = [], A = [];
    let tries = 0;
    while (P.length / 3 < (ctx.quality === 'low' ? 2600 : 4200) && tries++ < 60000) {
      const u = R(), v = 0.52 + Math.pow(R(), 0.8) * 0.47;
      const cd = T.cloudDensity(u, v); if (cd > 0.12 + R() * 0.2) continue;
      const mw = T.milky(u, v); if (mw < 0.15 && R() < 0.45) continue;
      const du = Math.min(Math.abs(u - T.MU), 1 - Math.abs(u - T.MU)) * 2; if (Math.hypot(du, v - T.MV) < 0.07) continue; // not inside the moon's glare
      const phi = (u - 0.5) * 2 * Math.PI, th = (v - 0.5) * Math.PI, r = 300;
      P.push(Math.cos(phi) * Math.cos(th) * r, Math.sin(th) * r, Math.sin(phi) * Math.cos(th) * r);
      const mag = Math.pow(R(), 3.2); // most stars faint, a few bright
      const tint = R(); const c = tint < 0.15 ? [1.0, 0.85, 0.7] : tint < 0.35 ? [0.75, 0.85, 1.0] : [0.95, 0.95, 1.0];
      A.push(0.35 + mag * 2.6, ...c, R() * 100, (1 - cd) * (0.35 + 0.65 * (1 - Math.min(1, Math.max(0, (0.62 - v) / 0.1)))));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const n = P.length / 3, size = new Float32Array(n), col = new Float32Array(n * 3), seed = new Float32Array(n), vis = new Float32Array(n);
    for (let i = 0; i < n; i++) { size[i] = A[i * 6]; col[i * 3] = A[i * 6 + 1]; col[i * 3 + 1] = A[i * 6 + 2]; col[i * 3 + 2] = A[i * 6 + 3]; seed[i] = A[i * 6 + 4]; vis[i] = A[i * 6 + 5]; }
    g.setAttribute('size', new THREE.BufferAttribute(size, 1)); g.setAttribute('scol', new THREE.BufferAttribute(col, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1)); g.setAttribute('vis', new THREE.BufferAttribute(vis, 1));
    const su = { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() } };
    const stars = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: su, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float size; attribute vec3 scol; attribute float seed; attribute float vis; uniform float uTime; uniform float uPR; varying vec3 vC; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; float tw = 0.86 + 0.14*sin(uTime*(0.6+fract(seed)*1.2)+seed*7.0) * sin(uTime*0.35+seed); vA = vis*tw; vC = scol; gl_PointSize = size*uPR; }',
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 p = gl_PointCoord-0.5; float d = length(p); float core = smoothstep(0.5,0.0,d); float a = core*core*vA; gl_FragColor = vec4(vC*a*1.6, a); }' }));
    stars.frustumCulled = false; stars.renderOrder = -1; stars.position.set(0, 0, 0); scene.add(stars);
    updaters.push((t, dt, cam) => { su.uTime.value = t; su.uPR.value = renderer.getPixelRatio(); if (cam) stars.position.copy(cam.position); });

    // the occasional shooting star
    const trail = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: T.canvasTex(256, 16, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.85, 'rgba(220,230,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); c.fillStyle = gr; c.fillRect(0, h * 0.35, w, h * 0.3); }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0 }));
    trail.frustumCulled = false; scene.add(trail);
    let next = 6 + R() * 10, life = 0, dir = new THREE.Vector3(), start = new THREE.Vector3();
    updaters.push((t, dt, cam) => {
      if (!cam) return;
      if (life <= 0 && t > next) {
        life = 1; const a = R() * Math.PI * 2;
        start.set(Math.cos(a) * 160, 90 + R() * 60, Math.sin(a) * 160 - 60); dir.set(-Math.cos(a) * 0.6 + (R() - 0.5) * 0.6, -0.35, -Math.sin(a) * 0.6 + (R() - 0.5) * 0.6).normalize();
        next = t + 12 + R() * 22;
      }
      if (life > 0) {
        life -= dt * 1.1; const p = 1 - life;
        trail.position.copy(cam.position).add(start).addScaledVector(dir, p * 120);
        trail.scale.set(28, 0.55, 1); trail.lookAt(cam.position); trail.rotateZ(Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 0.6);
        trail.material.opacity = Math.sin(Math.min(1, p) * Math.PI) * 0.9;
      } else trail.material.opacity = 0;
    });
  }

  // ---- fireflies ----
  {
    const n = ctx.quality === 'low' ? 80 : 220, P = [], seeds = [];
    for (let i = 0; i < n; i++) { const z = 12 - R() * 54, x = px(z) + (R() - 0.5) * 30; P.push(x, hgt(x, z) + 0.3 + R() * 1.6, z); seeds.push(R() * 100); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
    const fu = { uTime: { value: 0 }, map: { value: T.glowTex }, uScale: ctx.fxScale };
    const ff = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: fu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float seed; uniform float uTime; uniform float uScale; varying float vA; void main(){ vec3 p = position + vec3(sin(uTime*0.3+seed)*0.8, sin(uTime*0.5+seed*1.7)*0.35, cos(uTime*0.27+seed*0.6)*0.8); vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv; vA = pow(max(0.0, sin(uTime*1.3+seed*3.1)), 3.0); gl_PointSize = 0.09*uScale/max(0.1,-mv.z); }',
      fragmentShader: 'uniform sampler2D map; varying float vA; void main(){ float a = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(0.75,1.0,0.35, a*vA); }' }));
    ff.frustumCulled = false; scene.add(ff);
    updaters.push((t) => { fu.uTime.value = t; });
  }

  scene.traverse((o) => { if (o.isInstancedMesh) o.frustumCulled = false; });
  return { updaters, moon };
}

function buildRose(ctx) {
  const { scene, R, mats, dummy, PADY } = ctx;
  const petalGeo = (w, h, cup, curl) => {
    const g = new THREE.PlaneGeometry(w, h, 8, 8); g.translate(0, h / 2, 0); const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), t = y / h, ww = Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1));
      p.setX(k, x * (0.35 + 0.65 * ww));
      p.setZ(k, -cup * Math.pow(x / (w / 2), 2) * w * 0.5 + curl * Math.pow(Math.max(0, t - 0.55) / 0.45, 2) * h * 0.35);
    }
    g.computeVertexNormals(); return g;
  };
  const head = new THREE.Group();
  [[3, 0.032, 0.04, 0.12, 0.9, 0], [4, 0.04, 0.048, 0.3, 0.8, 0.2], [5, 0.05, 0.055, 0.55, 0.7, 0.5], [6, 0.058, 0.06, 0.85, 0.6, 0.8], [6, 0.064, 0.062, 1.15, 0.5, 1.0]]
    .forEach(([n, w, h, tilt, cup, curl], L) => {
      const geo = petalGeo(w, h, cup, curl);
      for (let i = 0; i < n; i++) {
        const p = new THREE.Mesh(geo, mats.petal), wr = new THREE.Group();
        wr.rotation.y = (i * Math.PI * 2) / n + L * 0.6 + R() * 0.3; p.position.z = 0.006 + L * 0.004; p.rotation.x = -(tilt + R() * 0.12);
        wr.add(p); head.add(wr);
      }
    });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), mats.petal); core.scale.set(1, 1.6, 1); core.position.y = 0.02; head.add(core);
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.045, 4), mats.leaf), wr = new THREE.Group(); wr.rotation.y = i * 1.26; s.position.set(0, -0.004, 0.02); s.rotation.x = 1.9; wr.add(s); head.add(wr); }

  const g = new THREE.Group();
  const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.18, 0.012, 0.02), new THREE.Vector3(0.36, 0.02, 0), new THREE.Vector3(0.5, 0.035, -0.02)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 30, 0.007, 8, false), mats.stem));
  for (let i = 0; i < 7; i++) { const th = new THREE.Mesh(new THREE.ConeGeometry(0.004, 0.015, 4), mats.stem); th.position.copy(c.getPoint(0.1 + R() * 0.75)); th.rotation.set(R() * 3, 0, R() * 3); g.add(th); }
  const leafShape = new THREE.Shape(); leafShape.moveTo(0, 0); leafShape.bezierCurveTo(0.03, 0.015, 0.028, 0.06, 0, 0.08); leafShape.bezierCurveTo(-0.028, 0.06, -0.03, 0.015, 0, 0);
  [[0.3, 0.9], [0.55, -0.8], [0.72, 1.1]].forEach(([t, r]) => { const lf = new THREE.Mesh(new THREE.ShapeGeometry(leafShape, 8), mats.leaf); lf.position.copy(c.getPoint(t)); lf.rotation.set(-1.25, r, 0.3); g.add(lf); });
  head.scale.setScalar(2.1); head.position.copy(c.getPoint(1)).add(new THREE.Vector3(0.04, 0.02, 0)); head.rotation.z = -1.25; g.add(head);
  g.position.set(-0.85, PADY + 0.015, 0.85); g.rotation.y = 0.35;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); scene.add(g);

  const petals = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.3), mats.petal, 34);
  for (let i = 0; i < 34; i++) {
    dummy.position.set(-0.9 + R() * 1.6, PADY - 0.005, 0.5 + R() * 1.3); dummy.rotation.set((R() - 0.5) * 0.4, R() * 6, (R() - 0.5) * 0.4);
    const s = 0.6 + R() * 0.7; dummy.scale.set(s, 0.5 * s, s * 1.3); dummy.updateMatrix(); petals.setMatrixAt(i, dummy.matrix);
  }
  petals.castShadow = true; scene.add(petals);
}

function buildCandles(ctx) {
  const { scene, R, mats, hgt, onPad, PADY, glow } = ctx;
  ctx.fx.collide(0, 0, 1.15);
  const candle = (x, z, h, rad = 0.05, light = false, yAt = null) => {
    const y0 = yAt != null ? yAt : onPad(x, z) ? PADY : hgt(x, z);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.9, rad * 2.1, 0.01, 28), mats.wax); pool.position.set(x, y0 + 0.005, z); pool.scale.set(1, 1, 0.8); scene.add(pool);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.92, rad, h, 32), mats.wax); c.position.set(x, y0 + h / 2, z); c.castShadow = true; scene.add(c);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.82, rad * 0.18, 8, 28), mats.wax); lip.rotation.x = Math.PI / 2; lip.position.set(x, y0 + h, z); scene.add(lip);
    for (let i = 0; i < 6; i++) {
      const a = R() * 6.28, dl = 0.03 + R() * h * 0.5;
      const d = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.14, rad * 0.18, dl, 8), mats.wax); d.position.set(x + Math.cos(a) * rad * 0.95, y0 + h - dl / 2, z + Math.sin(a) * rad * 0.95); scene.add(d);
      const b = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.19, 8, 6), mats.wax); b.position.set(x + Math.cos(a) * rad * 0.95, y0 + h - dl, z + Math.sin(a) * rad * 0.95); scene.add(b);
    }
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.022, 4), new THREE.MeshBasicMaterial({ color: 0x111111 })); wick.position.set(x, y0 + h + 0.009, z); scene.add(wick);
    const fp = new THREE.Vector3(x, y0 + h + 0.045, z);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false })); f.scale.set(1, 2.6, 1); f.position.copy(fp); scene.add(f);
    const f2 = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffa53a, transparent: true, opacity: 0.6, depthWrite: false, fog: false })); f2.scale.set(1, 2.5, 1); f2.position.copy(fp).add(new THREE.Vector3(0, 0.004, 0)); scene.add(f2);
    glow(fp, 0xffa040, 0.16, 0.55); glow(fp, 0xff7a20, 0.7, 0.07);
    const entry = { flame: f, flame2: f2, phase: R() * 10 };
    if (light) ctx.fx.emitter(fp, 0xff9040, 0.3, 3.0);
    if (rad < 0.045) f.scale.multiplyScalar(0.8);
    ctx.flickers.push(entry);
  };
  ctx.candle = candle;
  candle(-0.48, 0.42, 0.3, 0.055, true); candle(-0.66, 0.5, 0.22, 0.05, true); candle(-0.56, 0.68, 0.13, 0.05, false);
  candle(0.5, 0.4, 0.24, 0.055, true); candle(0.7, 0.48, 0.32, 0.055, true); candle(0.64, 0.7, 0.15, 0.05, false); candle(0.36, 0.62, 0.11, 0.045, false);
}

function buildBuildings(ctx) {
  const { scene, hgt, mats, glow } = ctx;
  const mausoleum = (x, z, ry, s) => {
    const g = new THREE.Group();
    const add = (geo, a, b, c, mat) => { const m = new THREE.Mesh(geo, mat || mats.darkStone); m.position.set(a, b, c); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    add(new THREE.BoxGeometry(3.4, 0.3, 3.0), 0, 0.15, 0); add(new THREE.BoxGeometry(3.2, 0.18, 0.5), 0, 0.39, 1.45); add(new THREE.BoxGeometry(2.6, 2.3, 2.0), 0, 1.45, -0.2);
    const roof = add(new THREE.ConeGeometry(2.15, 1.1, 4), 0, 3.15, -0.2); roof.rotation.y = Math.PI / 4;
    [-1.05, -0.35, 0.35, 1.05].forEach((a) => { add(new THREE.CylinderGeometry(0.1, 0.12, 2.3, 16), a, 1.45, 1.15); add(new THREE.BoxGeometry(0.3, 0.12, 0.3), a, 2.6, 1.15); add(new THREE.BoxGeometry(0.3, 0.12, 0.3), a, 0.36, 1.15); });
    add(new THREE.BoxGeometry(2.9, 0.25, 0.55), 0, 2.75, 1.1); add(new THREE.BoxGeometry(0.8, 1.5, 0.06), 0, 1.05, 0.82, mats.iron);
    add(new THREE.BoxGeometry(0.06, 0.5, 0.06), 0, 3.9, -0.2); add(new THREE.BoxGeometry(0.3, 0.06, 0.06), 0, 4.0, -0.2);
    g.position.set(x, hgt(x, z), z); g.rotation.y = ry; g.scale.setScalar(s); scene.add(g); g.updateMatrixWorld();
    [[-0.7, 0.6, 1.3], [0.7, 0.6, 1.3]].forEach(([a, b, c]) => glow(new THREE.Vector3(a, b, c).applyMatrix4(g.matrixWorld), 0xff7a1a, 0.5, 0.8));
    ctx.fx.emitter(new THREE.Vector3(0, 0.8, 1.6).applyMatrix4(g.matrixWorld), 0xff8a35, 0.8, 4);
    ctx.fx.collide(x, z, 2.2 * s);
  };
  ctx.MAUSOLEUMS.forEach(([x, z, ry, s]) => mausoleum(x, z, ry, s));

}

function lanternHead(ctx, v, s = 1) {
  const { scene, mats, glow } = ctx;
  const grp = new THREE.Group();
  const a = (geo, y, mat) => { const m = new THREE.Mesh(geo, mat || mats.iron); m.position.y = y; grp.add(m); return m; };
  a(new THREE.CylinderGeometry(0.07, 0.11, 0.05, 6), 0); a(new THREE.CylinderGeometry(0.12, 0.085, 0.3, 6, 1, true), 0.17, mats.glass);
  for (let i = 0; i < 6; i++) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.32, 0.012), mats.iron), an = (i / 6) * Math.PI * 2; e.position.set(Math.cos(an) * 0.105, 0.17, Math.sin(an) * 0.105); e.rotation.z = Math.cos(an) * -0.11; e.rotation.x = Math.sin(an) * 0.11; grp.add(e); }
  a(new THREE.ConeGeometry(0.17, 0.16, 6), 0.4); a(new THREE.SphereGeometry(0.03, 10, 8), 0.5); a(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 6), 0.33);
  grp.position.copy(v); grp.scale.setScalar(s); scene.add(grp);
  const c = v.clone().add(new THREE.Vector3(0, 0.17 * s, 0));
  glow(c, 0xffb060, 0.7 * s, 0.9); glow(c, 0xff8a30, 3.2 * s, 0.22);
  ctx.fx.emitter(c, 0xffa050, 2.2, 9, false);
}

function buildLanterns(ctx) {
  const { scene, hgt, px, mats } = ctx;
  const post = (x, z) => {
    const y = hgt(x, z);
    const g = (geo, yy) => { const m = new THREE.Mesh(geo, mats.iron); m.position.set(x, y + yy, z); m.castShadow = true; scene.add(m); };
    g(new THREE.CylinderGeometry(0.1, 0.14, 0.35, 8), 0.17); g(new THREE.CylinderGeometry(0.035, 0.055, 2.4, 10), 1.5);
    g(new THREE.TorusGeometry(0.06, 0.015, 6, 12), 0.6); g(new THREE.CylinderGeometry(0.06, 0.04, 0.12, 8), 2.7);
    lanternHead(ctx, new THREE.Vector3(x, y + 2.75, z), 1.1);
    ctx.fx.collide(x, z, 0.18);
  };
  [[6, 1], [-1, -1], [-9, 1], [-17, -1], [-26, 1], [-33, -1], [-40, 1]].forEach(([z, sd]) => post(px(z) + sd * (ctx.PATH_HALF_WIDTH + 0.35), z));
}

function buildGate(ctx) {
  const { scene, R, hgt, px, mats, dummy, T } = ctx;
  const BGU = BufferGeometryUtils;
  const fz = 9, gx = px(fz);
  const bar = new THREE.BoxGeometry(0.035, 1.7, 0.035); bar.translate(0, 0.85, 0);
  const tip = new THREE.ConeGeometry(0.045, 0.16, 4); tip.translate(0, 1.78, 0);
  const fenceG = BGU.mergeBufferGeometries([bar.toNonIndexed(), tip.toNonIndexed()]);
  const bars = []; for (let x = -30; x <= 30; x += 0.18) if (Math.abs(x - gx) >= 2.0) bars.push(x);
  const bm = new THREE.InstancedMesh(fenceG, mats.iron, bars.length);
  bars.forEach((x, i) => { dummy.position.set(x, hgt(x, fz), fz); dummy.rotation.set((R() - 0.5) * 0.03, 0, (R() - 0.5) * 0.04); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); bm.setMatrixAt(i, dummy.matrix); });
  bm.castShadow = true; scene.add(bm);
  [[-30, gx - 2.0], [gx + 2.0, 30]].forEach(([a, b]) => [0.3, 1.45].forEach((h) => { const r = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.04, 0.04), mats.iron); r.position.set((a + b) / 2, h, fz); scene.add(r); }));
  [-1, 1].forEach((sd) => {
    const x = gx + sd * 1.75;
    const box = (w, h, d, y, mat, z = fz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
    box(0.62, 3.0, 0.62, 1.5, mats.brick); ctx.fx.collide(x, fz, 0.45); box(0.74, 0.3, 0.74, 0.15, mats.stone); box(0.8, 0.14, 0.8, 3.07, mats.stone); box(0.66, 0.1, 0.66, 3.19, mats.stone);
    const bl = new THREE.Mesh(new THREE.SphereGeometry(0.26, 32, 24), mats.stone); bl.position.set(x, 3.48, fz); bl.castShadow = true; scene.add(bl);
    box(0.04, 0.04, 0.35, 2.35, mats.iron, fz + 0.45);
    lanternHead(ctx, new THREE.Vector3(x, 2.05, fz + 0.6), 0.9);
    const gate = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.028, 2.3, 0.028), mats.iron); b.position.set(-sd * (0.08 + i * 0.165), 1.15, 0); gate.add(b);
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 4), mats.iron); t.position.set(-sd * (0.08 + i * 0.165), 2.36, 0); gate.add(t);
    }
    [0.25, 1.0, 2.0].forEach((h) => { const r = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.04, 0.035), mats.iron); r.position.set(-sd * 0.72, h, 0); gate.add(r); });
    for (let i = 0; i < 4; i++) { const sc = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.012, 6, 16), mats.iron); sc.position.set(-sd * (0.2 + i * 0.36), 1.5, 0); gate.add(sc); }
    gate.position.set(x - sd * 0.31, 0, fz); gate.rotation.y = sd * 1.25; gate.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(gate);
  });
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.05, 8, 64, Math.PI), mats.iron); arch.scale.set(1, 0.38, 1); arch.position.set(gx, 3.25, fz); scene.add(arch);
  const signT = T.canvasTex(1024, 220, (g) => {
    g.fillStyle = '#14120e'; g.fillRect(0, 0, 1024, 220);
    for (let i = 0; i < 8000; i++) { g.fillStyle = `rgba(${70 + R() * 60 | 0},${40 + R() * 30 | 0},20,${R() * 0.25})`; g.fillRect(R() * 1024, R() * 220, R() * 4, R() * 4); }
    g.strokeStyle = '#8a7346'; g.lineWidth = 7; g.strokeRect(12, 12, 1000, 196); g.strokeStyle = '#5a4a30'; g.lineWidth = 3; g.strokeRect(26, 26, 972, 168);
    g.textAlign = 'center'; g.font = 'bold 92px Georgia, serif'; g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillText('TOKEN CEMETERY', 514, 124);
    g.fillStyle = '#d8bd7a'; g.fillText('TOKEN CEMETERY', 512, 121); g.font = 'italic 34px Georgia, serif'; g.fillStyle = '#b49a62'; g.fillText('— rest in pump —', 512, 176);
  });
  const face = new THREE.MeshStandardMaterial({ map: signT, roughness: 0.5, metalness: 0.5, envMapIntensity: 0.8 });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.56, 0.05), [mats.iron, mats.iron, mats.iron, mats.iron, face, mats.iron]);
  sign.position.set(gx, 3.32, fz); scene.add(sign);
  [-0.9, 0.9].forEach((o) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 4), mats.iron); c.position.set(gx + o, 3.66, fz); scene.add(c); });
}

function buildTrees(ctx) {
  const { scene, R, hgt, mats } = ctx;
  const up = new THREE.Vector3(0, 1, 0);
  const tree = (x, z, len, depth, rad) => {
    const parts = [];
    const seg = (s, e, r0, r1) => {
      const d = e.clone().sub(s), L = d.length(), g = new THREE.CylinderGeometry(r1, r0, L, depth > 4 ? 9 : 6, 1, false), m = new THREE.Matrix4();
      m.compose(s.clone().add(e).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize()), new THREE.Vector3(1, 1, 1));
      g.applyMatrix4(m); parts.push(g.toNonIndexed());
    };
    const grow = (s, dir, len, rad, dep) => {
      let p = s.clone(), d = dir.clone(), r = rad;
      for (let i = 0; i < 3; i++) { d.add(new THREE.Vector3((R() - 0.5) * 0.38, (R() - 0.3) * 0.15, (R() - 0.5) * 0.38)).normalize(); const e = p.clone().add(d.clone().multiplyScalar(len / 3)); seg(p, e, r, r * 0.9); p = e; r *= 0.9; }
      if (dep > 0) {
        const nc = 2 + (R() < 0.55 ? 1 : 0);
        for (let i = 0; i < nc; i++) { const ax = new THREE.Vector3(R() - 0.5, 0, R() - 0.5).normalize(); const nd = d.clone().applyAxisAngle(ax, 0.35 + R() * 0.75); nd.y = Math.max(nd.y, -0.2); nd.normalize(); grow(p, nd, len * (0.6 + R() * 0.16), r * 0.6, dep - 1); }
      }
    };
    if (ctx.reserved(x, z, 1.6)) return;
    ctx.fx.collide(x, z, rad * 1.8);
    const base = new THREE.Vector3(x, hgt(x, z) - 0.15, z);
    for (let i = 0; i < 5; i++) { const a = i * 1.26 + R(); seg(new THREE.Vector3(x + Math.cos(a) * rad * 4, hgt(x, z) - 0.1, z + Math.sin(a) * rad * 4), base.clone().add(new THREE.Vector3(0, 0.5, 0)), rad * 0.3, rad * 0.85); }
    grow(base, new THREE.Vector3((R() - 0.5) * 0.3, 1, (R() - 0.5) * 0.3).normalize(), len, rad, depth);
    const m = new THREE.Mesh(BufferGeometryUtils.mergeBufferGeometries(parts), mats.bark); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  };
  const big = ctx.quality === 'low' ? 6 : 7;
  [[-10.8, -4.5, 2.0, big, 0.22], [-4.4, 10.6, 2.2, big, 0.24], [3.8, 11.5, 2.0, big, 0.22], [6.8, -7, 2.2, big, 0.24], [-12, -8, 2.4, 6, 0.26], [11, -13, 2.1, 6, 0.22],
    [-14, -20, 2.4, 6, 0.25], [14, -24, 2.2, 6, 0.24], [-11.6, -30, 2.0, 5, 0.22], [10, -32, 2.1, 5, 0.22], [-18, -34, 2.4, 5, 0.26], [19, -6, 2.2, 6, 0.24],
    [-21, 2, 2.0, 6, 0.22], [17, 4, 1.9, 6, 0.2], [7, -44, 2.6, 5, 0.28], [-10, -46, 2.6, 5, 0.28], [22, -40, 2.4, 5, 0.26], [-26, -18, 2.6, 5, 0.26], [26, -20, 2.6, 5, 0.26]]
    .forEach((a) => tree(...a));
  const far = ctx.quality === 'low' ? 30 : 70;
  for (let i = 0; i < far; i++) tree(-50 + R() * 100, -55 - R() * 12, 1.8 + R() * 1.4, 4, 0.2);
}
