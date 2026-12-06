import { FIGHTER_ROSTER } from '../../shared/roster';
import type { FighterId } from '../../shared/types';
import { generateNormalMapRGBA, type NormalBakeOptions } from './NormalMapBaker';

export type SpriteKey =
  | 'skyWindow'
  | 'barWall'
  | 'neonLastCall'
  | 'neonColdBeer'
  | 'neonLuhBar'
  | 'jukebox'
  | 'keg'
  | 'barstool'
  | 'torso_jenkins'
  | 'torso_d-rock'
  | 'torso_doinsumfn'
  | 'torso_guyborg'
  | 'torso_ape'
  | 'neck'
  | 'pelvis'
  | 'upperArm'
  | 'forearmFist'
  | 'forearmCyber'
  | 'forearmApe'
  | 'thigh'
  | 'shinBoot'
  | 'shinSneaker'
  | 'shinApe'
  | 'tie'
  | 'head_jenkins'
  | 'head_d-rock'
  | 'head_doinsumfn'
  | 'head_guyborg'
  | 'head_ape'
  | 'proj_hat'
  | 'proj_bottle'
  | 'proj_puddle'
  | 'proj_vomit'
  | 'proj_laser'
  | 'proj_shockwave'
  | 'softGlow'
  | 'glassShard'
  | 'fistSwing'
  | 'dizzyStar'
  | 'crowdPatron'
  | 'crackedGlass';

export interface AtlasRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export const ATLAS_WIDTH = 2048;
export const ATLAS_HEIGHT = 2048;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/**
 * Bakes all dive-bar backdrops, props, 5 unique fighter outfits, articulated
 * 2-bone limb segments, projectiles, and 160x160 buddy heads into ONE 2048x2048
 * diffuse atlas + ONE paired 3D normal/specular atlas (zero per-frame texImage2D stalls).
 */
export class AtlasBaker {
  public readonly diffuseCanvas: HTMLCanvasElement;
  public readonly normalCanvas: HTMLCanvasElement;
  public readonly regions: Record<SpriteKey, AtlasRegion>;
  public version = 1;

  private readonly diffCtx: CanvasRenderingContext2D;
  private readonly normCtx: CanvasRenderingContext2D;
  private readonly onDirty?: () => void;

  constructor(onDirty?: () => void) {
    this.onDirty = onDirty;
    [this.diffuseCanvas, this.diffCtx] = makeCanvas(ATLAS_WIDTH, ATLAS_HEIGHT);
    [this.normalCanvas, this.normCtx] = makeCanvas(ATLAS_WIDTH, ATLAS_HEIGHT);

    this.normCtx.fillStyle = 'rgb(128, 128, 255)';
    this.normCtx.fillRect(0, 0, ATLAS_WIDTH, ATLAS_HEIGHT);

    this.regions = {} as Record<SpriteKey, AtlasRegion>;
    this.bakeAllSprites();
    this.loadBuddyHeads();
  }

  private pack(
    key: SpriteKey,
    x: number,
    y: number,
    w: number,
    h: number,
    drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    normalOpts?: Partial<NormalBakeOptions>,
  ): void {
    const [tmp, tCtx] = makeCanvas(w, h);
    drawFn(tCtx, w, h);

    this.diffCtx.clearRect(x, y, w, h);
    this.diffCtx.drawImage(tmp, x, y);

    const imgData = tCtx.getImageData(0, 0, w, h);
    const normBytes = generateNormalMapRGBA(imgData.data, w, h, normalOpts);
    const normImg = new ImageData(new Uint8ClampedArray(normBytes), w, h);
    this.normCtx.putImageData(normImg, x, y);

    this.regions[key] = {
      x,
      y,
      w,
      h,
      u0: (x + 0.5) / ATLAS_WIDTH,
      v0: (y + 0.5) / ATLAS_HEIGHT,
      u1: (x + w - 0.5) / ATLAS_WIDTH,
      v1: (y + h - 0.5) / ATLAS_HEIGHT,
    };
  }

  private bakeAllSprites(): void {
    // Row 1: Wide backdrops (y = 4..440)
    this.pack('skyWindow', 4, 4, 960, 260, (ctx, w, h) => this.drawSkyWindow(ctx, w, h), {
      detailStrength: 0.2,
      bevelStrength: 0.0,
      domeStrength: 0.0,
      baseSpecular: 0.05,
    });

    this.pack('barWall', 972, 4, 1068, 430, (ctx, w, h) => this.drawBarWall(ctx, w, h), {
      detailStrength: 2.2,
      bevelStrength: 0.4,
      domeStrength: 0.05,
      baseSpecular: 0.22,
    });

    // Row 2: Neon signs & bar props (y = 272..560)
    this.pack(
      'neonLastCall',
      4,
      272,
      240,
      96,
      (ctx, w, h) => this.drawNeonSign(ctx, w, h, 'LAST CALL', '2AM BRAWL', '#ff2a85', '#ffbe2e'),
      { detailStrength: 1.4, bevelStrength: 1.6, domeStrength: 0.2, baseSpecular: 0.8 },
    );
    this.pack(
      'neonColdBeer',
      252,
      272,
      180,
      96,
      (ctx, w, h) => this.drawNeonSign(ctx, w, h, 'COLD', 'BEER', '#00f0ff', '#ff2a85'),
      { detailStrength: 1.4, bevelStrength: 1.6, domeStrength: 0.2, baseSpecular: 0.8 },
    );
    this.pack(
      'neonLuhBar',
      440,
      272,
      180,
      96,
      (ctx, w, h) => this.drawNeonSign(ctx, w, h, 'LUH', 'BAR', '#39ff9e', '#ff2a85'),
      { detailStrength: 1.4, bevelStrength: 1.6, domeStrength: 0.2, baseSpecular: 0.8 },
    );
    this.pack('jukebox', 630, 272, 160, 224, (ctx, w, h) => this.drawJukebox(ctx, w, h), {
      detailStrength: 1.7,
      bevelStrength: 2.4,
      domeStrength: 0.45,
      baseSpecular: 0.72,
    });
    this.pack('keg', 798, 272, 112, 128, (ctx, w, h) => this.drawKeg(ctx, w, h), {
      detailStrength: 1.5,
      bevelStrength: 2.6,
      domeStrength: 0.65,
      baseSpecular: 0.82,
    });
    this.pack('barstool', 798, 408, 112, 136, (ctx, w, h) => this.drawBarstool(ctx, w, h), {
      detailStrength: 1.4,
      bevelStrength: 2.0,
      domeStrength: 0.35,
      baseSpecular: 0.65,
    });

    // Row 3: 5 Fighter Heads (160x160 each, y = 556..724)
    const headKeys: readonly SpriteKey[] = [
      'head_jenkins',
      'head_d-rock',
      'head_doinsumfn',
      'head_guyborg',
      'head_ape',
    ];
    for (let i = 0; i < headKeys.length; i++) {
      const key = headKeys[i]!;
      const x = 8 + i * 168;
      this.pack(
        key,
        x,
        556,
        160,
        160,
        (ctx, w, h) => {
          if (key === 'head_ape') this.drawApeHead(ctx, w, h);
          else this.drawPlaceholderHead(ctx, w, h, i);
        },
        {
          detailStrength: 1.45,
          bevelStrength: 2.6,
          domeStrength: 0.85,
          baseSpecular: 0.38,
        },
      );
    }

    // Row 4: 5 Bespoke Unique Fighter Outfits (128x140 each, y = 736..884)
    const torsoNorm: Partial<NormalBakeOptions> = {
      detailStrength: 1.65,
      bevelStrength: 2.8,
      domeStrength: 0.65,
      baseSpecular: 0.44,
    };
    this.pack('torso_jenkins', 8, 736, 128, 140, (c, w, h) => this.drawTorsoJenkins(c, w, h), torsoNorm);
    this.pack('torso_d-rock', 144, 736, 128, 140, (c, w, h) => this.drawTorsoDRock(c, w, h), torsoNorm);
    this.pack('torso_doinsumfn', 280, 736, 144, 144, (c, w, h) => this.drawTorsoDoinSumfn(c, w, h), torsoNorm);
    this.pack('torso_guyborg', 432, 736, 132, 140, (c, w, h) => this.drawTorsoGuyborg(c, w, h), {
      ...torsoNorm,
      baseSpecular: 0.78,
    });
    this.pack('torso_ape', 572, 736, 136, 140, (c, w, h) => this.drawTorsoApe(c, w, h), torsoNorm);

    // Row 5: Connected Multi-Bone Articulated Limb Segments & Joints (y = 896..1040)
    const limbNorm: Partial<NormalBakeOptions> = {
      detailStrength: 1.4,
      bevelStrength: 2.8,
      domeStrength: 0.72,
      baseSpecular: 0.46,
    };
    this.pack('neck', 8, 896, 48, 48, (c, w, h) => this.drawNeck(c, w, h), limbNorm);
    this.pack('pelvis', 64, 896, 96, 56, (c, w, h) => this.drawPelvis(c, w, h), limbNorm);
    this.pack('upperArm', 168, 896, 48, 76, (c, w, h) => this.drawUpperArm(c, w, h), limbNorm);
    this.pack('forearmFist', 224, 896, 56, 88, (c, w, h) => this.drawForearmFist(c, w, h), limbNorm);
    this.pack('forearmCyber', 288, 896, 56, 88, (c, w, h) => this.drawForearmCyber(c, w, h), {
      ...limbNorm,
      baseSpecular: 0.9,
    });
    this.pack('forearmApe', 352, 896, 62, 92, (c, w, h) => this.drawForearmApe(c, w, h), limbNorm);
    this.pack('thigh', 424, 896, 52, 80, (c, w, h) => this.drawThigh(c, w, h), limbNorm);
    this.pack('shinBoot', 484, 896, 64, 88, (c, w, h) => this.drawShinBoot(c, w, h), limbNorm);
    this.pack('shinSneaker', 556, 896, 64, 88, (c, w, h) => this.drawShinSneaker(c, w, h), limbNorm);
    this.pack('shinApe', 628, 896, 64, 88, (c, w, h) => this.drawShinApe(c, w, h), limbNorm);
    this.pack('tie', 700, 896, 36, 76, (c, w, h) => this.drawTie(c, w, h), {
      detailStrength: 1.1,
      bevelStrength: 1.8,
      domeStrength: 0.3,
      baseSpecular: 0.55,
    });

    // Row 6: Signature Projectiles & FX (y = 1056..1260)
    this.pack('proj_hat', 8, 1056, 96, 64, (ctx, w, h) => this.drawTruckerHat(ctx, w, h), {
      detailStrength: 1.5,
      bevelStrength: 2.4,
      domeStrength: 0.6,
      baseSpecular: 0.45,
    });
    this.pack('proj_bottle', 112, 1056, 56, 96, (ctx, w, h) => this.drawNeonBottle(ctx, w, h), {
      detailStrength: 1.4,
      bevelStrength: 2.6,
      domeStrength: 0.7,
      baseSpecular: 0.95,
    });
    this.pack('proj_puddle', 176, 1056, 160, 48, (ctx, w, h) => this.drawPuddle(ctx, w, h), {
      detailStrength: 1.2,
      bevelStrength: 1.4,
      domeStrength: 0.1,
      baseSpecular: 0.95,
    });
    this.pack('proj_vomit', 344, 1056, 96, 72, (ctx, w, h) => this.drawVomitBlob(ctx, w, h), {
      detailStrength: 1.6,
      bevelStrength: 2.5,
      domeStrength: 0.75,
      baseSpecular: 0.92,
    });
    this.pack('proj_laser', 448, 1056, 320, 64, (ctx, w, h) => this.drawLaserBeam(ctx, w, h), {
      detailStrength: 0.2,
      bevelStrength: 0.5,
      domeStrength: 0.2,
      baseSpecular: 1.0,
    });
    this.pack('proj_shockwave', 776, 1056, 140, 140, (ctx, w, h) => this.drawShockwave(ctx, w, h), {
      detailStrength: 1.0,
      bevelStrength: 1.4,
      domeStrength: 0.4,
      baseSpecular: 1.0,
    });
    this.pack('fistSwing', 924, 1056, 128, 96, (ctx, w, h) => this.drawFistSwing(ctx, w, h), {
      detailStrength: 0.3,
      bevelStrength: 0.5,
      domeStrength: 0.1,
      baseSpecular: 0.9,
    });
    this.pack('softGlow', 1060, 1056, 64, 64, (ctx, w, h) => this.drawSoftGlow(ctx, w, h), {
      detailStrength: 0.0,
      bevelStrength: 0.2,
      domeStrength: 0.2,
      baseSpecular: 0.2,
    });
    this.pack('glassShard', 1132, 1056, 48, 48, (ctx, w, h) => this.drawGlassShard(ctx, w, h), {
      detailStrength: 1.5,
      bevelStrength: 2.2,
      domeStrength: 0.4,
      baseSpecular: 0.95,
    });
    this.pack('dizzyStar', 1188, 1056, 48, 48, (ctx, w, h) => this.drawDizzyStar(ctx, w, h), {
      detailStrength: 0.8,
      bevelStrength: 1.5,
      domeStrength: 0.3,
      baseSpecular: 0.9,
    });
    this.pack('crowdPatron', 1244, 1056, 96, 128, (ctx, w, h) => this.drawCrowdPatron(ctx, w, h), {
      detailStrength: 0.4,
      bevelStrength: 1.4,
      domeStrength: 0.2,
      baseSpecular: 0.25,
    });
    this.pack('crackedGlass', 1348, 1056, 128, 128, (ctx, w, h) => this.drawCrackedGlass(ctx, w, h), {
      detailStrength: 2.0,
      bevelStrength: 0.6,
      domeStrength: 0.1,
      baseSpecular: 1.0,
    });
  }

  private loadBuddyHeads(): void {
    if (typeof window === 'undefined' || typeof Image === 'undefined') return;
    for (const fighter of FIGHTER_ROSTER) {
      if (!fighter.headUrl) continue;
      const key = `head_${fighter.id}` as SpriteKey;
      const region = this.regions[key];
      if (!region) continue;

      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.pack(
          key,
          region.x,
          region.y,
          region.w,
          region.h,
          (ctx, w, h) => {
            ctx.drawImage(img, 0, 0, w, h);
          },
          {
            detailStrength: 1.55,
            bevelStrength: 2.8,
            domeStrength: 0.85,
            baseSpecular: 0.36,
          },
        );
        this.version++;
        this.onDirty?.();
      };
      img.src = fighter.headUrl;
    }
  }

  // --- 5 UNIQUE COMIC-INKED FIGHTER OUTFITS (Matching Buddy Head Line Weight & Cel Shading!) ---

  private inkOutline(ctx: CanvasRenderingContext2D, lineWidth = 4): void {
    ctx.strokeStyle = '#12061c';
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  private drawTorsoJenkins(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Lean graphic dive-bar black tee + open hot-pink/plaid flannel cut-off vest
    ctx.fillStyle = '#181024';
    ctx.beginPath();
    ctx.roundRect(22, 14, w - 44, h - 22, [24, 24, 14, 14]);
    ctx.fill();
    this.inkOutline(ctx, 4.5);

    const drawVestPanel = (x: number, pw: number, rimCol: string): void => {
      ctx.fillStyle = '#e6227a';
      ctx.beginPath();
      ctx.roundRect(x, 14, pw, h - 24, 12);
      ctx.fill();
      ctx.fillStyle = 'rgba(20, 6, 32, 0.42)';
      for (let py = 24; py < h - 16; py += 16) ctx.fillRect(x + 3, py, pw - 6, 5);
      ctx.fillRect(x + pw * 0.42, 16, 5, h - 28);
      // Cel-shaded comic ink outline + neon rim edge
      ctx.beginPath();
      ctx.roundRect(x, 14, pw, h - 24, 12);
      this.inkOutline(ctx, 4);
      ctx.strokeStyle = rimCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x + (rimCol === '#00f6ff' ? 4 : pw - 4), 20);
      ctx.lineTo(x + (rimCol === '#00f6ff' ? 4 : pw - 4), h - 18);
      ctx.stroke();
    };
    drawVestPanel(18, 30, '#00f6ff');
    drawVestPanel(w - 48, 30, '#ff68c0');

    // Neon cyan lightning bolt graphic on black tee chest
    ctx.fillStyle = '#00f6ff';
    ctx.beginPath();
    ctx.moveTo(w * 0.54, 34);
    ctx.lineTo(w * 0.41, 66);
    ctx.lineTo(w * 0.51, 66);
    ctx.lineTo(w * 0.45, 96);
    ctx.lineTo(w * 0.61, 58);
    ctx.lineTo(w * 0.51, 58);
    ctx.closePath();
    ctx.fill();
    this.inkOutline(ctx, 2.5);

    // Studded belt
    ctx.fillStyle = '#130b1c';
    ctx.beginPath();
    ctx.rect(20, h - 26, w - 40, 14);
    ctx.fill();
    this.inkOutline(ctx, 3);
    ctx.fillStyle = '#e8f4ff';
    for (let sx = 28; sx < w - 28; sx += 14) ctx.fillRect(sx, h - 22, 6, 6);
  }

  private drawTorsoDRock(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(16, 14, w - 16, h - 14);
    grad.addColorStop(0, '#223870');
    grad.addColorStop(0.55, '#162047');
    grad.addColorStop(1, '#0e1129');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(18, 14, w - 36, h - 22, [28, 28, 16, 16]);
    ctx.fill();
    this.inkOutline(ctx, 4.5);

    // Popped cyan collar
    ctx.fillStyle = '#00e8ff';
    ctx.beginPath();
    ctx.roundRect(w * 0.3, 6, w * 0.4, 22, 8);
    ctx.fill();
    this.inkOutline(ctx, 3.5);

    // White undershirt V-neck
    ctx.fillStyle = '#f2f0ff';
    ctx.beginPath();
    ctx.moveTo(w * 0.37, 18);
    ctx.lineTo(w * 0.5, 58);
    ctx.lineTo(w * 0.63, 18);
    ctx.closePath();
    ctx.fill();
    this.inkOutline(ctx, 3);

    // Gold chain hanging over chest!
    ctx.strokeStyle = '#12061c';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(w * 0.5, 34, 18, 0.25, Math.PI - 0.25);
    ctx.stroke();
    ctx.strokeStyle = '#ffcb3d';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(w * 0.5, 34, 18, 0.25, Math.PI - 0.25);
    ctx.stroke();

    ctx.fillStyle = '#00f6ff';
    ctx.fillRect(26, 28, 7, h - 54);
    ctx.fillRect(w - 33, 28, 7, h - 54);
    ctx.fillStyle = '#ffbe2e';
    ctx.fillRect(35, 34, 4, h - 60);
    ctx.fillRect(w - 39, 34, 4, h - 60);

    ctx.fillStyle = '#00d2ff';
    ctx.beginPath();
    ctx.rect(20, h - 24, w - 40, 12);
    ctx.fill();
    this.inkOutline(ctx, 3.5);
  }

  private drawTorsoDoinSumfn(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(10, 10, w - 10, h - 10);
    grad.addColorStop(0, '#ff7338');
    grad.addColorStop(0.5, '#cc3a19');
    grad.addColorStop(1, '#6e1915');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(10, 14, w - 20, h - 20, [36, 36, 22, 22]);
    ctx.fill();
    this.inkOutline(ctx, 5);

    ctx.fillStyle = '#241326';
    ctx.beginPath();
    ctx.roundRect(w * 0.29, 14, w * 0.42, h - 28, 12);
    ctx.fill();
    this.inkOutline(ctx, 3.5);
    ctx.fillStyle = '#ffbe2e';
    ctx.fillRect(w * 0.5 - 2, 20, 4, h - 42);

    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(16, 30, 22, 10);
    ctx.fillRect(w - 38, 30, 22, 10);

    ctx.fillStyle = '#1a0c18';
    ctx.beginPath();
    ctx.rect(12, h - 30, w - 24, 18);
    ctx.fill();
    this.inkOutline(ctx, 3.5);
    ctx.fillStyle = '#ffd24c';
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - 20, h - 32, 40, 22, 6);
    ctx.fill();
    this.inkOutline(ctx, 3.5);
    ctx.fillStyle = '#ff2a85';
    ctx.beginPath();
    ctx.arc(w * 0.5, h - 21, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTorsoGuyborg(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(12, 10, w - 12, h - 10);
    grad.addColorStop(0, '#5a7e96');
    grad.addColorStop(0.45, '#25384a');
    grad.addColorStop(1, '#121c29');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(16, 14, w - 32, h - 22, [28, 28, 16, 16]);
    ctx.fill();
    this.inkOutline(ctx, 4.5);

    ctx.fillStyle = '#9ac6d9';
    ctx.beginPath();
    ctx.roundRect(10, 14, 28, 28, 10);
    ctx.roundRect(w - 38, 14, 28, 28, 10);
    ctx.fill();
    this.inkOutline(ctx, 4);

    const core = ctx.createRadialGradient(w * 0.5, 56, 3, w * 0.5, 56, 22);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.45, '#2eff9b');
    core.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(w * 0.5, 56, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#00f6ff';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 16, 56);
    ctx.lineTo(w * 0.5 - 26, 84);
    ctx.lineTo(w * 0.5 - 16, 104);
    ctx.moveTo(w * 0.5 + 16, 56);
    ctx.lineTo(w * 0.5 + 26, 84);
    ctx.lineTo(w * 0.5 + 16, 104);
    ctx.stroke();

    ctx.fillStyle = '#182433';
    ctx.beginPath();
    ctx.rect(18, h - 26, w - 36, 14);
    ctx.fill();
    this.inkOutline(ctx, 3.5);
    ctx.fillStyle = '#2eff9b';
    ctx.fillRect(w * 0.5 - 12, h - 23, 24, 8);
  }

  private drawTorsoApe(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#3b2048';
    ctx.beginPath();
    ctx.roundRect(12, 12, w - 24, h - 18, [34, 34, 26, 26]);
    ctx.fill();
    this.inkOutline(ctx, 5);

    ctx.fillStyle = '#532c66';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, 34, 48, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    const belly = ctx.createRadialGradient(w * 0.5, 76, 8, w * 0.5, 76, 38);
    belly.addColorStop(0, '#b58492');
    belly.addColorStop(1, '#6e455c');
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, 76, 34, 40, 0, 0, Math.PI * 2);
    ctx.fill();
    this.inkOutline(ctx, 3);

    ctx.fillStyle = '#f4eefc';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, 18, 24, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    this.inkOutline(ctx, 3);
  }

  // --- CONNECTED COMIC-INKED MULTI-BONE LIMB SEGMENTS ---

  private drawNeck(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(8, 0, w - 8, 0);
    grad.addColorStop(0, '#f2c8b6');
    grad.addColorStop(0.6, '#d19885');
    grad.addColorStop(1, '#996459');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(10, 4, w - 20, h - 8, 12);
    ctx.fill();
    this.inkOutline(ctx, 3.5);
  }

  private drawPelvis(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(8, 0, w - 8, h);
    grad.addColorStop(0, '#ded6f0');
    grad.addColorStop(0.55, '#a89bc4');
    grad.addColorStop(1, '#685b85');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(8, 6, w - 16, h - 12, [14, 14, 20, 20]);
    ctx.fill();
    this.inkOutline(ctx, 4);
  }

  private drawUpperArm(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(6, 0, w - 6, 0);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.55, '#ccc2e0');
    grad.addColorStop(1, '#7d7099');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(8, 4, w - 16, h - 8, 16);
    ctx.fill();
    this.inkOutline(ctx, 4);
  }

  private drawForearmFist(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const armGrad = ctx.createLinearGradient(10, 0, w - 10, 0);
    armGrad.addColorStop(0, '#f7d3c1');
    armGrad.addColorStop(0.6, '#d9a48f');
    armGrad.addColorStop(1, '#9c6a5b');
    ctx.fillStyle = armGrad;
    ctx.beginPath();
    ctx.roundRect(14, 4, w - 28, h - 34, 13);
    ctx.fill();
    this.inkOutline(ctx, 3.8);

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(11, h - 42, w - 22, 12, 5);
    ctx.fill();
    this.inkOutline(ctx, 3.2);

    ctx.fillStyle = '#ffe0ce';
    ctx.beginPath();
    ctx.roundRect(7, h - 34, w - 14, 30, 12);
    ctx.fill();
    this.inkOutline(ctx, 4);
    ctx.strokeStyle = '#2d122b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(15, h - 18);
    ctx.lineTo(w - 15, h - 18);
    ctx.stroke();
  }

  private drawForearmCyber(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(8, 0, w - 8, 0);
    grad.addColorStop(0, '#d8f4ff');
    grad.addColorStop(0.5, '#6893a8');
    grad.addColorStop(1, '#263f4f');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(12, 4, w - 24, h - 32, 11);
    ctx.fill();
    this.inkOutline(ctx, 4);

    ctx.fillStyle = '#00f6ff';
    ctx.fillRect(12, h - 42, w - 24, 8);

    ctx.fillStyle = '#a4d4e6';
    ctx.beginPath();
    ctx.roundRect(6, h - 35, w - 12, 31, 10);
    ctx.fill();
    this.inkOutline(ctx, 4);
    ctx.fillStyle = '#2eff9b';
    ctx.fillRect(13, h - 24, w - 26, 8);
  }

  private drawForearmApe(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#432452';
    ctx.beginPath();
    ctx.roundRect(10, 4, w - 20, h - 34, 15);
    ctx.fill();
    this.inkOutline(ctx, 4);
    ctx.fillStyle = '#c99282';
    ctx.beginPath();
    ctx.roundRect(6, h - 38, w - 12, 34, 14);
    ctx.fill();
    this.inkOutline(ctx, 4);
  }

  private drawThigh(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(8, 0, w - 8, 0);
    grad.addColorStop(0, '#e8e0f7');
    grad.addColorStop(0.55, '#b2a4cf');
    grad.addColorStop(1, '#6b5e8a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(9, 4, w - 18, h - 8, 16);
    ctx.fill();
    this.inkOutline(ctx, 4);
  }

  private drawShinBoot(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(12, 0, w - 12, 0);
    grad.addColorStop(0, '#ddd4f0');
    grad.addColorStop(0.55, '#a193bd');
    grad.addColorStop(1, '#5e5278');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(16, 4, w - 32, h - 28, 12);
    ctx.fill();
    this.inkOutline(ctx, 3.8);

    ctx.fillStyle = '#1b1126';
    ctx.beginPath();
    ctx.roundRect(12, h - 32, w - 14, 26, [8, 14, 6, 6]);
    ctx.fill();
    this.inkOutline(ctx, 3.8);
    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(14, h - 10, w - 18, 4);
  }

  private drawShinSneaker(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(14, 0, w - 14, 0);
    grad.addColorStop(0, '#dfe5ff');
    grad.addColorStop(0.6, '#96a8db');
    grad.addColorStop(1, '#53628c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(17, 4, w - 34, h - 30, 11);
    ctx.fill();
    this.inkOutline(ctx, 3.8);

    ctx.fillStyle = '#f5f2ff';
    ctx.beginPath();
    ctx.roundRect(12, h - 32, w - 14, 24, [10, 14, 6, 6]);
    ctx.fill();
    this.inkOutline(ctx, 3.8);
    ctx.fillStyle = '#00f6ff';
    ctx.fillRect(14, h - 13, w - 18, 5);
    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(24, h - 26, 14, 6);
  }

  private drawShinApe(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#3f224d';
    ctx.beginPath();
    ctx.roundRect(14, 4, w - 28, h - 28, 14);
    ctx.fill();
    this.inkOutline(ctx, 4);
    ctx.fillStyle = '#c89182';
    ctx.beginPath();
    ctx.roundRect(10, h - 30, w - 14, 24, [10, 14, 8, 8]);
    ctx.fill();
    this.inkOutline(ctx, 4);
  }

  private drawDizzyStar(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.fillStyle = '#ffec4d';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? w * 0.42 : w * 0.18;
      const a = (i * Math.PI) / 5 - Math.PI * 0.5;
      if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    this.inkOutline(ctx, 3);
  }

  private drawCrowdPatron(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Expressive dark neon-rimmed dive-bar patron silhouette cheering in background!
    ctx.fillStyle = '#0e051a';
    ctx.beginPath();
    ctx.arc(w * 0.5, 28, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(22, 46, w - 44, h - 46, [24, 24, 6, 6]);
    ctx.fill();
    // Raised cheering arms silhouette
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0e051a';
    ctx.beginPath();
    ctx.moveTo(28, 60);
    ctx.lineTo(12, 22);
    ctx.moveTo(w - 28, 60);
    ctx.lineTo(w - 12, 22);
    ctx.stroke();
    // Subtle neon rim outline along top edge
    ctx.strokeStyle = 'rgba(0, 246, 255, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(w * 0.5, 28, 18.5, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
  }

  private drawCrackedGlass(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.strokeStyle = 'rgba(220, 252, 255, 0.88)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + 0.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26);
      ctx.lineTo(cx + Math.cos(a + 0.14) * 56, cy + Math.sin(a + 0.14) * 56);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 42, 133, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.stroke();
  }

  // --- EXISTING STAGE, HEAD & PROJECTILE BAKERS ---

  private drawSkyWindow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#070212');
    grad.addColorStop(0.38, '#1f073d');
    grad.addColorStop(0.7, '#6b125d');
    grad.addColorStop(0.92, '#d12974');
    grad.addColorStop(1, '#ff5994');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 60; i++) {
      const sx = (i * 197) % w;
      const sy = (i * 89) % Math.floor(h * 0.55);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(0,240,255,0.6)' : 'rgba(255,220,255,0.55)';
      ctx.fillRect(sx, sy, 2, 2);
    }

    const sunX = w * 0.5;
    const sunY = h * 0.66;
    const sunR = 76;
    const sunGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
    sunGrad.addColorStop(0, '#fff275');
    sunGrad.addColorStop(0.45, '#ff7d3b');
    sunGrad.addColorStop(1, '#ff1f80');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#4c0d4e';
    for (let i = 0; i < 6; i++) {
      const sy = sunY + 12 + i * 11;
      ctx.fillRect(sunX - sunR - 2, sy, sunR * 2 + 4, 2 + i * 0.9);
    }

    ctx.fillStyle = '#120521';
    let bx = 0;
    let idx = 0;
    while (bx < w) {
      const bw = 28 + ((idx * 37) % 44);
      const bh = 28 + ((idx * 53) % 72);
      ctx.fillRect(bx, h - bh, bw - 3, bh);
      ctx.fillStyle = idx % 2 === 0 ? 'rgba(0, 240, 255, 0.35)' : 'rgba(255, 42, 133, 0.35)';
      for (let wy = h - bh + 8; wy < h - 8; wy += 10) {
        for (let wx = bx + 5; wx < bx + bw - 9; wx += 8) {
          if ((wx + wy) % 3 !== 0) ctx.fillRect(wx, wy, 3, 4);
        }
      }
      ctx.fillStyle = '#120521';
      bx += bw;
      idx++;
    }

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.42)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) {
      const gy = h - 38 + i * 7;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
  }

  private drawBarWall(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#201026';
    ctx.fillRect(0, 0, w, h);

    const bw = 42;
    const bh = 18;
    for (let row = 0; row < 16; row++) {
      const y = row * bh;
      const offset = (row % 2) * (bw * 0.5);
      for (let x = -bw; x < w + bw; x += bw) {
        const shade = ((row * 17 + x * 7) % 13) - 6;
        ctx.fillStyle = `rgb(${38 + shade}, ${18 + Math.floor(shade * 0.5)}, ${46 + shade})`;
        ctx.fillRect(x + offset + 1, y + 1, bw - 2, bh - 2);
      }
    }

    const winY = 48;
    const winH = 148;
    const windows = [
      { x: 118, w: 230 },
      { x: w - 348, w: 230 },
    ];
    for (const win of windows) {
      ctx.clearRect(win.x, winY, win.w, winH);
      ctx.strokeStyle = '#331c29';
      ctx.lineWidth = 8;
      ctx.strokeRect(win.x, winY, win.w, winH);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(win.x + win.w * 0.5, winY);
      ctx.lineTo(win.x + win.w * 0.5, winY + winH);
      ctx.moveTo(win.x, winY + winH * 0.55);
      ctx.lineTo(win.x + win.w, winY + winH * 0.55);
      ctx.stroke();
    }

    const counterY = 266;
    ctx.fillStyle = '#1b0d1d';
    ctx.fillRect(0, counterY, w, h - counterY);

    const barX = 368;
    const barW = w - 736;
    ctx.fillStyle = '#150924';
    ctx.fillRect(barX, 118, barW, 160);
    ctx.strokeStyle = '#532d48';
    ctx.lineWidth = 6;
    ctx.strokeRect(barX, 118, barW, 160);

    for (let shelf = 0; shelf < 2; shelf++) {
      const sy = 178 + shelf * 56;
      ctx.fillStyle = shelf === 0 ? 'rgba(0, 240, 255, 0.32)' : 'rgba(255, 42, 133, 0.32)';
      ctx.fillRect(barX + 8, sy, barW - 16, 4);

      const bottleColors = ['#ff2a85', '#00f0ff', '#ffbe2e', '#39ff9e', '#c050ff'];
      for (let bx = barX + 18; bx < barX + barW - 22; bx += 22) {
        const bCol = bottleColors[(bx + shelf) % bottleColors.length]!;
        const bh2 = 26 + ((bx * 3) % 12);
        ctx.fillStyle = bCol;
        ctx.fillRect(bx, sy - bh2, 11, bh2);
        ctx.fillRect(bx + 3, sy - bh2 - 8, 5, 9);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(bx + 2, sy - bh2 + 3, 2, bh2 - 7);
      }
    }

    ctx.fillStyle = '#47222b';
    ctx.fillRect(0, counterY, w, 14);
    ctx.fillStyle = '#733a44';
    ctx.fillRect(0, counterY, w, 3);

    ctx.strokeStyle = '#2d162a';
    ctx.lineWidth = 3;
    for (let px = 18; px < w; px += 64) {
      ctx.strokeRect(px, counterY + 24, 48, 116);
    }

    const dx = 62;
    const dy = 148;
    ctx.fillStyle = '#140c16';
    ctx.beginPath();
    ctx.arc(dx, dy, 34, 0, Math.PI * 2);
    ctx.fill();
    for (let s = 0; s < 12; s++) {
      ctx.fillStyle = s % 2 === 0 ? '#d9264e' : '#2fb872';
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.arc(dx, dy, 26, (s * Math.PI) / 6, ((s + 1) * Math.PI) / 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#ffbe2e';
    ctx.beginPath();
    ctx.arc(dx, dy, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(w - 64, 152);
    ctx.rotate(-0.12);
    ctx.fillStyle = '#f2e0c4';
    ctx.fillRect(-26, -34, 52, 68);
    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(-20, -24, 40, 14);
    ctx.fillStyle = '#1d0d29';
    ctx.fillRect(-18, -4, 36, 5);
    ctx.fillRect(-18, 6, 28, 5);
    ctx.fillRect(-18, 16, 32, 5);
    ctx.restore();
  }

  private drawNeonSign(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    line1: string,
    line2: string,
    color1: string,
    color2: string,
  ): void {
    ctx.fillStyle = '#11061c';
    ctx.beginPath();
    ctx.roundRect(8, 8, w - 16, h - 16, 12);
    ctx.fill();

    ctx.strokeStyle = color1;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(12, 12, w - 24, h - 24, 10);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 28px system-ui, sans-serif';
    ctx.fillStyle = color1;
    ctx.fillText(line1, w * 0.5, h * 0.36);

    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillStyle = color2;
    ctx.fillText(line2, w * 0.5, h * 0.7);
  }

  private drawJukebox(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#24122e';
    ctx.beginPath();
    ctx.roundRect(14, 16, w - 28, h - 20, [70, 70, 10, 10]);
    ctx.fill();

    ctx.strokeStyle = '#ff2a85';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(22, 24, w - 44, h - 36, [62, 62, 8, 8]);
    ctx.stroke();

    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(32, 34, w - 64, h - 56, [52, 52, 6, 6]);
    ctx.stroke();

    const winGrad = ctx.createLinearGradient(0, 50, 0, 126);
    winGrad.addColorStop(0, '#ffbe2e');
    winGrad.addColorStop(1, '#ff2a85');
    ctx.fillStyle = winGrad;
    ctx.fillRect(42, 56, w - 84, 62);

    ctx.fillStyle = '#12081c';
    ctx.fillRect(40, 130, w - 80, 62);
    ctx.fillStyle = '#7bf5ff';
    for (let y = 138; y < 186; y += 9) {
      ctx.fillRect(46, y, w - 92, 3);
    }
  }

  private drawKeg(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(12, 0, w - 12, 0);
    grad.addColorStop(0, '#2e2438');
    grad.addColorStop(0.32, '#8b7da1');
    grad.addColorStop(0.52, '#d5d0e8');
    grad.addColorStop(0.82, '#5a4e6e');
    grad.addColorStop(1, '#261d30');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(14, 10, w - 28, h - 20, 14);
    ctx.fill();

    ctx.fillStyle = '#241a2e';
    ctx.fillRect(12, 34, w - 24, 9);
    ctx.fillRect(12, h - 43, w - 24, 9);
    ctx.fillStyle = 'rgba(0, 240, 255, 0.7)';
    ctx.fillRect(14, 34, w - 28, 2);
    ctx.fillRect(14, h - 43, w - 28, 2);

    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(24, h * 0.44, w - 48, 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LUH', w * 0.5, h * 0.44 + 15);
  }

  private drawBarstool(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.strokeStyle = '#b9c6db';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.34, 34);
    ctx.lineTo(w * 0.22, h - 8);
    ctx.moveTo(w * 0.66, 34);
    ctx.lineTo(w * 0.78, h - 8);
    ctx.moveTo(w * 0.5, 34);
    ctx.lineTo(w * 0.5, h - 14);
    ctx.stroke();

    ctx.strokeStyle = '#ff2a85';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.72, 28, 8, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#cf1c4f';
    ctx.beginPath();
    ctx.roundRect(16, 12, w - 32, 26, 12);
    ctx.fill();
    ctx.fillStyle = '#b4bcc9';
    ctx.save();
    ctx.translate(w * 0.62, 22);
    ctx.rotate(-0.22);
    ctx.fillRect(-14, -5, 28, 10);
    ctx.restore();
  }

  private drawApeHead(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const cx = w * 0.5;
    const cy = h * 0.54;
    ctx.save();
    ctx.translate(cx, cy);

    ctx.fillStyle = '#3f224b';
    ctx.beginPath();
    ctx.arc(0, -4, 54, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-24, -52);
    ctx.lineTo(-34, -74);
    ctx.lineTo(-10, -56);
    ctx.lineTo(6, -78);
    ctx.lineTo(22, -54);
    ctx.lineTo(36, -68);
    ctx.lineTo(34, -44);
    ctx.closePath();
    ctx.fill();

    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#4c2a5a';
      ctx.beginPath();
      ctx.arc(dir * 52, -4, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c48c7e';
      ctx.beginPath();
      ctx.arc(dir * 52, -4, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#d19888';
    ctx.beginPath();
    ctx.ellipse(8, 14, 42, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(6, -16, 36, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 58, 110, 0.45)';
    ctx.beginPath();
    ctx.ellipse(-18, 10, 14, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(32, 10, 14, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    for (const ex of [-10, 22]) {
      ctx.fillStyle = '#ffe0e8';
      ctx.beginPath();
      ctx.arc(ex, -16, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#e0284e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ex - 11, -16);
      ctx.lineTo(ex - 5, -15);
      ctx.moveTo(ex + 11, -14);
      ctx.lineTo(ex + 5, -16);
      ctx.stroke();

      ctx.fillStyle = '#12061b';
      ctx.beginPath();
      ctx.arc(ex + 2, -15, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#00f0ff';
      ctx.beginPath();
      ctx.arc(ex + 0.5, -17.5, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3f224b';
      ctx.fillRect(ex - 14, -30, 28, 12);
    }

    ctx.strokeStyle = '#240f22';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, 24);
    ctx.quadraticCurveTo(8, 18, 28, 28);
    ctx.stroke();

    ctx.restore();
  }

  private drawPlaceholderHead(ctx: CanvasRenderingContext2D, w: number, h: number, idx: number): void {
    const colors = ['#ff2a85', '#00f0ff', '#ff6b2b', '#39ff9e'];
    ctx.fillStyle = colors[idx % colors.length]!;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 56, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTie(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#ff2a6d';
    ctx.beginPath();
    ctx.moveTo(w * 0.3, 6);
    ctx.lineTo(w * 0.7, 6);
    ctx.lineTo(w * 0.82, h - 20);
    ctx.lineTo(w * 0.5, h - 4);
    ctx.lineTo(w * 0.18, h - 20);
    ctx.closePath();
    ctx.fill();
  }

  private drawTruckerHat(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#1b1624';
    ctx.beginPath();
    ctx.arc(w * 0.44, h * 0.58, 28, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#f8f6ff';
    ctx.beginPath();
    ctx.arc(w * 0.52, h * 0.58, 22, Math.PI * 1.15, Math.PI * 1.95);
    ctx.lineTo(w * 0.52, h * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#140f1c';
    ctx.beginPath();
    ctx.roundRect(w * 0.36, h * 0.52, w * 0.58, 12, 6);
    ctx.fill();
    ctx.strokeStyle = '#ff2a85';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  private drawNeonBottle(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#0de8a8';
    ctx.beginPath();
    ctx.roundRect(12, 34, w - 24, h - 42, 10);
    ctx.fill();
    ctx.fillRect(w * 0.5 - 6, 8, 12, 30);
    ctx.fillStyle = '#ffbe2e';
    ctx.fillRect(14, 52, w - 28, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(18, 38, 5, h - 54);
  }

  private drawPuddle(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 8, w * 0.5, h * 0.5, w * 0.48);
    grad.addColorStop(0, 'rgba(0, 248, 255, 0.92)');
    grad.addColorStop(0.6, 'rgba(30, 210, 255, 0.58)');
    grad.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.5, w * 0.46, h * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawVomitBlob(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createRadialGradient(w * 0.42, h * 0.4, 6, w * 0.5, h * 0.5, w * 0.45);
    grad.addColorStop(0, '#dcff6b');
    grad.addColorStop(0.55, '#68e827');
    grad.addColorStop(1, '#267d10');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.52, w * 0.4, h * 0.34, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,220,0.8)';
    ctx.beginPath();
    ctx.ellipse(w * 0.36, h * 0.36, 10, 6, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawLaserBeam(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255, 42, 133, 0)');
    grad.addColorStop(0.25, 'rgba(255, 42, 133, 0.95)');
    grad.addColorStop(0.5, '#ffffff');
    grad.addColorStop(0.75, 'rgba(255, 42, 133, 0.95)');
    grad.addColorStop(1, 'rgba(255, 42, 133, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  private drawShockwave(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.strokeStyle = '#00f6ff';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.38, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx - 4, cy, w * 0.32, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
  }

  private drawFistSwing(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.85)');
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(8, h * 0.25);
    ctx.quadraticCurveTo(w * 0.72, h * 0.08, w - 8, h * 0.5);
    ctx.quadraticCurveTo(w * 0.72, h * 0.92, 8, h * 0.75);
    ctx.quadraticCurveTo(w * 0.45, h * 0.5, 8, h * 0.25);
    ctx.fill();
  }

  private drawSoftGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.5);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  private drawGlassShard(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#e2ffff';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 4);
    ctx.lineTo(w - 8, h - 10);
    ctx.lineTo(10, h - 14);
    ctx.closePath();
    ctx.fill();
  }

  public getHeadKey(id: FighterId): SpriteKey {
    return `head_${id}` as SpriteKey;
  }

  public getTorsoKey(id: FighterId): SpriteKey {
    return `torso_${id}` as SpriteKey;
  }
}
