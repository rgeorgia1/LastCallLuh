export type MusicMode = 'off' | 'lobby' | 'fight' | 'overdrive';

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function getModeBpm(mode: MusicMode): number {
  if (mode === 'lobby') return 108;
  if (mode === 'overdrive') return 146;
  return 134;
}

// 64-step (4-bar, 16th-note) D-minor / Phrygian arcade synthwave bassline (MIDI notes)
// Bars: Dm -> Bb -> C -> A (classic high-energy 80s brawler progression)
export const FIGHT_BASS_PATTERN: readonly number[] = [
  // Bar 1: D minor driving octaves
  38, 50, 38, 38, 50, 38, 50, 38, 38, 50, 38, 41, 43, 38, 45, 38,
  // Bar 2: Bb major lift
  34, 46, 34, 34, 46, 34, 46, 34, 34, 46, 34, 38, 41, 34, 46, 34,
  // Bar 3: C major punch
  36, 48, 36, 36, 48, 36, 48, 36, 36, 48, 36, 40, 43, 36, 48, 36,
  // Bar 4: A7 / Phrygian turnaround tension
  33, 45, 33, 33, 45, 33, 43, 33, 33, 45, 37, 45, 40, 45, 46, 45,
];

// Catchy 64-step 80s arcade synth lead hook (-1 = rest)
export const FIGHT_LEAD_PATTERN: readonly number[] = [
  // Bar 1
  62, -1, 65, -1, 69, -1, 65, 67, 69, -1, 72, -1, 69, -1, 65, -1,
  // Bar 2
  70, -1, 69, -1, 65, -1, 62, -1, 65, -1, 67, 65, 62, -1, -1, -1,
  // Bar 3
  64, -1, 67, -1, 72, -1, 70, 69, 67, -1, 64, -1, 67, -1, 72, -1,
  // Bar 4
  69, -1, 73, -1, 76, -1, 74, 73, 69, -1, 67, -1, 65, -1, 64, -1,
];

// Shimmering 16th-note synthwave arp per bar chord
const BAR_ARPS: readonly (readonly number[])[] = [
  [62, 65, 69, 74], // Dm
  [58, 62, 65, 70], // Bb
  [60, 64, 67, 72], // C
  [57, 61, 64, 69], // A
];

// Lobby Juno pad chords (MIDI arrays per bar)
const LOBBY_CHORDS: readonly (readonly number[])[] = [
  [50, 57, 60, 64], // Dm9
  [46, 53, 57, 62], // Bbmaj7
  [43, 50, 53, 58], // Gm7
  [45, 52, 55, 61], // A7
];

/**
 * Sample-accurate lookahead Web Audio Synthwave Arcade Fighting Soundtrack.
 * Zero external audio files, zero GC spikes, instant offline PWA startup,
 * and automatic reactive transitions: Lobby -> Fight (134 BPM) -> Overdrive (146 BPM).
 */
export class SynthwaveMusicEngine {
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private mode: MusicMode = 'off';
  private step = 0;
  private nextStepTime = 0;
  private timerId: number | null = null;
  private running = false;

  public attach(ctx: AudioContext, destination: GainNode): void {
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    this.output = destination;

    // Slapback stereo-feeling synthwave echo bus for lead & arps
    this.delayNode = ctx.createDelay(0.6);
    this.delayNode.delayTime.value = 0.22;
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.28;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2600;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.32;

    this.delayNode.connect(delayFilter);
    delayFilter.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    delayFilter.connect(delayWet);
    delayWet.connect(destination);

    // Pre-bake 0.35s white noise buffer for gated-reverb 80s snare & hi-hats
    const len = Math.floor(ctx.sampleRate * 0.35);
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    if (this.mode !== 'off' && !this.running) {
      this.startLoop();
    }
  }

  public setMode(mode: MusicMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode === 'off') {
      this.stopLoop();
      return;
    }
    if (this.ctx && !this.running) {
      this.startLoop();
    }
  }

  public getMode(): MusicMode {
    return this.mode;
  }

  private startLoop(): void {
    if (!this.ctx || this.running) return;
    this.running = true;
    this.nextStepTime = this.ctx.currentTime + 0.04;
    this.timerId = window.setInterval(() => this.schedulerTick(), 25);
  }

  public stopLoop(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private schedulerTick(): void {
    if (!this.ctx || !this.output || this.mode === 'off') return;
    if (this.ctx.state !== 'running') return;

    const lookahead = 0.11;
    // Recover gracefully if tab was backgrounded
    if (this.nextStepTime < this.ctx.currentTime - 0.25) {
      this.nextStepTime = this.ctx.currentTime + 0.03;
    }

    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      this.scheduleStep(this.step, this.nextStepTime);
      const bpm = getModeBpm(this.mode);
      const sixteenthDur = 60 / bpm / 4;
      this.nextStepTime += sixteenthDur;
      this.step = (this.step + 1) % 64;
    }
  }

  private scheduleStep(step: number, t: number): void {
    if (!this.ctx || !this.output) return;
    const bar = Math.floor(step / 16);
    const beatStep = step % 16;

    if (this.mode === 'lobby') {
      // Warm 2AM Neon Jukebox groove
      if (beatStep === 0) {
        this.playPadChord(LOBBY_CHORDS[bar]!, t, 1.95, 0.075);
      }
      if (beatStep % 2 === 0) {
        const bassNote = FIGHT_BASS_PATTERN[bar * 16]!;
        this.playBassNote(bassNote, t, 0.22, 620, 0.14);
      }
      if (beatStep === 0 || beatStep === 8 || beatStep === 10) {
        this.playKick(t, 0.26);
      }
      if (beatStep === 4 || beatStep === 12) {
        this.playGatedSnare(t, 0.13);
      }
      if (beatStep % 2 === 0) {
        this.playHiHat(t, beatStep % 4 === 2 ? 0.055 : 0.028, false);
      }
      return;
    }

    const overdrive = this.mode === 'overdrive';
    const bpm = getModeBpm(this.mode);
    const stepDur = 60 / bpm / 4;

    // 1. Driving 16th-note octave synthwave bass
    const bassMidi = FIGHT_BASS_PATTERN[step] ?? 38;
    const cutoff = overdrive ? 2450 : 1700;
    this.playBassNote(bassMidi, t, stepDur * 0.92, cutoff, overdrive ? 0.22 : 0.19);

    // 2. Shimmering 16th-note background synth arp
    const arpChord = BAR_ARPS[bar]!;
    const arpMidi = arpChord[step % arpChord.length]!;
    if (step % 2 === 0 || overdrive) {
      this.playArpNote(arpMidi, t, stepDur * 0.85, overdrive ? 0.068 : 0.052);
    }

    // 3. Punchy Arcade Kick + 80s Gated-Reverb Snare + Hi-Hats
    if (beatStep === 0 || beatStep === 4 || beatStep === 8 || beatStep === 12 || (bar === 3 && beatStep === 14)) {
      this.playKick(t, overdrive ? 0.38 : 0.34);
    }
    if (beatStep === 4 || beatStep === 12 || (bar === 3 && beatStep === 15)) {
      this.playGatedSnare(t, overdrive ? 0.26 : 0.22);
    }
    if (overdrive || beatStep % 2 === 0) {
      const open = beatStep === 2 || beatStep === 6 || beatStep === 10 || beatStep === 14;
      this.playHiHat(t, open ? 0.07 : 0.036, open);
    }

    // 4. Catchy Dual-Saw Arcade Fighting Lead Melody
    const leadMidi = FIGHT_LEAD_PATTERN[step] ?? -1;
    if (leadMidi >= 0) {
      this.playLeadNote(leadMidi, t, stepDur * 1.85, overdrive ? 0.13 : 0.105, overdrive);
    }

    // 5. Overdrive FM Synth-Brass Stabs on Bar Downbeats!
    if (overdrive && (beatStep === 0 || beatStep === 6)) {
      this.playPadChord(BAR_ARPS[bar]!, t, stepDur * 2.4, 0.085);
    }
  }

  private playBassNote(midi: number, t: number, dur: number, cutoff: number, vol: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToHz(midi), t);

    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(cutoff, t);
    filter.frequency.exponentialRampToValueAtTime(210, t + dur);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.output!);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }

  private playArpNote(midi: number, t: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToHz(midi), t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(gain);
    gain.connect(this.output!);
    if (this.delayNode) gain.connect(this.delayNode);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }

  private playLeadNote(
    midi: number,
    t: number,
    dur: number,
    vol: number,
    bright: boolean,
  ): void {
    const ctx = this.ctx!;
    const freq = midiToHz(midi);
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscA.type = 'sawtooth';
    oscB.type = 'square';
    oscA.frequency.setValueAtTime(freq * 0.996, t);
    oscB.frequency.setValueAtTime(freq * 1.004, t);

    filter.type = 'lowpass';
    filter.Q.value = 2.4;
    filter.frequency.setValueAtTime(bright ? 4600 : 3200, t);
    filter.frequency.exponentialRampToValueAtTime(980, t + dur);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.012);
    gain.gain.setValueAtTime(vol * 0.8, t + dur * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.output!);
    if (this.delayNode) gain.connect(this.delayNode);

    oscA.start(t);
    oscB.start(t);
    oscA.stop(t + dur + 0.02);
    oscB.stop(t + dur + 0.02);
  }

  private playPadChord(notes: readonly number[], t: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1450, t);
    filter.frequency.exponentialRampToValueAtTime(520, t + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    filter.connect(gain);
    gain.connect(this.output!);

    for (const midi of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(midi), t);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  }

  private playKick(t: number, vol: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(158, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.11);

    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

    osc.connect(gain);
    gain.connect(this.output!);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  private playGatedSnare(t: number, vol: number): void {
    const ctx = this.ctx!;
    // Punchy tone body
    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215, t);
    body.frequency.exponentialRampToValueAtTime(115, t + 0.09);
    bg.gain.setValueAtTime(vol * 0.75, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    body.connect(bg);
    bg.connect(this.output!);
    body.start(t);
    body.stop(t + 0.11);

    // Classic 80s abrupt gated-reverb noise splash
    if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1950, t);
      bp.Q.value = 0.85;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(vol, t);
      ng.gain.setValueAtTime(vol * 0.78, t + 0.12);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.165);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.output!);
      src.start(t);
      src.stop(t + 0.18);
    }
  }

  private playHiHat(t: number, vol: number, open: boolean): void {
    if (!this.ctx || !this.noiseBuf || !this.output) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7600, t);
    const g = this.ctx.createGain();
    const dur = open ? 0.11 : 0.04;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.output);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  public playKoTapeStop(): void {
    if (!this.ctx || !this.output) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(gain);
    gain.connect(this.output);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playVictoryFanfare(): void {
    if (!this.ctx || !this.output) return;
    const now = this.ctx.currentTime;
    const riff = [62, 65, 67, 69, 74];
    const offsets = [0, 0.11, 0.22, 0.34, 0.5];
    for (let i = 0; i < riff.length; i++) {
      const dur = i === riff.length - 1 ? 0.72 : 0.12;
      this.playLeadNote(riff[i]!, now + offsets[i]!, dur, 0.16, true);
    }
    this.playPadChord([50, 57, 62, 66], now + 0.5, 0.85, 0.12);
  }
}
