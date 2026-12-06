import {
  normalizeRoomCode,
  type ClientMessage,
  type RoomSnapshot,
  type ServerMessage,
} from '../../shared/protocol';
import type { FighterId, PlayerSlot, StageId } from '../../shared/types';

export interface RoomClientHandlers {
  onWelcome: (role: PlayerSlot, room: RoomSnapshot) => void;
  onRoomUpdate: (room: RoomSnapshot) => void;
  onMatchStart: (
    seed: number,
    stageId: StageId,
    fighters: [FighterId, FighterId],
    startDelayMs: number,
  ) => void;
  onRemoteInput: (slot: PlayerSlot, tick: number, masks: readonly number[]) => void;
  onPeerDisconnected: (slot: PlayerSlot) => void;
  onStatus: (text: string) => void;
  onError: (msg: string) => void;
  onRttUpdate: (rttMs: number) => void;
}

export class RoomClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private readonly handlers: RoomClientHandlers;

  constructor(handlers: RoomClientHandlers) {
    this.handlers = handlers;
  }

  public async createRoom(): Promise<string> {
    const res = await fetch('/api/rooms', { method: 'POST' });
    if (!res.ok) {
      throw new Error('Online server unavailable (start wrangler dev or deploy to Cloudflare)');
    }
    const data = (await res.json()) as { code?: string };
    if (!data.code) throw new Error('Invalid room response from server');
    return data.code;
  }

  public connect(rawCode: string): void {
    this.disconnect();
    const code = normalizeRoomCode(rawCode);
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/api/rooms/${code}/ws`;

    this.handlers.onStatus(`Connecting to room ${code}...`);
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.handlers.onStatus(`Connected to room ${code}`);
      this.send({ type: 'ping', clientTime: performance.now() });
      this.pingTimer = window.setInterval(() => {
        this.send({ type: 'ping', clientTime: performance.now() });
      }, 3000);
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(ev.data) as ServerMessage;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'welcome':
          this.handlers.onWelcome(msg.role, msg.room);
          break;
        case 'room_update':
          this.handlers.onRoomUpdate(msg.room);
          break;
        case 'match_start':
          this.handlers.onMatchStart(msg.seed, msg.stageId, msg.fighters, msg.startDelayMs);
          break;
        case 'remote_input':
          this.handlers.onRemoteInput(msg.slot, msg.tick, msg.masks);
          break;
        case 'pong':
          this.handlers.onRttUpdate(Math.max(1, Math.round(performance.now() - msg.clientTime)));
          break;
        case 'peer_disconnected':
          this.handlers.onPeerDisconnected(msg.slot);
          break;
        case 'error':
          this.handlers.onError(msg.message);
          break;
      }
    };

    ws.onerror = () => {
      this.handlers.onError('WebSocket connection error. Is the Cloudflare Worker running?');
    };

    ws.onclose = () => {
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
    };
  }

  public disconnect(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  public send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }
}
