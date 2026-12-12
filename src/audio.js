// Night ambience, generated entirely with the Web Audio API (no sound files):
// a chorus of crickets, soft wind, and an occasional distant wolf howl.
// Browsers only allow audio after a user gesture, so call start() from a click/key.

export function createAmbience() {
  let ctx = null, master = null, reverb = null, timer = null, nextHowl = 0, muted = false;
  const crickets = [];

  function noiseBuffer(seconds) {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function impulse(seconds, decay) {
    const len = ctx.sampleRate * seconds, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }

  function setupWind() {
    const src = ctx.createBufferSource(); src.buffer = noiseBuffer(4); src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 0.7;
    const g = ctx.createGain(); g.gain.value = 0.045;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lfoG = ctx.createGain(); lfoG.gain.value = 220;
    lfo.connect(lfoG).connect(lp.frequency);
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11; const lfo2G = ctx.createGain(); lfo2G.gain.value = 0.02;
    lfo2.connect(lfo2G).connect(g.gain);
    src.connect(lp).connect(g).connect(master); src.start(); lfo.start(); lfo2.start();
  }

  function setupCrickets() {
    for (let i = 0; i < 7; i++) {
      const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.8 - 0.9;
      const g = ctx.createGain(); g.gain.value = 0.012 + Math.random() * 0.02;
      pan.connect(g); g.connect(master); g.connect(reverb.send);
      crickets.push({ pan, freq: 4100 + Math.random() * 1300, next: ctx.currentTime + Math.random() * 2, rate: 0.55 + Math.random() * 0.7, pulses: 3 + ((Math.random() * 3) | 0) });
    }
  }
  function chirp(c, t) {
    const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = c.freq;
    const env = ctx.createGain(); env.gain.value = 0;
    osc.connect(env).connect(c.pan);
    const pulse = 0.016, gap = 0.022;
    for (let p = 0; p < c.pulses; p++) {
      const s = t + p * (pulse + gap);
      env.gain.setValueAtTime(0, s); env.gain.linearRampToValueAtTime(1, s + 0.004); env.gain.linearRampToValueAtTime(0, s + pulse);
    }
    osc.start(t); osc.stop(t + c.pulses * (pulse + gap) + 0.05);
  }

  function howl(t, base, pan, level) {
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2; const vibG = ctx.createGain(); vibG.gain.value = 0;
    vib.connect(vibG).connect(osc.frequency);
    const f = osc.frequency;
    f.setValueAtTime(base * 0.75, t); f.exponentialRampToValueAtTime(base * 1.12, t + 1.1);
    f.setValueAtTime(base * 1.12, t + 2.6); f.exponentialRampToValueAtTime(base * 0.82, t + 3.8);
    vibG.gain.setValueAtTime(0, t + 0.9); vibG.gain.linearRampToValueAtTime(base * 0.018, t + 1.6);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 800; f1.Q.value = 3;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1250; f2.Q.value = 5;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    const env = ctx.createGain(); env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.45); env.gain.setValueAtTime(level, t + 3.0); env.gain.linearRampToValueAtTime(0, t + 4.0);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    const mix = ctx.createGain();
    osc.connect(f1).connect(mix); osc.connect(f2).connect(mix);
    mix.connect(lp).connect(env).connect(p);
    const dry = ctx.createGain(); dry.gain.value = 0.35; p.connect(dry).connect(master); p.connect(reverb.send);
    osc.start(t); vib.start(t); osc.stop(t + 4.2); vib.stop(t + 4.2);
  }

  function schedule() {
    const now = ctx.currentTime, ahead = now + 0.3;
    for (const c of crickets) {
      while (c.next < ahead) {
        chirp(c, c.next);
        c.next += c.rate * (0.85 + Math.random() * 0.3);
        if (Math.random() < 0.06) c.next += 2 + Math.random() * 5; // occasional pause
      }
    }
    if (now > nextHowl) {
      const pan = Math.random() * 1.6 - 0.8, base = 430 + Math.random() * 120;
      howl(now + 0.1, base, pan, 0.09);
      if (Math.random() < 0.5) howl(now + 2.8 + Math.random() * 2, base * (0.85 + Math.random() * 0.3), -pan * 0.7, 0.06); // a second wolf answers
      nextHowl = now + 30 + Math.random() * 45;
    }
  }

  return {
    get started() { return !!ctx; },
    get muted() { return muted; },
    start() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
      const comp = ctx.createDynamicsCompressor(); master.connect(comp).connect(ctx.destination);
      const conv = ctx.createConvolver(); conv.buffer = impulse(3.2, 2.6);
      const send = ctx.createGain(); send.gain.value = 0.6; send.connect(conv).connect(master);
      reverb = { send };
      setupWind(); setupCrickets();
      nextHowl = ctx.currentTime + 8 + Math.random() * 10;
      timer = setInterval(schedule, 100);
    },
    setMuted(m) {
      muted = m;
      if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.2);
    },
    howlNow() { if (ctx) nextHowl = 0; },
    stop() { clearInterval(timer); if (ctx) ctx.close(); ctx = null; },
  };
}
