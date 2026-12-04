// Procedural sound, no audio files: every blip is an oscillator through the
// Web Audio API, built at boot and silent until the player first presses a key
// (browsers block audio before a gesture). Mute with M. In screenshot mode the
// game never creates a context, so a still frame stays silent.
export function createAudio() {
  let context = null;
  let muted = false;
  let thrustGain = null;
  let thrustSource = null;

  function ensure() {
    if (context !== null) return context;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
      // A looping filtered-noise bed for the thruster, kept at zero gain until a burn.
      const length = context.sampleRate;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      thrustSource = context.createBufferSource();
      thrustSource.buffer = buffer;
      thrustSource.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      thrustGain = context.createGain();
      thrustGain.gain.value = 0;
      thrustSource.connect(filter).connect(thrustGain).connect(context.destination);
      thrustSource.start();
    } catch {
      context = null;
    }
    return context;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    const ctx = ensure();
    if (ctx === null) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      if (thrustGain) thrustGain.gain.value = 0;
      return muted;
    },
    get muted() {
      return muted;
    },
    setThrust(on) {
      if (muted || thrustGain === null) return;
      try {
        thrustGain.gain.setTargetAtTime(on ? 0.05 : 0, context.currentTime, 0.08);
      } catch {
        // Ignore.
      }
    },
    scan() {
      tone(880, 0.35, 'sine', 0.12, 220);
    },
    discovery() {
      tone(523, 0.18, 'triangle', 0.14);
      setTimeout(() => tone(784, 0.3, 'triangle', 0.14), 140);
    },
    harvest() {
      tone(660, 0.12, 'square', 0.06, 990);
    },
    dock() {
      tone(196, 0.25, 'sine', 0.16, 98);
    },
    hit() {
      tone(140, 0.3, 'sawtooth', 0.14, 60);
    },
    win() {
      tone(523, 0.2, 'triangle', 0.14);
      setTimeout(() => tone(659, 0.2, 'triangle', 0.14), 180);
      setTimeout(() => tone(784, 0.4, 'triangle', 0.14), 360);
    },
  };
}
