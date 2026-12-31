/**
 * Authentic Military ATC Radio Audio Engine + Jet Turbine Synth for GÖKVATAN:
 * - Plays the user's 5 custom ElevenLabs Turkish MP3 radio callouts routed through a
 *   clean Web Audio API radio bandpass/compressor chain (zero robotic browser TTS!).
 * - Procedural jet turbine whine, exhaust roar, afterburner boom, radar lock tone,
 *   missile launch whoosh, explosion, and motorcycle/4x4 engine acoustics.
 */

export type AtcClipKey =
  | 'carrier_approach'
  | 'takeoff'
  | 'kaan_board'
  | 'kizilelma_fly'
  | 'landing_clear';

const ATC_CLIPS: Record<AtcClipKey, { url: string; subtitle: string }> = {
  carrier_approach: {
    url: './assets/aistudio/ElevenLabs_audio_elevenlabs-v4_TCG_Anadolu__L4_2026-12-31T08_18_25_8dd9d303.mp3',
    subtitle: 'TCG Anadolu, L-400. Yaklaştın. Dikkatli iniş yap.',
  },
  takeoff: {
    url: './assets/aistudio/ElevenLabs_audio_elevenlabs-v4__warmly__Kalk___2026-12-31T08_19_20_e4e4b79e.mp3',
    subtitle: 'Kalkış izni serbest. İyi uçuşlar.',
  },
  kaan_board: {
    url: './assets/aistudio/ElevenLabs_audio_elevenlabs-v4_KAAN_muharip_u__2026-12-31T08_21_22_08caf4d4.mp3',
    subtitle: 'KAAN muharip uçağına gidelim.',
  },
  kizilelma_fly: {
    url: './assets/aistudio/ElevenLabs_audio_elevenlabs-v4_K_z_lelma_y__u__2026-12-31T08_21_24_530e8606.mp3',
    subtitle: "Kızılelma'yı uçuralım.",
  },
  landing_clear: {
    url: './assets/aistudio/ElevenLabs_audio_elevenlabs-v4__ni__serbest._K_2026-12-31T08_20_24_ef8bfb8b.mp3',
    subtitle: 'İniş serbest. Kanatları kapatın ve tekerlekleri açın.',
  },
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private radioInput: AudioNode | null = null;
  private activeRadioSource: AudioBufferSourceNode | null = null;
  private clipBuffers = new Map<AtcClipKey, AudioBuffer>();
  private loadingClips = false;
  private lastClipAt = new Map<AtcClipKey, number>();

  private jetOsc: OscillatorNode | null = null;
  private jetOscGain: GainNode | null = null;
  private roarGain: GainNode | null = null;
  private roarFilter: BiquadFilterNode | null = null;
  private abGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private muted = false;
  private initialized = false;
  private engineGainScale = 1;
  private sfxGainScale = 1;
  private radioGainScale = 1;
  private radioGainNode: GainNode | null = null;
  private lastSubAt = 0;
  private onAtcSubtitle: ((text: string) => void) | null = null;

  setMixVolumes(engineVol: number, sfxVol: number, radioVol: number): void {
    this.engineGainScale = Math.max(0, Math.min(1, engineVol));
    this.sfxGainScale = Math.max(0, Math.min(1, sfxVol));
    this.radioGainScale = Math.max(0, Math.min(1, radioVol));
    if (this.radioGainNode) {
      this.radioGainNode.gain.value = 1.65 * this.radioGainScale;
    }
  }

  setAtcSubtitleListener(cb: (text: string) => void): void {
    this.onAtcSubtitle = cb;
  }

  unlock(): void {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.clipBuffers.size === 0 && !this.loadingClips) {
        void this.preloadAtcClips();
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.36;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Studio-clean military ATC radio chain: highpass -> subtle presence EQ -> lowpass -> soft compressor
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 210;
      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 1650;
      presence.Q.value = 1.0;
      presence.gain.value = 2.5;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4600;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 4;
      const radioGain = ctx.createGain();
      radioGain.gain.value = 1.65 * this.radioGainScale;
      hp.connect(presence);
      presence.connect(lp);
      lp.connect(comp);
      comp.connect(radioGain);
      radioGain.connect(master);
      this.radioGainNode = radioGain;
      this.radioInput = hp;

      // Shared pink-ish noise buffer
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

      void this.preloadAtcClips();
    } catch {
      // Ignore audio init errors gracefully
    }
  }

  private async preloadAtcClips(): Promise<void> {
    if (!this.ctx || this.loadingClips) return;
    this.loadingClips = true;
    const entries = Object.entries(ATC_CLIPS) as Array<[AtcClipKey, { url: string; subtitle: string }]>;
    await Promise.all(
      entries.map(async ([key, meta]) => {
        try {
          const res = await fetch(meta.url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          if (!this.ctx) return;
          const buf = await this.ctx.decodeAudioData(arr);
          this.clipBuffers.set(key, buf);
        } catch {
          // Skip unavailable clip silently
        }
      }),
    );
    this.loadingClips = false;
  }

  /**
   * Plays one of the user's authentic ElevenLabs Turkish ATC MP3 recordings through
   * the Web Audio API military radio chain, with subtle squelch click & subtitle!
   */
  playAtcClip(key: AtcClipKey, priority = false, cooldownMs = 6000): void {
    const meta = ATC_CLIPS[key];
    const now = performance.now();
    const last = this.lastClipAt.get(key) ?? 0;
    if (!priority && now - last < cooldownMs) return;
    this.lastClipAt.set(key, now);
    this.lastSubAt = now;
    this.onAtcSubtitle?.(meta.subtitle);

    if (this.muted || !this.initialized || !this.ctx || !this.radioInput) return;

    this.playServo('radio_beep');
    const buf = this.clipBuffers.get(key);
    if (!buf) {
      // Lazy fetch+play on first gesture if preload still running
      void fetch(meta.url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((arr) => (arr && this.ctx ? this.ctx.decodeAudioData(arr) : null))
        .then((decoded) => {
          if (!decoded) return;
          this.clipBuffers.set(key, decoded);
          if (!this.muted) this.startBufferOnRadio(decoded);
        })
        .catch(() => {});
      return;
    }

    if (priority && this.activeRadioSource) {
      try {
        this.activeRadioSource.stop();
      } catch {
        // already stopped
      }
      this.activeRadioSource = null;
    }
    this.startBufferOnRadio(buf);
  }

  private startBufferOnRadio(buf: AudioBuffer): void {
    if (!this.ctx || !this.radioInput) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.radioInput);
      src.onended = () => {
        if (this.activeRadioSource === src) {
          this.activeRadioSource = null;
          this.playServo('squelch_tail');
        }
      };
      this.activeRadioSource = src;
      src.start(this.ctx.currentTime + 0.06);
    } catch {
      // ignore
    }
  }

  /**
   * Subtitle + clean radio beep cue for short tactical events (lock, missile, kill, warnings).
   */
  showRadioCallout(text: string, priority = false): void {
    const now = performance.now();
    if (!priority && now - this.lastSubAt < 1800) return;
    this.lastSubAt = now;
    this.onAtcSubtitle?.(text);
    if (!this.muted) {
      this.playServo('radio_beep');
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.36, this.ctx.currentTime, 0.05);
    }
    if (muted && this.activeRadioSource) {
      try {
        this.activeRadioSource.stop();
      } catch {
        // ignore
      }
      this.activeRadioSource = null;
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
    isMotor?: boolean;
  }): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.jetOsc ||
      !this.jetOscGain ||
      !this.roarGain ||
      !this.roarFilter ||
      !this.abGain
    ) {
      return;
    }
    const t = this.ctx.currentTime;
    if (!params.active) {
      this.jetOscGain.gain.setTargetAtTime(0, t, 0.1);
      this.roarGain.gain.setTargetAtTime(0, t, 0.1);
      this.abGain.gain.setTargetAtTime(0, t, 0.1);
      return;
    }

    if (params.isMotor) {
      this.jetOsc.frequency.setTargetAtTime(92 + params.throttle * 185, t, 0.06);
      this.jetOscGain.gain.setTargetAtTime(0.05 + params.throttle * 0.09, t, 0.06);
      this.roarGain.gain.setTargetAtTime(0.03 + params.throttle * 0.06, t, 0.06);
      this.roarFilter.frequency.setTargetAtTime(340, t, 0.08);
      this.abGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }

    if (params.isVehicle) {
      this.jetOsc.frequency.setTargetAtTime(60 + params.throttle * 90, t, 0.08);
      this.jetOscGain.gain.setTargetAtTime(0.055 + params.throttle * 0.075, t, 0.08);
      this.roarGain.gain.setTargetAtTime(0.045 + params.throttle * 0.07, t, 0.08);
      this.roarFilter.frequency.setTargetAtTime(220, t, 0.08);
      this.abGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }

    const muffle = params.isCockpit ? 0.55 + params.canopyOpen * 0.45 : 1.0;
    const freq = 180 + params.throttle * 420 + (params.afterburner ? 90 : 0);
    this.jetOsc.frequency.setTargetAtTime(freq, t, 0.1);
    this.jetOscGain.gain.setTargetAtTime((0.02 + params.throttle * 0.055) * muffle * this.engineGainScale, t, 0.1);

    const speedNoise = Math.min(1, params.airspeed / 190) * 0.12;
    this.roarGain.gain.setTargetAtTime(
      (0.035 + params.throttle * 0.21 + speedNoise) * muffle * this.engineGainScale,
      t,
      0.08,
    );
    this.roarFilter.frequency.setTargetAtTime((240 + params.throttle * 940) * muffle, t, 0.1);

    this.abGain.gain.setTargetAtTime(params.afterburner ? 0.36 * muffle * this.engineGainScale : 0, t, 0.08);
  }

  playServo(
    kind:
      | 'gear'
      | 'canopy'
      | 'ui'
      | 'crash'
      | 'checkpoint'
      | 'radio_beep'
      | 'squelch_tail'
      | 'lock_beep'
      | 'locked'
      | 'missile'
      | 'explosion'
      | 'flare'
      | 'pull_up'
      | 'touchdown'
      | 'afterburner_boom',
  ): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || this.sfxGainScale <= 0.01) return;
    const t = this.ctx.currentTime;

    if (kind === 'squelch_tail' && this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 2400;
      filt.Q.value = 1.4;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.05, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      src.connect(filt);
      filt.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.05);
      return;
    }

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
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1240, t);
      gain.gain.setValueAtTime(0.032, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.05);
    } else if (kind === 'lock_beep') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, t);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    } else if (kind === 'locked') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1480, t);
      osc.frequency.setValueAtTime(1680, t + 0.09);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.27);
    } else if (kind === 'flare' && this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'highpass';
      filt.frequency.value = 1800;
      gain.gain.setValueAtTime(0.24 * this.sfxGainScale, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      src.connect(filt);
      filt.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.2);
      return;
    } else if (kind === 'pull_up') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(820, t);
      osc.frequency.setValueAtTime(620, t + 0.12);
      gain.gain.setValueAtTime(0.08 * this.sfxGainScale, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.28);
    } else if (kind === 'touchdown' && this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 1900;
      gain.gain.setValueAtTime(0.28 * this.sfxGainScale, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      src.connect(filt);
      filt.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.16);
      return;
    } else if (kind === 'afterburner_boom' && this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(360, t);
      filt.frequency.exponentialRampToValueAtTime(90, t + 0.45);
      gain.gain.setValueAtTime(0.42 * this.sfxGainScale, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      src.connect(filt);
      filt.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.52);
      return;
    } else if (kind === 'crash') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.65);
      gain.gain.setValueAtTime(0.32 * this.sfxGainScale, t);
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
      this.activeRadioSource?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.initialized = false;
  }
}
