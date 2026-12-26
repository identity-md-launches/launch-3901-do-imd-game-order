// All sound effects are synthesised with the Web Audio API. Nothing is created
// until unlock() runs inside the first click, so nothing plays before it.

type Wave = OscillatorType;

const MUTE_KEY = 'shardvale.muted';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = localStorage.getItem(MUTE_KEY) === '1';

  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  private tone(freq: number, end: number, dur: number, wave: Wave, vol: number, delay = 0): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(dur: number, freq: number, vol: number, delay = 0): void {
    if (!this.ctx || !this.master || !this.noise || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freq * 0.4, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  coin(): void {
    this.tone(988, 990, 0.08, 'square', 0.12);
    this.tone(1319, 1320, 0.18, 'square', 0.12, 0.07);
  }
  shard(): void {
    this.tone(660, 1320, 0.25, 'sine', 0.25);
    this.tone(990, 1980, 0.25, 'triangle', 0.1, 0.05);
  }
  swing(): void {
    this.hiss(0.16, 2400, 0.35);
  }
  shoot(): void {
    this.tone(500, 180, 0.14, 'triangle', 0.3);
  }
  hit(): void {
    this.tone(220, 90, 0.1, 'square', 0.2);
    this.hiss(0.08, 1200, 0.25);
  }
  defeat(): void {
    this.tone(330, 60, 0.3, 'sawtooth', 0.15);
    this.hiss(0.25, 800, 0.3);
  }
  hurt(): void {
    this.tone(180, 70, 0.25, 'sawtooth', 0.25);
  }
  heal(): void {
    this.tone(523, 784, 0.2, 'sine', 0.25);
  }
  talk(): void {
    this.tone(440, 520, 0.07, 'triangle', 0.2);
    this.tone(520, 600, 0.07, 'triangle', 0.2, 0.08);
  }
  task(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.22, 'triangle', 0.25, i * 0.09));
  }
  swap(): void {
    this.tone(700, 900, 0.06, 'square', 0.08);
  }
  win(): void {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, f, 0.3, 'triangle', 0.25, i * 0.12));
  }
  lose(): void {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, f * 0.98, 0.35, 'sawtooth', 0.15, i * 0.16));
  }
}
