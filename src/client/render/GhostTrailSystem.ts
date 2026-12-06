import type { RigDrawCommand } from './FighterRig';

export interface GhostSnapshot {
  commands: RigDrawCommand[];
  life: number;
  maxLife: number;
  tint: [number, number, number];
}

const MAX_GHOSTS = 18;

/**
 * Arcade afterimage ghost trail system (Street Fighter Alpha / Guilty Gear style)
 * trailing behind fighters during Dashes, Backdashes, Specials, and Supers.
 */
export class GhostTrailSystem {
  public readonly ghosts: GhostSnapshot[] = [];

  public spawn(commands: readonly RigDrawCommand[], tint: [number, number, number], duration = 0.22): void {
    if (this.ghosts.length >= MAX_GHOSTS) {
      this.ghosts.shift();
    }
    // Keep only main silhouette parts (skip glow/fx overlays)
    const stripped: RigDrawCommand[] = [];
    for (const c of commands) {
      if (c.key === 'softGlow' || c.key === 'fistSwing' || c.key === 'dizzyStar') continue;
      stripped.push({
        ...c,
        zDepth: c.zDepth - 0.18,
        r: tint[0],
        g: tint[1],
        b: tint[2],
        a: 0.55,
        hitFlash: 0,
        sickMix: 0,
        emissive: 0.85,
        zapPulse: 0,
      });
    }
    this.ghosts.push({
      commands: stripped,
      life: duration,
      maxLife: duration,
      tint,
    });
  }

  public update(dt: number): void {
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i]!;
      g.life -= dt;
      if (g.life <= 0) {
        this.ghosts.splice(i, 1);
      }
    }
  }

  public clear(): void {
    this.ghosts.length = 0;
  }
}
