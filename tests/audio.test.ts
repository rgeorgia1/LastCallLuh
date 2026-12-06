import { describe, expect, it } from 'vitest';
import {
  pickNonRepeatingIndex,
  PITCH_MAX,
  PITCH_MIN,
  randomPitchJitter,
} from '../src/client/audio/AudioManager';
import {
  FIGHT_BASS_PATTERN,
  FIGHT_LEAD_PATTERN,
  getModeBpm,
  midiToHz,
  STAGE_TRACKS,
} from '../src/client/audio/SynthwaveMusicEngine';

describe('AudioManager & SynthwaveMusicEngine math', () => {
  it('never repeats clip indices back-to-back and bounds pitch jitter', () => {
    let last = -1;
    for (let i = 0; i < 150; i++) {
      const next = pickNonRepeatingIndex(3, last);
      expect(next).not.toBe(last);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(3);
      last = next;

      const pitch = randomPitchJitter();
      expect(pitch).toBeGreaterThanOrEqual(PITCH_MIN);
      expect(pitch).toBeLessThanOrEqual(PITCH_MAX);
    }
  });

  it('converts MIDI notes accurately and keeps all 3 8-bar (128-step) stage soundtracks aligned', () => {
    expect(midiToHz(69)).toBeCloseTo(440, 5);
    expect(midiToHz(57)).toBeCloseTo(220, 5);
    expect(FIGHT_BASS_PATTERN.length).toBe(128);
    expect(FIGHT_LEAD_PATTERN.length).toBe(128);
    for (const track of Object.values(STAGE_TRACKS)) {
      expect(track.bass.length).toBe(128);
      expect(track.lead.length).toBe(128);
      expect(track.arps.length).toBe(8);
      expect(getModeBpm('lobby', track.id)).toBeLessThan(getModeBpm('fight', track.id));
      expect(getModeBpm('fight', track.id)).toBeLessThan(getModeBpm('overdrive', track.id));
    }
  });
});
