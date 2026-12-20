// Synthesised WebAudio: engine, wind, scoop spray, the drop, steam hiss
// and warning beeps. Nothing is loaded; every sound is built here.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function noiseBuffer() {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function start() {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();

    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer();
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 900;
    windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();
  }

  function burst(duration, filterType, frequency, volume, sweepTo) {
    if (!ctx) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(frequency, ctx.currentTime);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, ctx.currentTime + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.connect(filter).connect(gain).connect(master);
    source.start();
    source.stop(ctx.currentTime + duration + 0.05);
  }

  function tone(frequency, duration, volume, type) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type || "sine";
    osc.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain).connect(master);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.05);
  }

  return {
    start,
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    engine(throttle, speed, flying) {
      if (!ctx) return;
      const target = flying ? 0.045 + throttle * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.12);
      engineOsc.frequency.setTargetAtTime(52 + throttle * 68, ctx.currentTime, 0.12);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.11, speed / 1600) : 0, ctx.currentTime, 0.2);
    },
    scoop() {
      burst(0.5, "highpass", 1400, 0.16, 2600);
    },
    drop() {
      burst(1.15, "lowpass", 1600, 0.3, 240);
    },
    splash() {
      burst(0.9, "bandpass", 700, 0.3, 300);
    },
    hiss() {
      burst(1.4, "highpass", 2200, 0.2, 3800);
    },
    alarm() {
      tone(880, 0.16, 0.12, "square");
      window.setTimeout(() => tone(880, 0.16, 0.12, "square"), 210);
    },
    chime() {
      tone(659, 0.35, 0.14);
      window.setTimeout(() => tone(880, 0.45, 0.14), 150);
      window.setTimeout(() => tone(1318, 0.6, 0.12), 320);
    },
    directHit() {
      burst(0.5, "bandpass", 520, 0.34, 180);
      tone(196, 0.32, 0.2, "triangle");
    },
    knockdown(combo) {
      // Reward arpeggio climbs with the combo chain.
      const base = 523 * Math.pow(1.122, Math.min(combo || 1, 6) - 1);
      tone(base, 0.3, 0.16, "triangle");
      window.setTimeout(() => tone(base * 1.26, 0.34, 0.16, "triangle"), 95);
      window.setTimeout(() => tone(base * 1.5, 0.42, 0.17, "triangle"), 190);
      window.setTimeout(() => tone(base * 2, 0.62, 0.15), 300);
      burst(0.9, "highpass", 2600, 0.14, 4200);
    },
    scoopFull() {
      tone(784, 0.22, 0.14, "triangle");
      window.setTimeout(() => tone(1175, 0.4, 0.14, "triangle"), 110);
    },
    thud() {
      burst(0.35, "lowpass", 220, 0.4, 70);
    },
  };
}
