import { describe, expect, it } from 'vitest';
import {
  isValidRoomCode,
  normalizeRoomCode,
  parseClientMessage,
} from '../src/shared/protocol';

describe('Online room-code & WebSocket protocol validation', () => {
  it('normalizes and validates 4-character unambiguous room codes', () => {
    expect(normalizeRoomCode(' k4x9 ')).toBe('K4X9');
    expect(isValidRoomCode('K4X9')).toBe(true);
    expect(isValidRoomCode('BEER')).toBe(true);
    // Ambiguous 0/O/1/I characters are rejected
    expect(isValidRoomCode('0000')).toBe(false);
    expect(isValidRoomCode('IIII')).toBe(false);
    expect(isValidRoomCode('AB')).toBe(false);
  });

  it('strictly validates incoming WebSocket client payloads', () => {
    expect(parseClientMessage('{"type":"select_fighter","fighterId":"jenkins"}')).toEqual({
      type: 'select_fighter',
      fighterId: 'jenkins',
    });
    expect(parseClientMessage('{"type":"select_fighter","fighterId":"hacker"}')).toBeNull();
    expect(parseClientMessage('{"type":"select_stage","stageId":"pool-hall"}')).toEqual({
      type: 'select_stage',
      stageId: 'pool-hall',
    });
    expect(parseClientMessage('{"type":"select_stage","stageId":"moon-base"}')).toBeNull();

    expect(parseClientMessage('{"type":"input_delta","tick":42,"masks":[16,17,0]}')).toEqual({
      type: 'input_delta',
      tick: 42,
      masks: [16, 17, 0],
    });
    expect(parseClientMessage('{"type":"input_delta","tick":-1,"masks":[0]}')).toBeNull();
    expect(parseClientMessage('{"type":"input_delta","tick":1,"masks":[9999]}')).toBeNull();
    expect(parseClientMessage('not-json')).toBeNull();
  });
});
