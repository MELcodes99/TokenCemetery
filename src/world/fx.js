// Batched effects so the scene stays fast:
//  - glows: thousands of candle/lantern halos drawn as ONE point cloud
//  - decals: warm light pools on the ground/stones as TWO instanced meshes
//  - emitters: every light source registers here; only the 8 nearest the
//    player get a real PointLight each frame (a fixed light count means
//    shaders compile once and stay fast)
//  - colliders: circles the walking player can't pass through
import * as THREE from 'three';

export function makeFx(ctx) {
  const { scene, T } = ctx;
  const glows = [], flat = [], vert = [], emitters = [], colliders = [];
  const POOL = ctx.quality === 'low' ? 5 : 8;

  const glowMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: T.glowTex }, uScale: { value: 600 } },
    vertexShader: `attribute float size; attribute vec4 tint; varying vec4 vT; uniform float uScale;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
      gl_PointSize = size * uScale / max(0.1, -mv.z); vT = tint; }`,
    fragmentShader: `uniform sampler2D map; varying vec4 vT;
      void main(){ float a = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(vT.rgb, a * vT.a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });

  // contact shadows: a soft dark footprint under everything solid (graves, buildings, trees, posts)
  const blob = (round) => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
    if (round) { const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.65)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
    else { g.filter = 'blur(14px)'; g.fillStyle = '#fff'; g.fillRect(26, 26, 76, 76); }
    const t = new THREE.CanvasTexture(c); return t;
  };
  const aoMat = (round) => new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: blob(round), transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const aoRound = aoMat(true), aoRect = aoMat(false); aoRect.opacity = 0.5;
  const aoGeo = new THREE.PlaneGeometry(1, 1); aoGeo.rotateX(-Math.PI / 2);
  const groundY = (x, z) => { const f = ctx.floorAt && ctx.floorAt(x, z); return (f != null ? f : ctx.hgt(x, z)) + 0.012; };
  const pool = [];
  for (let i = 0; i < POOL; i++) { const L = new THREE.PointLight(0xff9040, 0, 3, 2); scene.add(L); pool.push({ L, e: null }); }

  return {
    colliders,
    // small glows are batched; big ones (moon, chapel windows) stay as sprites
    glow(pos, color, s, op) {
      if (s > 1.7) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glowTex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        sp.scale.set(s, s, 1); sp.position.copy(pos); scene.add(sp); return sp;
      }
      glows.push([pos.x, pos.y, pos.z, s, new THREE.Color(color), op]);
    },
    decal(pos, size, intensity, vertical = false, ry = 0) { (vertical ? vert : flat).push([pos.x, pos.y, pos.z, size, intensity, ry]); },
    emitter(pos, color, intensity, distance, flicker = true) { emitters.push({ pos: pos.clone(), color: new THREE.Color(color), intensity, distance, flicker, phase: Math.random() * 10 }); },
    collide(x, z, r) { colliders.push({ x, z, r }); },
    // oriented rectangle (half sizes hw, hd), rotated like a Three.js object around Y
    collideBox(x, z, hw, hd, rot = 0) { colliders.push({ x, z, r: Math.hypot(hw, hd), box: { hw, hd, c: Math.cos(rot), s: Math.sin(rot) } }); },

    finalize() {
      if (glows.length) {
        const g = new THREE.BufferGeometry(), P = [], S = [], C = [];
        glows.forEach(([x, y, z, s, c, op]) => { P.push(x, y, z); S.push(s); C.push(c.r, c.g, c.b, op); });
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute('size', new THREE.Float32BufferAttribute(S, 1));
        g.setAttribute('tint', new THREE.Float32BufferAttribute(C, 4));
        const pts = new THREE.Points(g, glowMat); pts.frustumCulled = false; pts.renderOrder = 3; scene.add(pts);
      }
      const decalMat = new THREE.MeshBasicMaterial({ map: T.glowTex, color: 0xff6a18, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
      const build = (list, vertical) => {
        if (!list.length) return;
        const geo = new THREE.PlaneGeometry(1, 1); if (!vertical) geo.rotateX(-Math.PI / 2);
        const m = new THREE.InstancedMesh(geo, decalMat, list.length), d = new THREE.Object3D(), c = new THREE.Color();
        list.forEach(([x, y, z, s, k, ry], i) => {
          d.position.set(x, y, z); d.rotation.set(0, ry, 0); d.scale.set(s, s, s); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
          c.setRGB(k, k, k); m.setColorAt(i, c);
        });
        m.frustumCulled = false; scene.add(m);
      };
      build(flat, false); build(vert, true);
      // contact shadows from the colliders
      const circles = colliders.filter((c) => !c.box && c.r < 3), rects = colliders.filter((c) => c.box);
      const d = new THREE.Object3D();
      const inst = (list, mat, fn) => { if (!list.length) return; const m = new THREE.InstancedMesh(aoGeo, mat, list.length); list.forEach((c, i) => { fn(c, d); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }); m.renderOrder = 1; m.frustumCulled = false; scene.add(m); };
      inst(circles, aoRound, (c, o) => { const s = c.r * 2.5 + 0.3; o.position.set(c.x, groundY(c.x, c.z), c.z); o.rotation.set(0, 0, 0); o.scale.set(s, 1, s); });
      inst(rects, aoRect, (c, o) => { o.position.set(c.x, groundY(c.x, c.z), c.z); o.rotation.set(0, Math.atan2(c.box.s, c.box.c), 0); o.scale.set((c.box.hw * 2 + 0.5) * 1.5, 1, (c.box.hd * 2 + 0.5) * 1.5); });
      return { glows: glows.length, decals: flat.length + vert.length, emitters: emitters.length };
    },
    // a single contact shadow added later (e.g. graves in the personal plot)
    aoMesh(x, z, r) { const m = new THREE.Mesh(aoGeo, aoRound); m.userData.shared = true; const s = r * 2.5 + 0.3; m.position.set(x, groundY(x, z), z); m.scale.set(s, 1, s); m.renderOrder = 1; return m; },
    setScale(camera, height) { glowMat.uniforms.uScale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); },

    // give the real lights to the emitters nearest the camera; fade in/out to avoid popping
    updateLights(camPos, t, dt, reassign) {
      if (reassign) {
        const all = emitters.map((e) => [e, e.pos.distanceToSquared(camPos) / (e.intensity * e.distance)]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
        const ranked = all.slice(0, POOL), keep = new Set(all.slice(0, POOL + 3)); // hysteresis: lights only swap when clearly out of range
        pool.forEach((p) => { if (p.e && !keep.has(p.e)) p.e = null; });
        ranked.forEach((e) => { if (pool.some((p) => p.e === e)) return; const free = pool.find((p) => !p.e); if (free) { free.e = e; free.L.intensity = 0; } });
      }
      pool.forEach((p) => {
        const L = p.L;
        if (!p.e) { L.intensity = Math.max(0, L.intensity - dt * 1.2); return; }
        const e = p.e;
        L.position.copy(e.pos); L.color.copy(e.color); L.distance = e.distance;
        const k = e.flicker ? 0.95 + 0.03 * Math.sin(t * 2.3 + e.phase) + 0.02 * Math.sin(t * 5.1 + e.phase * 2) : 1; // slow, gentle candle breathing
        const target = e.intensity * k;
        L.intensity += (target - L.intensity) * Math.min(1, dt * 2.2);
      });
    },
  };
}
