// All of the game's sound, synthesised with WebAudio on the spot: mining taps and breaks, placing,
// footsteps, the crumble grind, gem chimes, a fall whoosh, and the win and lose stings. No audio
// files, no network, and one mute key that silences everything.
export class AudioEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.lastStep = 0;
    this.lastMine = 0;
  }

  /** Browsers only allow audio after a gesture, so every play call goes through here. */
  ensure() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
      return true;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    this.context = new Ctx();
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.context.destination);
    this.noiseBuffer = this.makeNoise(1.2);
    return true;
  }

  makeNoise(seconds) {
    const rate = this.context.sampleRate;
    const buffer = this.context.createBuffer(1, Math.floor(rate * seconds), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.linearRampToValueAtTime(muted ? 0 : 0.5, this.context.currentTime + 0.05);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  get now() {
    return this.context.currentTime;
  }

  tone({ type = 'sine', freq = 440, to = null, dur = 0.2, gain = 0.2, delay = 0, detune = 0 }) {
    if (!this.ensure()) return;
    const t = this.now + delay;
    const osc = this.context.createOscillator();
    const amp = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    osc.detune.value = detune;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  noise({ dur = 0.2, gain = 0.2, type = 'bandpass', freq = 800, to = null, q = 1, delay = 0 }) {
    if (!this.ensure()) return;
    const t = this.now + delay;
    const source = this.context.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    if (to !== null) filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
    filter.Q.value = q;
    const amp = this.context.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    source.connect(filter).connect(amp).connect(this.master);
    source.start(t);
    source.stop(t + dur + 0.05);
  }

  /** A short tick while a block is being worked on, throttled so a hold does not machine-gun. */
  mineTick() {
    const t = performance.now();
    if (t - this.lastMine < 110) return;
    this.lastMine = t;
    this.noise({ dur: 0.07, gain: 0.1, type: 'bandpass', freq: 1500 + Math.random() * 600, q: 1.4 });
  }

  blockBreak() {
    this.noise({ dur: 0.22, gain: 0.28, type: 'lowpass', freq: 1800, to: 320, q: 0.8 });
    this.tone({ type: 'triangle', freq: 180, to: 90, dur: 0.18, gain: 0.12 });
  }

  place() {
    this.tone({ type: 'sine', freq: 150, to: 70, dur: 0.16, gain: 0.22 });
    this.noise({ dur: 0.1, gain: 0.13, type: 'lowpass', freq: 900, to: 300 });
  }

  step() {
    const t = performance.now();
    if (t - this.lastStep < 180) return;
    this.lastStep = t;
    this.noise({ dur: 0.08, gain: 0.07, type: 'lowpass', freq: 520 + Math.random() * 180, to: 200 });
  }

  land() {
    this.noise({ dur: 0.16, gain: 0.2, type: 'lowpass', freq: 420, to: 120 });
    this.tone({ type: 'sine', freq: 110, to: 60, dur: 0.16, gain: 0.14 });
  }

  crumble() {
    this.noise({ dur: 0.5, gain: 0.2, type: 'bandpass', freq: 1200, to: 180, q: 0.7 });
    this.tone({ type: 'sawtooth', freq: 72, to: 46, dur: 0.45, gain: 0.07 });
  }

  collapse() {
    this.noise({ dur: 1.1, gain: 0.3, type: 'lowpass', freq: 900, to: 90, q: 1 });
    this.tone({ type: 'sine', freq: 90, to: 38, dur: 1.0, gain: 0.18 });
  }

  gem() {
    this.tone({ type: 'triangle', freq: 880, dur: 0.16, gain: 0.16 });
    this.tone({ type: 'triangle', freq: 1320, dur: 0.22, gain: 0.12, delay: 0.07 });
    this.tone({ type: 'sine', freq: 1760, dur: 0.3, gain: 0.08, delay: 0.14 });
  }

  anchorPlaced() {
    this.tone({ type: 'sine', freq: 220, to: 440, dur: 0.5, gain: 0.14 });
    this.tone({ type: 'triangle', freq: 660, dur: 0.6, gain: 0.07, delay: 0.1 });
    this.noise({ dur: 0.5, gain: 0.05, type: 'highpass', freq: 2000 });
  }

  fall() {
    this.tone({ type: 'sine', freq: 700, to: 80, dur: 1.3, gain: 0.2 });
    this.noise({ dur: 1.4, gain: 0.16, type: 'bandpass', freq: 900, to: 120, q: 0.6 });
  }

  hurt() {
    this.tone({ type: 'sawtooth', freq: 160, to: 60, dur: 0.35, gain: 0.18 });
    this.noise({ dur: 0.3, gain: 0.2, type: 'lowpass', freq: 700, to: 100 });
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => this.tone({ type: 'triangle', freq, dur: 0.5, gain: 0.15, delay: i * 0.13 }));
    notes.forEach((freq, i) => this.tone({ type: 'sine', freq: freq * 2, dur: 0.35, gain: 0.06, delay: 0.5 + i * 0.13 }));
  }

  lose() {
    const notes = [392, 349.23, 293.66, 196];
    notes.forEach((freq, i) => this.tone({ type: 'sawtooth', freq, dur: 0.55, gain: 0.11, delay: i * 0.18 }));
    this.noise({ dur: 1.4, gain: 0.12, type: 'lowpass', freq: 600, to: 80, delay: 0.6 });
  }

  ui() {
    this.tone({ type: 'square', freq: 620, dur: 0.08, gain: 0.06 });
  }
}
