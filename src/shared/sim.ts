import { normalizeSeed, pickFrom } from './prng';
import { getFighterDef } from './roster';
import {
  FIXED_DT,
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
  ROUND_SECONDS,
  ROUNDS_TO_WIN,
  SIM_HZ,
  STAGE_LEFT,
  STAGE_RIGHT,
  type FighterId,
  type FighterState,
  type MatchState,
  type MoveFrameData,
  type MoveKind,
  type PlayerSlot,
  type ProjectileState,
  type StageId,
  type StepResult,
  type TickEvent,
} from './types';

const KO_STAMPS = [
  'CUT OFF!',
  "86'D!",
  'TAB CLOSED!',
  'LAST CALL KO!',
  'BARF OUT!',
] as const;

const VS_SPLASH_TICKS = 66;
const INTRO_TICKS = 66;
const KO_SLOWMO_TICKS = 60;
const ROUND_OVER_TICKS = 96;
const PARRY_WINDOW_TICKS = 9;
const WAKEUP_TICKS = 18;
const KNOCKDOWN_TICKS = 34;
const DASH_TICKS = 12;
const BACKDASH_TICKS = 11;
const SUPER_FREEZE_TICKS = 28; // Dramatic Guilty Gear cut-in freeze!

function createFighter(
  slot: PlayerSlot,
  id: FighterId,
  suddenDeath: boolean,
  carryMeter = 0,
): FighterState {
  const def = getFighterDef(id);
  const maxHp = suddenDeath ? 260 : def.maxHp;
  return {
    slot,
    id,
    x: slot === 0 ? 290 : 670,
    y: 0,
    vx: 0,
    vy: 0,
    facing: slot === 0 ? 1 : -1,
    hp: maxHp,
    maxHp,
    meter: suddenDeath ? 100 : Math.min(100, carryMeter),
    action: 'idle',
    actionTick: 0,
    move: null,
    moveHitApplied: false,
    lightComboStep: 0,
    lightComboWindow: 0,
    stunTicks: 0,
    invulnTicks: 0,
    parryWindowTicks: 0,
    prevMask: 0,
    lastTapDir: 0,
    tapTimer: 0,
    comboCount: 0,
    comboTimer: 0,
    wallBounceUsed: false,
    dashCooldown: 0,
    specialCooldown: 0,
    slipTicks: 0,
    sickMix: 0,
    hitFlash: 0,
    zapTicks: 0,
    koVomitTicks: 0,
    squashX: 1,
    squashY: 1,
  };
}

export function createMatchState(
  p1: FighterId,
  p2: FighterId,
  seed: number,
  stageId: StageId = 'main-bar',
  skipVsSplash = false,
): MatchState {
  return {
    tick: 0,
    rngState: normalizeSeed(seed),
    stageId,
    stageDamage: { jukeboxHits: 0, rightPropHits: 0, bottlesBroken: 0 },
    phase: skipVsSplash ? 'intro' : 'vs_splash',
    phaseTicks: skipVsSplash ? INTRO_TICKS : VS_SPLASH_TICKS,
    round: 1,
    roundTimerTicks: ROUND_SECONDS * SIM_HZ,
    wins: [0, 0],
    hitstopTicks: 0,
    superFreezeTicks: 0,
    superFreezeSlot: null,
    koStamp: '',
    suddenDeath: false,
    nextProjectileId: 1,
    fighters: [createFighter(0, p1, false), createFighter(1, p2, false)],
    projectiles: [],
  };
}

export function cloneMatchState(state: MatchState): MatchState {
  const f0 = state.fighters[0];
  const f1 = state.fighters[1];
  return {
    tick: state.tick,
    rngState: state.rngState,
    stageId: state.stageId,
    stageDamage: { ...state.stageDamage },
    phase: state.phase,
    phaseTicks: state.phaseTicks,
    round: state.round,
    roundTimerTicks: state.roundTimerTicks,
    wins: [state.wins[0], state.wins[1]],
    hitstopTicks: state.hitstopTicks,
    superFreezeTicks: state.superFreezeTicks,
    superFreezeSlot: state.superFreezeSlot,
    koStamp: state.koStamp,
    suddenDeath: state.suddenDeath,
    nextProjectileId: state.nextProjectileId,
    fighters: [{ ...f0 }, { ...f1 }],
    projectiles: state.projectiles.map((p) => ({
      ...p,
      lightRgb: [p.lightRgb[0], p.lightRgb[1], p.lightRgb[2]],
    })),
  };
}

export function computeMatchChecksum(state: MatchState): number {
  let hash = 0x811c9dc5;
  const mix = (n: number): void => {
    hash ^= Math.round(n) | 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  };
  mix(state.tick);
  mix(state.rngState);
  mix(state.round);
  mix(state.roundTimerTicks);
  mix(state.wins[0]);
  mix(state.wins[1]);
  mix(state.stageDamage.jukeboxHits);
  mix(state.stageDamage.bottlesBroken);
  for (let i = 0; i < 2; i++) {
    const f = state.fighters[i]!;
    mix(f.x * 10);
    mix(f.y * 10);
    mix(f.vx * 10);
    mix(f.vy * 10);
    mix(f.hp);
    mix(f.meter * 10);
    mix(f.actionTick);
    mix(f.stunTicks);
    mix(f.facing);
    mix(f.lightComboStep);
  }
  mix(state.projectiles.length);
  for (const p of state.projectiles) {
    mix(p.id);
    mix(p.x * 10);
    mix(p.y * 10);
    mix(p.life);
  }
  return hash >>> 0;
}

function resetForNextRound(state: MatchState, suddenDeath: boolean): void {
  const p1 = state.fighters[0];
  const p2 = state.fighters[1];
  const p1Carry = Math.floor(p1.meter * 0.5);
  const p2Carry = Math.floor(p2.meter * 0.5);
  state.fighters = [
    createFighter(0, p1.id, suddenDeath, p1Carry),
    createFighter(1, p2.id, suddenDeath, p2Carry),
  ];
  state.projectiles = [];
  state.stageDamage = { jukeboxHits: 0, rightPropHits: 0, bottlesBroken: 0 };
  state.phase = 'intro';
  state.phaseTicks = INTRO_TICKS;
  state.roundTimerTicks = ROUND_SECONDS * SIM_HZ;
  state.hitstopTicks = 0;
  state.superFreezeTicks = 0;
  state.superFreezeSlot = null;
  state.koStamp = '';
  state.suddenDeath = suddenDeath;
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function getHurtbox(f: FighterState): { x: number; y: number; w: number; h: number } {
  const def = getFighterDef(f.id);
  const h = f.action === 'crouch' || f.action === 'knockdown' ? def.bodyHeight * 0.62 : def.bodyHeight;
  const w = def.bodyWidth;
  return { x: f.x - w * 0.5, y: f.y, w, h };
}

function getMoveHitbox(
  f: FighterState,
  move: MoveFrameData,
): { x: number; y: number; w: number; h: number } {
  const w = move.reachX;
  const h = move.reachY;
  const x = f.facing === 1 ? f.x + 8 : f.x - 8 - w;
  const y = f.y + move.offsetY - h * 0.5;
  return { x, y, w, h };
}

function isHoldingBack(f: FighterState, mask: number): boolean {
  return f.facing === 1 ? (mask & INPUT_LEFT) !== 0 : (mask & INPUT_RIGHT) !== 0;
}

function isHoldingForward(f: FighterState, mask: number): boolean {
  return f.facing === 1 ? (mask & INPUT_RIGHT) !== 0 : (mask & INPUT_LEFT) !== 0;
}

function isFighterBlockingAttack(
  defender: FighterState,
  defenderMask: number,
  low: boolean,
  overhead: boolean,
): boolean {
  if (defender.y > 4) return false;
  if (
    defender.action !== 'idle' &&
    defender.action !== 'walk' &&
    defender.action !== 'crouch' &&
    defender.action !== 'block'
  ) {
    return false;
  }
  const holdingBlock = (defenderMask & INPUT_BLOCK) !== 0;
  const holdingBack = isHoldingBack(defender, defenderMask);
  if (!holdingBlock && !holdingBack) return false;
  if (holdingBlock) {
    const crouching = (defenderMask & INPUT_DOWN) !== 0;
    if (overhead && crouching) return false;
    return true;
  }
  const crouching = (defenderMask & INPUT_DOWN) !== 0;
  if (low && !crouching) return false;
  if (overhead && crouching) return false;
  return true;
}

function spawnSignatureProjectile(
  state: MatchState,
  attacker: FighterState,
  move: MoveKind,
): void {
  const id = state.nextProjectileId++;
  const dir = attacker.facing;
  const spawnX = attacker.x + dir * 48;

  if (move === 'special') {
    if (attacker.id === 'jenkins') {
      state.projectiles.push({
        id,
        owner: attacker.slot,
        kind: 'hat',
        x: spawnX,
        y: attacker.y + 104,
        vx: dir * 520,
        vy: 0,
        width: 48,
        height: 30,
        facing: dir,
        life: 62,
        maxLife: 62,
        damage: 78,
        chipDamage: 14,
        knockbackX: 250,
        knockbackY: 160,
        hitstun: 20,
        knockdown: false,
        returning: false,
        hitMask: 0,
        rotation: 0,
        zapEffect: false,
        lightRgb: [1.0, 0.18, 0.56],
      });
    } else if (attacker.id === 'd-rock') {
      state.projectiles.push({
        id,
        owner: attacker.slot,
        kind: 'bottle',
        x: spawnX,
        y: attacker.y + 92,
        vx: dir * 410,
        vy: 370,
        width: 32,
        height: 44,
        facing: dir,
        life: 90,
        maxLife: 90,
        damage: 88,
        chipDamage: 16,
        knockbackX: 290,
        knockbackY: 220,
        hitstun: 22,
        knockdown: false,
        returning: false,
        hitMask: 0,
        rotation: 0,
        zapEffect: false,
        lightRgb: [0.05, 0.92, 1.0],
      });
    } else if (attacker.id === 'ape') {
      state.projectiles.push({
        id,
        owner: attacker.slot,
        kind: 'vomit',
        x: spawnX,
        y: attacker.y + 94,
        vx: dir * 390,
        vy: 230,
        width: 52,
        height: 38,
        facing: dir,
        life: 68,
        maxLife: 68,
        damage: 96,
        chipDamage: 18,
        knockbackX: 260,
        knockbackY: 180,
        hitstun: 24,
        knockdown: false,
        returning: false,
        hitMask: 0,
        rotation: 0,
        zapEffect: false,
        lightRgb: [0.46, 1.0, 0.18],
      });
    }
  } else if (move === 'super') {
    if (attacker.id === 'jenkins') {
      state.projectiles.push({
        id,
        owner: attacker.slot,
        kind: 'laser',
        x: attacker.x + dir * 290,
        y: attacker.y + 106,
        vx: 0,
        vy: 0,
        width: 520,
        height: 46,
        facing: dir,
        life: 24,
        maxLife: 24,
        damage: 245,
        chipDamage: 52,
        knockbackX: 540,
        knockbackY: 320,
        hitstun: 36,
        knockdown: true,
        returning: false,
        hitMask: 0,
        rotation: 0,
        zapEffect: false,
        lightRgb: [1.0, 0.12, 0.54],
      });
    } else if (attacker.id === 'd-rock') {
      state.projectiles.push({
        id,
        owner: attacker.slot,
        kind: 'keg',
        x: attacker.x + dir * 135,
        y: attacker.y + 240,
        vx: dir * 165,
        vy: -560,
        width: 78,
        height: 82,
        facing: dir,
        life: 60,
        maxLife: 60,
        damage: 245,
        chipDamage: 48,
        knockbackX: 480,
        knockbackY: 380,
        hitstun: 36,
        knockdown: true,
        returning: false,
        hitMask: 0,
        rotation: 0,
        zapEffect: false,
        lightRgb: [0.05, 0.9, 1.0],
      });
    } else if (attacker.id === 'guyborg') {
      state.projectiles.push({
        id,
        owner: attacker.slot,
        kind: 'shockwave',
        x: spawnX + dir * 40,
        y: attacker.y + 64,
        vx: dir * 490,
        vy: 0,
        width: 118,
        height: 118,
        facing: dir,
        life: 44,
        maxLife: 44,
        damage: 250,
        chipDamage: 50,
        knockbackX: 460,
        knockbackY: 340,
        hitstun: 40,
        knockdown: true,
        returning: false,
        hitMask: 0,
        rotation: 0,
        zapEffect: true,
        lightRgb: [0.16, 1.0, 0.85],
      });
    } else if (attacker.id === 'ape') {
      for (let i = 0; i < 3; i++) {
        state.projectiles.push({
          id: state.nextProjectileId++,
          owner: attacker.slot,
          kind: 'keg',
          x: attacker.x + dir * (95 + i * 110),
          y: 290 + i * 55,
          vx: dir * (130 + i * 45),
          vy: -420,
          width: 68,
          height: 74,
          facing: dir,
          life: 68,
          maxLife: 68,
          damage: 115,
          chipDamage: 24,
          knockbackX: 340,
          knockbackY: 310,
          hitstun: 28,
          knockdown: true,
          returning: false,
          hitMask: 0,
          rotation: 0,
          zapEffect: false,
          lightRgb: [0.78, 0.25, 1.0],
        });
      }
    }
  }
}

function applyDamageHit(
  state: MatchState,
  events: TickEvent[],
  attacker: FighterState,
  defender: FighterState,
  defenderMask: number,
  params: {
    damage: number;
    chipDamage: number;
    knockbackX: number;
    knockbackY: number;
    hitstun: number;
    blockstun: number;
    hitstop: number;
    knockdown: boolean;
    low: boolean;
    overhead: boolean;
    meterGain: number;
    heavy: boolean;
    superMove: boolean;
    zap: boolean;
    unblockableThrow?: boolean;
    comboStep?: 0 | 1 | 2;
    impactX: number;
    impactY: number;
    pushDir: 1 | -1;
  },
): void {
  if (defender.invulnTicks > 0 || defender.action === 'ko') return;

  // Unblockable close-range Barroom Collar Throw bypasses block & parry!
  if (!params.unblockableThrow) {
    if (defender.parryWindowTicks > 0 && defender.y <= 4) {
      defender.action = 'parrySuccess';
      defender.actionTick = 0;
      defender.stunTicks = 6;
      defender.invulnTicks = 12;
      defender.parryWindowTicks = 0;
      defender.meter = Math.min(100, defender.meter + 16);
      defender.hitFlash = 0.85;
      state.hitstopTicks = Math.max(state.hitstopTicks, 8);
      if (Math.abs(attacker.x - defender.x) < 165 && attacker.action === 'attack') {
        attacker.stunTicks = 16;
        attacker.action = 'hitstun';
        attacker.actionTick = 0;
        attacker.move = null;
        attacker.vx = -params.pushDir * 160;
      }
      events.push({
        type: 'parry',
        tick: state.tick,
        defender: defender.slot,
        x: params.impactX,
        y: params.impactY,
      });
      return;
    }

    if (isFighterBlockingAttack(defender, defenderMask, params.low, params.overhead)) {
      const chip = defender.hp > params.chipDamage ? params.chipDamage : 0;
      defender.hp = Math.max(1, defender.hp - chip);
      defender.action = 'block';
      defender.actionTick = 0;
      defender.stunTicks = params.blockstun;
      defender.vx = params.pushDir * params.knockbackX * 0.52;
      defender.meter = Math.min(100, defender.meter + 6);
      attacker.meter = Math.min(100, attacker.meter + Math.floor(params.meterGain * 0.5));
      state.hitstopTicks = Math.max(state.hitstopTicks, Math.max(2, params.hitstop - 2));
      events.push({
        type: 'block',
        tick: state.tick,
        defender: defender.slot,
        x: params.impactX,
        y: params.impactY,
        chip,
      });
      return;
    }
  }

  const defMove = defender.move ? getFighterDef(defender.id).moves[defender.move] : null;
  const hasArmor =
    !params.superMove &&
    !params.unblockableThrow &&
    defender.action === 'attack' &&
    defMove !== null &&
    defMove.armorStartup &&
    defender.actionTick < defMove.startup;

  const isCounter = !params.unblockableThrow && defender.action === 'attack' && !hasArmor;
  const comboScale = Math.max(0.55, 1 - defender.comboCount * 0.1);
  const rawDamage = params.damage * (isCounter ? 1.15 : 1) * comboScale;
  const finalDamage = Math.max(12, Math.round(rawDamage));

  defender.hp = Math.max(0, defender.hp - finalDamage);
  defender.hitFlash = 1.0;
  defender.meter = Math.min(100, defender.meter + Math.min(16, Math.ceil(finalDamage * 0.08)));
  attacker.meter = Math.min(100, attacker.meter + params.meterGain);

  if (params.zap) {
    defender.zapTicks = 36;
  }

  // Heavy / Super hits can shatter back-bar bottles for living-bar destruction!
  if ((params.heavy || params.superMove) && state.stageDamage.bottlesBroken < 8) {
    state.stageDamage.bottlesBroken++;
    events.push({
      type: 'bottle_shatter',
      tick: state.tick,
      x: 310 + state.stageDamage.bottlesBroken * 44,
      y: 235,
    });
  }

  if (hasArmor && defender.hp > 0) {
    defender.squashX = 0.86;
    defender.squashY = 1.14;
    state.hitstopTicks = Math.max(state.hitstopTicks, 4);
  } else {
    defender.comboCount += 1;
    defender.comboTimer = 56;
    defender.move = null;
    defender.vx = params.pushDir * params.knockbackX;
    if (params.knockbackY > 0 || defender.y > 0) {
      defender.vy = Math.max(defender.vy, params.knockbackY > 0 ? params.knockbackY : 200);
    }
    defender.squashX = 0.78;
    defender.squashY = 1.24;

    if (defender.hp <= 0) {
      defender.action = 'ko';
      defender.actionTick = 0;
      defender.vy = Math.max(defender.vy, 360);
      defender.vx = params.pushDir * Math.max(320, params.knockbackX);
      defender.sickMix = 1;
      defender.koVomitTicks = 96;
    } else if (params.knockdown) {
      defender.action = 'knockdown';
      defender.actionTick = 0;
      defender.stunTicks = KNOCKDOWN_TICKS;
    } else {
      defender.action = 'hitstun';
      defender.actionTick = 0;
      defender.stunTicks = params.hitstun + (isCounter ? 4 : 0);
    }

    state.hitstopTicks = Math.max(
      state.hitstopTicks,
      defender.hp <= 0 ? 14 : params.hitstop + (isCounter ? 2 : 0),
    );
  }

  if (params.unblockableThrow) {
    events.push({
      type: 'throw',
      tick: state.tick,
      attacker: attacker.slot,
      defender: defender.slot,
      x: params.impactX,
      y: params.impactY,
    });
  }

  events.push({
    type: 'hit',
    tick: state.tick,
    attacker: attacker.slot,
    defender: defender.slot,
    x: params.impactX,
    y: params.impactY,
    damage: finalDamage,
    heavy: params.heavy,
    superMove: params.superMove,
    counter: isCounter,
    zap: params.zap,
    comboStep: params.comboStep ?? 0,
  });
}

function startDash(
  state: MatchState,
  events: TickEvent[],
  fighter: FighterState,
  forward: boolean,
): void {
  const def = getFighterDef(fighter.id);
  const dir = forward ? fighter.facing : (-fighter.facing as 1 | -1);
  fighter.action = forward ? 'dash' : 'backdash';
  fighter.actionTick = 0;
  fighter.vx = dir * def.dashSpeed * (forward ? 1.05 : 0.92);
  fighter.dashCooldown = 22;
  if (!forward) {
    fighter.invulnTicks = Math.max(fighter.invulnTicks, 6);
  }
  fighter.squashX = 1.18;
  fighter.squashY = 0.86;
  events.push({
    type: 'dash',
    tick: state.tick,
    slot: fighter.slot,
    x: fighter.x,
    backdash: !forward,
  });
}

function startMove(
  state: MatchState,
  events: TickEvent[],
  fighter: FighterState,
  moveKind: MoveKind,
): void {
  const def = getFighterDef(fighter.id);
  const move = def.moves[moveKind];
  fighter.action = 'attack';
  fighter.actionTick = 0;
  fighter.move = moveKind;
  fighter.moveHitApplied = false;

  if (moveKind === 'light') {
    if (fighter.lightComboWindow > 0) {
      fighter.lightComboStep = ((fighter.lightComboStep + 1) % 3) as 0 | 1 | 2;
    } else {
      fighter.lightComboStep = 0;
    }
    fighter.lightComboWindow = 28;
  } else {
    fighter.lightComboStep = 0;
    fighter.lightComboWindow = 0;
  }

  if (move.meterCost > 0) {
    fighter.meter = Math.max(0, fighter.meter - move.meterCost);
  }
  if (move.invulnStartup) {
    fighter.invulnTicks = Math.max(fighter.invulnTicks, move.startup + 4);
  }
  if (move.lungeVx !== 0) {
    fighter.vx = fighter.facing * move.lungeVx;
  }
  if (move.launchVy > 0) {
    fighter.vy = move.launchVy;
  }
  if (moveKind === 'special') {
    fighter.specialCooldown = 22;
    if (fighter.id === 'ape') {
      fighter.sickMix = 0.85;
    }
    events.push({
      type: 'special',
      tick: state.tick,
      slot: fighter.slot,
      fighterId: fighter.id,
      x: fighter.x,
      y: fighter.y + 84,
    });
  } else if (moveKind === 'super') {
    state.superFreezeTicks = SUPER_FREEZE_TICKS;
    state.superFreezeSlot = fighter.slot;
    fighter.hitFlash = 0.7;
    events.push({
      type: 'super',
      tick: state.tick,
      slot: fighter.slot,
      fighterId: fighter.id,
      x: fighter.x,
      y: fighter.y + 92,
    });
  } else {
    events.push({
      type: 'whiff',
      tick: state.tick,
      slot: fighter.slot,
      move: moveKind,
    });
  }
}

function stepFighterControl(
  state: MatchState,
  events: TickEvent[],
  fighter: FighterState,
  opponent: FighterState,
  mask: number,
): void {
  const def = getFighterDef(fighter.id);
  const pressed = mask & ~fighter.prevMask;
  fighter.prevMask = mask;

  // Decay timers
  if (fighter.invulnTicks > 0) fighter.invulnTicks--;
  if (fighter.parryWindowTicks > 0) fighter.parryWindowTicks--;
  if (fighter.dashCooldown > 0) fighter.dashCooldown--;
  if (fighter.specialCooldown > 0) fighter.specialCooldown--;
  if (fighter.slipTicks > 0) fighter.slipTicks--;
  if (fighter.zapTicks > 0) fighter.zapTicks--;
  if (fighter.koVomitTicks > 0) fighter.koVomitTicks--;
  if (fighter.lightComboWindow > 0) fighter.lightComboWindow--;
  if (fighter.tapTimer > 0) {
    fighter.tapTimer--;
    if (fighter.tapTimer === 0) fighter.lastTapDir = 0;
  }
  if (fighter.hitFlash > 0) fighter.hitFlash = Math.max(0, fighter.hitFlash - 0.1);
  if (fighter.action !== 'ko' && fighter.sickMix > 0) {
    fighter.sickMix = Math.max(0, fighter.sickMix - 0.025);
  }
  fighter.squashX += (1 - fighter.squashX) * 0.22;
  fighter.squashY += (1 - fighter.squashY) * 0.22;

  if (fighter.comboTimer > 0) {
    fighter.comboTimer--;
    if (fighter.comboTimer === 0) {
      fighter.comboCount = 0;
      fighter.wallBounceUsed = false;
    }
  }

  // Fresh BLOCK tap opens the 150ms Tap-Parry window
  if (
    (pressed & INPUT_BLOCK) !== 0 &&
    fighter.y <= 4 &&
    (fighter.action === 'idle' ||
      fighter.action === 'walk' ||
      fighter.action === 'crouch' ||
      fighter.action === 'block')
  ) {
    fighter.parryWindowTicks = PARRY_WINDOW_TICKS;
  }

  fighter.actionTick++;

  if (fighter.action === 'ko' || fighter.action === 'victory') {
    return;
  }

  if (fighter.action === 'hitstun' || fighter.action === 'parrySuccess') {
    if (fighter.stunTicks > 0) fighter.stunTicks--;
    if (fighter.stunTicks <= 0 && fighter.y <= 0) {
      fighter.action = 'idle';
      fighter.actionTick = 0;
    }
    return;
  }

  if (fighter.action === 'knockdown') {
    if (fighter.y <= 0) {
      if (fighter.stunTicks > 0) fighter.stunTicks--;
      if (fighter.stunTicks <= 0) {
        fighter.action = 'wakeup';
        fighter.actionTick = 0;
        fighter.invulnTicks = WAKEUP_TICKS + 4;
      }
    }
    return;
  }

  if (fighter.action === 'wakeup') {
    if (fighter.actionTick >= WAKEUP_TICKS) {
      fighter.action = 'idle';
      fighter.actionTick = 0;
    }
    return;
  }

  // Active Dash / Backdash (forward dash can cancel into attack!)
  if (fighter.action === 'dash' || fighter.action === 'backdash') {
    const dur = fighter.action === 'dash' ? DASH_TICKS : BACKDASH_TICKS;
    if (fighter.action === 'dash' && fighter.actionTick >= 4) {
      if ((pressed & INPUT_LIGHT) !== 0) {
        startMove(state, events, fighter, 'light');
        return;
      }
      if ((pressed & INPUT_HEAVY) !== 0) {
        startMove(state, events, fighter, 'forwardHeavy');
        return;
      }
      if ((pressed & INPUT_SPECIAL) !== 0 && fighter.specialCooldown === 0) {
        startMove(state, events, fighter, 'special');
        return;
      }
    }
    if (fighter.actionTick >= dur) {
      fighter.action = 'idle';
      fighter.actionTick = 0;
      fighter.vx *= 0.45;
    }
    return;
  }

  if (fighter.action === 'block') {
    if (fighter.stunTicks > 0) {
      fighter.stunTicks--;
      return;
    }
    if ((mask & INPUT_BLOCK) === 0) {
      fighter.action = 'idle';
      fighter.actionTick = 0;
    } else {
      fighter.vx *= 0.72;
      return;
    }
  }

  // Handle ongoing attack & cancel windows (including 3-hit Light target combo!)
  if (fighter.action === 'attack' && fighter.move) {
    const moveData = def.moves[fighter.move];
    const total = moveData.startup + moveData.active + moveData.recovery;

    if (fighter.actionTick === moveData.startup) {
      if (fighter.move === 'special' || fighter.move === 'super') {
        spawnSignatureProjectile(state, fighter, fighter.move);
      }
    }

    if (
      fighter.moveHitApplied &&
      (fighter.move === 'light' || fighter.move === 'crouchLight') &&
      fighter.y <= 0
    ) {
      const wantSuper =
        fighter.meter >= 100 &&
        ((pressed & INPUT_SUPER) !== 0 ||
          ((mask & INPUT_LIGHT) !== 0 && (mask & INPUT_HEAVY) !== 0));
      if (wantSuper) {
        startMove(state, events, fighter, 'super');
        return;
      }
      if ((pressed & INPUT_SPECIAL) !== 0 && fighter.specialCooldown === 0) {
        startMove(state, events, fighter, 'special');
        return;
      }
      if ((pressed & INPUT_HEAVY) !== 0) {
        const hk: MoveKind =
          (mask & INPUT_DOWN) !== 0
            ? 'sweep'
            : isHoldingForward(fighter, mask)
              ? 'forwardHeavy'
              : 'heavy';
        startMove(state, events, fighter, hk);
        return;
      }
      // 3-hit light auto-combo chain (Jab -> Cross Hook -> Uppercut Finisher!)
      if (
        fighter.move === 'light' &&
        fighter.lightComboStep < 2 &&
        (pressed & INPUT_LIGHT) !== 0 &&
        fighter.actionTick >= moveData.startup + 2
      ) {
        startMove(state, events, fighter, 'light');
        return;
      }
    }

    if (fighter.actionTick >= total) {
      fighter.action = fighter.y > 0 ? 'jump' : 'idle';
      fighter.actionTick = 0;
      fighter.move = null;
      fighter.moveHitApplied = false;
    }
    return;
  }

  // Face opponent when grounded & free
  if (fighter.y <= 0) {
    if (opponent.x > fighter.x + 2) fighter.facing = 1;
    else if (opponent.x < fighter.x - 2) fighter.facing = -1;
  }

  // Double-tap Left/Right or Shift Dash trigger
  if (fighter.y <= 0 && fighter.dashCooldown === 0) {
    const tapLeft = (pressed & INPUT_LEFT) !== 0;
    const tapRight = (pressed & INPUT_RIGHT) !== 0;
    if (tapLeft) {
      if (fighter.lastTapDir === -1 && fighter.tapTimer > 0) {
        fighter.lastTapDir = 0;
        fighter.tapTimer = 0;
        startDash(state, events, fighter, fighter.facing === -1);
        return;
      }
      fighter.lastTapDir = -1;
      fighter.tapTimer = 13;
    } else if (tapRight) {
      if (fighter.lastTapDir === 1 && fighter.tapTimer > 0) {
        fighter.lastTapDir = 0;
        fighter.tapTimer = 0;
        startDash(state, events, fighter, fighter.facing === 1);
        return;
      }
      fighter.lastTapDir = 1;
      fighter.tapTimer = 13;
    }

    if ((pressed & INPUT_DASH) !== 0) {
      const forward = !isHoldingBack(fighter, mask);
      startDash(state, events, fighter, forward);
      return;
    }
  }

  // Super
  const wantSuper =
    fighter.meter >= 100 &&
    fighter.y <= 0 &&
    ((pressed & INPUT_SUPER) !== 0 ||
      ((pressed & INPUT_LIGHT) !== 0 && (mask & INPUT_HEAVY) !== 0) ||
      ((pressed & INPUT_HEAVY) !== 0 && (mask & INPUT_LIGHT) !== 0));

  if (wantSuper) {
    startMove(state, events, fighter, 'super');
    return;
  }

  // Barroom Collar Throw (E key OR Light+Block chord!)
  const wantThrow =
    fighter.y <= 0 &&
    ((pressed & INPUT_THROW) !== 0 ||
      ((pressed & INPUT_LIGHT) !== 0 && (mask & INPUT_BLOCK) !== 0));
  if (wantThrow) {
    startMove(state, events, fighter, 'throw');
    return;
  }

  if ((pressed & INPUT_SPECIAL) !== 0 && fighter.y <= 0 && fighter.specialCooldown === 0) {
    startMove(state, events, fighter, 'special');
    return;
  }

  if ((pressed & INPUT_HEAVY) !== 0) {
    const kind: MoveKind =
      fighter.y > 0
        ? 'airHeavy'
        : (mask & INPUT_DOWN) !== 0
          ? 'sweep'
          : isHoldingForward(fighter, mask)
            ? 'forwardHeavy'
            : 'heavy';
    startMove(state, events, fighter, kind);
    return;
  }

  if ((pressed & INPUT_LIGHT) !== 0) {
    const kind: MoveKind =
      fighter.y > 0 ? 'airLight' : (mask & INPUT_DOWN) !== 0 ? 'crouchLight' : 'light';
    startMove(state, events, fighter, kind);
    return;
  }

  if (fighter.y > 0) {
    fighter.action = 'jump';
    return;
  }

  if ((mask & INPUT_BLOCK) !== 0) {
    fighter.action = 'block';
    fighter.vx *= 0.72;
    return;
  }

  if ((mask & INPUT_UP) !== 0) {
    fighter.vy = def.jumpVel;
    const moveDir = ((mask & INPUT_RIGHT) !== 0 ? 1 : 0) - ((mask & INPUT_LEFT) !== 0 ? 1 : 0);
    fighter.vx = moveDir * def.walkSpeed * 1.05;
    fighter.action = 'jump';
    fighter.actionTick = 0;
    fighter.squashX = 0.84;
    fighter.squashY = 1.22;
    events.push({ type: 'jump', tick: state.tick, slot: fighter.slot, x: fighter.x });
    return;
  }

  if ((mask & INPUT_DOWN) !== 0) {
    fighter.action = 'crouch';
    fighter.vx *= 0.74;
    return;
  }

  const moveDir = ((mask & INPUT_RIGHT) !== 0 ? 1 : 0) - ((mask & INPUT_LEFT) !== 0 ? 1 : 0);
  if (moveDir !== 0) {
    const slipScale = fighter.slipTicks > 0 ? 0.58 : 1;
    const backScale = moveDir === fighter.facing ? 1 : 0.84;
    fighter.vx = moveDir * def.walkSpeed * backScale * slipScale;
    fighter.action = 'walk';
  } else {
    const drag = fighter.slipTicks > 0 ? 0.92 : 0.7;
    fighter.vx *= drag;
    if (Math.abs(fighter.vx) < 6) fighter.vx = 0;
    fighter.action = 'idle';
  }
}

function stepFighterPhysics(
  state: MatchState,
  events: TickEvent[],
  fighter: FighterState,
): void {
  const def = getFighterDef(fighter.id);
  const wasAirborne = fighter.y > 0;

  fighter.x += fighter.vx * FIXED_DT;
  fighter.y += fighter.vy * FIXED_DT;

  if (fighter.y > 0 || fighter.vy > 0) {
    fighter.vy -= def.gravity * FIXED_DT;
  }

  if (fighter.y <= 0) {
    fighter.y = 0;
    if (wasAirborne && fighter.vy < -160) {
      fighter.squashX = 1.2;
      fighter.squashY = 0.82;
      events.push({ type: 'land', tick: state.tick, slot: fighter.slot, x: fighter.x });
      if (fighter.action === 'attack' && (fighter.move === 'airLight' || fighter.move === 'airHeavy')) {
        fighter.action = 'idle';
        fighter.move = null;
        fighter.actionTick = 0;
      }
      if (fighter.action === 'ko') {
        fighter.vx *= 0.55;
      }
    }
    fighter.vy = 0;
    if (
      fighter.action !== 'walk' &&
      fighter.action !== 'attack' &&
      fighter.action !== 'dash' &&
      fighter.action !== 'backdash'
    ) {
      fighter.vx *= fighter.slipTicks > 0 ? 0.93 : 0.82;
      if (Math.abs(fighter.vx) < 4) fighter.vx = 0;
    } else if (fighter.action === 'attack') {
      fighter.vx *= 0.86;
    }
  }

  // Corner Wall-Bounce & Breakable Jukebox / Keg Smash!
  const canWallBounce =
    !fighter.wallBounceUsed &&
    (fighter.action === 'hitstun' || fighter.action === 'knockdown');

  if (fighter.x < STAGE_LEFT) {
    fighter.x = STAGE_LEFT;
    if (canWallBounce && fighter.vx <= -310) {
      fighter.wallBounceUsed = true;
      fighter.vx = Math.abs(fighter.vx) * 0.58;
      fighter.vy = Math.max(fighter.vy, 340);
      fighter.stunTicks = Math.max(fighter.stunTicks, 28);
      fighter.action = 'hitstun';
      state.hitstopTicks = Math.max(state.hitstopTicks, 7);
      state.stageDamage.jukeboxHits++;
      events.push({
        type: 'wall_bounce',
        tick: state.tick,
        victim: fighter.slot,
        side: 'left',
        x: STAGE_LEFT + 10,
        y: Math.max(48, fighter.y + 64),
      });
      events.push({
        type: 'jukebox_smash',
        tick: state.tick,
        hits: state.stageDamage.jukeboxHits,
        x: STAGE_LEFT + 10,
        y: 110,
      });
    } else if (fighter.vx < 0) {
      fighter.vx = 0;
    }
  } else if (fighter.x > STAGE_RIGHT) {
    fighter.x = STAGE_RIGHT;
    if (canWallBounce && fighter.vx >= 310) {
      fighter.wallBounceUsed = true;
      fighter.vx = -Math.abs(fighter.vx) * 0.58;
      fighter.vy = Math.max(fighter.vy, 340);
      fighter.stunTicks = Math.max(fighter.stunTicks, 28);
      fighter.action = 'hitstun';
      state.hitstopTicks = Math.max(state.hitstopTicks, 7);
      state.stageDamage.rightPropHits++;
      events.push({
        type: 'wall_bounce',
        tick: state.tick,
        victim: fighter.slot,
        side: 'right',
        x: STAGE_RIGHT - 10,
        y: Math.max(48, fighter.y + 64),
      });
    } else if (fighter.vx > 0) {
      fighter.vx = 0;
    }
  }
}

function resolvePushboxes(f0: FighterState, f1: FighterState): void {
  if (Math.abs(f0.y - f1.y) > 90) return;
  const minDist = 60;
  const dx = f1.x - f0.x;
  const dist = Math.abs(dx);
  if (dist < minDist) {
    const push = (minDist - dist) * 0.5;
    const dir = dx >= 0 ? 1 : -1;
    f0.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, f0.x - dir * push));
    f1.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, f1.x + dir * push));
  }
}

function resolveMeleeAttacks(
  state: MatchState,
  events: TickEvent[],
  masks: readonly [number, number],
): void {
  for (let i = 0; i < 2; i++) {
    const attacker = state.fighters[i]!;
    const defender = state.fighters[1 - i]!;
    if (attacker.action !== 'attack' || !attacker.move || attacker.moveHitApplied) continue;

    if (
      (attacker.move === 'special' &&
        (attacker.id === 'jenkins' || attacker.id === 'd-rock' || attacker.id === 'ape')) ||
      (attacker.move === 'super' &&
        (attacker.id === 'jenkins' || attacker.id === 'guyborg'))
    ) {
      continue;
    }

    const move = getFighterDef(attacker.id).moves[attacker.move];
    if (
      attacker.actionTick < move.startup ||
      attacker.actionTick >= move.startup + move.active
    ) {
      continue;
    }

    // Throws only grab grounded foes
    if (move.kind === 'throw' && defender.y > 12) continue;

    const hit = getMoveHitbox(attacker, move);
    const hurt = getHurtbox(defender);
    if (rectsOverlap(hit.x, hit.y, hit.w, hit.h, hurt.x, hurt.y, hurt.w, hurt.h)) {
      attacker.moveHitApplied = true;
      const isStep3Finisher = move.kind === 'light' && attacker.lightComboStep === 2;
      const dmgBoost = move.kind === 'light' ? 1 + attacker.lightComboStep * 0.14 : 1;
      applyDamageHit(state, events, attacker, defender, masks[1 - i]!, {
        damage: Math.round(move.damage * dmgBoost),
        chipDamage: move.chipDamage,
        knockbackX: isStep3Finisher ? move.knockbackX * 1.55 : move.knockbackX,
        knockbackY: isStep3Finisher ? 260 : move.knockbackY,
        hitstun: isStep3Finisher ? move.hitstun + 8 : move.hitstun,
        blockstun: move.blockstun,
        hitstop: isStep3Finisher ? 6 : move.hitstop,
        knockdown: move.knockdown,
        low: move.low,
        overhead: move.overhead,
        meterGain: move.meterGain,
        heavy:
          isStep3Finisher ||
          move.kind === 'heavy' ||
          move.kind === 'forwardHeavy' ||
          move.kind === 'sweep' ||
          move.kind === 'airHeavy' ||
          move.kind === 'special' ||
          move.kind === 'throw',
        superMove: move.kind === 'super',
        zap: false,
        unblockableThrow: move.kind === 'throw',
        comboStep: move.kind === 'light' ? attacker.lightComboStep : 0,
        impactX: (attacker.x + defender.x) * 0.5,
        impactY: hit.y + hit.h * 0.5,
        pushDir: attacker.facing,
      });
    }
  }
}

function stepProjectiles(
  state: MatchState,
  events: TickEvent[],
  masks: readonly [number, number],
): void {
  const next: ProjectileState[] = [];

  for (const p of state.projectiles) {
    p.life--;
    if (p.life <= 0) continue;

    p.x += p.vx * FIXED_DT;
    p.y += p.vy * FIXED_DT;

    if (p.kind === 'hat') {
      p.rotation += p.facing * 0.42;
      if (!p.returning && p.life === 32) {
        p.returning = true;
        p.vx = -p.vx * 1.05;
        p.hitMask = 0;
      }
    } else if (p.kind === 'bottle') {
      p.vy -= 1050 * FIXED_DT;
      p.rotation += p.facing * 0.28;
      if (p.y <= 0) {
        events.push({ type: 'bottle_shatter', tick: state.tick, x: p.x, y: 6 });
        next.push({
          id: state.nextProjectileId++,
          owner: p.owner,
          kind: 'puddle',
          x: p.x,
          y: 0,
          vx: 0,
          vy: 0,
          width: 96,
          height: 18,
          facing: p.facing,
          life: 170,
          maxLife: 170,
          damage: 0,
          chipDamage: 0,
          knockbackX: 0,
          knockbackY: 0,
          hitstun: 0,
          knockdown: false,
          returning: false,
          hitMask: 0,
          rotation: 0,
          zapEffect: false,
          lightRgb: [0.05, 0.92, 1.0],
        });
        continue;
      }
    } else if (p.kind === 'vomit') {
      p.vy -= 920 * FIXED_DT;
      p.rotation += p.facing * 0.16;
      if (p.y <= 0) continue;
    } else if (p.kind === 'keg') {
      p.vy -= 1280 * FIXED_DT;
      p.rotation += p.facing * 0.22;
      if (p.y <= 0) {
        events.push({ type: 'bottle_shatter', tick: state.tick, x: p.x, y: 12 });
        if (p.life > 14 && Math.abs(p.vy) > 220) {
          p.y = 1;
          p.vy = Math.abs(p.vy) * 0.45;
        } else {
          continue;
        }
      }
    }

    if (p.x < STAGE_LEFT - 140 || p.x > STAGE_RIGHT + 140) continue;

    const targetSlot: PlayerSlot = p.owner === 0 ? 1 : 0;
    const defender = state.fighters[targetSlot];
    const attacker = state.fighters[p.owner];
    const hurt = getHurtbox(defender);

    const px = p.x - p.width * 0.5;
    const py = p.y - (p.kind === 'puddle' ? 0 : p.height * 0.5);

    if (rectsOverlap(px, py, p.width, p.height, hurt.x, hurt.y, hurt.w, hurt.h)) {
      if (p.kind === 'puddle') {
        if (defender.y <= 2) defender.slipTicks = 18;
        next.push(p);
        continue;
      }

      const targetBit = 1 << targetSlot;
      if ((p.hitMask & targetBit) === 0) {
        p.hitMask |= targetBit;
        applyDamageHit(state, events, attacker, defender, masks[targetSlot], {
          damage: p.damage,
          chipDamage: p.chipDamage,
          knockbackX: p.knockbackX,
          knockbackY: p.knockbackY,
          hitstun: p.hitstun,
          blockstun: Math.max(10, Math.floor(p.hitstun * 0.65)),
          hitstop: p.kind === 'laser' || p.kind === 'shockwave' || p.kind === 'keg' ? 10 : 5,
          knockdown: p.knockdown,
          low: false,
          overhead: p.kind === 'keg',
          meterGain: p.kind === 'laser' || p.kind === 'shockwave' ? 0 : 10,
          heavy: p.damage >= 95,
          superMove: p.kind === 'laser' || p.kind === 'shockwave' || p.kind === 'keg',
          zap: p.zapEffect,
          impactX: p.x,
          impactY: Math.max(24, p.y),
          pushDir: p.vx !== 0 ? (p.vx > 0 ? 1 : -1) : p.facing,
        });

        if (p.kind === 'bottle') {
          events.push({ type: 'bottle_shatter', tick: state.tick, x: p.x, y: p.y });
          continue;
        }
        if (p.kind === 'vomit' || p.kind === 'keg') continue;
      }
    }

    next.push(p);
  }

  state.projectiles = next;
}

function triggerRoundEnd(
  state: MatchState,
  events: TickEvent[],
  winner: PlayerSlot | null,
  loser: PlayerSlot | null,
): void {
  const picked = pickFrom(state.rngState, KO_STAMPS);
  state.rngState = picked.nextState;
  state.koStamp = loser !== null ? picked.item : 'TIME UP!';
  state.phase = 'ko_slowmo';
  state.phaseTicks = KO_SLOWMO_TICKS;

  const focus = loser !== null ? state.fighters[loser] : state.fighters[0];
  events.push({
    type: 'ko',
    tick: state.tick,
    winner,
    loser,
    x: focus.x,
    y: focus.y + 84,
    stamp: state.koStamp,
  });
}

export function stepMatchTick(
  state: MatchState,
  p1Mask: number,
  p2Mask: number,
): StepResult {
  const events: TickEvent[] = [];
  state.tick++;

  if (state.phase === 'match_over') {
    return { events };
  }

  if (state.phase === 'vs_splash') {
    state.fighters[0].actionTick++;
    state.fighters[1].actionTick++;
    state.phaseTicks--;
    if (state.phaseTicks <= 0) {
      state.phase = 'intro';
      state.phaseTicks = INTRO_TICKS;
    }
    return { events };
  }

  if (state.phase === 'intro') {
    state.fighters[0].action = 'idle';
    state.fighters[1].action = 'idle';
    state.fighters[0].actionTick++;
    state.fighters[1].actionTick++;
    state.phaseTicks--;
    if (state.phaseTicks <= 0) {
      state.phase = 'fighting';
      events.push({
        type: 'round_start',
        tick: state.tick,
        round: state.round,
        suddenDeath: state.suddenDeath,
      });
    }
    return { events };
  }

  if (state.phase === 'ko_slowmo') {
    state.phaseTicks--;
    if (state.phaseTicks % 3 === 0) {
      stepFighterPhysics(state, events, state.fighters[0]);
      stepFighterPhysics(state, events, state.fighters[1]);
      for (const f of state.fighters) {
        if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - 0.12);
        if (f.koVomitTicks > 0) f.koVomitTicks--;
      }
    }
    if (state.phaseTicks <= 0) {
      const f0 = state.fighters[0];
      const f1 = state.fighters[1];
      let roundWinner: PlayerSlot | null = null;
      if (f0.hp > f1.hp) roundWinner = 0;
      else if (f1.hp > f0.hp) roundWinner = 1;

      if (roundWinner !== null) {
        state.wins[roundWinner] += 1;
        state.fighters[roundWinner].action = 'victory';
        state.fighters[roundWinner].actionTick = 0;
      }

      if (state.wins[0] >= ROUNDS_TO_WIN || state.wins[1] >= ROUNDS_TO_WIN) {
        state.phase = 'match_over';
        state.phaseTicks = 0;
        const matchWinner: PlayerSlot = state.wins[0] >= ROUNDS_TO_WIN ? 0 : 1;
        events.push({ type: 'match_end', tick: state.tick, winner: matchWinner });
      } else {
        state.phase = 'round_over';
        state.phaseTicks = ROUND_OVER_TICKS;
      }
    }
    return { events };
  }

  if (state.phase === 'round_over') {
    state.phaseTicks--;
    state.fighters[0].actionTick++;
    state.fighters[1].actionTick++;
    if (state.phaseTicks <= 0) {
      state.round += 1;
      const goSuddenDeath = state.round >= 4;
      resetForNextRound(state, goSuddenDeath);
    }
    return { events };
  }

  // --- FIGHTING PHASE ---
  if (state.superFreezeTicks > 0) {
    state.superFreezeTicks--;
    if (state.superFreezeTicks === 0) {
      state.superFreezeSlot = null;
    }
    return { events };
  }

  if (state.hitstopTicks > 0) {
    state.hitstopTicks--;
    for (const f of state.fighters) {
      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - 0.08);
    }
    return { events };
  }

  if (!state.suddenDeath && state.roundTimerTicks > 0) {
    state.roundTimerTicks--;
  }

  const masks: readonly [number, number] = [p1Mask, p2Mask];
  stepFighterControl(state, events, state.fighters[0], state.fighters[1], p1Mask);
  stepFighterControl(state, events, state.fighters[1], state.fighters[0], p2Mask);

  stepFighterPhysics(state, events, state.fighters[0]);
  stepFighterPhysics(state, events, state.fighters[1]);
  resolvePushboxes(state.fighters[0], state.fighters[1]);

  resolveMeleeAttacks(state, events, masks);
  stepProjectiles(state, events, masks);

  const f0 = state.fighters[0];
  const f1 = state.fighters[1];
  if (f0.hp <= 0 || f1.hp <= 0) {
    const winner: PlayerSlot | null = f0.hp > 0 ? 0 : f1.hp > 0 ? 1 : null;
    const loser: PlayerSlot | null =
      f0.hp <= 0 && f1.hp > 0 ? 0 : f1.hp <= 0 && f0.hp > 0 ? 1 : 0;
    triggerRoundEnd(state, events, winner, loser);
  } else if (!state.suddenDeath && state.roundTimerTicks <= 0) {
    const pct0 = f0.hp / f0.maxHp;
    const pct1 = f1.hp / f1.maxHp;
    const winner: PlayerSlot | null = pct0 > pct1 ? 0 : pct1 > pct0 ? 1 : null;
    const loser: PlayerSlot | null = winner === 0 ? 1 : winner === 1 ? 0 : null;
    triggerRoundEnd(state, events, winner, loser);
  }

  return { events };
}
