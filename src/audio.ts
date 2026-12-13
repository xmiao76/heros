/** Original synthesized audio (no samples): distinct movement / hit / block /
 *  landing sounds and a phase-reactive drum-and-pluck loop, all WebAudio. */

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicTimer: number | null = null;
  private step16 = 0;
  muted = false;
  phase: 1 | 2 | 3 = 1;
  musicOn = false;

  /** Must be called from a user gesture (Enter key / click). */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02);
    }
  }

  private env(node: GainNode, t: number, peak: number, decay: number): void {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + 0.008);
    node.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  }

  private noiseBurst(dur: number, filterType: BiquadFilterType, f0: number, f1: number, peak: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(f0, t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, peak, dur);
    src.connect(flt).connect(g).connect(this.master);
    src.start(t);
  }

  private tone(freq0: number, freq1: number, dur: number, type: OscillatorType, peak: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, peak, dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  step(): void { this.noiseBurst(0.07, "lowpass", 700, 240, 0.10); }
  dash(): void { this.noiseBurst(0.16, "bandpass", 500, 1500, 0.10); }
  jump(): void { this.noiseBurst(0.09, "highpass", 900, 2000, 0.05); }
  land(heavy = false): void {
    this.tone(heavy ? 95 : 120, 45, heavy ? 0.28 : 0.16, "sine", heavy ? 0.5 : 0.28);
    this.noiseBurst(heavy ? 0.2 : 0.1, "lowpass", 500, 160, heavy ? 0.3 : 0.16);
  }
  whoosh(big = false): void {
    this.noiseBurst(big ? 0.26 : 0.15, "bandpass", big ? 380 : 700, big ? 1600 : 2200, big ? 0.22 : 0.13);
  }
  hit(heavy = false): void {
    this.tone(heavy ? 150 : 190, 55, heavy ? 0.22 : 0.15, "sine", heavy ? 0.55 : 0.4);
    this.noiseBurst(0.08, "lowpass", 1600, 400, 0.28);
  }
  block(): void {
    this.tone(1240, 880, 0.12, "square", 0.12);
    this.tone(2480, 1900, 0.07, "square", 0.06);
  }
  /** A distinct two-part cue per boss move, so warnings are identifiable
   *  by ear as well as by the late-windup pose. */
  warning(move?: string): void {
    switch (move) {
      case "swing": // low falling pair: heavy blade being raised
        this.tone(196, 147, 0.2, "triangle", 0.17);
        this.tone(131, 98, 0.24, "triangle", 0.15, 0.13);
        break;
      case "rush": // three rising pulses: gathering momentum
        this.tone(98, 98, 0.08, "square", 0.1);
        this.tone(123, 123, 0.08, "square", 0.11, 0.09);
        this.tone(165, 165, 0.1, "square", 0.12, 0.18);
        this.noiseBurst(0.18, "lowpass", 500, 180, 0.1);
        break;
      case "grab": // short mid-register double tap: a hand reaching
        this.tone(330, 262, 0.09, "square", 0.1);
        this.tone(262, 196, 0.11, "square", 0.09, 0.09);
        break;
      case "spin": // rising sweep: rotation building
        this.tone(220, 523, 0.26, "sawtooth", 0.07);
        this.noiseBurst(0.24, "bandpass", 600, 2400, 0.09);
        break;
      default:
        this.tone(196, 196, 0.16, "triangle", 0.16);
        this.tone(147, 147, 0.2, "triangle", 0.14, 0.12);
    }
  }
  grabSfx(): void { this.noiseBurst(0.14, "lowpass", 900, 300, 0.3); this.tone(140, 80, 0.18, "sine", 0.3); }
  burstSfx(): void { this.noiseBurst(0.4, "bandpass", 300, 2600, 0.2); this.tone(330, 660, 0.32, "sawtooth", 0.06); }
  phaseSting(p: number): void {
    this.tone(98, 98, 0.5, "triangle", 0.3);
    this.tone(p >= 3 ? 147 : 131, p >= 3 ? 147 : 131, 0.5, "triangle", 0.22, 0.1);
    this.noiseBurst(0.4, "lowpass", 800, 200, 0.18);
  }
  ko(): void {
    this.tone(160, 38, 0.7, "sine", 0.6);
    this.noiseBurst(0.5, "lowpass", 600, 90, 0.35);
  }

  /** Phase-reactive loop: war drum + sparse plucked notes. Tempo and
   *  density rise with Lü Bu's phase; transitions never stop the loop. */
  startMusic(): void {
    this.unlock();
    if (!this.ctx || this.musicTimer !== null) { this.musicOn = true; return; }
    this.musicOn = true;
    const scale = [110, 131, 147, 165, 196, 220];
    const beat = () => {
      if (!this.ctx || !this.musicOn) return;
      const s = this.step16++;
      const phase = this.phase;
      const barPos = s % 16;
      if (barPos % 8 === 0) this.tone(72, 40, 0.34, "sine", 0.30); // deep drum
      if (phase >= 2 && barPos % 8 === 4) this.tone(88, 48, 0.26, "sine", 0.22);
      if (phase >= 3 && barPos % 4 === 2) this.tone(98, 55, 0.2, "sine", 0.16);
      if (phase >= 3 && barPos % 2 === 1) this.noiseBurst(0.03, "highpass", 4000, 6000, 0.03);
      const density = phase === 1 ? 0.16 : phase === 2 ? 0.26 : 0.38;
      if (Math.random() < density) {
        const f = scale[Math.floor(Math.random() * scale.length)] * 2;
        this.tone(f, f * 0.99, 0.32, "triangle", 0.07);
      }
      const interval = phase === 1 ? 148 : phase === 2 ? 132 : 116;
      this.musicTimer = window.setTimeout(beat, interval);
    };
    beat();
  }

  stopMusic(): void {
    this.musicOn = false;
    if (this.musicTimer !== null) { clearTimeout(this.musicTimer); this.musicTimer = null; }
  }
}
