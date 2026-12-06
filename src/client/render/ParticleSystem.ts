import { ARENA_WIDTH, FLOOR_SCREEN_Y } from '../../shared/types';

export type ParticleKind = 'spark' | 'glass' | 'fizz' | 'dust' | 'vomit' | 'ambient';

export interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
  rotation: number;
  vRot: number;
  emissive: number;
}

const POOL_SIZE = 320;

/**
 * Fixed-size zero-GC particle pool (320 slots) feeding directly into the WebGL2
 * quad batch so sparks, glass shards, fizz, and KO vomit glow with real GPU bloom.
 */
export class ParticleSystem {
  public readonly particles: Particle[] = [];
  private cursor = 0;

  constructor() {
    for (let i = 0; i < POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        kind: 'spark',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 6,
        life: 0,
        maxLife: 1,
        r: 1,
        g: 1,
        b: 1,
        rotation: 0,
        vRot: 0,
        emissive: 1,
      });
    }
    this.seedAmbientDust();
  }

  private seedAmbientDust(): void {
    for (let i = 0; i < 24; i++) {
      const p = this.alloc();
      p.kind = 'ambient';
      p.x = Math.random() * ARENA_WIDTH;
      p.y = 40 + Math.random() * 360;
      p.vx = -8 - Math.random() * 14;
      p.vy = Math.sin(i) * 4;
      p.size = 3 + Math.random() * 4;
      p.life = 999;
      p.maxLife = 999;
      p.r = 1;
      p.g = 0.85;
      p.b = 0.65;
      p.rotation = 0;
      p.vRot = 0;
      p.emissive = 0.3;
    }
  }

  private alloc(): Particle {
    for (let i = 0; i < POOL_SIZE; i++) {
      const idx = (this.cursor + i) % POOL_SIZE;
      const p = this.particles[idx]!;
      if (!p.active) {
        this.cursor = (idx + 1) % POOL_SIZE;
        p.active = true;
        return p;
      }
    }
    // Overwrite oldest non-ambient slot
    for (let i = 0; i < POOL_SIZE; i++) {
      const idx = (this.cursor + i) % POOL_SIZE;
      const p = this.particles[idx]!;
      if (p.kind !== 'ambient') {
        this.cursor = (idx + 1) % POOL_SIZE;
        p.active = true;
        return p;
      }
    }
    const fallback = this.particles[0]!;
    fallback.active = true;
    return fallback;
  }

  public spawnHitSparks(
    worldX: number,
    worldY: number,
    rgb: [number, number, number],
    count: number,
    speed = 320,
  ): void {
    const sy = FLOOR_SCREEN_Y - worldY;
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      p.kind = 'spark';
      p.x = worldX;
      p.y = sy;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - 60;
      p.size = 5 + Math.random() * 9;
      p.life = 0.22 + Math.random() * 0.25;
      p.maxLife = p.life;
      p.r = rgb[0];
      p.g = rgb[1];
      p.b = rgb[2];
      p.rotation = ang;
      p.vRot = (Math.random() - 0.5) * 8;
      p.emissive = 1.6;
    }
  }

  public spawnGlassShatter(worldX: number, worldY: number, count = 20): void {
    const sy = FLOOR_SCREEN_Y - worldY;
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = -Math.PI * (0.1 + Math.random() * 0.8);
      const spd = 140 + Math.random() * 300;
      p.kind = 'glass';
      p.x = worldX + (Math.random() - 0.5) * 18;
      p.y = sy;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - 60;
      p.size = 6 + Math.random() * 8;
      p.life = 0.55 + Math.random() * 0.45;
      p.maxLife = p.life;
      const cyan = i % 3 === 0;
      p.r = cyan ? 0.35 : 0.72;
      p.g = cyan ? 0.98 : 1.0;
      p.b = cyan ? 1.0 : 0.75;
      p.rotation = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 16;
      p.emissive = 1.25;
    }
  }

  public spawnVomitStream(worldX: number, worldY: number, facing: 1 | -1, count = 8): void {
    const sy = FLOOR_SCREEN_Y - worldY;
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.kind = 'vomit';
      p.x = worldX + facing * 12;
      p.y = sy;
      p.vx = facing * (120 + Math.random() * 210) + (Math.random() - 0.5) * 60;
      p.vy = -80 - Math.random() * 140;
      p.size = 7 + Math.random() * 9;
      p.life = 0.55 + Math.random() * 0.4;
      p.maxLife = p.life;
      p.r = 0.42 + Math.random() * 0.25;
      p.g = 0.95;
      p.b = 0.16;
      p.rotation = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 10;
      p.emissive = 1.1;
    }
  }

  public spawnFloorDust(worldX: number, count = 10): void {
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.kind = 'dust';
      p.x = worldX + (Math.random() - 0.5) * 28;
      p.y = FLOOR_SCREEN_Y - 4;
      p.vx = (Math.random() - 0.5) * 180;
      p.vy = -25 - Math.random() * 65;
      p.size = 8 + Math.random() * 10;
      p.life = 0.3 + Math.random() * 0.25;
      p.maxLife = p.life;
      p.r = 0.85;
      p.g = 0.55;
      p.b = 0.95;
      p.rotation = 0;
      p.vRot = 0;
      p.emissive = 0.45;
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;

      if (p.kind === 'ambient') {
        p.x += p.vx * dt;
        p.y += Math.sin(p.x * 0.02 + i) * 6 * dt;
        if (p.x < -12) p.x = ARENA_WIDTH + 12;
        continue;
      }

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;

      if (p.kind === 'glass' || p.kind === 'vomit') {
        p.vy += 840 * dt;
        if (p.y > FLOOR_SCREEN_Y + 4) {
          p.y = FLOOR_SCREEN_Y + 4;
          p.vy = -Math.abs(p.vy) * 0.34;
          p.vx *= 0.65;
        }
      } else if (p.kind === 'spark') {
        p.vx *= 0.92;
        p.vy *= 0.92;
      } else if (p.kind === 'dust') {
        p.vx *= 0.9;
        p.size += 16 * dt;
      }
    }
  }
}
