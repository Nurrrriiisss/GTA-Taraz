import { INTRO_LENGTH } from './introTiming';
import steppe from './music/steppe.mp3?inline';

// arrival.mp3 is a clip of a commercial recording for private builds only. Release builds, and
// copies of the source without that file, open with our own song.
const clip: Record<string, string> =
  import.meta.env.MODE === 'release'
    ? {}
    : import.meta.glob<string>('./arrival.mp3', { query: '?inline', import: 'default', eager: true });
const arrivalCue = clip['./arrival.mp3'] ?? steppe;

export class TarazAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private skidGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private muted = false;
  private initialized = false;

  // The user-supplied excerpt is bundled into the offline HTML. Decode once,
  // then start at the current cue even on slow devices or after tab suspension.
  private score: Promise<AudioBuffer> | null = null;
  private playingCue: AudioBufferSourceNode | null = null;
  private cueVersion = 0;
  private cuePending = false;
  /**
   * Unpack the music of the intro ahead of time, so its first note comes with the first picture.
   * This needs no click, because an offline context makes no sound.
   */
  public prepare() {
    this.score ??= (() => {
      const bytes = Uint8Array.from(atob(arrivalCue.split(',')[1]), (ch) => ch.charCodeAt(0));
      return new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytes.buffer);
    })();
    // Whoever plays the song deals with a failure. See departure().
    this.score.catch(() => {});
  }
  public departure(active: boolean, elapsed: number) {
    const ctx = this.ctx,
      master = this.masterGain;
    if (!active || elapsed >= INTRO_LENGTH) {
      this.cueVersion++;
      this.cuePending = false;
      this.playingCue?.stop();
      this.playingCue?.disconnect();
      this.playingCue = null;
      return;
    }
    if (!ctx || !master || this.playingCue || this.cuePending) return;
    this.cuePending = true;
    const version = ++this.cueVersion;
    const begin = performance.now();
    this.prepare();
    void this.score!
      .then((buffer) => {
        if (version !== this.cueVersion) return;
        this.cuePending = false;
        const offset = elapsed + (performance.now() - begin) / 1000;
        if (offset >= buffer.duration) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(master);
        this.playingCue = source;
        source.onended = () => {
          source.disconnect();
          if (this.playingCue === source) this.playingCue = null;
        };
        source.start(0, offset);
      })
      .catch(() => {
        if (version === this.cueVersion) this.cuePending = false;
        this.score = null;
      });
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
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
      master.gain.value = this.muted ? 0 : 0.35;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine RPM oscillator
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 58;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;

      const eGain = ctx.createGain();
      eGain.gain.value = 0;

      osc.connect(filter);
      filter.connect(eGain);
      eGain.connect(master);
      osc.start();

      this.engineOsc = osc;
      this.engineFilter = filter;
      this.engineGain = eGain;

      // Continuous tire skid filtered noise buffer
      const bufSize = ctx.sampleRate * 1.5;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1150;
      skidFilter.Q.value = 3.2;

      const sGain = ctx.createGain();
      sGain.gain.value = 0;

      noiseSrc.connect(skidFilter);
      skidFilter.connect(sGain);
      sGain.connect(master);
      noiseSrc.start();
      this.skidGain = sGain;
      const air = ctx.createBiquadFilter(),
        aGain = ctx.createGain();
      air.type = 'lowpass';
      air.frequency.value = 900;
      aGain.gain.value = 0;
      noiseSrc.connect(air);
      air.connect(aGain);
      aGain.connect(master);
      this.airTone = air;
      this.airGain = aGain;

      // Police siren oscillator
      const siren = ctx.createOscillator();
      siren.type = 'triangle';
      siren.frequency.value = 620;
      const sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;
      siren.connect(sirenGain);
      sirenGain.connect(master);
      siren.start();
      this.sirenOsc = siren;
      this.sirenGain = sirenGain;

      this.initialized = true;
    } catch {
      // Ignore Web Audio restrictions in headless environments
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public silenceLoops(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, t, 0.05);
    this.skidGain?.gain.setTargetAtTime(0, t, 0.05);
    this.sirenGain?.gain.setTargetAtTime(0, t, 0.05);
    this.airGain?.gain.setTargetAtTime(0, t, 0.05);
  }

  public updateContinuous(
    active: boolean,
    inVehicle: boolean,
    speedMs: number,
    throttle: number,
    driftIntensity: number,
    wantedLevel: number,
    elapsed: number
  ): void {
    if (!this.initialized || !this.ctx) return;
    if (!active || this.muted) {
      this.silenceLoops();
      return;
    }

    const t = this.ctx.currentTime;
    if (inVehicle) {
      const speedNorm = Math.min(1, speedMs / 38);
      const gearMod = (speedNorm * 3.4) % 1;
      const rpmFreq = 52 + speedNorm * 95 + gearMod * 28 + Math.abs(throttle) * 16;
      this.engineOsc?.frequency.setTargetAtTime(rpmFreq, t, 0.06);
      this.engineFilter?.frequency.setTargetAtTime(160 + speedNorm * 420, t, 0.06);
      this.engineGain?.gain.setTargetAtTime(0.11 + Math.abs(throttle) * 0.07, t, 0.08);
      this.skidGain?.gain.setTargetAtTime(driftIntensity * 0.14, t, 0.04);
    } else {
      this.engineGain?.gain.setTargetAtTime(0, t, 0.06);
      this.skidGain?.gain.setTargetAtTime(0, t, 0.04);
    }

    if (wantedLevel > 0) {
      const wail = 560 + Math.sin(elapsed * 5.2) * 180;
      this.sirenOsc?.frequency.setTargetAtTime(wail, t, 0.03);
      this.sirenGain?.gain.setTargetAtTime(0.055, t, 0.1);
    } else {
      this.sirenGain?.gain.setTargetAtTime(0, t, 0.08);
    }
  }

  public playImpact(intensity: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = Math.max(55, 130 - intensity * 2.5);
    osc.frequency.setValueAtTime(baseFreq * 1.4, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.18);

    const vol = Math.min(0.45, 0.12 + intensity * 0.015);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  private airGain: GainNode | null = null;
  private airTone: BiquadFilterNode | null = null;
  /** Rain, wind and the jetpack share one filtered noise loop. */
  public ambience(level: number, jet: boolean, tone: number): void {
    if (!this.ctx || !this.airGain || !this.airTone) return;
    const t = this.ctx.currentTime;
    this.airTone.frequency.setTargetAtTime(jet ? 900 : tone, t, 0.12);
    this.airGain.gain.setTargetAtTime(this.muted ? 0 : jet ? 0.34 : level * 0.11, t, 0.15);
  }
  private burst(length: number, volume: number, from: number, to: number): void {
    if (!this.ctx || !this.initialized || this.muted || !this.masterGain) return;
    const c = this.ctx,
      t = c.currentTime;
    const noise = c.createBuffer(1, Math.floor(c.sampleRate * length), c.sampleRate),
      samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      gain = c.createGain();
    source.buffer = noise;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + length * 0.8);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    source.connect(filter).connect(gain).connect(this.masterGain);
    source.start(t);
  }
  /** The number is the weapon slot: heavier guns sound lower and longer. */
  public playGunshot(slot: number): void {
    const voice = [
      null,
      [0.15, 0.5, 6400],
      [0.1, 0.34, 7200],
      [0.34, 0.85, 3400],
      [0.17, 0.52, 4800],
      [0.6, 0.7, 1900],
    ][slot];
    if (!voice) return;
    this.burst(voice[0]!, voice[1]!, voice[2]!, 260);
    if (slot === 3 || slot === 5) this.playImpact(16);
  }
  public playExplosion(level: number): void {
    this.burst(1.5, 1.25 * level, 1500, 60);
    this.burst(0.5, 0.8 * level, 5200, 200);
    if (level > 0.3) this.playImpact(24);
  }

  public playPatrolShot(): void {
    if (!this.ctx || !this.initialized || this.muted || !this.masterGain) return;
    const c = this.ctx,
      t = c.currentTime;
    const noise = c.createBuffer(1, Math.floor(c.sampleRate * 0.17), c.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      gain = c.createGain();
    source.buffer = noise;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(5600, t);
    filter.frequency.exponentialRampToValueAtTime(280, t + 0.13);
    gain.gain.setValueAtTime(0.53, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    source.connect(filter).connect(gain).connect(this.masterGain);
    source.start(t);
    this.playImpact(12);
  }

  // Two detuned reeds, like a real car horn. The bus sits lower.
  public playHorn(large: boolean, level: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || level <= 0) return;
    const t = this.ctx.currentTime,
      length = large ? 0.62 : 0.38;
    const gain = this.ctx.createGain(),
      tone = this.ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2300;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.11 * level, t + 0.02);
    gain.gain.setValueAtTime(0.11 * level, t + length - 0.05);
    gain.gain.linearRampToValueAtTime(0, t + length);
    tone.connect(gain).connect(this.masterGain);
    for (const f of large ? [233, 294] : [392, 494]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.connect(tone);
      osc.start(t);
      osc.stop(t + length);
    }
  }

  public playPunchSwoosh(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.11);

    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  public playChime(
    kind:
      | 'checkpoint'
      | 'mission_complete'
      | 'wanted'
      | 'door'
      | 'stunt_bonus'
      | 'collectible'
      | 'respray'
      | 'busted'
      | 'wasted'
      | 'pickup'
      | 'hydraulics'
  ): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes =
      kind === 'mission_complete' || kind === 'stunt_bonus'
        ? [523.25, 659.25, 783.99, 1046.5]
        : kind === 'collectible' || kind === 'respray' || kind === 'pickup'
          ? [659.25, 880, 1174.66]
          : kind === 'checkpoint'
            ? [587.33, 880]
            : kind === 'hydraulics'
              ? [110, 165]
              : kind === 'busted' || kind === 'wasted'
                ? [311.13, 277.18, 220.0]
                : kind === 'wanted'
                  ? [440, 349.23]
                  : [260, 330];

    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = kind === 'wanted' || kind === 'busted' || kind === 'wasted' ? 'sawtooth' : 'sine';
      const start = t + idx * 0.075;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.16, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }

  public dispose(): void {
    this.departure(false, 0);
    this.silenceLoops();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
