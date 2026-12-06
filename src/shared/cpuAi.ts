import { nextFloat } from './prng';
import {
  INPUT_BLOCK,
  INPUT_DASH,
  INPUT_DOWN,
  INPUT_HEAVY,
  INPUT_LEFT,
  INPUT_LIGHT,
  INPUT_RIGHT,
  INPUT_SPECIAL,
  INPUT_SUPER,
  INPUT_THROW,
  INPUT_UP,
  type CpuDifficulty,
  type MatchState,
  type PlayerSlot,
} from './types';

interface DifficultyTuning {
  thinkInterval: number;
  blockChance: number;
  parryChance: number;
  antiAirChance: number;
  specialChance: number;
  superChance: number;
  aggression: number;
}

const DIFFICULTY_TUNING: Record<CpuDifficulty, DifficultyTuning> = {
  tipsy: {
    thinkInterval: 14,
    blockChance: 0.24,
    parryChance: 0.04,
    antiAirChance: 0.16,
    specialChance: 0.16,
    superChance: 0.35,
    aggression: 0.45,
  },
  buzzed: {
    thinkInterval: 8,
    blockChance: 0.48,
    parryChance: 0.14,
    antiAirChance: 0.42,
    specialChance: 0.28,
    superChance: 0.65,
    aggression: 0.68,
  },
  blackout: {
    thinkInterval: 4,
    blockChance: 0.72,
    parryChance: 0.3,
    antiAirChance: 0.72,
    specialChance: 0.38,
    superChance: 0.9,
    aggression: 0.86,
  },
};

export class CpuController {
  private readonly difficulty: CpuDifficulty;
  private rngState: number;
  private cachedMask = 0;
  private holdTicks = 0;

  constructor(difficulty: CpuDifficulty, seed = 0x2a11b07) {
    this.difficulty = difficulty;
    this.rngState = seed >>> 0 || 0x1337beef;
  }

  private rand(): number {
    const r = nextFloat(this.rngState);
    this.rngState = r.nextState;
    return r.value;
  }

  public computeInput(state: MatchState, slot: PlayerSlot): number {
    if (state.phase !== 'fighting') {
      this.cachedMask = 0;
      this.holdTicks = 0;
      return 0;
    }

    const tune = DIFFICULTY_TUNING[this.difficulty];
    const me = state.fighters[slot];
    const foe = state.fighters[slot === 0 ? 1 : 0];
    const dx = foe.x - me.x;
    const dist = Math.abs(dx);
    const toward = dx >= 0 ? INPUT_RIGHT : INPUT_LEFT;
    const away = dx >= 0 ? INPUT_LEFT : INPUT_RIGHT;

    // React immediately to incoming close attacks or nearby projectiles
    const incomingThreat =
      (foe.action === 'attack' && dist < 170) ||
      state.projectiles.some(
        (p) => p.owner !== slot && p.kind !== 'puddle' && Math.abs(p.x - me.x) < 135,
      );

    if (incomingThreat && this.holdTicks <= 2) {
      const roll = this.rand();
      if (roll < tune.parryChance) {
        // Fresh tap of BLOCK to try a crisp parry
        this.cachedMask = (me.prevMask & INPUT_BLOCK) !== 0 ? 0 : INPUT_BLOCK;
        this.holdTicks = 3;
        return this.cachedMask;
      }
      if (roll < tune.blockChance) {
        this.cachedMask = INPUT_BLOCK;
        this.holdTicks = 10;
        return this.cachedMask;
      }
    }

    // Release attack/dash/throw buttons after 1 tick so rising-edge inputs stay crisp
    const strippedMask =
      this.cachedMask &
      ~(INPUT_LIGHT | INPUT_HEAVY | INPUT_SPECIAL | INPUT_SUPER | INPUT_UP | INPUT_DASH | INPUT_THROW);

    if (this.holdTicks > 0) {
      this.holdTicks--;
      this.cachedMask = strippedMask;
      return this.cachedMask;
    }

    this.holdTicks = tune.thinkInterval;

    // Anti-air if foe jumps in close
    if (foe.y > 45 && dist < 140 && this.rand() < tune.antiAirChance) {
      this.cachedMask = me.id === 'guyborg' ? INPUT_SPECIAL : INPUT_HEAVY;
      return this.cachedMask;
    }

    // Unleash Super when meter is full and in range!
    if (me.meter >= 100 && dist < 340 && this.rand() < tune.superChance) {
      this.cachedMask = INPUT_SUPER;
      return this.cachedMask;
    }

    // Close range brawl (includes Barroom Collar Throw against turtles!)
    if (dist < 105) {
      if (foe.action === 'block' && this.rand() < 0.45) {
        this.cachedMask = INPUT_THROW;
        return this.cachedMask;
      }
      const r = this.rand();
      if (r < 0.34) {
        this.cachedMask = this.rand() < 0.35 ? INPUT_DOWN | INPUT_LIGHT : INPUT_LIGHT;
      } else if (r < 0.58) {
        this.cachedMask = this.rand() < 0.4 ? INPUT_DOWN | INPUT_HEAVY : INPUT_HEAVY;
      } else if (r < 0.68) {
        this.cachedMask = INPUT_THROW;
      } else if (r < 0.68 + tune.specialChance * 0.4 && me.specialCooldown === 0) {
        this.cachedMask = INPUT_SPECIAL;
      } else if (r < 0.88) {
        this.cachedMask = INPUT_BLOCK;
      } else {
        this.cachedMask = away | INPUT_DASH;
      }
      return this.cachedMask;
    }

    // Mid range footsies, dashes & specials
    if (dist < 260) {
      const r = this.rand();
      if (r < tune.specialChance && me.specialCooldown === 0) {
        this.cachedMask = INPUT_SPECIAL;
      } else if (r < tune.aggression * 0.4 && me.dashCooldown === 0) {
        this.cachedMask = toward | INPUT_DASH;
      } else if (r < tune.aggression) {
        this.cachedMask = this.rand() < 0.16 ? toward | INPUT_UP : toward;
      } else if (r < 0.88) {
        this.cachedMask = toward | INPUT_HEAVY;
      } else {
        this.cachedMask = away;
      }
      return this.cachedMask;
    }

    // Far range: zone with projectiles or advance
    const r = this.rand();
    if (
      (me.id === 'jenkins' || me.id === 'd-rock' || me.id === 'ape') &&
      me.specialCooldown === 0 &&
      r < tune.specialChance * 1.15
    ) {
      this.cachedMask = INPUT_SPECIAL;
    } else if (r < 0.85) {
      this.cachedMask = toward;
    } else {
      this.cachedMask = toward | INPUT_UP;
    }
    return this.cachedMask;
  }
}
