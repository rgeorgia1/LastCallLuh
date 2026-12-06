import { LUH_SOUND_URLS } from 'virtual:luh-sounds';
import { getFighterDef } from '../../shared/roster';
import type { FighterId, StageId } from '../../shared/types';
import { SynthwaveMusicEngine, type MusicMode } from './SynthwaveMusicEngine';

export const PITCH_MIN = 0.94;
export const PITCH_MAX = 1.06;

export function pickNonRepeatingIndex(
  count: number,
  lastIndex: number,
  rng: () => number = Math.random,
): number {
  if (count <= 1) return 0;
  if (lastIndex < 0 || lastIndex >= count) {
    return Math.floor(rng() * count);
  }
  const offset = 1 + Math.floor(rng() * (count - 1));
  return (lastIndex + offset) % count;
}

export function randomPitchJitter(rng: () => number = Math.random): number {
  return PITCH_MIN + rng() * (PITCH_MAX - PITCH_MIN);
}

interface DecodedClip {
  id: string;
  number: number;
  buffer: AudioBuffer;
}

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const SFX_MUTE_KEY = 'lcl_sfx_muted_v1';
const MUSIC_MUTE_KEY = 'lcl_music_muted_v1';

/**
 * Unified Web Audio manager inheriting Luh's proven iOS Safari unlock +
 * Silent-switch bypass, character-pitched custom "Luh" vocal clips (luh-1..6.wav),
 * synthesized dive-bar combat SFX, and the dynamic SynthwaveMusicEngine with auto-ducking.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private rawSoundBytes: Promise<Array<{ url: string; bytes: ArrayBuffer } | null>> | null = null;

  private readonly music = new SynthwaveMusicEngine();
  private lightClips: DecodedClip[] = [];
  private stressedClips: DecodedClip[] = [];
  private crashClips: DecodedClip[] = [];

  private lastLightIdx = -1;
  private lastCrashIdx = -1;
  private decodingPromise: Promise<void> | null = null;
  private unlocked = false;
  private sfxMuted = false;
  private musicMuted = false;

  constructor() {
    this.sfxMuted = this.readBool(SFX_MUTE_KEY, false);
    this.musicMuted = this.readBool(MUSIC_MUTE_KEY, false);

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      this.rawSoundBytes = this.prefetchRawBytes();
    }
  }

  private readBool(key: string, fallback: boolean): boolean {
    try {
      const v = window.localStorage.getItem(key);
      if (v === '1') return true;
      if (v === '0') return false;
    } catch {
      // Ignore Safari private-mode storage errors
    }
    return fallback;
  }

  private writeBool(key: string, val: boolean): void {
    try {
      window.localStorage.setItem(key, val ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }

  private async prefetchRawBytes(): Promise<Array<{ url: string; bytes: ArrayBuffer } | null>> {
    return Promise.all(
      LUH_SOUND_URLS.map(async (url) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return null;
          const bytes = await res.arrayBuffer();
          return { url, bytes };
        } catch {
          return null;
        }
      }),
    );
  }

  public isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public toggleSfxMute(): boolean {
    this.sfxMuted = !this.sfxMuted;
    this.writeBool(SFX_MUTE_KEY, this.sfxMuted);
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxMuted ? 0 : 1, this.ctx.currentTime, 0.015);
    }
    return this.sfxMuted;
  }

  public toggleMusicMute(): boolean {
    this.musicMuted = !this.musicMuted;
    this.writeBool(MUSIC_MUTE_KEY, this.musicMuted);
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicMuted ? 0 : 0.52, this.ctx.currentTime, 0.03);
    }
    return this.musicMuted;
  }

  public setMusicMode(mode: MusicMode): void {
    this.music.setMode(mode);
  }

  public setStageTheme(stageId: StageId): void {
    this.music.setStageTheme(stageId);
  }

  public getBeatPulse(): number {
    return this.musicMuted ? 0 : this.music.getBeatPulse();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxMuted ? 0 : 1;
      this.sfxGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicMuted ? 0 : 0.52;
      this.musicGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 0.45);
      this.music.attach(this.ctx, this.musicGain);
    }
    return this.ctx;
  }

  /**
   * Must be called synchronously inside a trusted touchstart / touchend / click / keydown
   * handler to unlock Web Audio on iOS Safari and bypass the hardware Silent switch.
   */
  public unlock(): void {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore on browsers without navigator.audioSession
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
      void ctx.resume();
    }

    if (!this.unlocked) {
      this.unlocked = true;
      try {
        const silentEl = new Audio(SILENT_WAV_DATA_URI);
        silentEl.setAttribute('playsinline', 'true');
        silentEl.volume = 0.01;
        void silentEl.play().catch(() => {});
      } catch {
        // Ignore
      }
      try {
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore
      }
    }

    if (!this.decodingPromise) {
      this.decodingPromise = this.decodeAll(ctx);
    }
  }

  private async decodeAll(ctx: AudioContext): Promise<void> {
    const rawList = this.rawSoundBytes
      ? await this.rawSoundBytes
      : await this.prefetchRawBytes();

    const results = await Promise.all(
      rawList.map(async (item): Promise<DecodedClip | null> => {
        if (!item) return null;
        try {
          const buffer = await ctx.decodeAudioData(item.bytes.slice(0));
          const match = /luh-(\d+)/i.exec(item.url);
          const num = match ? Number(match[1]) : 0;
          return { id: item.url, number: num, buffer };
        } catch {
          return null;
        }
      }),
    );

    const decoded = results.filter((c): c is DecodedClip => c !== null);
    if (decoded.length === 0) return;

    this.lightClips = decoded.filter((c) => c.number >= 1 && c.number <= 3);
    this.stressedClips = decoded.filter((c) => c.number === 4);
    this.crashClips = decoded.filter((c) => c.number >= 5);

    if (this.lightClips.length === 0) this.lightClips = decoded;
  }

  private duckMusic(amount = 0.28, holdSec = 0.14): void {
    if (!this.ctx || !this.musicGain || this.musicMuted) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(amount, now, 0.012);
    this.musicGain.gain.setTargetAtTime(0.52, now + holdSec, 0.09);
  }

  public playLuhVocal(
    fighterId: FighterId,
    kind: 'light' | 'stressed' | 'crash',
    slowMoPitchDrop = false,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.sfxMuted) return;
    if (ctx.state === 'suspended') void ctx.resume();

    let clip: DecodedClip | undefined;
    if (kind === 'crash' && this.crashClips.length > 0) {
      const idx = pickNonRepeatingIndex(this.crashClips.length, this.lastCrashIdx);
      this.lastCrashIdx = idx;
      clip = this.crashClips[idx];
    } else if (kind === 'stressed' && this.stressedClips.length > 0) {
      clip = this.stressedClips[0];
    } else if (this.lightClips.length > 0) {
      const idx = pickNonRepeatingIndex(this.lightClips.length, this.lastLightIdx);
      this.lastLightIdx = idx;
      clip = this.lightClips[idx];
    }

    if (!clip) return;
    const def = getFighterDef(fighterId);
    const src = ctx.createBufferSource();
    src.buffer = clip.buffer;
    const baseRate = def.voicePitch * randomPitchJitter();
    const now = ctx.currentTime;
    if (slowMoPitchDrop) {
      src.playbackRate.setValueAtTime(baseRate * 0.92, now);
      src.playbackRate.exponentialRampToValueAtTime(baseRate * 0.52, now + 0.55);
    } else {
      src.playbackRate.value = baseRate;
    }

    const g = ctx.createGain();
    g.gain.value = kind === 'crash' ? 1.0 : kind === 'stressed' ? 0.92 : 0.78;
    src.connect(g);
    g.connect(this.sfxGain);
    src.start(now);

    if (kind !== 'light') {
      this.duckMusic(0.26, 0.18);
    }
  }

  public playWhiff(heavy: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer || this.sfxMuted) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(heavy ? 720 : 1280, now);
    bp.frequency.exponentialRampToValueAtTime(heavy ? 240 : 480, now + (heavy ? 0.14 : 0.08));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(heavy ? 0.24 : 0.14, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.15 : 0.09));
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playHit(heavy: boolean, superMove: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.sfxMuted) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = superMove ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(superMove ? 210 : heavy ? 165 : 220, now);
    osc.frequency.exponentialRampToValueAtTime(superMove ? 28 : 42, now + (heavy ? 0.18 : 0.09));
    g.gain.setValueAtTime(superMove ? 0.78 : heavy ? 0.62 : 0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.2 : 0.1));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.21);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(heavy ? 1800 : 2600, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(heavy ? 0.42 : 0.28, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      n.connect(lp);
      lp.connect(ng);
      ng.connect(this.sfxGain);
      n.start(now);
      n.stop(now + 0.09);
    }

    if (heavy || superMove) this.duckMusic(0.24, 0.16);
  }

  public playBlock(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.sfxMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.07);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playParry(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.sfxMuted) return;
    const now = ctx.currentTime;
    for (const [i, freq] of [1320, 1980, 2970].entries()) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.015);
      g.gain.setValueAtTime(0.28 / (i + 1), now + i * 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + i * 0.015);
      osc.stop(now + 0.3);
    }
    this.duckMusic(0.3, 0.12);
  }

  public playBottleShatter(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.sfxMuted) return;
    const now = ctx.currentTime;
    const partials = [2380, 3190, 4120, 5260, 6180];
    for (let i = 0; i < partials.length; i++) {
      const freq = partials[i]! * (0.94 + Math.random() * 0.12);
      const delay = i * 0.018;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + delay);
      g.gain.setValueAtTime(0.14 / (1 + i * 0.2), now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.12);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + delay);
      osc.stop(now + delay + 0.13);
    }
  }

  public playRoundBell(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.sfxMuted) return;
    const now = ctx.currentTime;
    for (let strike = 0; strike < 2; strike++) {
      const t = now + strike * 0.16;
      for (const freq of [880, 1760, 2637]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.44);
      }
    }
  }

  public playDash(backdash: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer || this.sfxMuted) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(backdash ? 1800 : 1200, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    n.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    n.start(now);
    n.stop(now + 0.13);
  }

  public playWallBounce(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.sfxMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.22);
    g.gain.setValueAtTime(0.65, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
    this.playBottleShatter();
  }

  public playRecordScratch(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.sfxMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(1450, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.22);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
    this.music.triggerJukeboxJump();
    this.duckMusic(0.2, 0.2);
  }

  public playCrowdCheer(big = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer || this.sfxMuted) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.frequency.linearRampToValueAtTime(1180, now + 0.22);
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    const dur = big ? 0.65 : 0.36;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(big ? 0.24 : 0.14, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  public playKoFinish(loserId: FighterId): void {
    this.playLuhVocal(loserId, 'crash', true);
    this.playHit(true, true);
    this.playBottleShatter();
    this.playCrowdCheer(true);
    this.music.playKoTapeStop();
  }

  public playVictory(): void {
    this.music.playVictoryFanfare();
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }
}
