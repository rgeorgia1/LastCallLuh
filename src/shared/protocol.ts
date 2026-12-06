import { isFighterId } from './roster';
import { isStageId } from './stages';
import { MAX_INPUT_MASK, type FighterId, type PlayerSlot, type StageId } from './types';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (let i = 0; i < code.length; i++) {
    if (!ROOM_CODE_ALPHABET.includes(code[i]!)) return false;
  }
  return true;
}

export interface RoomSnapshot {
  code: string;
  phase: 'lobby' | 'fighting' | 'match_over';
  stageId: StageId;
  connected: [boolean, boolean];
  fighters: [FighterId, FighterId];
  ready: [boolean, boolean];
  wins: [number, number];
  rematchVotes: [boolean, boolean];
  seed: number;
}

export type ClientMessage =
  | { type: 'select_fighter'; fighterId: FighterId }
  | { type: 'select_stage'; stageId: StageId }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'input_delta'; tick: number; masks: readonly number[] }
  | { type: 'ping'; clientTime: number }
  | { type: 'round_report'; round: number; winner: PlayerSlot | null; checksum: number }
  | { type: 'request_rematch' };

export type ServerMessage =
  | { type: 'welcome'; role: PlayerSlot; room: RoomSnapshot }
  | { type: 'room_update'; room: RoomSnapshot }
  | {
      type: 'match_start';
      seed: number;
      stageId: StageId;
      fighters: [FighterId, FighterId];
      startDelayMs: number;
    }
  | { type: 'remote_input'; slot: PlayerSlot; tick: number; masks: readonly number[] }
  | { type: 'pong'; clientTime: number; serverTime: number }
  | { type: 'peer_disconnected'; slot: PlayerSlot }
  | { type: 'error'; message: string };

export function parseClientMessage(raw: string): ClientMessage | null {
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as Record<string, unknown>;
  switch (rec['type']) {
    case 'select_fighter': {
      if (!isFighterId(rec['fighterId'])) return null;
      return { type: 'select_fighter', fighterId: rec['fighterId'] };
    }
    case 'select_stage': {
      if (!isStageId(rec['stageId'])) return null;
      return { type: 'select_stage', stageId: rec['stageId'] };
    }
    case 'set_ready': {
      if (typeof rec['ready'] !== 'boolean') return null;
      return { type: 'set_ready', ready: rec['ready'] };
    }
    case 'input_delta': {
      const tick = rec['tick'];
      const masks = rec['masks'];
      if (typeof tick !== 'number' || !Number.isInteger(tick) || tick < 0) return null;
      if (!Array.isArray(masks) || masks.length === 0 || masks.length > 8) return null;
      const clean: number[] = [];
      for (const m of masks) {
        if (typeof m !== 'number' || !Number.isInteger(m) || m < 0 || m > MAX_INPUT_MASK) {
          return null;
        }
        clean.push(m);
      }
      return { type: 'input_delta', tick, masks: clean };
    }
    case 'ping': {
      if (typeof rec['clientTime'] !== 'number' || !Number.isFinite(rec['clientTime'])) return null;
      return { type: 'ping', clientTime: rec['clientTime'] };
    }
    case 'round_report': {
      const round = rec['round'];
      const winner = rec['winner'];
      const checksum = rec['checksum'];
      if (typeof round !== 'number' || !Number.isInteger(round) || round < 1 || round > 10) return null;
      if (winner !== null && winner !== 0 && winner !== 1) return null;
      if (typeof checksum !== 'number' || !Number.isFinite(checksum)) return null;
      return { type: 'round_report', round, winner, checksum };
    }
    case 'request_rematch':
      return { type: 'request_rematch' };
    default:
      return null;
  }
}
