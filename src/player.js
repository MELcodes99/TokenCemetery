// First-person walker: you are standing in the cemetery.
// Desktop: WASD / arrow keys to walk, mouse to look (pointer lock), Shift to run.
// Touch: left joystick to walk, drag anywhere else to look.
// Also: auto-walk to a grave, and a "read" pose that leans in to the tombstone.
import * as THREE from 'three';

export function createPlayer(ctx, camera, dom) {
  const { hgt, onPad, PADY, px } = ctx;
  const EYE = 1.62, WALK = 1.8, RUN = 4.0, RADIUS = 0.3, BASE_FOV = camera.fov;
  const pos = new THREE.Vector3(px(13.5), 0, 13.5);
  let yaw = 0.03, pitch = 0.02, yawT = yaw, pitchT = pitch, lookK = 22, vel = new THREE.Vector2(), bobPhase = 0, bobAmt = 0, eyeS = null, runK = 0;
  const keys = new Set();
  const joy = { x: 0, y: 0 };
  let mode = 'walk'; // walk | auto | read
  let auto = null, read = null, enabled = false, lastStepPhase = 0;
  const listeners = { step: [], arrive: [] };

  // ---- collision grid ----
  const cell = 2, grid = new Map();
  const cellsOf = (c, fn) => {
    const x0 = Math.floor((c.x - c.r) / cell), x1 = Math.floor((c.x + c.r) / cell), z0 = Math.floor((c.z - c.r) / cell), z1 = Math.floor((c.z + c.r) / cell);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) fn(i + ',' + j);
  };
  const addCollider = (c) => cellsOf(c, (k) => { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c); });
  const removeCollider = (c) => cellsOf(c, (k) => { const l = grid.get(k); if (l) { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); } });
  ctx.fx.colliders.forEach(addCollider);
  const gateX = px(9);
  function resolve(nx, nz, ox, oz) {
    // fence along z = 9 except the gate
    if ((oz > 9.15 && nz <= 9.15) || (oz < 8.85 && nz >= 8.85)) { if (Math.abs(nx - gateX) > 1.25) nz = oz; }
    nx = Math.max(-25, Math.min(25, nx)); nz = Math.max(-46, Math.min(16, nz));
    for (let it = 0; it < 3; it++) {
      const list = grid.get(Math.floor(nx / cell) + ',' + Math.floor(nz / cell)) || [];
      for (const c of list) {
        const dx = nx - c.x, dz = nz - c.z;
        if (c.box) {
          const { hw, hd, c: cs, s: sn } = c.box, ex = hw + RADIUS, ez = hd + RADIUS;
          let lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
          if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
            if (ex - Math.abs(lx) < ez - Math.abs(lz)) lx = Math.sign(lx || 1) * ex; else lz = Math.sign(lz || 1) * ez;
            nx = c.x + lx * cs + lz * sn; nz = c.z - lx * sn + lz * cs;
          }
          continue;
        }
        const d = Math.hypot(dx, dz), m = c.r + RADIUS;
        if (d < m && d > 1e-4) { nx = c.x + (dx / d) * m; nz = c.z + (dz / d) * m; }
      }
    }
    return [nx, nz];
  }
  const groundY = (x, z) => { const f = ctx.floorAt ? ctx.floorAt(x, z) : null; return f != null ? f : onPad(x, z) ? PADY : hgt(x, z); };

  // ---- input ----
  const KEYMAP = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'run', ShiftRight: 'run' };
  window.addEventListener('keydown', (e) => {
    if (!enabled || e.target.tagName === 'INPUT') return;
    const k = KEYMAP[e.code]; if (!k) return;
    e.preventDefault(); keys.add(k);
    if (k !== 'run' && mode !== 'walk') leaveSpecial();
  });
  window.addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys.delete(k); });
  window.addEventListener('blur', () => keys.clear());

  // look input moves a target; the camera eases toward it every frame (smooth, no jitter)
  const look = (dx, dy, s, k = 22) => { if (mode === 'auto') return; if (mode === 'read') leaveSpecial(); yawT -= dx * s; pitchT = Math.max(-1.3, Math.min(1.3, pitchT - dy * s)); lookK = k; };
  document.addEventListener('mousemove', (e) => { if (document.pointerLockElement === dom) look(e.movementX, e.movementY, 0.0022); });
  // desktop without pointer lock: drag to look
  let drag = null;
  dom.addEventListener('mousedown', (e) => { if (document.pointerLockElement !== dom) drag = [e.clientX, e.clientY]; });
  window.addEventListener('mousemove', (e) => { if (drag && document.pointerLockElement !== dom) { look(e.clientX - drag[0], e.clientY - drag[1], 0.004); drag = [e.clientX, e.clientY]; } });
  window.addEventListener('mouseup', () => { drag = null; });


  function leaveSpecial() {
    if (mode === 'read' && read) { yaw = read.yaw0; pitch = read.pitch0; }
    yawT = yaw; pitchT = pitch; mode = 'walk'; auto = null; read = null;
  }

  // ---- auto-walk: along the path, then to the spot in front of the grave ----
  function walkTo(entry) {
    const stand = entry.pos.clone().addScaledVector(entry.dir, entry.hero ? 2.2 : 1.55);
    const pts = [];
    const onPath = (z) => new THREE.Vector3(px(z), 0, z);
    if (entry.via) { // graves in the personal plot: path -> lane -> gate -> aisle -> grave
      const inside = entry.area && entry.area(pos.x, pos.z);
      if (!inside) {
        if (Math.abs(pos.x - px(pos.z)) > 1.2 && pos.x < entry.via[0].x) pts.push(onPath(pos.z));
        if (pos.x < entry.via[0].x) pts.push(onPath(entry.via[0].z));
        entry.via.forEach((v) => pts.push(v.clone()));
      } else pts.push(new THREE.Vector3(pos.x, 0, entry.via[entry.via.length - 1].z));
      pts.push(new THREE.Vector3(stand.x, 0, entry.via[entry.via.length - 1].z));
    } else {
      if (Math.abs(pos.x - px(pos.z)) > 1.2) pts.push(onPath(pos.z));
      if (Math.abs(stand.z - pos.z) > 1) pts.push(onPath(stand.z));
    }
    pts.push(stand);
    const face = Math.atan2(entry.dir.x, entry.dir.z);
    let total = 0, prev = pos.clone(); pts.forEach((q) => { total += prev.distanceTo(q); prev = q; });
    auto = { pts, face, entry, speed: Math.max(2.7, Math.min(11, total / 4)) }; mode = 'auto';
  }
  function readGrave(entry) {
    const stand = entry.pos.clone().addScaledVector(entry.dir, entry.hero ? 2.0 : 1.45);
    const target = entry.pos.clone().add(new THREE.Vector3(0, entry.height * 0.55 + 0.18, 0));
    read = { stand, target, yaw0: yaw, pitch0: pitch, k: 0, from: camera.position.clone(), qFrom: camera.quaternion.clone(), entry };
    mode = 'read';
  }

  const tmp = new THREE.Vector3(), qTarget = new THREE.Quaternion(), mtx = new THREE.Matrix4();
  function update(dt, t) {
    if (mode === 'cinema') return; // camera is driven by the tour
    let speed = 0;
    if (mode === 'walk') {
      const f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0) - joy.y;
      const s = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + joy.x;
      const len = Math.min(1, Math.hypot(f, s));
      const running = keys.has('run') || Math.hypot(joy.x, joy.y) > 0.9;
      const max = running ? RUN : WALK; runK += ((running && len > 0.1 ? 1 : 0) - runK) * Math.min(1, dt * 4);
      const tx = len > 0.01 ? ((-Math.sin(yaw) * f + Math.cos(yaw) * s) / Math.max(1, Math.hypot(f, s))) * max * len : 0;
      const tz = len > 0.01 ? ((-Math.cos(yaw) * f - Math.sin(yaw) * s) / Math.max(1, Math.hypot(f, s))) * max * len : 0;
      const accel = Math.hypot(tx, tz) > vel.length() ? 9 : 12; // quick to start, slightly quicker to stop
      vel.x += (tx - vel.x) * Math.min(1, dt * accel); vel.y += (tz - vel.y) * Math.min(1, dt * accel);
      // smooth look toward the target
      const k = 1 - Math.exp(-dt * lookK); yaw += (yawT - yaw) * k; pitch += (pitchT - pitch) * k;
      const [nx, nz] = resolve(pos.x + vel.x * dt, pos.z + vel.y * dt, pos.x, pos.z);
      pos.x = nx; pos.z = nz; speed = vel.length();
    } else if (mode === 'auto') {
      const tgt = auto.pts[0];
      tmp.set(tgt.x - pos.x, 0, tgt.z - pos.z);
      const d = tmp.length(), step = Math.min(d, auto.speed * dt);
      if (d > 0.02) {
        tmp.normalize(); pos.x += tmp.x * step; pos.z += tmp.z * step; speed = Math.min(auto.speed, RUN);
        const want = auto.pts.length === 1 && d < 1.2 ? auto.face : Math.atan2(-tmp.x, -tmp.z);
        let dy = ((want - yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; yaw += dy * Math.min(1, dt * 4); pitch += (-0.08 - pitch) * Math.min(1, dt * 3);
      } else {
        auto.pts.shift();
        if (!auto.pts.length) { const e = auto.entry; yaw = auto.face; yawT = yaw; pitchT = pitch; mode = 'walk'; auto = null; listeners.arrive.forEach((fn) => fn(e)); }
      }
    }

    // head bob + footsteps
    bobAmt += ((speed > 0.2 ? 1 : 0) - bobAmt) * Math.min(1, dt * 6);
    bobPhase += dt * speed * 3.6;
    const bob = Math.sin(bobPhase) * 0.022 * bobAmt, sway = Math.cos(bobPhase * 0.5) * 0.012 * bobAmt;
    const stepPhase = Math.floor(bobPhase / Math.PI);
    if (speed > 0.3 && stepPhase !== lastStepPhase) { lastStepPhase = stepPhase; const onStone = Math.abs(pos.x - px(pos.z)) < 1.1 || onPad(pos.x, pos.z); listeners.step.forEach((fn) => fn(onStone ? 'gravel' : 'grass', speed > 2.5)); }

    const g = groundY(pos.x, pos.z); eyeS = eyeS == null ? g : eyeS + (g - eyeS) * Math.min(1, dt * 10); // smooth over steps
    const eyeY = eyeS + EYE + bob;
    const fov = BASE_FOV + runK * 6; if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); }
    if (mode === 'read') {
      read.k = Math.min(1, read.k + dt / 1.1); const e = read.k < 0.5 ? 4 * read.k ** 3 : 1 - (-2 * read.k + 2) ** 3 / 2;
      const stand = read.stand, eye = new THREE.Vector3(stand.x, groundY(stand.x, stand.z) + (read.entry.hero ? 1.45 : 1.15), stand.z);
      camera.position.lerpVectors(read.from, eye, e);
      mtx.lookAt(eye, read.target, camera.up); qTarget.setFromRotationMatrix(mtx);
      camera.quaternion.slerpQuaternions(read.qFrom, qTarget, e);
    } else {
      camera.position.set(pos.x + Math.cos(yaw) * sway, eyeY, pos.z - Math.sin(yaw) * sway);
      camera.rotation.set(pitch, yaw, Math.sin(bobPhase * 0.5) * 0.004 * bobAmt, 'YXZ');
    }
  }

  return {
    pos, update, walkTo, readGrave, leaveSpecial,
    get mode() { return mode; },
    set enabled(v) { enabled = v; if (!v) keys.clear(); },
    get enabled() { return enabled; },
    setJoystick(x, y) { joy.x = x; joy.y = y; if ((x || y) && mode !== 'walk') leaveSpecial(); },
    on(ev, fn) { listeners[ev].push(fn); },
    get yaw() { return yaw; },
    teleport(x, z, y) { pos.set(x, 0, z); if (y != null) yaw = y; eyeS = null; leaveSpecial(); },
    addLook(dx, dy, s) { look(dx, dy, s, 14); },
    addColliders(list) { list.forEach(addCollider); },
    removeColliders(list) { list.forEach(removeCollider); },
    setCinema(on) {
      if (on) { if (mode !== 'walk') leaveSpecial(); mode = 'cinema'; vel.set(0, 0); return; }
      if (mode !== 'cinema') return;
      const d = new THREE.Vector3(); camera.getWorldDirection(d);
      const [nx, nz] = resolve(camera.position.x, camera.position.z, camera.position.x, camera.position.z);
      pos.set(nx, 0, nz); yaw = yawT = Math.atan2(-d.x, -d.z); pitch = pitchT = Math.max(-0.6, Math.min(0.6, Math.asin(d.y)));
      eyeS = null; camera.rotation.set(0, 0, 0); mode = 'walk';
    },
  };
}
