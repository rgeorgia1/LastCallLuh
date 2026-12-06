import { getFighterDef } from '../../shared/roster';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  ROUNDS_TO_WIN,
  SIM_HZ,
  type MatchState,
} from '../../shared/types';
import type { AtlasBaker } from './AtlasBaker';

/**
 * Crisp DPR-locked 2D HUD overlay composited ABOVE the WebGL2 post-processing pass
 * so HP bars, trailing damage drain, Hype meters, round bottles, timer, combo counters,
 * and giant neon KO stamps remain razor-sharp on mobile and desktop.
 */
export class HudRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly trailHp: [number, number] = [1, 1];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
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

    // Smooth trailing damage bars (classic arcade yellow drain)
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
    this.drawCallouts(ctx, state, time, statusBanner);

    ctx.restore();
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

    // Portrait medallion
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

    // Skewed arcade HP bar frame
    ctx.fillStyle = 'rgba(12, 5, 24, 0.86)';
    ctx.beginPath();
    ctx.roundRect(barX - 3, barY - 3, barW + 6, barH + 6, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Trailing damage bar
    const trailW = barW * trail;
    ctx.fillStyle = '#ffbe2e';
    ctx.fillRect(isLeft ? barX + (barW - trailW) : barX, barY, trailW, barH);

    // Live HP fill (drains toward center like Street Fighter!)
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

    // Gloss highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(barX, barY, barW, 5);

    // Fighter name & round win bottles
    ctx.font = '900 14px system-ui, sans-serif';
    ctx.fillStyle = '#f8f2ff';
    ctx.textAlign = isLeft ? 'left' : 'right';
    ctx.fillText(def.name.toUpperCase(), isLeft ? barX + 2 : barX + barW - 2, barY + barH + 17);

    // Round win neon bottle pills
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

    // Hype / BAC Super Meter (bottom-aligned below top HUD so mobile touch pads stay unobstructed)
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

    // Active Combo Counter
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
        state.phaseTicks > 24
          ? state.suddenDeath
            ? 'DRINK-OFF!'
            : `ROUND ${state.round}`
          : 'LAST CALL!';
      const col = state.phaseTicks > 24 ? '#00f6ff' : '#ff2a85';
      this.drawNeonBanner(ctx, text, cx, cy, 56, col, -0.04);
    } else if (state.superFreezeSlot !== null) {
      const f = state.fighters[state.superFreezeSlot];
      const def = getFighterDef(f.id);
      this.drawNeonBanner(ctx, def.superName.toUpperCase() + '!', cx, cy - 20, 42, '#ffbe2e', -0.05);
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
      ctx.roundRect(cx - 180, ARENA_HEIGHT - 64, 360, 36, 10);
      ctx.fill();
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillStyle = '#e8fbff';
      ctx.fillText(statusBanner, cx, ARENA_HEIGHT - 46);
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
