// Flowers laid by visitors (from onchain tips), drawn as instanced stems + blooms at each grave
import * as THREE from 'three';

const MAX_PER_GRAVE = 14;
const COLORS = [0xd8d4cc, 0xc0303a, 0xe6c35a, 0x9a6bd1, 0xe8a0b4, 0xf2efe6];

export function makeFlowerBeds(ctx, nav, extra = 0) {
  const { scene, hgt } = ctx;
  const cap = Math.max(64, (nav.length + extra) * MAX_PER_GRAVE);
  const stemGeo = new THREE.CylinderGeometry(0.006, 0.008, 1, 4); stemGeo.translate(0, 0.5, 0);
  const bloomGeo = new THREE.IcosahedronGeometry(1, 1); bloomGeo.scale(1, 0.6, 1);
  const stems = new THREE.InstancedMesh(stemGeo, new THREE.MeshStandardMaterial({ color: 0x3a5a2a, roughness: 0.9 }), cap);
  const blooms = new THREE.InstancedMesh(bloomGeo, new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: 0x2a2226 }), cap);
  const col = new THREE.Color();
  for (let i = 0; i < cap; i++) blooms.setColorAt(i, col.setHex(0xffffff));
  stems.count = blooms.count = 0; stems.frustumCulled = blooms.frustumCulled = false;
  stems.castShadow = false; blooms.castShadow = false;
  scene.add(stems, blooms);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();

  // deterministic jitter so flowers don't jump between refreshes
  const h = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

  function update(countFor) {
    let n = 0;
    nav.forEach((entry, gi) => {
      const c = Math.min(MAX_PER_GRAVE, countFor(entry.grave) || 0);
      if (!c) return;
      const side = new THREE.Vector3(entry.dir.z, 0, -entry.dir.x), front = entry.hero ? 0.55 : 0.42, spread = entry.hero ? 1.3 : 0.75;
      for (let k = 0; k < c && n < cap; k++, n++) {
        const lx = (h(gi, k) - 0.5) * spread, fz = front + (h(k, gi) - 0.3) * 0.18;
        p.copy(entry.pos).addScaledVector(entry.dir, fz).addScaledVector(side, lx);
        const y = hgt(p.x, p.z), len = 0.26 + h(gi + 3, k) * 0.16, lean = (h(k + 7, gi) - 0.5) * 0.9;
        e.set(lean * 0.6, h(gi, k + 9) * 6.28, lean); q.setFromEuler(e);
        m.compose(p.set(p.x, y, p.z), q, s.set(1, len, 1)); stems.setMatrixAt(n, m);
        const tip = new THREE.Vector3(0, len, 0).applyQuaternion(q).add(p);
        m.compose(tip, q, s.setScalar(0.05 + h(k, gi + 5) * 0.02)); blooms.setMatrixAt(n, m);
        blooms.setColorAt(n, col.setHex(COLORS[Math.floor(h(gi + 11, k) * COLORS.length)]));
      }
    });
    stems.count = blooms.count = n;
    stems.instanceMatrix.needsUpdate = blooms.instanceMatrix.needsUpdate = true;
    if (blooms.instanceColor) blooms.instanceColor.needsUpdate = true;
  }
  return { update };
}
