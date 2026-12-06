import { CpuController } from '../shared/cpuAi';
import { isValidRoomCode, normalizeRoomCode, type RoomSnapshot } from '../shared/protocol';
import { RollbackController } from '../shared/rollback';
import { computeMatchChecksum, createMatchState, stepMatchTick } from '../shared/sim';
import {
  FIXED_DT,
  type CpuDifficulty,
  type FighterId,
  type GameMode,
  type MatchState,
  type PlayerSlot,
  type StageId,
  type TickEvent,
} from '../shared/types';
import { AudioManager } from './audio/AudioManager';
import { KeyboardInput } from './input/inputMap';
import { TouchPad } from './input/TouchPad';
import { RoomClient } from './net/RoomClient';
import { Camera25D } from './render/Camera25D';
import { HudRenderer } from './render/HudRenderer';
import { ParticleSystem } from './render/ParticleSystem';
import { WebGL25DRenderer, type FxQuality } from './render/WebGLRenderer';
import { LobbyOverlay } from './ui/LobbyOverlay';

const FX_STORAGE_KEY = 'lcl_fx_quality_v1';

/**
 * Top-level client orchestrator tying together:
 * - WebGL2 2.5D Renderer + DPR-locked HUD + 320-slot ParticleSystem + Camera25D
 * - Fixed 60Hz simulation (with rAF jitter snap for silky iOS ProMotion/60Hz pacing)
 * - Solo vs. CPU, Local 2P Keyboard, and Online Rollback Netcode (Cloudflare DO)
 * - Dynamic Synthwave OST + custom "Luh" vocal audio & iOS Silent-switch unlock
 */
export class GameController {
  private readonly stageCanvas: HTMLCanvasElement;
  private readonly hudCanvas: HTMLCanvasElement;
  private readonly renderer: WebGL25DRenderer;
  private readonly hud: HudRenderer;
  private readonly camera = new Camera25D();
  private readonly particles = new ParticleSystem();
  private readonly audio = new AudioManager();
  private readonly keyboard: KeyboardInput;
  private readonly touchPad: TouchPad;
  private readonly lobby: LobbyOverlay;
  private readonly roomClient: RoomClient;

  private mode: GameMode = 'cpu';
  private inMatch = false;
  private matchState: MatchState = createMatchState('jenkins', 'd-rock', 2026, 'main-bar', true);
  private cpu: CpuController | null = null;
  private cpuDifficulty: CpuDifficulty = 'buzzed';
  private rollback: RollbackController | null = null;

  // Online tracking
  private onlineRole: PlayerSlot | null = null;
  private onlineRoom: RoomSnapshot | null = null;
  private lastSentInputMask = -1;
  private ticksSinceLastNetSend = 0;
  private matchStartCountdownMs = 0;
  private postMatchShown = false;
  private roundReported = false;

  // Loop timing
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private elapsedTime = 0;
  private resizeTimer: number | null = null;

  constructor(mount: HTMLElement) {
    // Stage wrap holds WebGL2 canvas underneath + crisp HUD canvas on top
    const stageWrap = document.createElement('div');
    stageWrap.className = 'stage-wrap';

    this.stageCanvas = document.createElement('canvas');
    this.stageCanvas.className = 'stage-canvas';

    this.hudCanvas = document.createElement('canvas');
    this.hudCanvas.className = 'hud-canvas';

    stageWrap.append(this.stageCanvas, this.hudCanvas);
    mount.appendChild(stageWrap);

    this.renderer = new WebGL25DRenderer(this.stageCanvas);
    const savedFx = this.readSavedFx();
    this.renderer.setQuality(savedFx);

    this.hud = new HudRenderer(this.hudCanvas);

    const onGesture = (): void => {
      this.audio.unlock();
      if (!this.inMatch && this.audio.isMusicMuted() === false) {
        this.audio.setMusicMode('lobby');
      }
    };

    this.keyboard = new KeyboardInput(onGesture);
    this.touchPad = new TouchPad(onGesture);
    mount.appendChild(this.touchPad.element);

    this.roomClient = new RoomClient({
      onWelcome: (role, room) => {
        this.onlineRole = role;
        this.onlineRoom = room;
        this.lobby.setOnlineState(role, room, `Joined room ${room.code} as Player ${role + 1}`, '');
      },
      onRoomUpdate: (room) => {
        this.onlineRoom = room;
        this.lobby.setOnlineState(this.onlineRole, room);
        if (this.inMatch && this.matchState.phase === 'match_over' && this.onlineRole !== null) {
          this.lobby.showPostMatch(
            true,
            room.rematchVotes[this.onlineRole],
            room.rematchVotes[this.onlineRole === 0 ? 1 : 0],
          );
        }
      },
      onMatchStart: (seed, stageId, fighters, startDelayMs) => {
        this.startOnlineMatch(seed, stageId, fighters, startDelayMs);
      },
      onRemoteInput: (_slot, tick, masks) => {
        if (!this.rollback) return;
        const freshEvents = this.rollback.receiveRemoteInputs(tick, masks);
        this.matchState = this.rollback.getState();
        this.handleTickEvents(freshEvents);
      },
      onPeerDisconnected: () => {
        this.inMatch = false;
        this.rollback = null;
        this.touchPad.setVisible(false);
        this.lobby.setInMatch(false);
        this.audio.setMusicMode('lobby');
        this.lobby.setOnlineState(
          this.onlineRole,
          this.onlineRoom,
          'Your buddy disconnected from the barroom.',
          '',
        );
      },
      onStatus: (text) => this.lobby.setOnlineState(this.onlineRole, this.onlineRoom, text, ''),
      onError: (msg) => this.lobby.setOnlineState(this.onlineRole, this.onlineRoom, undefined, msg),
      onRttUpdate: (rttMs) => this.lobby.setRtt(rttMs),
    });

    this.lobby = new LobbyOverlay(
      {
        onStartLocal: (mode, p1, p2, stageId, diff) =>
          this.startLocalMatch(mode, p1, p2, stageId, diff),
        onCreateRoom: () => void this.handleCreateRoom(),
        onJoinRoom: (code) => this.handleJoinRoom(code),
        onLeaveRoom: () => this.handleLeaveRoom(),
        onOnlineSelectFighter: (fighterId) =>
          this.roomClient.send({ type: 'select_fighter', fighterId }),
        onOnlineSelectStage: (stageId) =>
          this.roomClient.send({ type: 'select_stage', stageId }),
        onOnlineToggleReady: () => {
          if (!this.onlineRoom || this.onlineRole === null) return;
          const next = !this.onlineRoom.ready[this.onlineRole];
          this.roomClient.send({ type: 'set_ready', ready: next });
        },
        onRematch: () => this.handleRematch(),
        onReturnToMenu: () => this.returnToMenu(),
        onToggleMusic: () => this.audio.toggleMusicMute(),
        onToggleSfx: () => this.audio.toggleSfxMute(),
        onToggleFx: () => {
          const next: FxQuality = this.renderer.getQuality() === 'high' ? 'lite' : 'high';
          this.renderer.setQuality(next);
          try {
            window.localStorage.setItem(FX_STORAGE_KEY, next);
          } catch {
            // Ignore
          }
          return next;
        },
        onPreviewSelect: (p1, p2, stageId) => {
          if (!this.inMatch) {
            this.matchState = createMatchState(p1, p2, 2026, stageId, true);
            this.audio.setStageTheme(stageId);
          }
        },
        onUserGesture: onGesture,
      },
      this.audio.isMusicMuted(),
      this.audio.isSfxMuted(),
      savedFx,
    );
    mount.appendChild(this.lobby.root);

    // Prevent iOS Safari pinch/double-tap zoom gestures
    const prevent = (ev: Event): void => ev.preventDefault();
    document.addEventListener('gesturestart', prevent, { passive: false });
    document.addEventListener('gesturechange', prevent, { passive: false });

    // Check URL ?room=CODE invite deep-link!
    const roomParam = new URLSearchParams(window.location.search).get('room');
    if (roomParam) {
      const code = normalizeRoomCode(roomParam);
      if (isValidRoomCode(code)) {
        this.lobby.prefillJoinRoom(code);
        this.handleJoinRoom(code);
      }
    }

    this.resizeNow();
    window.addEventListener('resize', () => {
      if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
      this.resizeTimer = window.setTimeout(() => this.resizeNow(), 90);
    });

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private readSavedFx(): FxQuality {
    try {
      const v = window.localStorage.getItem(FX_STORAGE_KEY);
      if (v === 'lite' || v === 'high') return v;
    } catch {
      // Ignore
    }
    return 'high';
  }

  private resizeNow(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.resize(w, h, dpr);
    this.hud.resize(w, h, dpr);
  }

  private async handleCreateRoom(): Promise<void> {
    try {
      const code = await this.roomClient.createRoom();
      window.history.replaceState(null, '', `/?room=${code}`);
      this.roomClient.connect(code);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create room';
      this.lobby.setOnlineState(null, null, undefined, msg);
    }
  }

  private handleJoinRoom(rawCode: string): void {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      this.lobby.setOnlineState(
        null,
        null,
        undefined,
        'Enter a valid 4-character code (letters/numbers, no 0/O/1/I).',
      );
      return;
    }
    window.history.replaceState(null, '', `/?room=${code}`);
    this.roomClient.connect(code);
  }

  private handleLeaveRoom(): void {
    this.roomClient.disconnect();
    this.onlineRole = null;
    this.onlineRoom = null;
    this.rollback = null;
    window.history.replaceState(null, '', '/');
    this.lobby.setOnlineState(null, null, 'Left the barroom.', '');
  }

  private startLocalMatch(
    mode: 'cpu' | 'local2p',
    p1: FighterId,
    p2: FighterId,
    stageId: StageId,
    difficulty: CpuDifficulty,
  ): void {
    this.mode = mode;
    this.cpuDifficulty = difficulty;
    this.rollback = null;
    this.inMatch = true;
    this.postMatchShown = false;
    this.roundReported = false;
    this.matchStartCountdownMs = 0;

    const seed = (Date.now() & 0xffffffff) >>> 0;
    this.matchState = createMatchState(p1, p2, seed, stageId, false);
    this.cpu = mode === 'cpu' ? new CpuController(difficulty, seed ^ 0x55aa) : null;
    this.camera.reset();
    this.renderer.ghosts.clear();
    this.hud.clearCallouts();

    this.lobby.setInMatch(true, mode);
    this.lobby.hidePostMatch();
    this.touchPad.setVisible(mode === 'cpu');
    this.audio.setStageTheme(stageId);
    this.audio.setMusicMode('fight');
    this.audio.playRoundBell();
  }

  private startOnlineMatch(
    seed: number,
    stageId: StageId,
    fighters: [FighterId, FighterId],
    startDelayMs: number,
  ): void {
    if (this.onlineRole === null) return;
    this.mode = 'online';
    this.cpu = null;
    this.inMatch = true;
    this.postMatchShown = false;
    this.roundReported = false;
    this.lastSentInputMask = -1;
    this.ticksSinceLastNetSend = 0;
    this.matchStartCountdownMs = startDelayMs;

    this.rollback = new RollbackController(
      fighters[0],
      fighters[1],
      seed,
      this.onlineRole,
      stageId,
      false,
    );
    this.matchState = this.rollback.getState();
    this.camera.reset();
    this.renderer.ghosts.clear();
    this.hud.clearCallouts();

    this.lobby.setInMatch(true, 'online');
    this.lobby.hidePostMatch();
    this.touchPad.setVisible(true);
    this.audio.setStageTheme(stageId);
    this.audio.setMusicMode('fight');
    this.audio.playRoundBell();
  }

  private handleRematch(): void {
    if (this.mode === 'online') {
      this.roomClient.send({ type: 'request_rematch' });
      return;
    }
    this.startLocalMatch(
      this.mode,
      this.matchState.fighters[0].id,
      this.matchState.fighters[1].id,
      this.matchState.stageId,
      this.cpuDifficulty,
    );
  }

  private returnToMenu(): void {
    if (this.mode === 'online') {
      this.handleLeaveRoom();
    }
    this.inMatch = false;
    this.rollback = null;
    this.touchPad.setVisible(false);
    this.lobby.setInMatch(false);
    this.audio.setMusicMode('lobby');
  }

  private readonly loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    let frameDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    if (frameDt < 0 || frameDt > 0.05) frameDt = FIXED_DT;

    // Snap near 60Hz/120Hz to eliminate iOS Safari rAF micro-jitter
    if (Math.abs(frameDt - 1 / 60) < 0.0014) frameDt = 1 / 60;
    else if (Math.abs(frameDt - 1 / 120) < 0.0009) frameDt = 1 / 120;

    this.elapsedTime += frameDt;

    if (this.inMatch) {
      if (this.matchStartCountdownMs > 0) {
        this.matchStartCountdownMs = Math.max(0, this.matchStartCountdownMs - frameDt * 1000);
      } else {
        this.accumulator += frameDt;
        while (this.accumulator >= FIXED_DT) {
          this.stepSimulation();
          this.accumulator -= FIXED_DT;
        }
      }
    } else {
      // Idle showcase breathing in background lobby!
      this.matchState.fighters[0].actionTick++;
      this.matchState.fighters[1].actionTick++;
    }

    // Continuous vomit droplets on KO & arcade ghost trails during Dash / Special / Super!
    for (const f of this.matchState.fighters) {
      if (f.action === 'ko' && f.koVomitTicks > 0 && Math.random() < 0.35) {
        this.particles.spawnVomitStream(f.x, f.y + 88, f.facing, 2);
      }
      const isGhostState =
        f.action === 'dash' ||
        f.action === 'backdash' ||
        (f.action === 'attack' && (f.move === 'special' || f.move === 'super'));
      if (this.inMatch && isGhostState && this.matchState.tick % 3 === 0) {
        this.renderer.spawnFighterGhost(f, this.elapsedTime);
      }
    }

    // Update TouchPad & desktop keycap Super glow state
    const localSlot: PlayerSlot =
      this.mode === 'online' && this.onlineRole !== null ? this.onlineRole : 0;
    const superReady = this.matchState.fighters[localSlot].meter >= 100;
    this.touchPad.setSuperReady(superReady);
    this.lobby.setSuperReady(superReady);

    // Dynamic Synthwave Overdrive music ramp when low HP (<30%) or Round 3 / Sudden Death!
    if (this.inMatch && this.matchState.phase === 'fighting') {
      const f0 = this.matchState.fighters[0];
      const f1 = this.matchState.fighters[1];
      const danger =
        this.matchState.round >= 3 ||
        this.matchState.suddenDeath ||
        f0.hp / f0.maxHp <= 0.3 ||
        f1.hp / f1.maxHp <= 0.3;
      this.audio.setMusicMode(danger ? 'overdrive' : 'fight');
    }

    this.particles.update(frameDt);
    this.camera.update(this.matchState, frameDt);

    const statusBanner =
      this.inMatch && this.mode === 'online' && this.rollback?.isWaitingForRemote()
        ? 'WAITING FOR BUDDY SYNC...'
        : this.inMatch && this.matchStartCountdownMs > 0
          ? 'SYNCING BARROOM CLOCK...'
          : null;

    this.renderer.render(
      this.matchState,
      this.camera,
      this.particles,
      this.elapsedTime,
      frameDt,
      this.audio.getBeatPulse(),
    );
    if (this.inMatch) {
      this.hud.render(this.matchState, this.renderer.atlas, frameDt, this.elapsedTime, statusBanner);
    } else {
      this.hudCanvas.getContext('2d')?.clearRect(0, 0, this.hudCanvas.width, this.hudCanvas.height);
    }
  };

  private stepSimulation(): void {
    if (this.mode === 'online' && this.rollback) {
      if (this.rollback.isWaitingForRemote()) {
        return;
      }
      const localMask = this.keyboard.getSinglePlayerMask() | this.touchPad.getMask();
      const events = this.rollback.advanceLocalTick(localMask);
      this.matchState = this.rollback.getState();

      // Delta-only + 250ms keepalive (15 ticks) WebSocket transmission to save Free-Tier DO quota!
      this.ticksSinceLastNetSend++;
      if (localMask !== this.lastSentInputMask || this.ticksSinceLastNetSend >= 15) {
        this.lastSentInputMask = localMask;
        this.ticksSinceLastNetSend = 0;
        const tail = this.rollback.getLocalInputTail(3);
        this.roomClient.send({ type: 'input_delta', tick: tail.tick, masks: tail.masks });
      }

      this.handleTickEvents(events);
      return;
    }

    let p1Mask = 0;
    let p2Mask = 0;
    if (this.mode === 'local2p') {
      [p1Mask, p2Mask] = this.keyboard.getLocal2PMasks();
    } else {
      p1Mask = this.keyboard.getSinglePlayerMask() | this.touchPad.getMask();
      p2Mask = this.cpu ? this.cpu.computeInput(this.matchState, 1) : 0;
    }

    const res = stepMatchTick(this.matchState, p1Mask, p2Mask);
    this.handleTickEvents(res.events);
  }

  private handleTickEvents(events: readonly TickEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'round_start':
          this.audio.playRoundBell();
          break;
        case 'jump': {
          const f = this.matchState.fighters[ev.slot];
          this.audio.playLuhVocal(f.id, 'light');
          this.particles.spawnFloorDust(ev.x, 8);
          break;
        }
        case 'land':
          this.particles.spawnFloorDust(ev.x, 10);
          break;
        case 'whiff': {
          const heavy = ev.move === 'heavy' || ev.move === 'sweep' || ev.move === 'airHeavy';
          this.audio.playWhiff(heavy);
          if (heavy) {
            this.audio.playLuhVocal(this.matchState.fighters[ev.slot].id, 'light');
          }
          break;
        }
        case 'dash': {
          this.audio.playDash(ev.backdash);
          this.particles.spawnFloorDust(ev.x, 12);
          this.renderer.spawnFighterGhost(this.matchState.fighters[ev.slot], this.elapsedTime);
          break;
        }
        case 'throw': {
          this.audio.playHit(true, false);
          this.audio.playCrowdCheer(false);
          this.renderer.triggerCrowdHype(0.9);
          this.hud.spawnCallout('COLLAR TOSS!', ev.x, ev.y + 30, '#00f6ff', 1.15);
          this.camera.addImpact(ev.x, ev.y, 0.48, 0.4, 0.55);
          break;
        }
        case 'wall_bounce': {
          this.audio.playWallBounce();
          this.audio.playCrowdCheer(true);
          this.renderer.triggerCrowdHype(1.3);
          this.particles.spawnHitSparks(ev.x, ev.y, [1.0, 0.85, 0.2], 24, 380);
          this.hud.spawnCallout('WALL BOUNCE!', ev.x, ev.y + 34, '#ffbe2e', 1.25);
          this.camera.addImpact(ev.x, ev.y, 0.65, 0.6, 0.78, [1.0, 0.78, 0.2]);
          break;
        }
        case 'jukebox_smash': {
          this.audio.playRecordScratch();
          this.particles.spawnGlassShatter(ev.x, ev.y, 26);
          this.hud.spawnCallout('JUKEBOX SMASH!', ev.x + 70, ev.y + 60, '#ff2a85', 1.15);
          break;
        }
        case 'special':
          this.audio.playLuhVocal(ev.fighterId, 'stressed');
          this.particles.spawnHitSparks(ev.x, ev.y, [0.05, 0.94, 1.0], 14, 240);
          this.renderer.spawnFighterGhost(this.matchState.fighters[ev.slot], this.elapsedTime);
          break;
        case 'super':
          this.audio.playLuhVocal(ev.fighterId, 'crash');
          this.audio.playCrowdCheer(true);
          this.renderer.triggerCrowdHype(1.5);
          this.camera.addImpact(ev.x, ev.y, 0.6, 0.65, 0.9, [1.0, 0.25, 0.72]);
          this.particles.spawnHitSparks(ev.x, ev.y, [1.0, 0.8, 0.2], 28, 380);
          break;
        case 'hit': {
          const def = this.matchState.fighters[ev.defender];
          this.audio.playHit(ev.heavy, ev.superMove);
          const lowHp = def.hp / def.maxHp <= 0.28;
          this.audio.playLuhVocal(
            def.id,
            ev.superMove ? 'crash' : ev.heavy || lowHp ? 'stressed' : 'light',
          );
          if (ev.counter) {
            this.hud.spawnCallout('COUNTER!', ev.x, ev.y + 24, '#ff3a66', 1.2);
          } else if (ev.comboStep === 2) {
            this.hud.spawnCallout('UPPERCUT!', ev.x, ev.y + 24, '#00f6ff', 1.05);
          } else if (ev.heavy) {
            this.renderer.triggerCrowdHype(0.65);
          }
          this.particles.spawnHitSparks(
            ev.x,
            ev.y,
            ev.zap ? [0.1, 1.0, 0.9] : ev.heavy || ev.superMove ? [1.0, 0.22, 0.58] : [1.0, 0.84, 0.3],
            ev.superMove ? 32 : ev.heavy ? 18 : 10,
            ev.superMove ? 420 : ev.heavy ? 320 : 220,
          );
          this.camera.addImpact(
            ev.x,
            ev.y,
            ev.superMove ? 0.85 : ev.heavy ? 0.45 : 0.16,
            ev.superMove ? 0.85 : ev.heavy ? 0.42 : 0.1,
            ev.superMove ? 1.0 : ev.heavy ? 0.55 : 0,
            ev.superMove ? [1.0, 0.18, 0.55] : undefined,
          );
          break;
        }
        case 'block':
          this.audio.playBlock();
          this.particles.spawnHitSparks(ev.x, ev.y, [0.4, 0.8, 1.0], 8, 170);
          break;
        case 'parry':
          this.audio.playParry();
          this.audio.playCrowdCheer(false);
          this.renderer.triggerCrowdHype(1.1);
          this.hud.spawnCallout('PARRY!', ev.x, ev.y + 26, '#00f6ff', 1.25);
          this.particles.spawnHitSparks(ev.x, ev.y, [0.05, 0.98, 1.0], 24, 340);
          this.camera.addImpact(ev.x, ev.y, 0.32, 0.55, 0.72, [0.05, 0.95, 1.0]);
          break;
        case 'bottle_shatter':
          this.audio.playBottleShatter();
          this.particles.spawnGlassShatter(ev.x, ev.y, 20);
          break;
        case 'ko': {
          const loser = ev.loser !== null ? this.matchState.fighters[ev.loser] : this.matchState.fighters[0];
          this.audio.playKoFinish(loser.id);
          this.particles.spawnGlassShatter(ev.x, ev.y, 30);
          this.particles.spawnVomitStream(ev.x, ev.y, loser.facing, 18);
          this.camera.addImpact(ev.x, ev.y, 1.0, 1.0, 1.15, [1.0, 0.14, 0.52]);
          break;
        }
        case 'match_end': {
          this.audio.playVictory();
          this.audio.setMusicMode('lobby');
          if (!this.postMatchShown) {
            this.postMatchShown = true;
            if (this.mode === 'online' && !this.roundReported) {
              this.roundReported = true;
              this.roomClient.send({
                type: 'round_report',
                round: this.matchState.round,
                winner: ev.winner,
                checksum: computeMatchChecksum(this.matchState),
              });
            }
            const myVote =
              this.onlineRoom && this.onlineRole !== null
                ? this.onlineRoom.rematchVotes[this.onlineRole]
                : false;
            const peerVote =
              this.onlineRoom && this.onlineRole !== null
                ? this.onlineRoom.rematchVotes[this.onlineRole === 0 ? 1 : 0]
                : false;
            this.lobby.showPostMatch(this.mode === 'online', myVote, peerVote);
          }
          break;
        }
      }
    }
  }

  public destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.keyboard.destroy();
    this.roomClient.disconnect();
  }
}
