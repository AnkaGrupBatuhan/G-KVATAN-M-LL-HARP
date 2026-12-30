/**
 * Procedural Web Audio API synthesizer for GÖKVATAN:
 * - Dynamic jet turbine whine + filtered exhaust roar reacting to throttle & afterburner
 * - Canopy-open vs canopy-closed acoustic low-pass filter
 * - Hydraulic landing gear servo & canopy actuator sounds
 * - Touchdown tire screech, wind rush, crash thud, and tactical UI tones
 */

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private jetOsc: OscillatorNode | null = null;
  private jetOscGain: GainNode | null = null;
  private roarGain: GainNode | null = null;
  private roarFilter: BiquadFilterNode | null = null;
  private abGain: GainNode | null = null;
  private muted = false;
  private initialized = false;

  unlock(): void {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.34;
      master.connect(ctx.destination);
      this.masterGain = master;

      // White/pink-ish noise buffer for jet exhaust & wind roar
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.94 * b0 + w * 0.06;
        data[i] = b0 * 2.5 + w * 0.35;
      }

      // Main exhaust noise channel
      const roarSrc = ctx.createBufferSource();
      roarSrc.buffer = noiseBuf;
      roarSrc.loop = true;
      const roarFilter = ctx.createBiquadFilter();
      roarFilter.type = 'lowpass';
      roarFilter.frequency.value = 380;
      const roarGain = ctx.createGain();
      roarGain.gain.value = 0.0;
      roarSrc.connect(roarFilter);
      roarFilter.connect(roarGain);
      roarGain.connect(master);
      roarSrc.start();

      // Afterburner crackle low rumble
      const abSrc = ctx.createBufferSource();
      abSrc.buffer = noiseBuf;
      abSrc.loop = true;
      const abFilter = ctx.createBiquadFilter();
      abFilter.type = 'bandpass';
      abFilter.frequency.value = 115;
      abFilter.Q.value = 0.8;
      const abGain = ctx.createGain();
      abGain.gain.value = 0;
      abSrc.connect(abFilter);
      abFilter.connect(abGain);
      abGain.connect(master);
      abSrc.start();

      // Turbine high-pitched whine oscillator
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 220;
      const oscFilter = ctx.createBiquadFilter();
      oscFilter.type = 'bandpass';
      oscFilter.frequency.value = 600;
      oscFilter.Q.value = 3.5;
      const oscGain = ctx.createGain();
      oscGain.gain.value = 0;
      osc.connect(oscFilter);
      oscFilter.connect(oscGain);
      oscGain.connect(master);
      osc.start();

      this.jetOsc = osc;
      this.jetOscGain = oscGain;
      this.roarGain = roarGain;
      this.roarFilter = roarFilter;
      this.abGain = abGain;
      this.initialized = true;
    } catch {
      // Fail silently on restricted environments
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.34, this.ctx.currentTime, 0.05);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  updateFlight(params: {
    active: boolean;
    throttle: number;
    afterburner: boolean;
    airspeed: number;
    isCockpit: boolean;
    canopyOpen: number;
    isVehicle: boolean;
  }): void {
    if (!this.initialized || !this.ctx || !this.jetOsc || !this.jetOscGain || !this.roarGain || !this.roarFilter || !this.abGain) {
      return;
    }
    const t = this.ctx.currentTime;
    if (!params.active) {
      this.jetOscGain.gain.setTargetAtTime(0, t, 0.1);
      this.roarGain.gain.setTargetAtTime(0, t, 0.1);
      this.abGain.gain.setTargetAtTime(0, t, 0.1);
      return;
    }

    if (params.isVehicle) {
      this.jetOsc.frequency.setTargetAtTime(65 + params.throttle * 95, t, 0.08);
      this.jetOscGain.gain.setTargetAtTime(0.06 + params.throttle * 0.08, t, 0.08);
      this.roarGain.gain.setTargetAtTime(0.05 + params.throttle * 0.08, t, 0.08);
      this.roarFilter.frequency.setTargetAtTime(220, t, 0.08);
      this.abGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }

    const muffle = params.isCockpit ? 0.55 + params.canopyOpen * 0.45 : 1.0;
    const freq = 180 + params.throttle * 420 + (params.afterburner ? 90 : 0);
    this.jetOsc.frequency.setTargetAtTime(freq, t, 0.1);
    this.jetOscGain.gain.setTargetAtTime((0.025 + params.throttle * 0.065) * muffle, t, 0.1);

    const speedNoise = Math.min(1, params.airspeed / 160) * 0.12;
    this.roarGain.gain.setTargetAtTime((0.04 + params.throttle * 0.24 + speedNoise) * muffle, t, 0.08);
    this.roarFilter.frequency.setTargetAtTime((240 + params.throttle * 980) * muffle, t, 0.1);

    this.abGain.gain.setTargetAtTime(params.afterburner ? 0.42 * muffle : 0, t, 0.08);
  }

  playServo(kind: 'gear' | 'canopy' | 'ui' | 'crash' | 'checkpoint'): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (kind === 'gear') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(115, t);
      osc.frequency.linearRampToValueAtTime(92, t + 0.65);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.72);
    } else if (kind === 'canopy') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.linearRampToValueAtTime(340, t + 0.45);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.52);
    } else if (kind === 'checkpoint') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587, t);
      osc.frequency.setValueAtTime(880, t + 0.08);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.32);
    } else if (kind === 'crash') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.65);
      gain.gain.setValueAtTime(0.32, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.72);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, t);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    }
  }

  dispose(): void {
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.initialized = false;
  }
}
