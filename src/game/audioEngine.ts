/**
 * Procedural Web Audio API synthesizer + Turkish AI ATC radio voice for GÖKVATAN:
 * - Dynamic jet turbine whine + filtered exhaust roar reacting to throttle & afterburner
 * - Canopy-open vs canopy-closed acoustic low-pass filter
 * - Radar lock tones, missile launch whoosh, explosion boom, and Turkish radio ATC callouts
 */

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private jetOsc: OscillatorNode | null = null;
  private jetOscGain: GainNode | null = null;
  private roarGain: GainNode | null = null;
  private roarFilter: BiquadFilterNode | null = null;
  private abGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;
  private initialized = false;
  private trVoice: SpeechSynthesisVoice | null = null;
  private lastAtcText = '';
  private lastAtcAt = 0;
  private onAtcSubtitle: ((text: string) => void) | null = null;

  setAtcSubtitleListener(cb: (text: string) => void): void {
    this.onAtcSubtitle = cb;
  }

  unlock(): void {
    this.pickTurkishVoice();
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

      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.94 * b0 + w * 0.06;
        data[i] = b0 * 2.5 + w * 0.35;
      }
      this.noiseBuf = noiseBuf;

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
      // Fail silently
    }
  }

  private pickTurkishVoice(): void {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const voices = window.speechSynthesis.getVoices();
      const exact = voices.find((v) => /^tr[-_]TR/i.test(v.lang));
      const partial = voices.find((v) => v.lang.toLowerCase().startsWith('tr'));
      this.trVoice = exact ?? partial ?? null;
    } catch {
      this.trVoice = null;
    }
  }

  /**
   * Speaks a Turkish ATC / tactical radio callout via Web Speech API with radio beep squelch.
   */
  speakAtc(text: string, priority = false): void {
    const now = performance.now();
    if (!priority && text === this.lastAtcText && now - this.lastAtcAt < 4500) return;
    if (!priority && now - this.lastAtcAt < 1800) return;

    this.lastAtcText = text;
    this.lastAtcAt = now;
    this.onAtcSubtitle?.(text);

    if (this.muted) return;
    this.playServo('radio_beep');

    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      if (!this.trVoice) this.pickTurkishVoice();
      if (priority) {
        window.speechSynthesis.cancel();
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'tr-TR';
      if (this.trVoice) utter.voice = this.trVoice;
      utter.rate = 1.06;
      utter.pitch = 0.94;
      utter.volume = 0.92;
      window.speechSynthesis.speak(utter);
    } catch {
      // Subtitle still displays cleanly even if SpeechSynthesis is blocked
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.34, this.ctx.currentTime, 0.05);
    }
    if (muted) {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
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

    const speedNoise = Math.min(1, params.airspeed / 190) * 0.14;
    this.roarGain.gain.setTargetAtTime((0.04 + params.throttle * 0.24 + speedNoise) * muffle, t, 0.08);
    this.roarFilter.frequency.setTargetAtTime((240 + params.throttle * 980) * muffle, t, 0.1);

    this.abGain.gain.setTargetAtTime(params.afterburner ? 0.42 * muffle : 0, t, 0.08);
  }

  playServo(
    kind:
      | 'gear'
      | 'canopy'
      | 'ui'
      | 'crash'
      | 'checkpoint'
      | 'radio_beep'
      | 'lock_beep'
      | 'locked'
      | 'missile'
      | 'explosion',
  ): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;

    if (kind === 'missile' && this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(1400, t);
      filt.frequency.exponentialRampToValueAtTime(420, t + 1.1);
      filt.Q.value = 0.7;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.45, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
      src.connect(filt);
      filt.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 1.3);
      return;
    }

    if (kind === 'explosion' && this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(480, t);
      filt.frequency.exponentialRampToValueAtTime(55, t + 1.4);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.65, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
      src.connect(filt);
      filt.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 1.55);
      return;
    }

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
    } else if (kind === 'radio_beep') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(1320, t);
      gain.gain.setValueAtTime(0.04, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.06);
    } else if (kind === 'lock_beep') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    } else if (kind === 'locked') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1480, t);
      osc.frequency.setValueAtTime(1680, t + 0.09);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.27);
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
      window.speechSynthesis?.cancel();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.initialized = false;
  }
}
