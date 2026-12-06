import { ARENA_HEIGHT, ARENA_WIDTH, FLOOR_SCREEN_Y, type MatchState } from '../../shared/types';

export interface ShockwaveFx {
  x: number; // Normalized screen UV [0..1]
  y: number;
  age: number; // Seconds elapsed
  duration: number;
  strength: number;
}

/**
 * Dynamic 2.5D fighting camera: smoothly tracks both fighters, zooms in during
 * tight brawls / Supers / KO slow-mo, drives damped hit-shake, and manages
 * radial impact shockwaves & chromatic aberration bursts.
 */
export class Camera25D {
  public x = ARENA_WIDTH * 0.5;
  public y = ARENA_HEIGHT * 0.52;
  public zoom = 1.02;
  public shakeX = 0;
  public shakeY = 0;
  public chromatic = 0;
  public flashAlpha = 0;
  public flashRgb: [number, number, number] = [1, 0.2, 0.55];

  private shakeTrauma = 0;
  private shakePhase = 0;
  private readonly shockwaves: ShockwaveFx[] = [];

  public reset(): void {
    this.x = ARENA_WIDTH * 0.5;
    this.y = ARENA_HEIGHT * 0.52;
    this.zoom = 1.02;
    this.shakeX = 0;
    this.shakeY = 0;
    this.shakeTrauma = 0;
    this.chromatic = 0;
    this.flashAlpha = 0;
    this.shockwaves.length = 0;
  }

  public addImpact(
    worldX: number,
    worldY: number,
    shake: number,
    chromatic: number,
    shockStrength: number,
    flashRgb?: [number, number, number],
  ): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + shake);
    this.chromatic = Math.min(1, Math.max(this.chromatic, chromatic));
    if (flashRgb) {
      this.flashRgb = flashRgb;
      this.flashAlpha = Math.max(this.flashAlpha, Math.min(0.45, shake * 0.55));
    }
    if (shockStrength > 0.01) {
      const uv = this.worldToScreenUv(worldX, worldY);
      if (this.shockwaves.length >= 3) {
        this.shockwaves.shift();
      }
      this.shockwaves.push({
        x: uv.u,
        y: uv.v,
        age: 0,
        duration: 0.34,
        strength: shockStrength,
      });
    }
  }

  public getShockwaves(): readonly ShockwaveFx[] {
    return this.shockwaves;
  }

  public update(state: MatchState, dt: number): void {
    const f0 = state.fighters[0];
    const f1 = state.fighters[1];

    let targetX = (f0.x + f1.x) * 0.5;
    let targetY = ARENA_HEIGHT * 0.53 - Math.max(f0.y, f1.y) * 0.16;
    const span = Math.abs(f1.x - f0.x);

    // Classic dynamic arcade fighter zoom: tighter up close, wider at full screen
    let targetZoom = 1.18 - Math.min(1, Math.max(0, (span - 170) / 520)) * 0.22;

    if (state.superFreezeSlot !== null) {
      const focus = state.fighters[state.superFreezeSlot];
      targetX = focus.x;
      targetY = FLOOR_SCREEN_Y - focus.y - 86;
      targetZoom = 1.32;
    } else if (state.phase === 'ko_slowmo') {
      const loser = f0.hp <= 0 ? f0 : f1.hp <= 0 ? f1 : f0;
      targetX = loser.x;
      targetY = FLOOR_SCREEN_Y - loser.y - 78;
      targetZoom = 1.28;
    }

    // Keep camera framed inside dive-bar arena walls
    const halfVisibleW = (ARENA_WIDTH * 0.5) / targetZoom;
    const minX = Math.max(120, halfVisibleW - 40);
    const maxX = Math.min(ARENA_WIDTH - 120, ARENA_WIDTH - halfVisibleW + 40);
    if (minX <= maxX) {
      targetX = Math.max(minX, Math.min(maxX, targetX));
    } else {
      targetX = ARENA_WIDTH * 0.5;
    }

    const lerpRate = 1 - Math.exp(-8.5 * dt);
    this.x += (targetX - this.x) * lerpRate;
    this.y += (targetY - this.y) * lerpRate;
    this.zoom += (targetZoom - this.zoom) * (1 - Math.exp(-6.5 * dt));

    // Trauma shake decay
    if (this.shakeTrauma > 0.001) {
      this.shakePhase += dt * 74;
      const amp = this.shakeTrauma * this.shakeTrauma * 18;
      this.shakeX = Math.sin(this.shakePhase * 1.3) * amp;
      this.shakeY = Math.cos(this.shakePhase * 1.7) * amp * 0.72;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.8);
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }

    this.chromatic = Math.max(0, this.chromatic - dt * 3.8);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.6);

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i]!;
      sw.age += dt;
      if (sw.age >= sw.duration) {
        this.shockwaves.splice(i, 1);
      }
    }
  }

  public worldToScreenUv(worldX: number, worldY: number): { u: number; v: number } {
    const sx = (worldX - this.x) * this.zoom + ARENA_WIDTH * 0.5;
    const sy = (FLOOR_SCREEN_Y - worldY - this.y) * this.zoom + ARENA_HEIGHT * 0.5;
    return {
      u: Math.max(0, Math.min(1, sx / ARENA_WIDTH)),
      v: Math.max(0, Math.min(1, 1 - sy / ARENA_HEIGHT)),
    };
  }
}
