import type { StageId } from '../../shared/types';

export type MusicMode = 'off' | 'lobby' | 'fight' | 'overdrive';

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export interface StageTrackDef {
  id: StageId;
  title: string;
  baseBpm: number;
  overdriveBpm: number;
  /** 8-bar (128 sixteenth-step) octave synth bassline */
  bass: readonly number[];
  /** 8-bar (128 sixteenth-step) Verse + Chorus arcade lead hook (-1 = rest) */
  lead: readonly number[];
  /** 8 bar chord arpeggios */
  arps: readonly (readonly number[])[];
  useClapSnare: boolean;
  useCowbell: boolean;
}

function makeOctaveBar(root: number, fillA: number, fillB: number, fillC: number): number[] {
  const oct = root + 12;
  return [
    root, oct, root, root, oct, root, oct, root,
    root, oct, root, fillA, fillB, root, fillC, root,
  ];
}

function makeFunkBar(root: number, fifth: number, seventh: number): number[] {
  const oct = root + 12;
  return [
    root, -1, root, oct, -1, root, fifth, root,
    root, oct, -1, seventh, oct, -1, fifth, root,
  ];
}

// Track 1: 2AM Main Bar — "Last Call Throwdown" (134 BPM, D minor / Phrygian)
const MAIN_BAR_BASS: readonly number[] = [
  // Verse (Bars 1-4): Dm -> Bb -> C -> A
  ...makeOctaveBar(38, 41, 43, 45),
  ...makeOctaveBar(34, 38, 41, 46),
  ...makeOctaveBar(36, 40, 43, 48),
  ...makeOctaveBar(33, 37, 40, 45),
  // Chorus (Bars 5-8): F -> C -> Gm -> A7
  ...makeOctaveBar(41, 45, 48, 45),
  ...makeOctaveBar(36, 40, 43, 48),
  ...makeOctaveBar(43, 46, 50, 46),
  ...makeOctaveBar(33, 37, 40, 46),
];

const MAIN_BAR_LEAD: readonly number[] = [
  // Verse
  62, -1, 65, -1, 69, -1, 65, 67, 69, -1, 72, -1, 69, -1, 65, -1,
  70, -1, 69, -1, 65, -1, 62, -1, 65, -1, 67, 65, 62, -1, -1, -1,
  64, -1, 67, -1, 72, -1, 70, 69, 67, -1, 64, -1, 67, -1, 72, -1,
  69, -1, 73, -1, 76, -1, 74, 73, 69, -1, 67, -1, 65, -1, 64, -1,
  // Chorus (soaring octave lift!)
  74, -1, 77, -1, 81, -1, 79, 77, 74, -1, 72, -1, 74, -1, -1, -1,
  72, -1, 76, -1, 79, -1, 77, 76, 72, -1, 69, -1, 72, -1, -1, -1,
  70, -1, 74, -1, 77, -1, 74, 72, 70, -1, 69, -1, 67, -1, 65, -1,
  69, -1, 73, -1, 76, -1, 79, -1, 81, -1, 76, -1, 73, -1, 69, -1,
];

// Track 2: Back-Alley Patio — "Neon Dumpster Drift" (128 BPM, E minor Darkwave)
const BACK_ALLEY_BASS: readonly number[] = [
  ...makeOctaveBar(40, 43, 45, 47),
  ...makeOctaveBar(36, 40, 43, 47),
  ...makeOctaveBar(38, 42, 45, 49),
  ...makeOctaveBar(35, 39, 42, 47),
  ...makeOctaveBar(43, 47, 50, 47),
  ...makeOctaveBar(38, 42, 45, 50),
  ...makeOctaveBar(45, 48, 52, 48),
  ...makeOctaveBar(35, 39, 42, 46),
];

const BACK_ALLEY_LEAD: readonly number[] = [
  64, -1, 67, -1, 71, -1, 67, -1, 64, 67, 71, -1, 74, -1, 71, -1,
  72, -1, 71, -1, 67, -1, 64, -1, 67, -1, 69, -1, 67, -1, -1, -1,
  66, -1, 69, -1, 74, -1, 72, 71, 69, -1, 66, -1, 69, -1, 74, -1,
  71, -1, 75, -1, 78, -1, 76, 75, 71, -1, 69, -1, 67, -1, 66, -1,
  // Chorus
  76, -1, 79, -1, 83, -1, 79, 76, 74, -1, 71, -1, 76, -1, -1, -1,
  74, -1, 78, -1, 81, -1, 78, 74, 71, -1, 69, -1, 74, -1, -1, -1,
  72, -1, 76, -1, 79, -1, 76, 72, 71, -1, 69, -1, 67, -1, 64, -1,
  71, -1, 75, -1, 78, -1, 83, -1, 79, -1, 78, -1, 75, -1, 71, -1,
];

// Track 3: Pool Hall — "Eight-Ball Overdrive" (138 BPM, F minor Funk-Synth)
const POOL_HALL_BASS: readonly number[] = [
  ...makeFunkBar(41, 48, 51),
  ...makeFunkBar(37, 44, 48),
  ...makeFunkBar(39, 46, 49),
  ...makeFunkBar(36, 43, 46),
  ...makeFunkBar(44, 51, 55),
  ...makeFunkBar(39, 46, 51),
  ...makeFunkBar(46, 53, 56),
  ...makeFunkBar(36, 43, 48),
];

const POOL_HALL_LEAD: readonly number[] = [
  65, -1, 68, 70, 72, -1, 70, 68, 65, -1, 72, -1, 75, -1, 72, -1,
  73, -1, 72, -1, 68, -1, 65, -1, 68, 70, 72, -1, 68, -1, -1, -1,
  67, -1, 70, -1, 75, -1, 73, 72, 70, -1, 67, -1, 70, -1, 75, -1,
  72, -1, 76, -1, 79, -1, 77, 76, 72, -1, 70, -1, 68, -1, 67, -1,
  // Chorus keytar solo!
  77, -1, 80, -1, 84, -1, 82, 80, 77, -1, 75, -1, 77, -1, -1, -1,
  75, -1, 79, -1, 82, -1, 80, 79, 75, -1, 72, -1, 75, -1, -1, -1,
  73, -1, 77, -1, 80, -1, 77, 75, 73, -1, 72, -1, 70, -1, 68, -1,
  72, -1, 76, -1, 79, -1, 84, -1, 82, -1, 79, -1, 76, -1, 72, -1,
];

export const STAGE_TRACKS: Record<StageId, StageTrackDef> = {
  'main-bar': {
    id: 'main-bar',
    title: 'Last Call Throwdown',
    baseBpm: 134,
    overdriveBpm: 146,
    bass: MAIN_BAR_BASS,
    lead: MAIN_BAR_LEAD,
    arps: [
      [62, 65, 69, 74],
      [58, 62, 65, 70],
      [60, 64, 67, 72],
      [57, 61, 64, 69],
      [65, 69, 72, 77],
      [60, 64, 67, 72],
      [67, 70, 74, 79],
      [57, 61, 64, 69],
    ],
    useClapSnare: false,
    useCowbell: false,
  },
  'back-alley': {
    id: 'back-alley',
    title: 'Neon Dumpster Drift',
    baseBpm: 128,
    overdriveBpm: 142,
    bass: BACK_ALLEY_BASS,
    lead: BACK_ALLEY_LEAD,
    arps: [
      [64, 67, 71, 76],
      [60, 64, 67, 72],
      [62, 66, 69, 74],
      [59, 63, 66, 71],
      [67, 71, 74, 79],
      [62, 66, 69, 74],
      [69, 72, 76, 81],
      [59, 63, 66, 71],
    ],
    useClapSnare: true,
    useCowbell: true,
  },
  'pool-hall': {
    id: 'pool-hall',
    title: 'Eight-Ball Overdrive',
    baseBpm: 138,
    overdriveBpm: 150,
    bass: POOL_HALL_BASS,
    lead: POOL_HALL_LEAD,
    arps: [
      [65, 68, 72, 77],
      [61, 65, 68, 73],
      [63, 67, 70, 75],
      [60, 64, 67, 72],
      [68, 72, 75, 80],
      [63, 67, 70, 75],
      [70, 73, 77, 82],
      [60, 64, 67, 72],
    ],
    useClapSnare: true,
    useCowbell: false,
  },
};

export const FIGHT_BASS_PATTERN = MAIN_BAR_BASS;
export const FIGHT_LEAD_PATTERN = MAIN_BAR_LEAD;

export function getModeBpm(mode: MusicMode, stageId: StageId = 'main-bar'): number {
  if (mode === 'lobby') return 108;
  const track = STAGE_TRACKS[stageId];
  return mode === 'overdrive' ? track.overdriveBpm : track.baseBpm;
}

const LOBBY_CHORDS: readonly (readonly number[])[] = [
  [50, 57, 60, 64],
  [46, 53, 57, 62],
  [43, 50, 53, 58],
  [45, 52, 55, 61],
];

/**
 * Sample-accurate lookahead Web Audio Synthwave Arcade Fighting Soundtrack:
 * - 3 distinct full 8-bar (128-step) Verse+Chorus stage soundtracks
 * - Real-time getBeatPulse() output driving WebGL2 neon lights & bar crowd bobbing
 * - Jukebox smash chorus-jump glitch, KO vinyl tape-stop, and victory fanfare
 */
export class SynthwaveMusicEngine {
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private mode: MusicMode = 'off';
  private stageId: StageId = 'main-bar';
  private step = 0;
  private nextStepTime = 0;
  private lastKickTime = -10;
  private timerId: number | null = null;
  private running = false;

  public attach(ctx: AudioContext, destination: GainNode): void {
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    this.output = destination;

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

  public setStageTheme(stageId: StageId): void {
    this.stageId = stageId;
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

  /**
   * Jumps immediately into the high-energy Chorus section when a fighter smashes the Jukebox!
   */
  public triggerJukeboxJump(): void {
    this.step = this.step < 64 ? 64 : 0;
  }

  /**
   * Returns a smooth [0..1] visual kick-drum pulse synced to Web Audio time for lights & crowd!
   */
  public getBeatPulse(): number {
    if (!this.ctx || this.mode === 'off') return 0;
    const elapsed = this.ctx.currentTime - this.lastKickTime;
    if (elapsed < 0 || elapsed > 0.26) return 0;
    return Math.pow(1 - elapsed / 0.26, 2.2);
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
    if (this.nextStepTime < this.ctx.currentTime - 0.25) {
      this.nextStepTime = this.ctx.currentTime + 0.03;
    }

    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      this.scheduleStep(this.step, this.nextStepTime);
      const bpm = getModeBpm(this.mode, this.stageId);
      const sixteenthDur = 60 / bpm / 4;
      this.nextStepTime += sixteenthDur;
      this.step = (this.step + 1) % 128;
    }
  }

  private scheduleStep(step: number, t: number): void {
    if (!this.ctx || !this.output) return;
    const bar = Math.floor(step / 16);
    const beatStep = step % 16;

    if (this.mode === 'lobby') {
      const lobbyBar = bar % 4;
      if (beatStep === 0) {
        this.playPadChord(LOBBY_CHORDS[lobbyBar]!, t, 1.95, 0.075);
      }
      if (beatStep % 2 === 0) {
        const bassNote = MAIN_BAR_BASS[lobbyBar * 16]!;
        this.playBassNote(bassNote, t, 0.22, 620, 0.14);
      }
      if (beatStep === 0 || beatStep === 8 || beatStep === 10) {
        this.playKick(t, 0.26);
        this.lastKickTime = t;
      }
      if (beatStep === 4 || beatStep === 12) {
        this.playGatedSnare(t, 0.13, false);
      }
      if (beatStep % 2 === 0) {
        this.playHiHat(t, beatStep % 4 === 2 ? 0.055 : 0.028, false);
      }
      return;
    }

    const track = STAGE_TRACKS[this.stageId];
    const overdrive = this.mode === 'overdrive';
    const isChorus = bar >= 4;
    const bpm = getModeBpm(this.mode, this.stageId);
    const stepDur = 60 / bpm / 4;

    // 1. Driving 16th-note stage bassline
    const bassMidi = track.bass[step] ?? -1;
    if (bassMidi >= 0) {
      const cutoff = overdrive ? 2500 : isChorus ? 2050 : 1650;
      this.playBassNote(bassMidi, t, stepDur * 0.92, cutoff, overdrive ? 0.22 : 0.19);
    }

    // 2. Shimmering 16th-note stage arp
    const arpChord = track.arps[bar % track.arps.length]!;
    const arpMidi = arpChord[step % arpChord.length]!;
    if (step % 2 === 0 || overdrive || isChorus) {
      this.playArpNote(arpMidi, t, stepDur * 0.85, overdrive ? 0.068 : 0.05);
    }

    // 3. Punchy Arcade Kick + 80s Gated Snare + Drum Fills on bars 4 & 8!
    const isFillBar = bar === 3 || bar === 7;
    if (
      beatStep === 0 ||
      beatStep === 4 ||
      beatStep === 8 ||
      beatStep === 12 ||
      (isFillBar && beatStep === 14) ||
      (track.id === 'pool-hall' && beatStep === 10)
    ) {
      this.playKick(t, overdrive ? 0.38 : 0.34);
      this.lastKickTime = t;
    }
    if (
      beatStep === 4 ||
      beatStep === 12 ||
      (isFillBar && (beatStep === 13 || beatStep === 14 || beatStep === 15))
    ) {
      this.playGatedSnare(t, overdrive ? 0.26 : 0.22, track.useClapSnare);
    }
    if (track.useCowbell && (beatStep === 2 || beatStep === 6 || beatStep === 14)) {
      this.playCowbell(t, 0.075);
    }
    if (overdrive || isChorus || beatStep % 2 === 0) {
      const open = beatStep === 2 || beatStep === 6 || beatStep === 10 || beatStep === 14;
      this.playHiHat(t, open ? 0.07 : 0.036, open);
    }

    // 4. Multi-Section Verse + Chorus Lead Melody
    const leadMidi = track.lead[step] ?? -1;
    if (leadMidi >= 0) {
      this.playLeadNote(
        leadMidi,
        t,
        stepDur * 1.85,
        overdrive ? 0.13 : isChorus ? 0.12 : 0.1,
        overdrive || isChorus,
      );
    }

    // 5. Chorus / Overdrive FM Synth-Brass Stabs!
    if ((overdrive || isChorus) && (beatStep === 0 || (overdrive && beatStep === 6))) {
      this.playPadChord(arpChord, t, stepDur * 2.5, overdrive ? 0.085 : 0.06);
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
    filter.frequency.setValueAtTime(bright ? 4800 : 3200, t);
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
    filter.frequency.setValueAtTime(1550, t);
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
    osc.frequency.setValueAtTime(162, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.11);

    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

    osc.connect(gain);
    gain.connect(this.output!);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  private playGatedSnare(t: number, vol: number, clapLayer: boolean): void {
    const ctx = this.ctx!;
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

    if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(clapLayer ? 1450 : 1950, t);
      bp.Q.value = clapLayer ? 1.4 : 0.85;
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

  private playCowbell(t: number, vol: number): void {
    const ctx = this.ctx!;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 920;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    bp.connect(g);
    g.connect(this.output!);
    for (const f of [540, 800]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      o.connect(bp);
      o.start(t);
      o.stop(t + 0.1);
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
