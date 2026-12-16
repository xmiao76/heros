// All sound is synthesized WebAudio — original, no audio files, no samples.
// Distinct cues per §2/§4: footsteps, whooshes, hits, blocks, landings, a
// unique warning per Lü Bu move, grab/throw, phase stings, KO, and a
// phase-reactive percussion/string loop that pauses with the game.
import type { SimEvent } from './combat/sim';

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicTimer: number | null = null;
  private nextNoteTime = 0;
  private beat = 0;
  muted: boolean;

  constructor(muted: boolean) {
    this.muted = muted;
  }

  ensure(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, when = 0): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, gain: number, filterFreq: number, type: BiquadFilterType = 'lowpass', when = 0): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t0 = this.ctx.currentTime + when;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  handle(event: SimEvent): void {
    if (!this.ctx || this.muted) return;
    switch (event.type) {
      case 'step':
        this.noise(0.07, event.fighter === 'lu' ? 0.22 : 0.14, 420);
        break;
      case 'dash':
        this.noise(0.16, 0.2, 1400, 'bandpass');
        break;
      case 'jump':
        this.noise(0.1, 0.12, 800, 'bandpass');
        break;
      case 'land':
        this.noise(0.12, 0.25, 300);
        this.tone(70, 0.12, 'sine', 0.2, 45);
        break;
      case 'hit':
        this.noise(0.1, 0.35, 900);
        this.tone(150, 0.14, 'triangle', 0.35, 60);
        break;
      case 'block':
        this.tone(840, 0.09, 'square', 0.12, 620);
        this.noise(0.06, 0.18, 3200, 'highpass');
        break;
      case 'whiff':
        this.noise(0.14, 0.16, 1800, 'bandpass');
        break;
      case 'warn':
        // A distinct warning per boss move (§4).
        if (event.move === 'swing') { this.tone(196, 0.22, 'sawtooth', 0.14, 147); }
        else if (event.move === 'rushWarn' || event.move === 'rush') { this.tone(98, 0.3, 'sawtooth', 0.2, 65); this.noise(0.2, 0.12, 500); }
        else if (event.move === 'grab') { this.tone(330, 0.12, 'square', 0.14, 262); this.tone(330, 0.12, 'square', 0.14, 262, 0.14); }
        else if (event.move === 'spin') { this.tone(523, 0.28, 'sawtooth', 0.12, 784); }
        else if (event.move === 'guard') { this.tone(262, 0.1, 'triangle', 0.12); }
        break;
      case 'grab':
        this.noise(0.18, 0.3, 600);
        this.tone(110, 0.2, 'triangle', 0.25, 70);
        break;
      case 'throwLand':
        this.noise(0.2, 0.4, 350);
        this.tone(60, 0.25, 'sine', 0.4, 38);
        break;
      case 'phase':
        this.tone(392, 0.3, 'sawtooth', 0.16);
        this.tone(523, 0.35, 'sawtooth', 0.16, undefined, 0.12);
        this.tone(659, 0.45, 'sawtooth', 0.14, undefined, 0.24);
        break;
      case 'burstCost':
        this.tone(220, 0.2, 'triangle', 0.18, 160);
        break;
      case 'ko':
        this.noise(0.5, 0.4, 500);
        this.tone(82, 0.7, 'sine', 0.45, 36);
        break;
      default:
        break;
    }
  }

  /** Whoosh when an attack's active window opens (called by the scene). */
  whoosh(heavy: boolean): void {
    this.noise(heavy ? 0.22 : 0.13, heavy ? 0.28 : 0.18, heavy ? 900 : 1600, 'bandpass');
  }

  startMusic(phase: 1 | 2 | 3): void {
    this.ensure();
    if (!this.ctx || this.musicTimer !== null) return;
    this.nextNoteTime = this.ctx.currentTime + 0.06;
    this.beat = 0;
    const tick = () => {
      if (!this.ctx) return;
      const tempo = phase === 3 ? 0.34 : phase === 2 ? 0.42 : 0.5;
      while (this.nextNoteTime < this.ctx.currentTime + 0.18) {
        const when = this.nextNoteTime - this.ctx.currentTime;
        const b = this.beat % 8;
        // Low drum on 0 and 4, offbeat tick, sparse plucked minor line.
        if (b === 0 || b === 4) this.tone(65, 0.22, 'sine', 0.35, 42, when);
        if (b === 2 || b === 6) this.noise(0.05, 0.1, 2400, 'highpass', when);
        const line = [110, 0, 131, 0, 98, 0, 147, 123][b] ?? 0;
        if (line > 0) this.tone(line * 2, 0.24, 'triangle', 0.07, undefined, when);
        if (phase >= 2 && b === 7) this.tone(165, 0.18, 'triangle', 0.06, undefined, when);
        this.nextNoteTime += tempo;
        this.beat += 1;
      }
    };
    tick();
    this.musicTimer = window.setInterval(tick, 80);
  }

  setPhase(phase: 1 | 2 | 3): void {
    if (this.musicTimer !== null) {
      this.stopMusic();
      this.startMusic(phase);
    }
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}
