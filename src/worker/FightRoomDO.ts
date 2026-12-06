import { DurableObject } from 'cloudflare:workers';
import {
  parseClientMessage,
  type RoomSnapshot,
  type ServerMessage,
} from '../shared/protocol';
import type { PlayerSlot } from '../shared/types';

interface SocketAttachment {
  slot: PlayerSlot;
}

const IDLE_CLEANUP_MS = 5 * 60_000;

function randomUint32(): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return (arr[0] ?? 1) >>> 0 || 1;
}

function defaultSnapshot(code: string): RoomSnapshot {
  return {
    code,
    phase: 'lobby',
    stageId: 'main-bar',
    connected: [false, false],
    fighters: ['jenkins', 'd-rock'],
    ready: [false, false],
    wins: [0, 0],
    rematchVotes: [false, false],
    seed: randomUint32(),
  };
}

/**
 * SQLite-backed Hibernating WebSocket Durable Object coordinating one 1v1 room.
 * Zero setInterval timers: hibernates at 0 GB-s between messages, persists room
 * state to embedded SQLite before broadcasting, and purges idle rooms via Alarm.
 */
export class FightRoomDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          payload TEXT NOT NULL
        )
      `);
    });
  }

  private loadState(codeFallback = 'ROOM'): RoomSnapshot {
    const rows = this.ctx.storage.sql
      .exec<{ payload: string }>('SELECT payload FROM room_state WHERE id = 1')
      .toArray();
    const row = rows[0];
    if (!row) {
      return defaultSnapshot(codeFallback);
    }
    try {
      return JSON.parse(row.payload) as RoomSnapshot;
    } catch {
      return defaultSnapshot(codeFallback);
    }
  }

  private saveState(snap: RoomSnapshot): void {
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO room_state (id, payload) VALUES (1, ?)',
      JSON.stringify(snap),
    );
  }

  private syncConnectedFlags(snap: RoomSnapshot): void {
    const connected: [boolean, boolean] = [false, false];
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (att && (att.slot === 0 || att.slot === 1)) {
        connected[att.slot] = true;
      }
    }
    snap.connected = connected;
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Socket closed mid-send; handled by webSocketClose
    }
  }

  private broadcast(msg: ServerMessage, exclude?: WebSocket): void {
    const serialized = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      try {
        ws.send(serialized);
      } catch {
        // Ignore broken peer socket
      }
    }
  }

  private async bumpCleanupAlarm(): Promise<void> {
    await this.ctx.storage.setAlarm(Date.now() + IDLE_CLEANUP_MS);
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return Response.json({ error: 'Expected WebSocket upgrade' }, { status: 426 });
    }

    const url = new URL(request.url);
    const code = url.searchParams.get('code') ?? 'ROOM';
    const snap = this.loadState(code);
    snap.code = code;
    this.syncConnectedFlags(snap);

    let assignedSlot: PlayerSlot | null = null;
    if (!snap.connected[0]) assignedSlot = 0;
    else if (!snap.connected[1]) assignedSlot = 1;

    if (assignedSlot === null) {
      return Response.json({ error: 'Barroom is full (2/2 fighters)' }, { status: 409 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server, [`slot-${assignedSlot}`]);
    server.serializeAttachment({ slot: assignedSlot } satisfies SocketAttachment);

    snap.connected[assignedSlot] = true;
    snap.ready[assignedSlot] = false;
    snap.rematchVotes[assignedSlot] = false;
    if (snap.phase === 'match_over') {
      snap.phase = 'lobby';
      snap.wins = [0, 0];
    }
    this.saveState(snap);
    await this.bumpCleanupAlarm();

    console.log(
      JSON.stringify({ event: 'ws_join', room: code, slot: assignedSlot }),
    );

    this.send(server, { type: 'welcome', role: assignedSlot, room: snap });
    this.broadcast({ type: 'room_update', room: snap }, server);

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    const parsed = parseClientMessage(message);
    if (!parsed) {
      this.send(ws, { type: 'error', message: 'Invalid message format' });
      return;
    }

    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;
    const slot = att.slot;

    // Fast path: delta-only input relay touches zero SQLite writes for minimal latency!
    if (parsed.type === 'input_delta') {
      this.broadcast(
        {
          type: 'remote_input',
          slot,
          tick: parsed.tick,
          masks: parsed.masks,
        },
        ws,
      );
      return;
    }

    if (parsed.type === 'ping') {
      this.send(ws, {
        type: 'pong',
        clientTime: parsed.clientTime,
        serverTime: Date.now(),
      });
      return;
    }

    const snap = this.loadState();
    this.syncConnectedFlags(snap);

    if (parsed.type === 'select_fighter') {
      if (snap.phase === 'lobby') {
        snap.fighters[slot] = parsed.fighterId;
        snap.ready[slot] = false;
        this.saveState(snap);
        this.broadcast({ type: 'room_update', room: snap });
      }
      return;
    }

    if (parsed.type === 'select_stage') {
      if (snap.phase === 'lobby') {
        snap.stageId = parsed.stageId;
        this.saveState(snap);
        this.broadcast({ type: 'room_update', room: snap });
      }
      return;
    }

    if (parsed.type === 'set_ready') {
      if (snap.phase !== 'lobby') return;
      snap.ready[slot] = parsed.ready;
      if (snap.connected[0] && snap.connected[1] && snap.ready[0] && snap.ready[1]) {
        snap.phase = 'fighting';
        snap.wins = [0, 0];
        snap.rematchVotes = [false, false];
        snap.seed = randomUint32();
        this.saveState(snap);
        await this.bumpCleanupAlarm();
        this.broadcast({ type: 'room_update', room: snap });
        this.broadcast({
          type: 'match_start',
          seed: snap.seed,
          stageId: snap.stageId,
          fighters: snap.fighters,
          startDelayMs: 650,
        });
        console.log(
          JSON.stringify({
            event: 'match_start',
            room: snap.code,
            fighters: snap.fighters,
          }),
        );
      } else {
        this.saveState(snap);
        this.broadcast({ type: 'room_update', room: snap });
      }
      return;
    }

    if (parsed.type === 'round_report') {
      if (snap.phase === 'fighting') {
        snap.phase = 'match_over';
        snap.ready = [false, false];
        snap.rematchVotes = [false, false];
        this.saveState(snap);
        this.broadcast({ type: 'room_update', room: snap });
      }
      return;
    }

    if (parsed.type === 'request_rematch') {
      snap.rematchVotes[slot] = true;
      if (snap.connected[0] && snap.connected[1] && snap.rematchVotes[0] && snap.rematchVotes[1]) {
        snap.phase = 'fighting';
        snap.wins = [0, 0];
        snap.rematchVotes = [false, false];
        snap.seed = randomUint32();
        this.saveState(snap);
        await this.bumpCleanupAlarm();
        this.broadcast({ type: 'room_update', room: snap });
        this.broadcast({
          type: 'match_start',
          seed: snap.seed,
          stageId: snap.stageId,
          fighters: snap.fighters,
          startDelayMs: 650,
        });
      } else {
        this.saveState(snap);
        this.broadcast({ type: 'room_update', room: snap });
      }
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  private handleDisconnect(ws: WebSocket): void {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;
    const snap = this.loadState();
    this.syncConnectedFlags(snap);
    snap.connected[att.slot] = false;
    snap.ready[att.slot] = false;
    snap.rematchVotes[att.slot] = false;
    if (snap.phase === 'fighting') {
      snap.phase = 'lobby';
    }
    this.saveState(snap);
    this.broadcast({ type: 'peer_disconnected', slot: att.slot }, ws);
    this.broadcast({ type: 'room_update', room: snap }, ws);
    console.log(
      JSON.stringify({ event: 'ws_leave', room: snap.code, slot: att.slot }),
    );
  }

  override async alarm(): Promise<void> {
    if (this.ctx.getWebSockets().length === 0) {
      this.ctx.storage.sql.exec('DELETE FROM room_state');
      console.log(JSON.stringify({ event: 'room_purged' }));
    } else {
      await this.bumpCleanupAlarm();
    }
  }
}
