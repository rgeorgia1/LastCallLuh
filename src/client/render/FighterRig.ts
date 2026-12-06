import { getFighterDef } from '../../shared/roster';
import { FLOOR_SCREEN_Y, type FighterId, type FighterState } from '../../shared/types';
import type { SpriteKey } from './AtlasBaker';

export interface RigDrawCommand {
  key: SpriteKey;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
  flipX: 1 | -1;
  zDepth: number;
  r: number;
  g: number;
  b: number;
  a: number;
  hitFlash: number;
  sickMix: number;
  emissive: number;
  zapPulse: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface FighterProfile {
  torsoKey: SpriteKey;
  torsoW: number;
  torsoH: number;
  pelvisW: number;
  pelvisH: number;
  shoulderX: number;
  hipX: number;
  upperArmLen: number;
  forearmLen: number;
  thighLen: number;
  shinLen: number;
  armThick: number;
  legThick: number;
  headSize: number;
  sleeveRgb: [number, number, number];
  pantsRgb: [number, number, number];
  frontForearmKey: SpriteKey;
  backForearmKey: SpriteKey;
  shinKey: SpriteKey;
  hasTie: boolean;
  holdsBottle: boolean;
}

export const FIGHTER_PROFILES: Record<FighterId, FighterProfile> = {
  jenkins: {
    torsoKey: 'torso_jenkins',
    torsoW: 58,
    torsoH: 64,
    pelvisW: 44,
    pelvisH: 26,
    shoulderX: 21,
    hipX: 13,
    upperArmLen: 26,
    forearmLen: 28,
    thighLen: 27,
    shinLen: 28,
    armThick: 18,
    legThick: 21,
    headSize: 76,
    sleeveRgb: [0.16, 0.11, 0.22],
    pantsRgb: [0.22, 0.2, 0.34],
    frontForearmKey: 'forearmFist',
    backForearmKey: 'forearmFist',
    shinKey: 'shinSneaker',
    hasTie: false,
    holdsBottle: false,
  },
  'd-rock': {
    torsoKey: 'torso_d-rock',
    torsoW: 62,
    torsoH: 66,
    pelvisW: 46,
    pelvisH: 26,
    shoulderX: 23,
    hipX: 14,
    upperArmLen: 27,
    forearmLen: 29,
    thighLen: 27,
    shinLen: 28,
    armThick: 19,
    legThick: 22,
    headSize: 76,
    sleeveRgb: [0.14, 0.28, 0.56],
    pantsRgb: [0.22, 0.28, 0.45],
    frontForearmKey: 'forearmFist',
    backForearmKey: 'forearmFist',
    shinKey: 'shinSneaker',
    hasTie: false,
    holdsBottle: true,
  },
  doinsumfn: {
    torsoKey: 'torso_doinsumfn',
    torsoW: 78,
    torsoH: 72,
    pelvisW: 56,
    pelvisH: 30,
    shoulderX: 30,
    hipX: 17,
    upperArmLen: 29,
    forearmLen: 31,
    thighLen: 26,
    shinLen: 28,
    armThick: 24,
    legThick: 26,
    headSize: 78,
    sleeveRgb: [0.88, 0.34, 0.16],
    pantsRgb: [0.18, 0.14, 0.22],
    frontForearmKey: 'forearmFist',
    backForearmKey: 'forearmFist',
    shinKey: 'shinBoot',
    hasTie: false,
    holdsBottle: false,
  },
  guyborg: {
    torsoKey: 'torso_guyborg',
    torsoW: 66,
    torsoH: 68,
    pelvisW: 48,
    pelvisH: 27,
    shoulderX: 25,
    hipX: 14,
    upperArmLen: 28,
    forearmLen: 30,
    thighLen: 27,
    shinLen: 28,
    armThick: 20,
    legThick: 23,
    headSize: 76,
    sleeveRgb: [0.26, 0.44, 0.55],
    pantsRgb: [0.16, 0.24, 0.34],
    frontForearmKey: 'forearmCyber',
    backForearmKey: 'forearmFist',
    shinKey: 'shinBoot',
    hasTie: false,
    holdsBottle: false,
  },
  ape: {
    torsoKey: 'torso_ape',
    torsoW: 70,
    torsoH: 66,
    pelvisW: 50,
    pelvisH: 26,
    shoulderX: 27,
    hipX: 16,
    upperArmLen: 32,
    forearmLen: 34,
    thighLen: 22,
    shinLen: 24,
    armThick: 23,
    legThick: 24,
    headSize: 76,
    sleeveRgb: [0.3, 0.17, 0.38],
    pantsRgb: [0.28, 0.16, 0.35],
    frontForearmKey: 'forearmApe',
    backForearmKey: 'forearmApe',
    shinKey: 'shinApe',
    hasTie: true,
    holdsBottle: false,
  },
};

export interface RigPoseAngles {
  pelvisDrop: number;
  torsoTilt: number; // positive = leaning forward (toward facing dir)
  headTilt: number;
  frontUpperArm: number; // angle in facing-relative radians (0 = straight down, + = forward/up)
  frontForearm: number;
  backUpperArm: number;
  backForearm: number;
  frontThigh: number;
  frontShin: number;
  backThigh: number;
  backShin: number;
  swingGlow: boolean;
  swingHeavy: boolean;
  swingLow: boolean;
  holdBarstool: boolean;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes expressive, fluid keyframed joint angles for every FighterAction and MoveKind.
 * Angles are in facing-relative coordinates: 0 = pointing straight down,
 * +PI/2 = pointing forward (in facing direction), +PI = straight up, -PI/2 = straight back.
 */
export function evaluateRigPose(f: FighterState, time: number): RigPoseAngles {
  const def = getFighterDef(f.id);
  const bob = Math.sin(time * 7.2 + f.slot * 1.9);
  const breathe = Math.cos(time * 7.2 + f.slot * 1.9);

  // Default balanced dive-bar boxing guard stance
  const pose: RigPoseAngles = {
    pelvisDrop: 2 + bob * 2.5,
    torsoTilt: 0.08 + breathe * 0.03,
    headTilt: -0.04,
    frontUpperArm: 0.55 + bob * 0.08,
    frontForearm: 1.92 + breathe * 0.1,
    backUpperArm: 0.25 - bob * 0.08,
    backForearm: 1.65 - breathe * 0.08,
    frontThigh: 0.28,
    frontShin: -0.14,
    backThigh: -0.26,
    backShin: -0.22,
    swingGlow: false,
    swingHeavy: false,
    swingLow: false,
    holdBarstool: false,
  };

  if (f.action === 'walk') {
    const stride = Math.sin(time * 15.5);
    const lift = Math.abs(Math.cos(time * 15.5));
    pose.pelvisDrop = 4 - lift * 4.5;
    pose.torsoTilt = 0.16;
    pose.frontThigh = stride * 0.58 + 0.12;
    pose.frontShin = pose.frontThigh - (stride > 0 ? 0.28 : 0.72);
    pose.backThigh = -stride * 0.58 + 0.08;
    pose.backShin = pose.backThigh - (stride < 0 ? 0.28 : 0.72);
    pose.frontUpperArm = 0.45 - stride * 0.35;
    pose.frontForearm = 1.75 - stride * 0.25;
    pose.backUpperArm = 0.3 + stride * 0.35;
    pose.backForearm = 1.5 + stride * 0.2;
    return pose;
  }

  if (f.action === 'crouch') {
    pose.pelvisDrop = 24;
    pose.torsoTilt = 0.26;
    pose.frontThigh = 0.92;
    pose.frontShin = -0.78;
    pose.backThigh = -0.35;
    pose.backShin = -1.18;
    pose.frontUpperArm = 0.68;
    pose.frontForearm = 1.85;
    pose.backUpperArm = 0.35;
    pose.backForearm = 1.55;
    return pose;
  }

  if (f.action === 'jump') {
    const rising = f.vy > 0;
    pose.pelvisDrop = -4;
    pose.torsoTilt = rising ? 0.18 : -0.1;
    pose.frontThigh = rising ? 1.15 : 0.52;
    pose.frontShin = rising ? -0.85 : -0.35;
    pose.backThigh = rising ? 0.25 : -0.35;
    pose.backShin = -0.95;
    pose.frontUpperArm = rising ? 2.15 : 1.15;
    pose.frontForearm = rising ? 2.55 : 2.05;
    pose.backUpperArm = rising ? -0.75 : -0.45;
    pose.backForearm = rising ? 0.35 : 0.85;
    return pose;
  }

  if (f.action === 'block') {
    pose.pelvisDrop = 8;
    pose.torsoTilt = -0.14;
    pose.headTilt = 0.08;
    pose.frontUpperArm = 0.82;
    pose.frontForearm = 2.45;
    pose.backUpperArm = 0.65;
    pose.backForearm = 2.35;
    pose.frontThigh = 0.38;
    pose.frontShin = -0.25;
    pose.backThigh = -0.36;
    pose.backShin = -0.3;
    return pose;
  }

  if (f.action === 'parrySuccess') {
    pose.pelvisDrop = 4;
    pose.torsoTilt = -0.18;
    pose.frontUpperArm = 2.15;
    pose.frontForearm = 2.55;
    pose.backUpperArm = -0.85;
    pose.backForearm = -0.35;
    return pose;
  }

  if (f.action === 'hitstun') {
    pose.pelvisDrop = 6;
    pose.torsoTilt = -0.42;
    pose.headTilt = -0.35;
    pose.frontUpperArm = 1.85;
    pose.frontForearm = 2.4;
    pose.backUpperArm = -1.1;
    pose.backForearm = -0.6;
    pose.frontThigh = 0.45;
    pose.frontShin = 0.05;
    pose.backThigh = -0.45;
    pose.backShin = -0.5;
    return pose;
  }

  if (f.action === 'knockdown' || f.action === 'ko') {
    const twitch = f.action === 'ko' ? Math.sin(time * 24) * 0.14 : 0;
    pose.pelvisDrop = 44;
    pose.torsoTilt = -1.48;
    pose.headTilt = -0.18 + twitch;
    pose.frontUpperArm = -0.95 + twitch;
    pose.frontForearm = -0.55 - twitch;
    pose.backUpperArm = -1.75 - twitch;
    pose.backForearm = -1.35;
    pose.frontThigh = 1.25 + twitch;
    pose.frontShin = 0.95;
    pose.backThigh = 1.05 - twitch;
    pose.backShin = 0.62;
    return pose;
  }

  if (f.action === 'wakeup') {
    const p = clamp01(f.actionTick / 18);
    pose.pelvisDrop = lerp(32, 2, p);
    pose.torsoTilt = lerp(-0.85, 0.08, p);
    pose.frontThigh = lerp(1.0, 0.28, p);
    pose.frontShin = lerp(-0.8, -0.14, p);
    return pose;
  }

  if (f.action === 'victory') {
    const hop = Math.abs(Math.sin(time * 7.5));
    pose.pelvisDrop = -hop * 18;
    pose.torsoTilt = -0.06;
    pose.frontUpperArm = 2.65 + hop * 0.25;
    pose.frontForearm = 2.85;
    pose.backUpperArm = -2.65 - hop * 0.25;
    pose.backForearm = -2.85;
    pose.frontThigh = 0.35 + hop * 0.35;
    pose.frontShin = -0.25 - hop * 0.45;
    pose.backThigh = -0.35 - hop * 0.25;
    pose.backShin = -0.35 - hop * 0.35;
    return pose;
  }

  if (f.action === 'dash') {
    pose.pelvisDrop = 10;
    pose.torsoTilt = 0.42;
    pose.headTilt = -0.18;
    pose.frontThigh = 0.85;
    pose.frontShin = -0.45;
    pose.backThigh = -0.95;
    pose.backShin = -1.35;
    pose.frontUpperArm = -0.65;
    pose.frontForearm = 0.25;
    pose.backUpperArm = -1.05;
    pose.backForearm = -0.55;
    return pose;
  }

  if (f.action === 'backdash') {
    pose.pelvisDrop = 4;
    pose.torsoTilt = -0.28;
    pose.frontThigh = 0.92;
    pose.frontShin = -0.55;
    pose.backThigh = -0.55;
    pose.backShin = -0.95;
    pose.frontUpperArm = 1.25;
    pose.frontForearm = 2.15;
    pose.backUpperArm = -0.85;
    pose.backForearm = -0.3;
    return pose;
  }

  if (f.action === 'attack' && f.move) {
    const m = def.moves[f.move];
    const t = f.actionTick;
    const inStartup = t < m.startup;
    const inActive = t >= m.startup && t < m.startup + m.active;
    const startupP = clamp01(t / Math.max(1, m.startup));
    const recP = clamp01((t - m.startup - m.active) / Math.max(1, m.recovery));

    // Snappy arcade fighting curve: coil tight -> 1-frame explosive snap -> smooth ease-out recovery
    const snap = inStartup ? -0.55 * (startupP * startupP) : inActive ? 1.0 : Math.pow(1 - recP, 1.8);

    if (f.move === 'light') {
      if (f.lightComboStep === 0) {
        // Step 1: Crisp Lead Jab
        pose.torsoTilt = lerp(0.04, 0.26, Math.max(0, snap));
        pose.frontUpperArm = lerp(0.32, 1.62, clamp01((snap + 0.55) / 1.55));
        pose.frontForearm = lerp(1.92, 1.56, clamp01((snap + 0.55) / 1.55));
        pose.backUpperArm = -0.35;
        pose.backForearm = 1.45;
      } else if (f.lightComboStep === 1) {
        // Step 2: Twisting Cross Hook (back arm snaps forward!)
        pose.torsoTilt = lerp(-0.14, 0.34, Math.max(0, snap));
        pose.backUpperArm = lerp(-0.45, 1.64, clamp01((snap + 0.55) / 1.55));
        pose.backForearm = lerp(1.15, 1.56, clamp01((snap + 0.55) / 1.55));
        pose.frontUpperArm = -0.55;
        pose.frontForearm = 0.75;
      } else {
        // Step 3: Skyward Pop-Up Uppercut Finisher!
        pose.pelvisDrop = inStartup ? 12 : -4;
        pose.torsoTilt = inStartup ? 0.25 : -0.18;
        pose.frontUpperArm = inStartup ? 0.15 : 2.85;
        pose.frontForearm = inStartup ? 1.35 : 2.95;
        pose.backUpperArm = -0.85;
        pose.backForearm = -0.35;
        pose.swingHeavy = true;
      }
      pose.swingGlow = inActive;
    } else if (f.move === 'throw') {
      // Two-handed Barroom Collar Grab & Heave!
      pose.torsoTilt = inStartup ? 0.22 : -0.24;
      pose.frontUpperArm = inStartup ? 1.55 : 2.35;
      pose.frontForearm = inStartup ? 1.65 : 2.65;
      pose.backUpperArm = inStartup ? 1.45 : 2.15;
      pose.backForearm = inStartup ? 1.55 : 2.45;
      pose.swingGlow = inActive;
      pose.swingHeavy = true;
    } else if (f.move === 'forwardHeavy') {
      // Lunging Flying Dropkick / Shoulder Tackle!
      pose.pelvisDrop = 4;
      pose.torsoTilt = inStartup ? -0.25 : 0.42;
      pose.frontThigh = inStartup ? 0.45 : 1.72;
      pose.frontShin = inStartup ? -0.45 : 1.68;
      pose.backThigh = -0.85;
      pose.backShin = -1.25;
      pose.frontUpperArm = -0.65;
      pose.frontForearm = 0.25;
      pose.swingGlow = inActive;
      pose.swingHeavy = true;
      pose.swingLow = false;
    } else if (f.move === 'crouchLight') {
      pose.pelvisDrop = 24;
      pose.torsoTilt = -0.08;
      pose.frontThigh = lerp(0.8, 1.52, Math.max(0, snap));
      pose.frontShin = lerp(-0.6, 1.46, Math.max(0, snap));
      pose.backThigh = -0.45;
      pose.backShin = -1.25;
      pose.swingGlow = inActive;
      pose.swingLow = true;
    } else if (f.move === 'heavy') {
      pose.pelvisDrop = inActive ? 8 : 4;
      pose.torsoTilt = inStartup ? lerp(0.0, -0.36, startupP) : lerp(0.42, 0.1, recP);
      pose.frontUpperArm = inStartup ? lerp(0.4, -1.05, startupP) : lerp(1.64, 0.7, recP);
      pose.frontForearm = inStartup ? lerp(1.7, -0.4, startupP) : lerp(1.58, 1.8, recP);
      pose.backUpperArm = inStartup ? 0.9 : -0.95;
      pose.backForearm = inStartup ? 2.1 : -0.55;
      pose.frontThigh = 0.56;
      pose.frontShin = -0.18;
      pose.backThigh = -0.52;
      pose.backShin = -0.58;
      pose.swingGlow = inActive;
      pose.swingHeavy = true;
    } else if (f.move === 'sweep') {
      pose.pelvisDrop = 28;
      pose.torsoTilt = -0.36;
      pose.frontThigh = lerp(0.65, 1.58, Math.max(0, snap));
      pose.frontShin = lerp(-0.6, 1.54, Math.max(0, snap));
      pose.backThigh = -0.55;
      pose.backShin = -1.35;
      pose.frontUpperArm = -0.7;
      pose.frontForearm = -0.25;
      pose.swingGlow = inActive;
      pose.swingHeavy = true;
      pose.swingLow = true;
    } else if (f.move === 'airLight' || f.move === 'airHeavy') {
      pose.torsoTilt = 0.34;
      pose.frontThigh = 1.42;
      pose.frontShin = f.move === 'airLight' ? -0.45 : 1.15;
      pose.frontUpperArm = 1.15;
      pose.frontForearm = f.move === 'airHeavy' ? 0.65 : 1.55;
      pose.swingGlow = inActive;
      pose.swingHeavy = f.move === 'airHeavy';
    } else if (f.move === 'special') {
      pose.swingGlow = inActive;
      pose.swingHeavy = true;
      if (f.id === 'guyborg') {
        // Classic rising Shoryu-Borg cyber-uppercut!
        pose.torsoTilt = -0.14;
        pose.frontUpperArm = inStartup ? 0.2 : 2.95;
        pose.frontForearm = inStartup ? 1.5 : 3.05;
        pose.backUpperArm = -0.65;
        pose.backForearm = -0.25;
        pose.frontThigh = 1.35;
        pose.frontShin = -0.75;
      } else if (f.id === 'doinsumfn') {
        // Charging two-handed barstool smash!
        pose.holdBarstool = true;
        pose.torsoTilt = inStartup ? -0.28 : 0.36;
        pose.frontUpperArm = inStartup ? 2.45 : 1.48;
        pose.frontForearm = inStartup ? 2.85 : 1.55;
        pose.backUpperArm = inStartup ? 2.15 : 1.25;
        pose.backForearm = inStartup ? 2.55 : 1.4;
      } else if (f.id === 'ape') {
        // Hunched forward projectile vomit heave!
        pose.pelvisDrop = 10;
        pose.torsoTilt = 0.42;
        pose.headTilt = 0.16;
        pose.frontUpperArm = -0.65;
        pose.frontForearm = -0.25;
        pose.backUpperArm = -0.9;
        pose.backForearm = -0.45;
      } else {
        // Jenkins Hat Boomerang / D-Rock Bottle Lob whipping throw!
        pose.torsoTilt = inStartup ? -0.26 : 0.32;
        pose.frontUpperArm = inStartup ? 2.35 : 1.42;
        pose.frontForearm = inStartup ? 2.65 : 1.52;
        pose.backUpperArm = -0.85;
        pose.backForearm = -0.4;
      }
    } else if (f.move === 'super') {
      pose.swingGlow = inActive;
      pose.swingHeavy = true;
      if (f.id === 'jenkins') {
        // Leans forward gripping temples firing 2AM LASER STARE!
        pose.pelvisDrop = 8;
        pose.torsoTilt = 0.34;
        pose.frontUpperArm = 1.95;
        pose.frontForearm = 2.85;
        pose.backUpperArm = 1.65;
        pose.backForearm = 2.65;
      } else if (f.id === 'guyborg') {
        // Chest-core overload flexing both arms wide!
        pose.torsoTilt = -0.18;
        pose.frontUpperArm = 1.75;
        pose.frontForearm = 2.35;
        pose.backUpperArm = -1.65;
        pose.backForearm = -2.25;
      } else {
        // Dramatic dive-bar Super smash!
        pose.torsoTilt = inStartup ? -0.35 : 0.42;
        pose.frontUpperArm = inStartup ? 2.85 : 1.52;
        pose.frontForearm = inStartup ? 3.05 : 1.58;
        pose.backUpperArm = inStartup ? 2.45 : -0.85;
        pose.backForearm = inStartup ? 2.75 : -0.4;
      }
    }
  }

  return pose;
}

/**
 * Resolves a bone end position from start joint, facing-relative angle, and bone length.
 * Angle 0 = straight down (+Y), +PI/2 = forward (+dir X), +PI = straight up (-Y).
 */
export function resolveBoneEnd(
  start: Vec2,
  relAngle: number,
  length: number,
  facing: 1 | -1,
): Vec2 {
  return {
    x: start.x + Math.sin(relAngle) * length * facing,
    y: start.y + Math.cos(relAngle) * length,
  };
}

/**
 * Generates an ordered back-to-front list of connected WebGL2 quads for a fighter:
 * Back Leg (thigh + shin/boot) -> Back Arm (upper + forearm/fist + held bottle)
 * -> Pelvis -> Bespoke Torso Outfit -> Neck -> Oversized 3D-Normal-Mapped Head
 * -> Front Leg (thigh + shin/boot) -> Front Arm (upper + forearm/fist + barstool) -> FX.
 */
export function buildFighterRigQuads(
  f: FighterState,
  time: number,
  headKey: SpriteKey,
): RigDrawCommand[] {
  const prof = FIGHTER_PROFILES[f.id];
  const pose = evaluateRigPose(f, time);
  const dir = f.facing;
  const sx = f.squashX;
  const sy = f.squashY;

  const groundY = FLOOR_SCREEN_Y - f.y;
  const baseLegH = (prof.thighLen + prof.shinLen) * 0.9;
  const pelvis: Vec2 = {
    x: f.x,
    y: groundY - baseLegH * sy + pose.pelvisDrop * sy,
  };

  // Spine -> Shoulder Center -> Neck -> Head (all rigidly connected!)
  const spineLen = prof.torsoH * 0.72 * sy;
  const tiltWorld = pose.torsoTilt * dir;
  const shoulderCenter: Vec2 = {
    x: pelvis.x + Math.sin(tiltWorld) * spineLen,
    y: pelvis.y - Math.cos(tiltWorld) * spineLen,
  };
  const torsoCenter: Vec2 = {
    x: (pelvis.x + shoulderCenter.x) * 0.5,
    y: (pelvis.y + shoulderCenter.y) * 0.5 + 3,
  };
  const neckTop: Vec2 = {
    x: shoulderCenter.x + Math.sin(tiltWorld) * (14 * sy),
    y: shoulderCenter.y - Math.cos(tiltWorld) * (14 * sy),
  };
  const headCenter: Vec2 = {
    x: neckTop.x + Math.sin(tiltWorld + pose.headTilt * dir) * (22 * sy),
    y: neckTop.y - Math.cos(tiltWorld + pose.headTilt * dir) * (22 * sy),
  };

  // Shoulder & Hip sockets rotated along torso frame
  const cosT = Math.cos(tiltWorld);
  const sinT = Math.sin(tiltWorld);
  const offsetLocal = (origin: Vec2, lx: number, ly: number): Vec2 => ({
    x: origin.x + (lx * dir) * cosT - ly * sinT,
    y: origin.y + (lx * dir) * sinT + ly * cosT,
  });

  const backHip = offsetLocal(pelvis, -prof.hipX * sx, 2);
  const frontHip = offsetLocal(pelvis, prof.hipX * sx, 2);
  const backShoulder = offsetLocal(shoulderCenter, -prof.shoulderX * sx, 6);
  const frontShoulder = offsetLocal(shoulderCenter, prof.shoulderX * sx, 6);

  // 2-bone legs
  const backKnee = resolveBoneEnd(backHip, pose.backThigh, prof.thighLen * sy, dir);
  const backFoot = resolveBoneEnd(backKnee, pose.backShin, prof.shinLen * sy, dir);
  const frontKnee = resolveBoneEnd(frontHip, pose.frontThigh, prof.thighLen * sy, dir);
  const frontFoot = resolveBoneEnd(frontKnee, pose.frontShin, prof.shinLen * sy, dir);

  // 2-bone arms
  const backElbow = resolveBoneEnd(backShoulder, pose.backUpperArm, prof.upperArmLen * sy, dir);
  const backFist = resolveBoneEnd(backElbow, pose.backForearm, prof.forearmLen * sy, dir);
  const frontElbow = resolveBoneEnd(frontShoulder, pose.frontUpperArm, prof.upperArmLen * sy, dir);
  const frontFist = resolveBoneEnd(frontElbow, pose.frontForearm, prof.forearmLen * sy, dir);

  const zapPulse = f.zapTicks > 0 ? 1 : 0;
  const parryGlow = f.parryWindowTicks > 0 || f.action === 'parrySuccess' ? 0.55 : 0;
  const hitFlash = Math.max(f.hitFlash, parryGlow);
  const superAura = f.meter >= 100 ? 0.14 + Math.sin(time * 10) * 0.08 : 0;

  const cmds: RigDrawCommand[] = [];

  const pushBone = (
    key: SpriteKey,
    a: Vec2,
    b: Vec2,
    thickness: number,
    overlap: number,
    zDepth: number,
    rgb: [number, number, number],
    emissive = 0,
    sickScale = 0.4,
  ): void => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const rot = Math.atan2(-dx, dy);
    cmds.push({
      key,
      cx: (a.x + b.x) * 0.5,
      cy: (a.y + b.y) * 0.5,
      w: thickness * sx,
      h: len + overlap,
      rot,
      flipX: dir,
      zDepth,
      r: rgb[0],
      g: rgb[1],
      b: rgb[2],
      a: 1,
      hitFlash,
      sickMix: f.sickMix * sickScale,
      emissive,
      zapPulse,
    });
  };

  const backShade = 0.72;
  const pantsBack: [number, number, number] = [
    prof.pantsRgb[0] * backShade,
    prof.pantsRgb[1] * backShade,
    prof.pantsRgb[2] * backShade,
  ];
  const sleeveBack: [number, number, number] = [
    prof.sleeveRgb[0] * backShade,
    prof.sleeveRgb[1] * backShade,
    prof.sleeveRgb[2] * backShade,
  ];
  const skinBack: [number, number, number] = [0.76, 0.74, 0.8];

  // 1. Back leg (thigh + shin/boot)
  pushBone('thigh', backHip, backKnee, prof.legThick, 12, -0.14, pantsBack);
  pushBone(
    prof.shinKey,
    backKnee,
    backFoot,
    prof.legThick * 1.15,
    12,
    -0.13,
    prof.shinKey === 'shinApe' ? [0.78, 0.75, 0.82] : [0.8, 0.8, 0.86],
  );

  // 2. Back arm (upper sleeve + forearm/fist)
  pushBone('upperArm', backShoulder, backElbow, prof.armThick, 12, -0.11, sleeveBack);
  pushBone(prof.backForearmKey, backElbow, backFist, prof.armThick * 1.15, 11, -0.1, skinBack);

  // D-Rock's signature glowing bottle held in his back hand!
  if (prof.holdsBottle && f.action !== 'ko') {
    cmds.push({
      key: 'proj_bottle',
      cx: backFist.x + dir * 4,
      cy: backFist.y - 12,
      w: 22,
      h: 36,
      rot: tiltWorld + dir * 0.25,
      flipX: dir,
      zDepth: -0.09,
      r: 1,
      g: 1,
      b: 1,
      a: 1,
      hitFlash,
      sickMix: 0,
      emissive: 0.55,
      zapPulse,
    });
  }

  // 3. Connected Pelvis / Hips connector
  cmds.push({
    key: 'pelvis',
    cx: pelvis.x,
    cy: pelvis.y + 2,
    w: prof.pelvisW * sx,
    h: prof.pelvisH * sy,
    rot: tiltWorld * 0.6,
    flipX: dir,
    zDepth: -0.04,
    r: prof.pantsRgb[0],
    g: prof.pantsRgb[1],
    b: prof.pantsRgb[2],
    a: 1,
    hitFlash,
    sickMix: f.sickMix * 0.35,
    emissive: 0,
    zapPulse,
  });

  // 4. Bespoke Unique Fighter Torso Outfit (lit directly at white tint so custom art pops!)
  cmds.push({
    key: prof.torsoKey,
    cx: torsoCenter.x,
    cy: torsoCenter.y,
    w: prof.torsoW * sx,
    h: prof.torsoH * sy,
    rot: tiltWorld,
    flipX: dir,
    zDepth: 0.0,
    r: 1,
    g: 1,
    b: 1,
    a: 1,
    hitFlash,
    sickMix: f.sickMix * 0.4,
    emissive: superAura + (f.id === 'guyborg' ? 0.14 : 0),
    zapPulse,
  });

  // Drunk Ape's fluttering crooked dive-bar red tie anchored right to his collar!
  if (prof.hasTie) {
    cmds.push({
      key: 'tie',
      cx: shoulderCenter.x + dir * 6,
      cy: shoulderCenter.y + 18,
      w: 18 * sx,
      h: 38 * sy,
      rot: tiltWorld + Math.sin(time * 9 + f.slot) * 0.16,
      flipX: dir,
      zDepth: 0.03,
      r: 1,
      g: 1,
      b: 1,
      a: 1,
      hitFlash,
      sickMix: 0,
      emissive: 0.25,
      zapPulse,
    });
  }

  // 5. Connected Neck joining torso collar seamlessly to head
  pushBone(
    'neck',
    shoulderCenter,
    neckTop,
    20,
    12,
    0.04,
    f.id === 'ape' ? [0.42, 0.25, 0.48] : [1, 1, 1],
  );

  // 6. Front leg (thigh + shin/boot)
  pushBone('thigh', frontHip, frontKnee, prof.legThick * 1.04, 12, 0.05, prof.pantsRgb);
  pushBone(prof.shinKey, frontKnee, frontFoot, prof.legThick * 1.2, 12, 0.06, [1, 1, 1]);

  // 7. Oversized 3D-Normal-Mapped Buddy / Ape Head solidly mounted on neck!
  const headBoost =
    f.action === 'attack' && f.move === 'super' && f.id === 'jenkins' ? 1.3 : 1.0;
  cmds.push({
    key: headKey,
    cx: headCenter.x,
    cy: headCenter.y,
    w: prof.headSize * headBoost * sx,
    h: prof.headSize * headBoost * sy,
    rot: tiltWorld * 0.72 + pose.headTilt * dir,
    flipX: dir,
    zDepth: 0.08,
    r: 1,
    g: 1,
    b: 1,
    a: 1,
    hitFlash,
    sickMix: f.sickMix,
    emissive: superAura * 0.6,
    zapPulse,
  });

  // 8. Front arm (upper sleeve + forearm/fist or Guyborg glowing cyber-arm!)
  const frontEmissive =
    (f.id === 'guyborg' ? 0.32 : 0) + (pose.swingGlow ? 0.35 : 0);
  pushBone('upperArm', frontShoulder, frontElbow, prof.armThick * 1.05, 12, 0.1, prof.sleeveRgb);
  pushBone(
    prof.frontForearmKey,
    frontElbow,
    frontFist,
    prof.armThick * 1.22,
    12,
    0.11,
    [1, 1, 1],
    frontEmissive,
  );

  // DoinSumfn swings a glowing duct-taped barstool during his signature Command Slam!
  if (pose.holdBarstool) {
    cmds.push({
      key: 'barstool',
      cx: frontFist.x + dir * 24,
      cy: frontFist.y - 8,
      w: 64,
      h: 78,
      rot: dir * 0.95,
      flipX: dir,
      zDepth: 0.12,
      r: 1,
      g: 1,
      b: 1,
      a: 1,
      hitFlash,
      sickMix: 0,
      emissive: 0.45,
      zapPulse,
    });
  }

  // 9. Neon impact smear arc anchored right at the striking fist or foot!
  if (pose.swingGlow) {
    const def = getFighterDef(f.id);
    const [ar, ag, ab] = def.palette.rimRgb;
    const strikePt = pose.swingLow ? frontFoot : frontFist;
    cmds.push({
      key: 'fistSwing',
      cx: strikePt.x + dir * (pose.swingHeavy ? 28 : 18),
      cy: strikePt.y,
      w: pose.swingHeavy ? 88 : 58,
      h: pose.swingHeavy ? 52 : 34,
      rot: 0,
      flipX: dir,
      zDepth: 0.14,
      r: ar,
      g: ag,
      b: ab,
      a: 0.88,
      hitFlash: 0,
      sickMix: 0,
      emissive: 1.15,
      zapPulse: 0,
    });
  }

  // 10. Crisp cyan guard / parry shield aura
  if (f.action === 'block' || f.parryWindowTicks > 0 || f.action === 'parrySuccess') {
    const isParry = f.parryWindowTicks > 0 || f.action === 'parrySuccess';
    cmds.push({
      key: 'softGlow',
      cx: torsoCenter.x + dir * 26,
      cy: torsoCenter.y - 6,
      w: isParry ? 96 : 70,
      h: isParry ? 120 : 94,
      rot: 0,
      flipX: dir,
      zDepth: 0.15,
      r: isParry ? 0.1 : 0.45,
      g: isParry ? 1.0 : 0.72,
      b: 1.0,
      a: isParry ? 0.56 : 0.28,
      hitFlash: 0,
      sickMix: 0,
      emissive: isParry ? 1.25 : 0.4,
      zapPulse: 0,
    });
  }

  // 11. Expressive Comic Face/Head FX: spinning dizzy stars on stun/KO + Super eye flares!
  if (f.action === 'hitstun' || f.action === 'knockdown' || f.action === 'ko') {
    for (let s = 0; s < 3; s++) {
      const ang = time * 6.5 + (s * Math.PI * 2) / 3;
      cmds.push({
        key: 'dizzyStar',
        cx: headCenter.x + Math.cos(ang) * 32,
        cy: headCenter.y - 34 + Math.sin(ang) * 9,
        w: 18,
        h: 18,
        rot: time * 5 + s,
        flipX: 1,
        zDepth: 0.18,
        r: 1,
        g: s === 1 ? 0.35 : 0.95,
        b: s === 1 ? 0.8 : 0.25,
        a: 0.95,
        hitFlash: 0,
        sickMix: 0,
        emissive: 1.1,
        zapPulse: 0,
      });
    }
  } else if (f.action === 'attack' && f.move === 'super' && (f.id === 'jenkins' || f.id === 'guyborg')) {
    const isJenkins = f.id === 'jenkins';
    cmds.push({
      key: 'softGlow',
      cx: headCenter.x + dir * 12,
      cy: headCenter.y - 4,
      w: 44,
      h: 22,
      rot: 0,
      flipX: dir,
      zDepth: 0.19,
      r: isJenkins ? 1.0 : 0.1,
      g: isJenkins ? 0.14 : 1.0,
      b: isJenkins ? 0.58 : 0.92,
      a: 0.95,
      hitFlash: 0,
      sickMix: 0,
      emissive: 1.8,
      zapPulse: 0,
    });
  }

  return cmds;
}
