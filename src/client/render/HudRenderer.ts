import { getFighterDef } from '../../shared/roster';
import { getStageDef } from '../../shared/stages';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  FLOOR_SCREEN_Y,
  ROUNDS_TO_WIN,
  SIM_HZ,
  type MatchState,
} from '../../shared/types';
import type { AtlasBaker } from './AtlasBaker';

interface FloatingCallout {
  text: string;
  x: number;
  y: number;
  color: string;
  age: number;
  duration: number;
  scale: number;
}

/**
 * Crisp DPR-locked Arcade HUD overlay composited ABOVE WebGL2 post-processing:
 * - Animated diagonal VS Splash Screen before Round 1
 * - Guilty Gear / MvC diagonal Super Cut-In Portrait & speedlines
 * - Floating comic impact callouts ("COUNTER!", "PARRY!", "WALL BOUNCE!", "COLLAR TOSS!")
 * - HP bars with trailing yellow drain, round pips, Hype meters, timer, and KO stamps
 */
export class HudRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly trailHp: [number, number] = [1, 1];
  private readonly callouts: FloatingCallout[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  public spawnCallout(
    text: string,
    worldX: number,
    worldY: number,
    color = '#ffbe2e',
    scale = 1,
  ): void {
    if (this.callouts.length >= 8) this.callouts.shift();
    this.callouts.push({
      text,
      x: Math.max(120, Math.min(ARENA_WIDTH - 120, worldX)),
      y: Math.max(120, Math.min(FLOOR_SCREEN_Y - 30, FLOOR_SCREEN_Y - worldY - 40)),
      color,
      age: 0,
      duration: 0.72,
      scale,
    });
  }

  public clearCallouts(): void {
    this.callouts.length = 0;
  }

  public resize(cssW: number, cssH: number, dpr: number): void {
    const capped = Math.min(dpr, 2);
    const pw = Math.max(2, Math.floor(cssW * capped));
    const ph = Math.max(2, Math.floor(cssH * capped));
    if (this.canvas.width === pw && this.canvas.height === ph) return;
    this.canvas.width = pw;
    this.canvas.height = ph;
  }

  public render(
    state: MatchState,
    atlas: AtlasBaker,
    dt: number,
    time: number,
    statusBanner: string | null,
  ): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.scale(w / ARENA_WIDTH, h / ARENA_HEIGHT);

    // Update floating comic callouts
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i]!;
      c.age += dt;
      c.y -= dt * 42;
      if (c.age >= c.duration) this.callouts.splice(i, 1);
    }

    // Animated Arcade VS Splash Screen before Round 1!
    if (state.phase === 'vs_splash') {
      this.drawVsSplash(ctx, state, atlas, time);
      ctx.restore();
      return;
    }

    for (let i = 0; i < 2; i++) {
      const f = state.fighters[i]!;
      const pct = Math.max(0, Math.min(1, f.hp / f.maxHp));
      if (this.trailHp[i]! > pct) {
        this.trailHp[i] = Math.max(pct, this.trailHp[i]! - dt * 0.55);
      } else {
        this.trailHp[i] = pct;
      }
    }

    this.drawFighterBar(ctx, state, atlas, 0, time);
    this.drawFighterBar(ctx, state, atlas, 1, time);
    this.drawCenterTimer(ctx, state, time);
    this.drawFloatingCallouts(ctx);

    if (state.superFreezeSlot !== null) {
      this.drawSuperCutIn(ctx, state, atlas, time);
    } else {
      this.drawCallouts(ctx, state, time, statusBanner);
    }

    ctx.restore();
  }

  private drawVsSplash(
    ctx: CanvasRenderingContext2D,
    state: MatchState,
    atlas: AtlasBaker,
    time: number,
  ): void {
    const p1 = getFighterDef(state.fighters[0].id);
    const p2 = getFighterDef(state.fighters[1].id);
    const stage = getStageDef(state.stageId);
    const progress = 1 - Math.max(0, Math.min(1, state.phaseTicks / 66));
    const slide = Math.min(1, progress * 3.8);
    const easeOut = 1 - Math.pow(1 - slide, 3);

    // Dark translucent backdrop
    ctx.fillStyle = 'rgba(7, 2, 18, 0.86)';
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Diagonal left cyan wedge (P1)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ARENA_WIDTH * 0.55, 0);
    ctx.lineTo(ARENA_WIDTH * 0.43, ARENA_HEIGHT);
    ctx.lineTo(0, ARENA_HEIGHT);
    ctx.closePath();
    const g1 = ctx.createLinearGradient(0, 0, ARENA_WIDTH * 0.5, ARENA_HEIGHT);
    g1.addColorStop(0, 'rgba(0, 185, 255, 0.34)');
    g1.addColorStop(1, 'rgba(12, 6, 36, 0.92)');
    ctx.fillStyle = g1;
    ctx.fill();
    ctx.restore();

    // Diagonal right magenta wedge (P2)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ARENA_WIDTH * 0.57, 0);
    ctx.lineTo(ARENA_WIDTH, 0);
    ctx.lineTo(ARENA_WIDTH, ARENA_HEIGHT);
    ctx.lineTo(ARENA_WIDTH * 0.45, ARENA_HEIGHT);
    ctx.closePath();
    const g2 = ctx.createLinearGradient(ARENA_WIDTH * 0.5, 0, ARENA_WIDTH, ARENA_HEIGHT);
    g2.addColorStop(0, 'rgba(255, 42, 133, 0.36)');
    g2.addColorStop(1, 'rgba(18, 5, 32, 0.92)');
    ctx.fillStyle = g2;
    ctx.fill();
    ctx.restore();

    // Glowing slash divider
    ctx.strokeStyle = '#ffbe2e';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(ARENA_WIDTH * 0.56, -10);
    ctx.lineTo(ARENA_WIDTH * 0.44, ARENA_HEIGHT + 10);
    ctx.stroke();

    // Sliding giant portraits
    const r1 = atlas.regions[atlas.getHeadKey(p1.id)];
    const r2 = atlas.regions[atlas.getHeadKey(p2.id)];
    const p1X = -160 + easeOut * 375;
    const p2X = ARENA_WIDTH + 160 - easeOut * 375;

    ctx.drawImage(atlas.diffuseCanvas, r1.x, r1.y, r1.w, r1.h, p1X - 115, 118, 230, 230);
    ctx.save();
    ctx.translate(p2X, 233);
    ctx.scale(-1, 1);
    ctx.drawImage(atlas.diffuseCanvas, r2.x, r2.y, r2.w, r2.h, -115, -115, 230, 230);
    ctx.restore();

    // Names & titles
    ctx.textAlign = 'center';
    this.drawNeonBanner(ctx, p1.name.toUpperCase(), p1X, 382, 34, '#00f6ff', -0.04);
    this.drawNeonBanner(ctx, p2.name.toUpperCase(), p2X, 382, 34, '#ff2a85', 0.04);

    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillStyle = '#bfefff';
    ctx.fillText(p1.title.toUpperCase(), p1X, 412);
    ctx.fillStyle = '#ffb5d8';
    ctx.fillText(p2.title.toUpperCase(), p2X, 412);

    // Center pulsing VS emblem
    const pulse = 1 + Math.sin(time * 22) * 0.06;
    ctx.save();
    ctx.translate(ARENA_WIDTH * 0.5, 250);
    ctx.scale(pulse, pulse);
    this.drawNeonBanner(ctx, 'VS', 0, 0, 74, '#ffbe2e', -0.1);
    ctx.restore();

    // Stage plaque at bottom
    ctx.fillStyle = 'rgba(10, 4, 22, 0.9)';
    ctx.beginPath();
    ctx.roundRect(ARENA_WIDTH * 0.5 - 210, 456, 420, 48, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 246, 255, 0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = '900 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`STAGE: ${stage.name.toUpperCase()}`, ARENA_WIDTH * 0.5, 476);
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillStyle = '#ffbe2e';
    ctx.fillText(`♪ ${stage.musicTrackTitle.toUpperCase()} · ${stage.bpm} BPM`, ARENA_WIDTH * 0.5, 494);
  }

  private drawSuperCutIn(
    ctx: CanvasRenderingContext2D,
    state: MatchState,
    atlas: AtlasBaker,
    time: number,
  ): void {
    const slot = state.superFreezeSlot!;
    const f = state.fighters[slot];
    const def = getFighterDef(f.id);
    const isLeft = slot === 0;
    const accent = isLeft ? '#00f6ff' : '#ff2a85';

    // Diagonal comic cut-in band across center screen!
    ctx.save();
    ctx.translate(ARENA_WIDTH * 0.5, ARENA_HEIGHT * 0.45);
    ctx.rotate(isLeft ? -0.08 : 0.08);

    ctx.fillStyle = 'rgba(10, 3, 24, 0.92)';
    ctx.fillRect(-580, -82, 1160, 164);

    // Animated comic speedlines streaking horizontally
    ctx.fillStyle = isLeft ? 'rgba(0, 246, 255, 0.35)' : 'rgba(255, 42, 133, 0.35)';
    for (let i = 0; i < 14; i++) {
      const sy = -72 + i * 11;
      const sx = (((time * 1800 + i * 173) % 1100) - 550) * (isLeft ? 1 : -1);
      ctx.fillRect(sx, sy, 180, 3);
    }

    // Thick glowing neon border bars
    ctx.fillStyle = accent;
    ctx.fillRect(-580, -86, 1160, 7);
    ctx.fillRect(-580, 79, 1160, 7);

    // Massive comic close-up portrait of the buddy's face!
    const reg = atlas.regions[atlas.getHeadKey(f.id)];
    const px = isLeft ? -235 : 235;
    ctx.save();
    ctx.translate(px, 0);
    if (!isLeft) ctx.scale(-1, 1);
    ctx.drawImage(atlas.diffuseCanvas, reg.x, reg.y, reg.w, reg.h, -108, -108, 216, 216);
    ctx.restore();

    // Super move title & fighter callout
    ctx.textAlign = isLeft ? 'left' : 'right';
    const tx = isLeft ? -95 : 95;
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${def.name.toUpperCase()} — 100% HYPE SUPER`, tx, -26);

    ctx.font = '900 44px system-ui, sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#120520';
    ctx.strokeText(def.superName.toUpperCase() + '!', tx, 24);
    ctx.fillStyle = '#ffbe2e';
    ctx.fillText(def.superName.toUpperCase() + '!', tx, 24);

    ctx.restore();
  }

  private drawFloatingCallouts(ctx: CanvasRenderingContext2D): void {
    for (const c of this.callouts) {
      const alpha = Math.max(0, 1 - Math.pow(c.age / c.duration, 2));
      const pop = c.age < 0.08 ? 0.65 + (c.age / 0.08) * 0.55 : 1.0;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(c.x, c.y);
      ctx.scale(pop * c.scale, pop * c.scale);
      ctx.rotate(-0.08);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 22px system-ui, sans-serif';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#120520';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);
      ctx.restore();
    }
  }

  private drawFighterBar(
    ctx: CanvasRenderingContext2D,
    state: MatchState,
    atlas: AtlasBaker,
    slot: 0 | 1,
    time: number,
  ): void {
    const f = state.fighters[slot];
    const def = getFighterDef(f.id);
    const isLeft = slot === 0;
    const pct = Math.max(0, Math.min(1, f.hp / f.maxHp));
    const trail = this.trailHp[slot];

    const portraitX = isLeft ? 48 : ARENA_WIDTH - 48;
    const portraitY = 48;
    const barW = 318;
    const barH = 22;
    const barX = isLeft ? 86 : ARENA_WIDTH - 86 - barW;
    const barY = 26;

    ctx.save();
    ctx.beginPath();
    ctx.arc(portraitX, portraitY, 30, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(14, 6, 28, 0.9)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = isLeft ? '#00f0ff' : '#ff2a85';
    ctx.stroke();

    const reg = atlas.regions[atlas.getHeadKey(f.id)];
    ctx.drawImage(
      atlas.diffuseCanvas,
      reg.x,
      reg.y,
      reg.w,
      reg.h,
      portraitX - 25,
      portraitY - 25,
      50,
      50,
    );
    ctx.restore();

    ctx.fillStyle = 'rgba(12, 5, 24, 0.86)';
    ctx.beginPath();
    ctx.roundRect(barX - 3, barY - 3, barW + 6, barH + 6, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const trailW = barW * trail;
    ctx.fillStyle = '#ffbe2e';
    ctx.fillRect(isLeft ? barX + (barW - trailW) : barX, barY, trailW, barH);

    const hpW = barW * pct;
    const lowHp = pct <= 0.3;
    const grad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
    if (lowHp) {
      grad.addColorStop(0, '#ff1e56');
      grad.addColorStop(1, '#ff7a00');
    } else if (isLeft) {
      grad.addColorStop(0, '#009dff');
      grad.addColorStop(1, '#00f6ff');
    } else {
      grad.addColorStop(0, '#ff2a85');
      grad.addColorStop(1, '#ff7744');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(isLeft ? barX + (barW - hpW) : barX, barY, hpW, barH);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(barX, barY, barW, 5);

    ctx.font = '900 14px system-ui, sans-serif';
    ctx.fillStyle = '#f8f2ff';
    ctx.textAlign = isLeft ? 'left' : 'right';
    ctx.fillText(def.name.toUpperCase(), isLeft ? barX + 2 : barX + barW - 2, barY + barH + 17);

    const wins = state.wins[slot];
    for (let r = 0; r < ROUNDS_TO_WIN; r++) {
      const rx = isLeft ? barX + barW - 14 - r * 20 : barX + 14 + r * 20;
      const ry = barY + barH + 12;
      ctx.beginPath();
      ctx.arc(rx, ry, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = r < wins ? '#ffbe2e' : 'rgba(255, 255, 255, 0.14)';
      ctx.fill();
      ctx.strokeStyle = r < wins ? '#ffffff' : 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    const mW = 216;
    const mH = 11;
    const mX = isLeft ? barX : barX + barW - mW;
    const mY = barY + barH + 26;
    const mPct = Math.max(0, Math.min(1, f.meter / 100));
    const ready = f.meter >= 100;

    ctx.fillStyle = 'rgba(10, 4, 22, 0.85)';
    ctx.beginPath();
    ctx.roundRect(mX - 2, mY - 2, mW + 4, mH + 4, 5);
    ctx.fill();

    ctx.fillStyle = ready
      ? Math.sin(time * 16) > 0
        ? '#00f6ff'
        : '#ff2a85'
      : isLeft
        ? '#35d8ff'
        : '#ff52a8';
    ctx.fillRect(isLeft ? mX : mX + (mW - mW * mPct), mY, mW * mPct, mH);

    if (ready) {
      ctx.font = '900 10px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.fillText('★ SUPER READY!', isLeft ? mX + 4 : mX + mW - 4, mY + 23);
    }

    if (f.comboCount >= 2 && f.comboTimer > 0) {
      ctx.save();
      ctx.font = '900 26px system-ui, sans-serif';
      ctx.fillStyle = '#ffbe2e';
      ctx.strokeStyle = '#140620';
      ctx.lineWidth = 5;
      ctx.textAlign = isLeft ? 'right' : 'left';
      const cx = isLeft ? ARENA_WIDTH - 46 : 46;
      const cy = 148;
      const text = `${f.comboCount} HIT!`;
      ctx.strokeText(text, cx, cy);
      ctx.fillText(text, cx, cy);
      ctx.restore();
    }
  }

  private drawCenterTimer(
    ctx: CanvasRenderingContext2D,
    state: MatchState,
    time: number,
  ): void {
    const cx = ARENA_WIDTH * 0.5;
    const secs = Math.ceil(state.roundTimerTicks / SIM_HZ);
    const label = state.suddenDeath ? 'SD' : String(Math.max(0, secs)).padStart(2, '0');
    const urgent = !state.suddenDeath && secs <= 10;

    ctx.fillStyle = 'rgba(12, 4, 24, 0.9)';
    ctx.beginPath();
    ctx.roundRect(cx - 38, 16, 76, 54, 12);
    ctx.fill();
    ctx.strokeStyle = urgent ? '#ff2a55' : '#ffbe2e';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 32px system-ui, sans-serif';
    ctx.fillStyle = urgent && Math.sin(time * 14) > 0 ? '#ff3a66' : '#fff5d6';
    ctx.fillText(label, cx, 44);

    ctx.font = '800 10px system-ui, sans-serif';
    ctx.fillStyle = '#00f0ff';
    ctx.fillText(state.suddenDeath ? 'DRINK-OFF' : `ROUND ${state.round}`, cx, 82);
  }

  private drawCallouts(
    ctx: CanvasRenderingContext2D,
    state: MatchState,
    time: number,
    statusBanner: string | null,
  ): void {
    const cx = ARENA_WIDTH * 0.5;
    const cy = ARENA_HEIGHT * 0.44;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (state.phase === 'intro') {
      const text =
        state.phaseTicks > 22
          ? state.suddenDeath
            ? 'DRINK-OFF!'
            : `ROUND ${state.round}`
          : 'LAST CALL!';
      const col = state.phaseTicks > 22 ? '#00f6ff' : '#ff2a85';
      this.drawNeonBanner(ctx, text, cx, cy, 56, col, -0.04);
    } else if (state.phase === 'ko_slowmo' || state.phase === 'round_over') {
      const stamp = state.koStamp || 'LAST CALL KO!';
      const pulse = 1 + Math.sin(time * 16) * 0.04;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pulse, pulse);
      this.drawNeonBanner(ctx, stamp, 0, 0, 62, '#ff2a85', -0.09);
      ctx.restore();
    } else if (state.phase === 'match_over') {
      const winnerSlot = state.wins[0] >= ROUNDS_TO_WIN ? 0 : 1;
      const winner = getFighterDef(state.fighters[winnerSlot].id);
      this.drawNeonBanner(ctx, `${winner.name.toUpperCase()} WINS!`, cx, cy - 28, 52, '#39ff9e', -0.04);
    }

    if (statusBanner) {
      ctx.fillStyle = 'rgba(10, 4, 20, 0.84)';
      ctx.beginPath();
      ctx.roundRect(cx - 180, ARENA_HEIGHT - 110, 360, 36, 10);
      ctx.fill();
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillStyle = '#e8fbff';
      ctx.fillText(statusBanner, cx, ARENA_HEIGHT - 92);
    }
  }

  private drawNeonBanner(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    tilt: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.font = `900 ${size}px system-ui, sans-serif`;
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#120520';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(text, 0, 0);
    ctx.restore();
  }
}
