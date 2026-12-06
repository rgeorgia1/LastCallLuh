export type FighterId = 'jenkins' | 'd-rock' | 'doinsumfn' | 'guyborg' | 'ape';

export type StageId = 'main-bar' | 'back-alley' | 'pool-hall';

export type PlayerSlot = 0 | 1;

export type GameMode = 'cpu' | 'local2p' | 'online';

export type CpuDifficulty = 'tipsy' | 'buzzed' | 'blackout';

export const INPUT_LEFT = 1 << 0;
export const INPUT_RIGHT = 1 << 1;
export const INPUT_UP = 1 << 2;
export const INPUT_DOWN = 1 << 3;
export const INPUT_LIGHT = 1 << 4;
export const INPUT_HEAVY = 1 << 5;
export const INPUT_SPECIAL = 1 << 6;
export const INPUT_BLOCK = 1 << 7;
export const INPUT_SUPER = 1 << 8;
export const INPUT_DASH = 1 << 9;
export const INPUT_THROW = 1 << 10;

export const MAX_INPUT_MASK = 2047;

export const SIM_HZ = 60;
export const FIXED_DT = 1 / SIM_HZ;
export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 540;
export const STAGE_LEFT = 74;
export const STAGE_RIGHT = 886;
export const FLOOR_SCREEN_Y = 456;
export const ROUND_SECONDS = 60;
export const ROUNDS_TO_WIN = 2;

export type MoveKind =
  | 'light'
  | 'crouchLight'
  | 'airLight'
  | 'heavy'
  | 'forwardHeavy'
  | 'sweep'
  | 'airHeavy'
  | 'special'
  | 'super'
  | 'throw';

export type FighterAction =
  | 'idle'
  | 'walk'
  | 'crouch'
  | 'jump'
  | 'dash'
  | 'backdash'
  | 'attack'
  | 'block'
  | 'parrySuccess'
  | 'hitstun'
  | 'knockdown'
  | 'wakeup'
  | 'ko'
  | 'victory';

export type ProjectileKind =
  | 'hat'
  | 'bottle'
  | 'puddle'
  | 'laser'
  | 'vomit'
  | 'keg'
  | 'shockwave';

export interface MoveFrameData {
  kind: MoveKind;
  name: string;
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  chipDamage: number;
  reachX: number;
  reachY: number;
  offsetY: number;
  knockbackX: number;
  knockbackY: number;
  hitstun: number;
  blockstun: number;
  hitstop: number;
  knockdown: boolean;
  low: boolean;
  overhead: boolean;
  armorStartup: boolean;
  invulnStartup: boolean;
  lungeVx: number;
  launchVy: number;
  meterGain: number;
  meterCost: number;
}

export interface FighterPalette {
  primary: string;
  secondary: string;
  accent: string;
  rimRgb: [number, number, number];
}

export interface FighterDef {
  id: FighterId;
  name: string;
  title: string;
  tagline: string;
  specialName: string;
  superName: string;
  headUrl: string | null;
  maxHp: number;
  walkSpeed: number;
  dashSpeed: number;
  jumpVel: number;
  gravity: number;
  bodyWidth: number;
  bodyHeight: number;
  voicePitch: number;
  palette: FighterPalette;
  moves: Record<MoveKind, MoveFrameData>;
}

export interface ProjectileState {
  id: number;
  owner: PlayerSlot;
  kind: ProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  facing: 1 | -1;
  life: number;
  maxLife: number;
  damage: number;
  chipDamage: number;
  knockbackX: number;
  knockbackY: number;
  hitstun: number;
  knockdown: boolean;
  returning: boolean;
  hitMask: number;
  rotation: number;
  zapEffect: boolean;
  lightRgb: [number, number, number];
}

export interface StageDamageState {
  jukeboxHits: number;
  rightPropHits: number;
  bottlesBroken: number;
}

export interface FighterState {
  slot: PlayerSlot;
  id: FighterId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  meter: number;
  action: FighterAction;
  actionTick: number;
  move: MoveKind | null;
  moveHitApplied: boolean;
  lightComboStep: 0 | 1 | 2;
  lightComboWindow: number;
  stunTicks: number;
  invulnTicks: number;
  parryWindowTicks: number;
  prevMask: number;
  lastTapDir: -1 | 0 | 1;
  tapTimer: number;
  comboCount: number;
  comboTimer: number;
  wallBounceUsed: boolean;
  dashCooldown: number;
  specialCooldown: number;
  slipTicks: number;
  sickMix: number;
  hitFlash: number;
  zapTicks: number;
  koVomitTicks: number;
  squashX: number;
  squashY: number;
}

export type MatchPhase = 'vs_splash' | 'intro' | 'fighting' | 'ko_slowmo' | 'round_over' | 'match_over';

export interface MatchState {
  tick: number;
  rngState: number;
  stageId: StageId;
  stageDamage: StageDamageState;
  phase: MatchPhase;
  phaseTicks: number;
  round: number;
  roundTimerTicks: number;
  wins: [number, number];
  hitstopTicks: number;
  superFreezeTicks: number;
  superFreezeSlot: PlayerSlot | null;
  koStamp: string;
  suddenDeath: boolean;
  nextProjectileId: number;
  fighters: [FighterState, FighterState];
  projectiles: ProjectileState[];
}

export type TickEvent =
  | {
      type: 'hit';
      tick: number;
      attacker: PlayerSlot;
      defender: PlayerSlot;
      x: number;
      y: number;
      damage: number;
      heavy: boolean;
      superMove: boolean;
      counter: boolean;
      zap: boolean;
      comboStep: 0 | 1 | 2;
    }
  | {
      type: 'block';
      tick: number;
      defender: PlayerSlot;
      x: number;
      y: number;
      chip: number;
    }
  | {
      type: 'parry';
      tick: number;
      defender: PlayerSlot;
      x: number;
      y: number;
    }
  | {
      type: 'throw';
      tick: number;
      attacker: PlayerSlot;
      defender: PlayerSlot;
      x: number;
      y: number;
    }
  | {
      type: 'dash';
      tick: number;
      slot: PlayerSlot;
      x: number;
      backdash: boolean;
    }
  | {
      type: 'wall_bounce';
      tick: number;
      victim: PlayerSlot;
      side: 'left' | 'right';
      x: number;
      y: number;
    }
  | {
      type: 'jukebox_smash';
      tick: number;
      hits: number;
      x: number;
      y: number;
    }
  | {
      type: 'whiff';
      tick: number;
      slot: PlayerSlot;
      move: MoveKind;
    }
  | {
      type: 'jump';
      tick: number;
      slot: PlayerSlot;
      x: number;
    }
  | {
      type: 'land';
      tick: number;
      slot: PlayerSlot;
      x: number;
    }
  | {
      type: 'special';
      tick: number;
      slot: PlayerSlot;
      fighterId: FighterId;
      x: number;
      y: number;
    }
  | {
      type: 'super';
      tick: number;
      slot: PlayerSlot;
      fighterId: FighterId;
      x: number;
      y: number;
    }
  | {
      type: 'bottle_shatter';
      tick: number;
      x: number;
      y: number;
    }
  | {
      type: 'ko';
      tick: number;
      winner: PlayerSlot | null;
      loser: PlayerSlot | null;
      x: number;
      y: number;
      stamp: string;
    }
  | {
      type: 'round_start';
      tick: number;
      round: number;
      suddenDeath: boolean;
    }
  | {
      type: 'match_end';
      tick: number;
      winner: PlayerSlot;
    };

export interface StepResult {
  events: TickEvent[];
}
