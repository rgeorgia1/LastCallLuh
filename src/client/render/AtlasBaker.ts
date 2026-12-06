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
  | 'torso'
  | 'arm'
  | 'leg'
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
  | 'fistSwing';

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
export const ATLAS_HEIGHT = 1024;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/**
 * Bakes all dive-bar backdrops, props, articulated fighter limbs, projectiles,
 * and stylized 160x160 buddy heads into ONE diffuse atlas + ONE paired 3D normal/specular
 * atlas so WebGL2 never stalls on per-frame texImage2D uploads.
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

    // Fill neutral normal background (0.5, 0.5, 1.0, 0)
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

    // Half-pixel UV inset prevents atlas bleeding under bilinear filtering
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
    // Row 1: Wide backdrops (y = 0..420)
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
          if (key === 'head_ape') {
            this.drawApeHead(ctx, w, h);
          } else {
            this.drawPlaceholderHead(ctx, w, h, i);
          }
        },
        {
          detailStrength: 1.45,
          bevelStrength: 2.6,
          domeStrength: 0.85,
          baseSpecular: 0.38,
        },
      );
    }

    // Modular articulated fighter body parts (white/shaded neutral so tinted per fighter!)
    this.pack('torso', 864, 556, 96, 118, (ctx, w, h) => this.drawTorso(ctx, w, h), {
      detailStrength: 1.6,
      bevelStrength: 2.8,
      domeStrength: 0.65,
      baseSpecular: 0.42,
    });
    this.pack('arm', 968, 556, 56, 96, (ctx, w, h) => this.drawArmFist(ctx, w, h), {
      detailStrength: 1.4,
      bevelStrength: 2.8,
      domeStrength: 0.72,
      baseSpecular: 0.46,
    });
    this.pack('leg', 1030, 556, 58, 96, (ctx, w, h) => this.drawLegBoot(ctx, w, h), {
      detailStrength: 1.4,
      bevelStrength: 2.8,
      domeStrength: 0.68,
      baseSpecular: 0.48,
    });
    this.pack('tie', 1094, 556, 36, 76, (ctx, w, h) => this.drawTie(ctx, w, h), {
      detailStrength: 1.1,
      bevelStrength: 1.8,
      domeStrength: 0.3,
      baseSpecular: 0.55,
    });

    // Signature Projectiles & FX (y = 732..960)
    this.pack('proj_hat', 8, 732, 96, 64, (ctx, w, h) => this.drawTruckerHat(ctx, w, h), {
      detailStrength: 1.5,
      bevelStrength: 2.4,
      domeStrength: 0.6,
      baseSpecular: 0.45,
    });
    this.pack('proj_bottle', 112, 732, 56, 96, (ctx, w, h) => this.drawNeonBottle(ctx, w, h), {
      detailStrength: 1.4,
      bevelStrength: 2.6,
      domeStrength: 0.7,
      baseSpecular: 0.95,
    });
    this.pack('proj_puddle', 176, 732, 160, 48, (ctx, w, h) => this.drawPuddle(ctx, w, h), {
      detailStrength: 1.2,
      bevelStrength: 1.4,
      domeStrength: 0.1,
      baseSpecular: 0.95,
    });
    this.pack('proj_vomit', 344, 732, 96, 72, (ctx, w, h) => this.drawVomitBlob(ctx, w, h), {
      detailStrength: 1.6,
      bevelStrength: 2.5,
      domeStrength: 0.75,
      baseSpecular: 0.92,
    });
    this.pack('proj_laser', 448, 732, 320, 64, (ctx, w, h) => this.drawLaserBeam(ctx, w, h), {
      detailStrength: 0.2,
      bevelStrength: 0.5,
      domeStrength: 0.2,
      baseSpecular: 1.0,
    });
    this.pack('proj_shockwave', 776, 732, 140, 140, (ctx, w, h) => this.drawShockwave(ctx, w, h), {
      detailStrength: 1.0,
      bevelStrength: 1.4,
      domeStrength: 0.4,
      baseSpecular: 1.0,
    });
    this.pack('fistSwing', 924, 732, 128, 96, (ctx, w, h) => this.drawFistSwing(ctx, w, h), {
      detailStrength: 0.3,
      bevelStrength: 0.5,
      domeStrength: 0.1,
      baseSpecular: 0.9,
    });
    this.pack('softGlow', 1060, 732, 64, 64, (ctx, w, h) => this.drawSoftGlow(ctx, w, h), {
      detailStrength: 0.0,
      bevelStrength: 0.2,
      domeStrength: 0.2,
      baseSpecular: 0.2,
    });
    this.pack('glassShard', 1132, 732, 48, 48, (ctx, w, h) => this.drawGlassShard(ctx, w, h), {
      detailStrength: 1.5,
      bevelStrength: 2.2,
      domeStrength: 0.4,
      baseSpecular: 0.95,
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

  private drawSkyWindow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#070212');
    grad.addColorStop(0.38, '#1f073d');
    grad.addColorStop(0.7, '#6b125d');
    grad.addColorStop(0.92, '#d12974');
    grad.addColorStop(1, '#ff5994');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Stars
    for (let i = 0; i < 60; i++) {
      const sx = ((i * 197) % w);
      const sy = ((i * 89) % Math.floor(h * 0.55));
      ctx.fillStyle = i % 3 === 0 ? 'rgba(0,240,255,0.6)' : 'rgba(255,220,255,0.55)';
      ctx.fillRect(sx, sy, 2, 2);
    }

    // Striped 80s retro sun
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

    // Retro horizontal sun cutouts
    ctx.fillStyle = '#4c0d4e';
    for (let i = 0; i < 6; i++) {
      const sy = sunY + 12 + i * 11;
      ctx.fillRect(sunX - sunR - 2, sy, sunR * 2 + 4, 2 + i * 0.9);
    }

    // Distant synthwave city silhouette
    ctx.fillStyle = '#120521';
    let bx = 0;
    let idx = 0;
    while (bx < w) {
      const bw = 28 + ((idx * 37) % 44);
      const bh = 28 + ((idx * 53) % 72);
      ctx.fillRect(bx, h - bh, bw - 3, bh);
      // Tiny glowing neon windows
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

    // Perspective laser horizon grid right below skyline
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
    // Grimy brick dive-bar upper wall
    ctx.fillStyle = '#201026';
    ctx.fillRect(0, 0, w, h);

    // Brick pattern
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

    // Cut two dusty dive-bar front windows so exterior synthwave sky shows through!
    const winY = 48;
    const winH = 148;
    const windows = [
      { x: 118, w: 230 },
      { x: w - 348, w: 230 },
    ];
    for (const win of windows) {
      ctx.clearRect(win.x, winY, win.w, winH);
      // Grimy wooden window frame + mullions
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

    // Dark weathered wood wainscoting & illuminated back-bar counter
    const counterY = 266;
    ctx.fillStyle = '#1b0d1d';
    ctx.fillRect(0, counterY, w, h - counterY);

    // Back-bar mirror & illuminated liquor bottle shelves (center!)
    const barX = 368;
    const barW = w - 736;
    ctx.fillStyle = '#150924';
    ctx.fillRect(barX, 118, barW, 160);
    ctx.strokeStyle = '#532d48';
    ctx.lineWidth = 6;
    ctx.strokeRect(barX, 118, barW, 160);

    // Illuminated bottle shelves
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

    // Scuffed mahogany bar counter lip
    ctx.fillStyle = '#47222b';
    ctx.fillRect(0, counterY, w, 14);
    ctx.fillStyle = '#733a44';
    ctx.fillRect(0, counterY, w, 3);

    // Vertical wainscoting panels below counter
    ctx.strokeStyle = '#2d162a';
    ctx.lineWidth = 3;
    for (let px = 18; px < w; px += 64) {
      ctx.strokeRect(px, counterY + 24, 48, 116);
    }

    // Crooked dive-bar dartboard on left brick pillar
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

    // Taped gig flyers on right brick wall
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
    // Dark metal sign backing
    ctx.fillStyle = '#11061c';
    ctx.beginPath();
    ctx.roundRect(8, 8, w - 16, h - 16, 12);
    ctx.fill();

    // Glowing neon tube border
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
    // Classic 80s neon-arched dive-bar jukebox
    ctx.fillStyle = '#24122e';
    ctx.beginPath();
    ctx.roundRect(14, 16, w - 28, h - 20, [70, 70, 10, 10]);
    ctx.fill();

    // Neon arch tube
    ctx.strokeStyle = '#ff2a85';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(22, 24, w - 44, h - 36, [62, 62, 8, 8]);
    ctx.stroke();

    // Cyan inner bubble tube
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(32, 34, w - 64, h - 56, [52, 52, 6, 6]);
    ctx.stroke();

    // Illuminated vinyl selector window
    const winGrad = ctx.createLinearGradient(0, 50, 0, 126);
    winGrad.addColorStop(0, '#ffbe2e');
    winGrad.addColorStop(1, '#ff2a85');
    ctx.fillStyle = winGrad;
    ctx.fillRect(42, 56, w - 84, 62);

    // Chrome speaker grille bars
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

    // Steel ribs
    ctx.fillStyle = '#241a2e';
    ctx.fillRect(12, 34, w - 24, 9);
    ctx.fillRect(12, h - 43, w - 24, 9);
    ctx.fillStyle = 'rgba(0, 240, 255, 0.7)';
    ctx.fillRect(14, 34, w - 28, 2);
    ctx.fillRect(14, h - 43, w - 28, 2);

    // Painted LUH label band
    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(24, h * 0.44, w - 48, 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LUH', w * 0.5, h * 0.44 + 15);
  }

  private drawBarstool(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Chrome legs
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

    // Foot ring
    ctx.strokeStyle = '#ff2a85';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.72, 28, 8, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Red vinyl cushion with silver duct-tape patch!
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

    // Disheveled bedhead dark-purple ape skull
    ctx.fillStyle = '#3f224b';
    ctx.beginPath();
    ctx.arc(0, -4, 54, 0, Math.PI * 2);
    ctx.fill();

    // Bedhead fur tufts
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

    // Ears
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

    // Muzzle / face mask
    ctx.fillStyle = '#d19888';
    ctx.beginPath();
    ctx.ellipse(8, 14, 42, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(6, -16, 36, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rosy drunk cheeks
    ctx.fillStyle = 'rgba(255, 58, 110, 0.45)';
    ctx.beginPath();
    ctx.ellipse(-18, 10, 14, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(32, 10, 14, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wide bloodshot disgruntled eyes
    for (const ex of [-10, 22]) {
      ctx.fillStyle = '#ffe0e8';
      ctx.beginPath();
      ctx.arc(ex, -16, 13, 0, Math.PI * 2);
      ctx.fill();

      // Bloodshot veins
      ctx.strokeStyle = '#e0284e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ex - 11, -16);
      ctx.lineTo(ex - 5, -15);
      ctx.moveTo(ex + 11, -14);
      ctx.lineTo(ex + 5, -16);
      ctx.stroke();

      // Pupils with cyan highlight
      ctx.fillStyle = '#12061b';
      ctx.beginPath();
      ctx.arc(ex + 2, -15, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#00f0ff';
      ctx.beginPath();
      ctx.arc(ex + 0.5, -17.5, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Heavy half-shut drunk eyelids
      ctx.fillStyle = '#3f224b';
      ctx.fillRect(ex - 14, -30, 28, 12);
    }

    // Grumpy crooked sneer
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

  private drawTorso(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Neutral light-shaded muscular arcade jacket torso (tinted per fighter in shader)
    const grad = ctx.createLinearGradient(12, 8, w - 12, h - 8);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, '#d6cee3');
    grad.addColorStop(1, '#7f7296');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(12, 10, w - 24, h - 18, [26, 26, 18, 18]);
    ctx.fill();

    // Collar V-cut + jacket lapel accents
    ctx.fillStyle = '#2e223d';
    ctx.beginPath();
    ctx.moveTo(w * 0.3, 10);
    ctx.lineTo(w * 0.5, 42);
    ctx.lineTo(w * 0.7, 10);
    ctx.closePath();
    ctx.fill();

    // Belt buckle
    ctx.fillStyle = '#251a33';
    ctx.fillRect(14, h - 26, w - 28, 12);
    ctx.fillStyle = '#fff0b8';
    ctx.fillRect(w * 0.5 - 9, h - 26, 18, 12);
  }

  private drawArmFist(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Sleeved upper/forearm
    const grad = ctx.createLinearGradient(8, 0, w - 8, 0);
    grad.addColorStop(0, '#f4eeff');
    grad.addColorStop(0.55, '#c8bddb');
    grad.addColorStop(1, '#7c6f94');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(14, 6, w - 28, h - 34, 12);
    ctx.fill();

    // Taped dive-bar brawler fist with knuckle ridges!
    ctx.fillStyle = '#ffe2d1';
    ctx.beginPath();
    ctx.roundRect(8, h - 38, w - 16, 32, 12);
    ctx.fill();
    // White wrist wrap + neon knuckle tape
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(11, h - 42, w - 22, 9);
    ctx.strokeStyle = 'rgba(40, 18, 48, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(10, h - 36, w - 20, 28);
  }

  private drawLegBoot(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Denim/trouser leg
    const grad = ctx.createLinearGradient(10, 0, w - 10, 0);
    grad.addColorStop(0, '#dfd6f2');
    grad.addColorStop(0.55, '#a698bf');
    grad.addColorStop(1, '#5d5275');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(14, 6, w - 28, h - 30, 11);
    ctx.fill();

    // Chunky scuffed barroom boot sticking forward
    ctx.fillStyle = '#1b1126';
    ctx.beginPath();
    ctx.roundRect(10, h - 32, w - 12, 26, [8, 12, 6, 6]);
    ctx.fill();
    // Neon sole rim
    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(10, h - 10, w - 12, 4);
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
    // Classic black/white trucker hat boomerang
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
    // Brim with neon rim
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
    // Label
    ctx.fillStyle = '#ffbe2e';
    ctx.fillRect(14, 52, w - 28, 18);
    // Glossy streak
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
}
