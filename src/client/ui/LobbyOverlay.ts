import { FIGHTER_ROSTER, getFighterDef } from '../../shared/roster';
import { normalizeRoomCode, type RoomSnapshot } from '../../shared/protocol';
import type { CpuDifficulty, FighterId, GameMode, PlayerSlot } from '../../shared/types';
import type { FxQuality } from '../render/WebGLRenderer';

export interface LobbyCallbacks {
  onStartLocal: (
    mode: 'cpu' | 'local2p',
    p1: FighterId,
    p2: FighterId,
    difficulty: CpuDifficulty,
  ) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onOnlineSelectFighter: (fighterId: FighterId) => void;
  onOnlineToggleReady: () => void;
  onRematch: () => void;
  onReturnToMenu: () => void;
  onToggleMusic: () => boolean;
  onToggleSfx: () => boolean;
  onToggleFx: () => FxQuality;
  onPreviewSelect: (p1: FighterId, p2: FighterId) => void;
  onUserGesture: () => void;
}

export class LobbyOverlay {
  public readonly root: HTMLDivElement;
  private readonly menuCard: HTMLDivElement;
  private readonly postMatchBar: HTMLDivElement;
  private readonly rotateGuard: HTMLDivElement;

  private readonly musicBtn: HTMLButtonElement;
  private readonly sfxBtn: HTMLButtonElement;
  private readonly fxBtn: HTMLButtonElement;
  private readonly menuBtn: HTMLButtonElement;

  private mode: GameMode = 'cpu';
  private p1Choice: FighterId = 'jenkins';
  private p2Choice: FighterId = 'd-rock';
  private pickingSlot: PlayerSlot = 0;
  private difficulty: CpuDifficulty = 'buzzed';

  // Online room state
  private onlineRole: PlayerSlot | null = null;
  private room: RoomSnapshot | null = null;
  private onlineStatus = 'Create a 4-letter barroom code or join a buddy.';
  private onlineError = '';
  private rttMs: number | null = null;
  private joinCodeDraft = '';

  private readonly cb: LobbyCallbacks;

  constructor(cb: LobbyCallbacks, initialMusicMuted: boolean, initialSfxMuted: boolean, initialFx: FxQuality) {
    this.cb = cb;

    this.root = document.createElement('div');
    this.root.className = 'ui-layer';

    // Top-right corner utility controls
    const topBar = document.createElement('div');
    topBar.className = 'top-controls';

    this.fxBtn = document.createElement('button');
    this.fxBtn.type = 'button';
    this.fxBtn.className = 'pill-btn';
    this.fxBtn.textContent = initialFx === 'high' ? 'FX: HIGH' : 'FX: LITE';
    this.fxBtn.addEventListener('click', () => {
      this.cb.onUserGesture();
      const next = this.cb.onToggleFx();
      this.fxBtn.textContent = next === 'high' ? 'FX: HIGH' : 'FX: LITE';
    });

    this.musicBtn = document.createElement('button');
    this.musicBtn.type = 'button';
    this.musicBtn.className = 'pill-btn';
    this.musicBtn.textContent = initialMusicMuted ? 'OST: OFF' : 'OST: ON';
    this.musicBtn.addEventListener('click', () => {
      this.cb.onUserGesture();
      const muted = this.cb.onToggleMusic();
      this.musicBtn.textContent = muted ? 'OST: OFF' : 'OST: ON';
    });

    this.sfxBtn = document.createElement('button');
    this.sfxBtn.type = 'button';
    this.sfxBtn.className = 'pill-btn';
    this.sfxBtn.textContent = initialSfxMuted ? 'SFX: OFF' : 'SFX: ON';
    this.sfxBtn.addEventListener('click', () => {
      this.cb.onUserGesture();
      const muted = this.cb.onToggleSfx();
      this.sfxBtn.textContent = muted ? 'SFX: OFF' : 'SFX: ON';
    });

    this.menuBtn = document.createElement('button');
    this.menuBtn.type = 'button';
    this.menuBtn.className = 'pill-btn is-hidden';
    this.menuBtn.textContent = 'MENU';
    this.menuBtn.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onReturnToMenu();
    });

    topBar.append(this.fxBtn, this.musicBtn, this.sfxBtn, this.menuBtn);

    // Main glassmorphic dive-bar lobby card
    this.menuCard = document.createElement('div');
    this.menuCard.className = 'lobby-card';

    // Post-match floating rematch bar
    this.postMatchBar = document.createElement('div');
    this.postMatchBar.className = 'post-match-bar is-hidden';

    // Portrait orientation guard during active fights on narrow mobile screens
    this.rotateGuard = document.createElement('div');
    this.rotateGuard.className = 'rotate-guard is-hidden';
    this.rotateGuard.innerHTML = `
      <div class="rotate-box">
        <div class="rotate-icon">📱↻</div>
        <h2>ROTATE PHONE TO FIGHT</h2>
        <p>Last Call Luh plays best in landscape with arcade thumb controls.</p>
      </div>
    `;

    this.root.append(topBar, this.menuCard, this.postMatchBar, this.rotateGuard);
    this.renderMenu();
  }

  public setInMatch(inMatch: boolean): void {
    this.root.classList.toggle('is-in-match', inMatch);
    this.menuCard.classList.toggle('is-hidden', inMatch);
    this.menuBtn.classList.toggle('is-hidden', !inMatch);
    this.rotateGuard.classList.toggle('is-hidden', !inMatch);
    if (!inMatch) {
      this.postMatchBar.classList.add('is-hidden');
      this.renderMenu();
    }
  }

  public showPostMatch(isOnline: boolean, votedRematch: boolean, peerVoted: boolean): void {
    this.postMatchBar.classList.remove('is-hidden');
    this.postMatchBar.innerHTML = '';

    const rematchBtn = document.createElement('button');
    rematchBtn.type = 'button';
    rematchBtn.className = 'cta-btn';
    rematchBtn.textContent = isOnline
      ? votedRematch
        ? 'WAITING FOR BUDDY...'
        : peerVoted
          ? 'ACCEPT REMATCH!'
          : 'VOTE REMATCH'
      : 'RUN IT BACK (REMATCH)';
    rematchBtn.disabled = isOnline && votedRematch;
    rematchBtn.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onRematch();
    });

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'secondary-btn';
    backBtn.textContent = 'FIGHTER SELECT';
    backBtn.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onReturnToMenu();
    });

    this.postMatchBar.append(rematchBtn, backBtn);
  }

  public hidePostMatch(): void {
    this.postMatchBar.classList.add('is-hidden');
  }

  public setOnlineState(
    role: PlayerSlot | null,
    room: RoomSnapshot | null,
    status?: string,
    error?: string,
  ): void {
    this.onlineRole = role;
    this.room = room;
    if (status !== undefined) this.onlineStatus = status;
    if (error !== undefined) this.onlineError = error;
    if (room) {
      this.mode = 'online';
      this.cb.onPreviewSelect(room.fighters[0], room.fighters[1]);
    }
    this.renderMenu();
  }

  public setRtt(rttMs: number): void {
    this.rttMs = rttMs;
    const badge = this.menuCard.querySelector('.rtt-badge');
    if (badge) badge.textContent = `${rttMs} ms`;
  }

  public prefillJoinRoom(code: string): void {
    this.mode = 'online';
    this.joinCodeDraft = normalizeRoomCode(code);
    this.renderMenu();
  }

  private renderMenu(): void {
    this.menuCard.innerHTML = '';

    // Title header
    const header = document.createElement('div');
    header.className = 'lobby-header';
    header.innerHTML = `
      <div class="title-neon">LAST CALL LUH</div>
      <div class="subtitle-neon">2AM SYNTHWAVE DIVE-BAR BRAWLER</div>
    `;
    this.menuCard.appendChild(header);

    // Mode tabs
    const tabs = document.createElement('div');
    tabs.className = 'mode-tabs';
    const modes: Array<{ id: GameMode; label: string }> = [
      { id: 'cpu', label: 'VS CPU' },
      { id: 'local2p', label: 'LOCAL 2P' },
      { id: 'online', label: 'ONLINE 1V1' },
    ];
    for (const m of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mode-tab ${this.mode === m.id ? 'is-active' : ''}`;
      btn.textContent = m.label;
      btn.addEventListener('click', () => {
        this.cb.onUserGesture();
        if (this.mode === 'online' && m.id !== 'online' && this.room) {
          this.cb.onLeaveRoom();
        }
        this.mode = m.id;
        this.onlineError = '';
        this.renderMenu();
      });
      tabs.appendChild(btn);
    }
    this.menuCard.appendChild(tabs);

    // Online Room Code bar
    if (this.mode === 'online') {
      this.menuCard.appendChild(this.buildOnlineSection());
    }

    // Fighter Select Grid (always shown except before creating/joining online room)
    if (this.mode !== 'online' || this.room) {
      this.menuCard.appendChild(this.buildRosterSection());
    }

    // Footer action row
    this.menuCard.appendChild(this.buildFooterSection());
  }

  private buildOnlineSection(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'online-panel';

    if (!this.room) {
      const row = document.createElement('div');
      row.className = 'online-join-row';

      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = 'cta-btn';
      createBtn.textContent = 'CREATE BARROOM';
      createBtn.addEventListener('click', () => {
        this.cb.onUserGesture();
        this.onlineError = '';
        this.cb.onCreateRoom();
      });

      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 4;
      input.placeholder = 'CODE';
      input.value = this.joinCodeDraft;
      input.className = 'code-input';
      input.addEventListener('input', () => {
        this.joinCodeDraft = normalizeRoomCode(input.value);
        input.value = this.joinCodeDraft;
      });

      const joinBtn = document.createElement('button');
      joinBtn.type = 'button';
      joinBtn.className = 'secondary-btn';
      joinBtn.textContent = 'JOIN';
      joinBtn.addEventListener('click', () => {
        this.cb.onUserGesture();
        this.onlineError = '';
        this.cb.onJoinRoom(this.joinCodeDraft);
      });

      row.append(createBtn, input, joinBtn);
      wrap.appendChild(row);
    } else {
      const bar = document.createElement('div');
      bar.className = 'room-live-bar';

      const codeBadge = document.createElement('div');
      codeBadge.className = 'room-code-badge';
      codeBadge.innerHTML = `<span>ROOM</span><strong>${this.room.code}</strong>`;

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'pill-btn';
      copyBtn.textContent = 'COPY LINK';
      copyBtn.addEventListener('click', () => {
        const inviteUrl = `${window.location.origin}/?room=${this.room!.code}`;
        void navigator.clipboard?.writeText(inviteUrl);
        copyBtn.textContent = 'COPIED!';
        window.setTimeout(() => {
          copyBtn.textContent = 'COPY LINK';
        }, 1400);
      });

      const rtt = document.createElement('span');
      rtt.className = 'rtt-badge';
      rtt.textContent = this.rttMs !== null ? `${this.rttMs} ms` : '-- ms';

      const leaveBtn = document.createElement('button');
      leaveBtn.type = 'button';
      leaveBtn.className = 'pill-btn';
      leaveBtn.textContent = 'LEAVE';
      leaveBtn.addEventListener('click', () => this.cb.onLeaveRoom());

      bar.append(codeBadge, copyBtn, rtt, leaveBtn);
      wrap.appendChild(bar);

      const slots = document.createElement('div');
      slots.className = 'room-slots';
      for (const s of [0, 1] as const) {
        const connected = this.room.connected[s];
        const ready = this.room.ready[s];
        const fighter = getFighterDef(this.room.fighters[s]);
        const isMe = this.onlineRole === s;
        const el = document.createElement('div');
        el.className = `room-slot ${ready ? 'is-ready' : ''}`;
        el.textContent = `P${s + 1}${isMe ? ' (YOU)' : ''}: ${
          connected ? `${fighter.name} ${ready ? '✓ READY' : 'picking...'}` : 'Waiting for buddy...'
        }`;
        slots.appendChild(el);
      }
      wrap.appendChild(slots);
    }

    const note = document.createElement('div');
    note.className = this.onlineError ? 'status-note is-error' : 'status-note';
    note.textContent = this.onlineError || this.onlineStatus;
    wrap.appendChild(note);

    return wrap;
  }

  private buildRosterSection(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'roster-wrap';

    // Slot selector for CPU & Local 2P
    if (this.mode !== 'online') {
      const slotRow = document.createElement('div');
      slotRow.className = 'slot-toggle-row';

      const p1Def = getFighterDef(this.p1Choice);
      const p2Def = getFighterDef(this.p2Choice);

      const b1 = document.createElement('button');
      b1.type = 'button';
      b1.className = `slot-chip p1 ${this.pickingSlot === 0 ? 'is-active' : ''}`;
      b1.textContent = `P1: ${p1Def.name}`;
      b1.addEventListener('click', () => {
        this.pickingSlot = 0;
        this.renderMenu();
      });

      const b2 = document.createElement('button');
      b2.type = 'button';
      b2.className = `slot-chip p2 ${this.pickingSlot === 1 ? 'is-active' : ''}`;
      b2.textContent = `${this.mode === 'cpu' ? 'CPU' : 'P2'}: ${p2Def.name}`;
      b2.addEventListener('click', () => {
        this.pickingSlot = 1;
        this.renderMenu();
      });

      slotRow.append(b1, b2);

      if (this.mode === 'cpu') {
        const diffWrap = document.createElement('div');
        diffWrap.className = 'diff-pills';
        for (const d of ['tipsy', 'buzzed', 'blackout'] as const) {
          const db = document.createElement('button');
          db.type = 'button';
          db.className = `diff-pill ${this.difficulty === d ? 'is-active' : ''}`;
          db.textContent = d.toUpperCase();
          db.addEventListener('click', () => {
            this.difficulty = d;
            this.renderMenu();
          });
          diffWrap.appendChild(db);
        }
        slotRow.appendChild(diffWrap);
      }

      wrap.appendChild(slotRow);
    }

    // 5-fighter roster grid
    const grid = document.createElement('div');
    grid.className = 'fighter-grid';

    const activeP1 = this.room ? this.room.fighters[0] : this.p1Choice;
    const activeP2 = this.room ? this.room.fighters[1] : this.p2Choice;

    for (const f of FIGHTER_ROSTER) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isP1 = activeP1 === f.id;
      const isP2 = activeP2 === f.id;
      btn.className = `fighter-card ${isP1 ? 'sel-p1' : ''} ${isP2 ? 'sel-p2' : ''}`;

      const avatarHtml = f.headUrl
        ? `<img src="${f.headUrl}" alt="${f.name}" draggable="false" />`
        : `<span class="ape-emoji">🦍</span>`;

      btn.innerHTML = `
        <div class="fighter-avatar">${avatarHtml}</div>
        <div class="fighter-name">${f.name}</div>
        <div class="fighter-role">${f.title}</div>
      `;

      btn.addEventListener('click', () => {
        this.cb.onUserGesture();
        if (this.mode === 'online' && this.room) {
          this.cb.onOnlineSelectFighter(f.id);
        } else {
          if (this.pickingSlot === 0) this.p1Choice = f.id;
          else this.p2Choice = f.id;
          this.cb.onPreviewSelect(this.p1Choice, this.p2Choice);
          this.renderMenu();
        }
      });

      grid.appendChild(btn);
    }
    wrap.appendChild(grid);

    // Highlighted fighter moveset readout
    const inspectId =
      this.mode === 'online' && this.room && this.onlineRole !== null
        ? this.room.fighters[this.onlineRole]
        : this.pickingSlot === 0
          ? this.p1Choice
          : this.p2Choice;
    const info = getFighterDef(inspectId);
    const bio = document.createElement('div');
    bio.className = 'fighter-bio';
    bio.innerHTML = `
      <span><strong>${info.name}</strong> (${info.maxHp} HP) — <em>${info.tagline}</em></span>
      <span class="moves-tag">SPECIAL: <b>${info.specialName}</b> · SUPER: <b>${info.superName}</b></span>
    `;
    wrap.appendChild(bio);

    return wrap;
  }

  private buildFooterSection(): HTMLElement {
    const foot = document.createElement('div');
    foot.className = 'lobby-footer';

    if (this.mode === 'online') {
      if (this.room && this.onlineRole !== null) {
        const myReady = this.room.ready[this.onlineRole];
        const readyBtn = document.createElement('button');
        readyBtn.type = 'button';
        readyBtn.className = myReady ? 'secondary-btn' : 'cta-btn';
        readyBtn.textContent = myReady ? 'CANCEL READY' : 'READY TO BRAWL!';
        readyBtn.addEventListener('click', () => {
          this.cb.onUserGesture();
          this.cb.onOnlineToggleReady();
        });
        foot.appendChild(readyBtn);
      }
    } else {
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'cta-btn';
      startBtn.textContent = this.mode === 'cpu' ? 'FIGHT CPU!' : 'START LOCAL 2P BRAWL!';
      startBtn.addEventListener('click', () => {
        this.cb.onUserGesture();
        this.cb.onStartLocal(this.mode === 'cpu' ? 'cpu' : 'local2p', this.p1Choice, this.p2Choice, this.difficulty);
      });
      foot.appendChild(startBtn);
    }

    const keysHint = document.createElement('div');
    keysHint.className = 'keys-hint';
    keysHint.textContent =
      this.mode === 'local2p'
        ? 'P1: WASD + F(Jab) G(Heavy) H(Spec) T(Parry) R(Super)  |  P2: Arrows + J/K/L/U/I'
        : 'Desktop: WASD/Arrows + J(Jab) K(Heavy) L(Special) U/Space(Parry) I(Super) · Mobile: Landscape Touch Pad';
    foot.appendChild(keysHint);

    return foot;
  }
}
