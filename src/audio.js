// Night soundscape for the cemetery.
//
// Real recordings ALWAYS sound better than synthesis. Drop any of these files into
// public/sfx/ and they are used automatically (missing ones fall back to synthesis):
//   night.mp3      looping night ambience bed (crickets/insects/wind)   <- biggest win
//   wind.mp3       looping wind
//   wolf.mp3       one wolf howl            (played every ~40-80 s, randomly panned)
//   owl.mp3        owl hoots                (every ~30-60 s)
//   bell.mp3       distant church bell      (every ~2 min)
//   crow.mp3       crow caws                (occasionally)
//   step-gravel.mp3 / step-grass.mp3   single footsteps
// Browsers only allow audio after a click/tap/key, so call start() from one.

export function createAmbience() {
  let ac = null, master, bus, verbSend, started = false, muted = false, timer = null;
  const files = {};
  const crickets = [];
  const next = { wolf: 0, owl: 0, bell: 0, crow: 0, gust: 0 };
  const R = Math.random;

  // ---------- helpers ----------
  const noise = (sec, type = 'white') => {
    const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = b.getChannelData(0);
    let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = R() * 2 - 1;
      if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else if (type === 'pink') { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
      else d[i] = w;
    }
    return b;
  };
  const impulse = (sec, decay, damp) => {
    const len = ac.sampleRate * sec, b = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0;
      for (let i = 0; i < len; i++) { const t = i / len; lp = lp + (R() * 2 - 1 - lp) * (1 - damp * t); d[i] = lp * Math.pow(1 - t, decay); }
    }
    return b;
  };
  const out = (node, pan = 0, gain = 1, wet = 0.4) => {
    const p = ac.createStereoPanner(); p.pan.value = pan;
    const g = ac.createGain(); g.gain.value = gain;
    node.connect(g).connect(p); p.connect(bus);
    const s = ac.createGain(); s.gain.value = wet; p.connect(s).connect(verbSend);
    return g;
  };
  async function loadFile(name) {
    try {
      const r = await fetch(`/sfx/${name}`);
      if (!r.ok || !(r.headers.get('content-type') || '').startsWith('audio')) return null;
      return await ac.decodeAudioData(await r.arrayBuffer());
    } catch (e) { return null; }
  }
  function playFile(buf, { pan = 0, gain = 1, wet = 0.4, rate = 1, loop = false, lp = 0 } = {}) {
    const s = ac.createBufferSource(); s.buffer = buf; s.loop = loop; s.playbackRate.value = rate;
    let node = s;
    if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; s.connect(f); node = f; }
    out(node, pan, gain, wet); s.start(); return s;
  }

  // ---------- synthesized layers ----------
  function nightBed() {
    // low earth rumble + faint high insect hiss, both slowly breathing
    const low = ac.createBufferSource(); low.buffer = noise(6, 'brown'); low.loop = true;
    const lf = ac.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 220;
    low.connect(lf); out(lf, 0, 0.05, 0.1);
    const hiss = ac.createBufferSource(); hiss.buffer = noise(5, 'pink'); hiss.loop = true;
    const hb = ac.createBiquadFilter(); hb.type = 'bandpass'; hb.frequency.value = 6500; hb.Q.value = 0.8;
    const hg = ac.createGain(); hg.gain.value = 0.006;
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.05; const lg = ac.createGain(); lg.gain.value = 0.003; lfo.connect(lg).connect(hg.gain);
    hiss.connect(hb).connect(hg); out(hg, 0, 1, 0.5);
    low.start(); hiss.start(); lfo.start();
  }
  function wind() {
    const src = ac.createBufferSource(); src.buffer = noise(8, 'pink'); src.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.6;
    const g = ac.createGain(); g.gain.value = 0.0;
    src.connect(bp).connect(g); out(g, 0, 1, 0.3); src.start();
    return { bp, g };
  }
  let windNodes = null;
  function gust() {
    if (!windNodes) return;
    const t = ac.currentTime, dur = 3 + R() * 5, peak = 0.05 + R() * 0.07;
    windNodes.g.gain.cancelScheduledValues(t); windNodes.g.gain.setValueAtTime(windNodes.g.gain.value, t);
    windNodes.g.gain.linearRampToValueAtTime(peak, t + dur * 0.4); windNodes.g.gain.linearRampToValueAtTime(0.012, t + dur);
    windNodes.bp.frequency.setValueAtTime(350, t); windNodes.bp.frequency.linearRampToValueAtTime(700 + R() * 500, t + dur * 0.45); windNodes.bp.frequency.linearRampToValueAtTime(380, t + dur);
  }

  // Field crickets: each one chirps 3-4 short tonal pulses (~4.5 kHz, slight downward
  // glide, a little 2nd harmonic) with its own rhythm; far ones are quieter, darker, wetter.
  function setupCrickets() {
    const n = 16;
    for (let i = 0; i < n; i++) {
      const dist = 0.25 + R() * 0.75; // 0 near .. 1 far
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 12000 - dist * 7000;
      const g = out(lp, R() * 1.8 - 0.9, 0.05 * (1 - dist) + 0.006, 0.25 + dist * 0.5);
      crickets.push({ in: lp, f: 4300 + R() * 900, pulses: 3 + (R() < 0.4 ? 1 : 0), period: 0.42 + R() * 0.5, next: ac.currentTime + R() * 2, pause: 0, g });
    }
    // two distant tree-cricket trills (continuous fast pulsing)
    for (let i = 0; i < 2; i++) {
      const o = ac.createOscillator(); o.frequency.value = 2800 + R() * 300;
      const am = ac.createGain(); am.gain.value = 0;
      const lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 38 + R() * 10;
      const lg = ac.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(am.gain);
      const env = ac.createGain(); env.gain.value = 0;
      o.connect(am).connect(env); out(env, i ? 0.6 : -0.7, 0.004, 0.7);
      o.start(); lfo.start();
      crickets.push({ trill: true, env, next: ac.currentTime + R() * 4 });
    }
  }
  function chirp(c, t) {
    const o = ac.createOscillator(); o.type = 'sine';
    const o2 = ac.createOscillator(); o2.type = 'sine';
    const h2 = ac.createGain(); h2.gain.value = 0.12;
    const env = ac.createGain(); env.gain.value = 0;
    o.connect(env); o2.connect(h2).connect(env); env.connect(c.in);
    const P = 0.019, G = 0.03;
    for (let p = 0; p < c.pulses; p++) {
      const s = t + p * (P + G), f = c.f * (1 + (R() - 0.5) * 0.01);
      o.frequency.setValueAtTime(f * 1.012, s); o.frequency.linearRampToValueAtTime(f * 0.99, s + P);
      o2.frequency.setValueAtTime(f * 2.024, s); o2.frequency.linearRampToValueAtTime(f * 1.98, s + P);
      env.gain.setValueAtTime(0, s); env.gain.linearRampToValueAtTime(1, s + 0.003); env.gain.setValueAtTime(1, s + P * 0.6); env.gain.exponentialRampToValueAtTime(0.001, s + P);
    }
    const end = t + c.pulses * (P + G) + 0.02; o.start(t); o2.start(t); o.stop(end); o2.stop(end);
  }

  // Wolf: two slightly detuned saws + breath noise through moving vowel formants
  // ("oo" -> "ah" -> "oo"), rising then falling pitch with vibrato, far away in reverb.
  function wolf(t, base, pan, level, dur) {
    const voices = [0, 7].map((cents) => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.detune.value = cents; return o; });
    const breath = ac.createBufferSource(); breath.buffer = noise(dur + 0.5); const bn = ac.createBiquadFilter(); bn.type = 'bandpass'; bn.frequency.value = 1100; bn.Q.value = 1.2;
    const bg = ac.createGain(); bg.gain.value = 0.15; breath.connect(bn).connect(bg);
    const vib = ac.createOscillator(); vib.frequency.value = 5 + R(); const vg = ac.createGain(); vg.gain.value = 0;
    vib.connect(vg); voices.forEach((o) => vg.connect(o.frequency));
    const F1 = ac.createBiquadFilter(); F1.type = 'bandpass'; F1.Q.value = 4;
    const F2 = ac.createBiquadFilter(); F2.type = 'bandpass'; F2.Q.value = 7;
    const mix = ac.createGain(); const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700;
    voices.forEach((o) => { o.connect(F1); o.connect(F2); }); bg.connect(F1);
    F1.connect(mix); const f2g = ac.createGain(); f2g.gain.value = 0.5; F2.connect(f2g).connect(mix);
    const env = ac.createGain(); env.gain.value = 0; mix.connect(lp).connect(env); out(env, pan, 1, 0.9);
    const rise = dur * 0.22, hold = dur * 0.55;
    voices.forEach((o) => { const f = o.frequency; f.setValueAtTime(base * 0.62, t); f.exponentialRampToValueAtTime(base, t + rise); f.linearRampToValueAtTime(base * 0.94, t + rise + hold); f.exponentialRampToValueAtTime(base * 0.68, t + dur); });
    [[F1, 520, 820], [F2, 1000, 1350]].forEach(([F, a, b]) => { F.frequency.setValueAtTime(a, t); F.frequency.linearRampToValueAtTime(b, t + rise + hold * 0.4); F.frequency.linearRampToValueAtTime(a, t + dur); });
    vg.gain.setValueAtTime(0, t + rise); vg.gain.linearRampToValueAtTime(base * 0.016, t + rise + 0.6);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(level, t + 0.35); env.gain.setValueAtTime(level, t + dur - 0.9); env.gain.linearRampToValueAtTime(0, t + dur);
    [...voices, vib].forEach((o) => { o.start(t); o.stop(t + dur + 0.1); }); breath.start(t); breath.stop(t + dur + 0.1);
  }
  // Owl: soft low "hoo … hoo-hoo" (great horned owl rhythm)
  function owl(t, pan) {
    const pattern = [[0, 0.35], [0.55, 0.18], [0.8, 0.18], [1.3, 0.45], [1.95, 0.45]], f0 = 320 + R() * 40;
    pattern.forEach(([d, len]) => {
      const o = ac.createOscillator(); o.type = 'sine'; const o2 = ac.createOscillator(); o2.type = 'sine';
      const g2 = ac.createGain(); g2.gain.value = 0.18; const env = ac.createGain(); env.gain.value = 0;
      o.connect(env); o2.connect(g2).connect(env);
      const s = t + d; o.frequency.setValueAtTime(f0 * 1.04, s); o.frequency.exponentialRampToValueAtTime(f0 * 0.93, s + len); o2.frequency.setValueAtTime(f0 * 2.08, s); o2.frequency.exponentialRampToValueAtTime(f0 * 1.86, s + len);
      env.gain.setValueAtTime(0, s); env.gain.linearRampToValueAtTime(0.06, s + len * 0.3); env.gain.exponentialRampToValueAtTime(0.0008, s + len);
      out(env, pan, 1, 0.8); o.start(s); o2.start(s); o.stop(s + len + 0.05); o2.stop(s + len + 0.05);
    });
  }
  // Distant church bell: inharmonic partials with long decay
  function bell(t) {
    const f0 = 165, partials = [[0.5, 0.5, 8], [1, 1, 6], [1.19, 0.6, 5], [1.5, 0.45, 4], [2, 0.5, 3.5], [2.51, 0.3, 2.5], [2.66, 0.25, 2], [3.01, 0.2, 1.6], [4.07, 0.1, 1.2]];
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; out(lp, -0.35, 1, 1.0);
    for (let k = 0; k < 3; k++) {
      const s = t + k * 3.2;
      partials.forEach(([r, a, dec]) => {
        const o = ac.createOscillator(); o.frequency.value = f0 * r; const g = ac.createGain();
        g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.012 * a, s + 0.01); g.gain.exponentialRampToValueAtTime(0.00005, s + dec * 1.6);
        o.connect(g).connect(lp); o.start(s); o.stop(s + dec * 1.6 + 0.1);
      });
    }
  }
  // Footsteps: gravel = cluster of tiny bright crunches; grass = soft swish
  function step(surface, run) {
    if (!ac || muted) return;
    const f = files[surface === 'gravel' ? 'step-gravel' : 'step-grass'];
    if (f) { playFile(f, { gain: run ? 0.6 : 0.45, wet: 0.08, rate: 0.9 + R() * 0.2 }); return; }
    const t = ac.currentTime, grains = surface === 'gravel' ? 7 : 3;
    for (let i = 0; i < grains; i++) {
      const s = ac.createBufferSource(); s.buffer = stepNoise;
      const bp = ac.createBiquadFilter(); bp.type = surface === 'gravel' ? 'bandpass' : 'lowpass';
      bp.frequency.value = surface === 'gravel' ? 1800 + R() * 2500 : 900 + R() * 400; bp.Q.value = 1.2;
      const g = ac.createGain(); const st = t + i * (surface === 'gravel' ? 0.012 : 0.03) + R() * 0.01, len = surface === 'gravel' ? 0.03 + R() * 0.03 : 0.09;
      const lvl = (surface === 'gravel' ? 0.09 : 0.05) * (run ? 1.3 : 1) * (0.6 + R() * 0.4);
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(lvl, st + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, st + len);
      s.connect(bp).connect(g); out(g, (R() - 0.5) * 0.2, 1, 0.05); s.start(st, R() * 0.4); s.stop(st + len + 0.02);
    }
  }
  let stepNoise = null;

  function schedule() {
    const now = ac.currentTime, ahead = now + 0.3;
    if (!files.night) {
      for (const c of crickets) {
        if (c.trill) {
          if (now > c.next) { const len = 2 + R() * 5; c.env.gain.setTargetAtTime(1, now, 0.3); c.env.gain.setTargetAtTime(0, now + len, 0.4); c.next = now + len + 1 + R() * 6; }
          continue;
        }
        while (c.next < ahead) {
          chirp(c, c.next);
          c.next += c.period * (0.9 + R() * 0.2);
          if (R() < 0.035) c.next += 1.5 + R() * 4;
        }
      }
    }
    if (now > next.gust) { files.wind ? 0 : gust(); next.gust = now + 8 + R() * 14; }
    if (now > next.wolf) {
      const pan = R() * 1.6 - 0.8;
      if (files.wolf) { playFile(files.wolf, { pan, gain: 0.5, wet: 0.7, rate: 0.92 + R() * 0.16, lp: 2500 }); if (R() < 0.5) setTimeout(() => started && !muted && playFile(files.wolf, { pan: -pan, gain: 0.3, wet: 0.9, rate: 0.85 + R() * 0.2, lp: 1800 }), 2500 + R() * 2500); }
      else { const base = 470 + R() * 80; wolf(now + 0.1, base, pan, 0.13, 4 + R() * 1.5); if (R() < 0.55) wolf(now + 2.5 + R() * 2, base * (0.88 + R() * 0.2), -pan * 0.8, 0.08, 3.5 + R()); }
      next.wolf = now + 40 + R() * 40;
    }
    if (now > next.owl) { const pan = R() * 1.4 - 0.7; files.owl ? playFile(files.owl, { pan, gain: 0.5, wet: 0.6, lp: 3000 }) : owl(now + 0.05, pan); next.owl = now + 28 + R() * 35; }
    if (now > next.bell) { files.bell ? playFile(files.bell, { pan: -0.3, gain: 0.35, wet: 0.9, lp: 2000 }) : bell(now + 0.05); next.bell = now + 110 + R() * 60; }
    if (files.crow && now > next.crow) { playFile(files.crow, { pan: R() * 1.6 - 0.8, gain: 0.35, wet: 0.6, lp: 3500 }); next.crow = now + 50 + R() * 60; }
  }

  return {
    get started() { return started; },
    get muted() { return muted; },
    async start() {
      if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ac = new AC(); started = true;
      master = ac.createGain(); master.gain.value = muted ? 0 : 1;
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
      master.connect(comp).connect(ac.destination);
      bus = ac.createGain(); bus.connect(master);
      const conv = ac.createConvolver(); conv.buffer = impulse(4.5, 3.2, 0.85);
      verbSend = ac.createGain(); verbSend.gain.value = 0.55; verbSend.connect(conv).connect(master);
      stepNoise = noise(1);
      nightBed(); windNodes = wind(); setupCrickets();
      const t = ac.currentTime; next.wolf = t + 12 + R() * 10; next.owl = t + 6 + R() * 8; next.bell = t + 45 + R() * 30; next.crow = t + 20; next.gust = t + 2;
      timer = setInterval(schedule, 90);
      // real recordings, if present
      for (const n of ['night', 'wind', 'wolf', 'owl', 'bell', 'crow', 'step-gravel', 'step-grass']) {
        loadFile(`${n}.mp3`).then((b) => {
          if (!b) return; files[n] = b;
          if (n === 'night') playFile(b, { loop: true, gain: 0.7, wet: 0.15 });
          if (n === 'wind') playFile(b, { loop: true, gain: 0.35, wet: 0.2 });
        });
      }
    },
    setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 1, ac.currentTime, 0.2); },
    step,
    howlNow() { next.wolf = 0; },
  };
}
