import type { StageId } from './types';

export interface StageDef {
  id: StageId;
  name: string;
  subtitle: string;
  imageUrl: string;
  musicTrackTitle: string;
  bpm: number;
  floorDarkRgb: [number, number, number];
  floorLightRgb: [number, number, number];
  ambientRgb: [number, number, number];
  lightA: [number, number, number];
  lightB: [number, number, number];
  lightC: [number, number, number];
}

export const STAGE_LIST: readonly StageDef[] = [
  {
    id: 'main-bar',
    name: '2AM Main Bar',
    subtitle: 'Neon Dive Lounge & Smashable Jukebox',
    imageUrl: '/stages/main-bar.jpg',
    musicTrackTitle: 'Last Call Throwdown',
    bpm: 134,
    floorDarkRgb: [0.06, 0.03, 0.10],
    floorLightRgb: [0.20, 0.13, 0.25],
    ambientRgb: [0.54, 0.44, 0.66],
    lightA: [0.05, 1.15, 1.35],
    lightB: [1.35, 0.22, 0.78],
    lightC: [0.35, 1.25, 0.72],
  },
  {
    id: 'back-alley',
    name: 'Back-Alley Patio',
    subtitle: 'Rain-Slicked Neon Dumpster Brawl',
    imageUrl: '/stages/back-alley.jpg',
    musicTrackTitle: 'Neon Dumpster Drift',
    bpm: 128,
    floorDarkRgb: [0.04, 0.05, 0.09],
    floorLightRgb: [0.11, 0.14, 0.22],
    ambientRgb: [0.46, 0.48, 0.68],
    lightA: [1.35, 0.24, 0.54],
    lightB: [0.08, 1.05, 1.35],
    lightC: [0.95, 0.48, 1.35],
  },
  {
    id: 'pool-hall',
    name: 'Last Call Billiards',
    subtitle: 'Smoky Pool Hall & Neon Arcade',
    imageUrl: '/stages/pool-hall.jpg',
    musicTrackTitle: 'Eight-Ball Overdrive',
    bpm: 138,
    floorDarkRgb: [0.05, 0.07, 0.06],
    floorLightRgb: [0.16, 0.14, 0.19],
    ambientRgb: [0.58, 0.50, 0.56],
    lightA: [0.18, 1.25, 0.85],
    lightB: [1.35, 0.84, 0.24],
    lightC: [1.25, 0.24, 0.78],
  },
];

const STAGE_MAP: Record<StageId, StageDef> = {
  'main-bar': STAGE_LIST[0]!,
  'back-alley': STAGE_LIST[1]!,
  'pool-hall': STAGE_LIST[2]!,
};

export function getStageDef(id: StageId): StageDef {
  return STAGE_MAP[id];
}

export function isStageId(value: unknown): value is StageId {
  return value === 'main-bar' || value === 'back-alley' || value === 'pool-hall';
}
