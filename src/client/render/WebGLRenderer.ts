import { getFighterDef } from '../../shared/roster';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  FLOOR_SCREEN_Y,
  type FighterState,
  type MatchState,
  type ProjectileState,
} from '../../shared/types';
import { AtlasBaker, type SpriteKey } from './AtlasBaker';
import type { Camera25D } from './Camera25D';
import type { ParticleSystem } from './ParticleSystem';
import {
  BLOOM_BLUR_FRAG,
  BLOOM_EXTRACT_FRAG,
  FLOOR_3D_FRAG,
  FULLSCREEN_VERT,
  LIT_25D_FRAG,
  LIT_25D_VERT,
  POST_FRAG,
  SMOKE_FOG_FRAG,
} from './shaders';

export type FxQuality = 'high' | 'lite';

interface FramebufferTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const FLOATS_PER_VERTEX = 14; // pos(2) uv(2) color(4) fx(4) normalFlip(2)
const MAX_QUADS = 768;

/**
 * High-performance WebGL2 2.5D Renderer for Last Call Luh:
 * - True perspective 3D dive-bar floor with rippled wet puddle reflections
 * - Normal-mapped multi-point-light sprite batching (up to 6 live colored lights)
 * - Volumetric scrolling smoke & overhead neon light cones
 * - Half-res GPU neon bloom + radial shockwaves + chromatic aberration
 * Automatically falls back to Canvas2D if WebGL2 is unavailable.
 */
export class WebGL25DRenderer {
  public readonly atlas: AtlasBaker;
  public readonly isWebGL: boolean;

  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly ctx2d: CanvasRenderingContext2D | null;
  private quality: FxQuality = 'high';
  private uploadedAtlasVersion = 0;

  // WebGL programs
  private litProg: WebGLProgram | null = null;
  private floorProg: WebGLProgram | null = null;
  private smokeProg: WebGLProgram | null = null;
  private bloomExtractProg: WebGLProgram | null = null;
  private bloomBlurProg: WebGLProgram | null = null;
  private postProg: WebGLProgram | null = null;

  // Geometry & textures
  private quadVao: WebGLVertexArrayObject | null = null;
  private quadVbo: WebGLBuffer | null = null;
  private emptyVao: WebGLVertexArrayObject | null = null;
  private diffuseTex: WebGLTexture | null = null;
  private normalTex: WebGLTexture | null = null;

  // Render targets
  private sceneFbo: FramebufferTarget | null = null;
  private reflectFbo: FramebufferTarget | null = null;
  private bloomA: FramebufferTarget | null = null;
  private bloomB: FramebufferTarget | null = null;

  // Pre-allocated zero-GC quad vertex batch
  private readonly vertexData = new Float32Array(MAX_QUADS * 6 * FLOATS_PER_VERTEX);
  private quadCount = 0;
  private readonly lightPosData = new Float32Array(6 * 3);
  private readonly lightColData = new Float32Array(6 * 4);
  private readonly shockData = new Float32Array(3 * 4);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.atlas = new AtlasBaker(() => {
      // Marked dirty; re-uploaded cleanly on next render frame
    });

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      premultipliedAlpha: false,
    });

    if (gl) {
      this.gl = gl;
      this.ctx2d = null;
      this.isWebGL = true;
      this.initGL(gl);
    } else {
      this.gl = null;
      this.ctx2d = canvas.getContext('2d');
      this.isWebGL = false;
    }
  }

  public setQuality(quality: FxQuality): void {
    this.quality = quality;
  }

  public getQuality(): FxQuality {
    return this.quality;
  }

  public resize(cssW: number, cssH: number, dpr: number): void {
    const cappedDpr = Math.min(dpr, 2);
    const pw = Math.max(2, Math.floor(cssW * cappedDpr));
    const ph = Math.max(2, Math.floor(cssH * cappedDpr));
    if (this.canvas.width === pw && this.canvas.height === ph) return;
    this.canvas.width = pw;
    this.canvas.height = ph;

    if (this.gl) {
      this.rebuildFramebuffers(this.gl, pw, ph);
    }
  }

  private compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(sh) ?? 'unknown shader error';
      gl.deleteShader(sh);
      throw new Error(`GLSL compile failed: ${info}`);
    }
    return sh;
  }

  private linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(prog) ?? 'unknown link error';
      gl.deleteProgram(prog);
      throw new Error(`GLSL link failed: ${info}`);
    }
    return prog;
  }

  private initGL(gl: WebGL2RenderingContext): void {
    this.litProg = this.linkProgram(gl, LIT_25D_VERT, LIT_25D_FRAG);
    this.floorProg = this.linkProgram(gl, FULLSCREEN_VERT, FLOOR_3D_FRAG);
    this.smokeProg = this.linkProgram(gl, FULLSCREEN_VERT, SMOKE_FOG_FRAG);
    this.bloomExtractProg = this.linkProgram(gl, FULLSCREEN_VERT, BLOOM_EXTRACT_FRAG);
    this.bloomBlurProg = this.linkProgram(gl, FULLSCREEN_VERT, BLOOM_BLUR_FRAG);
    this.postProg = this.linkProgram(gl, FULLSCREEN_VERT, POST_FRAG);

    this.emptyVao = gl.createVertexArray();
    this.quadVao = gl.createVertexArray();
    this.quadVbo = gl.createBuffer();

    gl.bindVertexArray(this.quadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertexData.byteLength, gl.DYNAMIC_DRAW);

    const stride = FLOATS_PER_VERTEX * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 2 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 4 * 4);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 8 * 4);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, stride, 12 * 4);
    gl.bindVertexArray(null);

    this.diffuseTex = this.createAtlasTexture(gl);
    this.normalTex = this.createAtlasTexture(gl);
    this.uploadAtlasTextures(gl);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  private createAtlasTexture(gl: WebGL2RenderingContext): WebGLTexture {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  private uploadAtlasTextures(gl: WebGL2RenderingContext): void {
    gl.bindTexture(gl.TEXTURE_2D, this.diffuseTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.atlas.diffuseCanvas);

    gl.bindTexture(gl.TEXTURE_2D, this.normalTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.atlas.normalCanvas);
    this.uploadedAtlasVersion = this.atlas.version;
  }

  private createTarget(gl: WebGL2RenderingContext, w: number, h: number): FramebufferTarget {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, width: w, height: h };
  }

  private deleteTarget(gl: WebGL2RenderingContext, t: FramebufferTarget | null): void {
    if (!t) return;
    gl.deleteFramebuffer(t.fbo);
    gl.deleteTexture(t.tex);
  }

  private rebuildFramebuffers(gl: WebGL2RenderingContext, w: number, h: number): void {
    this.deleteTarget(gl, this.sceneFbo);
    this.deleteTarget(gl, this.reflectFbo);
    this.deleteTarget(gl, this.bloomA);
    this.deleteTarget(gl, this.bloomB);

    const hw = Math.max(2, Math.floor(w * 0.5));
    const hh = Math.max(2, Math.floor(h * 0.5));

    this.sceneFbo = this.createTarget(gl, w, h);
    this.reflectFbo = this.createTarget(gl, hw, hh);
    this.bloomA = this.createTarget(gl, hw, hh);
    this.bloomB = this.createTarget(gl, hw, hh);
  }

  private pushQuad(
    key: SpriteKey,
    cx: number,
    cy: number,
    w: number,
    h: number,
    rot: number,
    flipX: 1 | -1,
    zDepth: number,
    r = 1,
    g = 1,
    b = 1,
    a = 1,
    hitFlash = 0,
    sickMix = 0,
    emissive = 0,
    zapPulse = 0,
  ): void {
    if (this.quadCount >= MAX_QUADS) return;
    const reg = this.atlas.regions[key];
    if (!reg) return;

    const hw = w * 0.5;
    const hh = h * 0.5;
    const cos = rot === 0 ? 1 : Math.cos(rot);
    const sin = rot === 0 ? 0 : Math.sin(rot);

    const x0 = cx + (-hw * cos - -hh * sin);
    const y0 = cy + (-hw * sin + -hh * cos);
    const x1 = cx + (hw * cos - -hh * sin);
    const y1 = cy + (hw * sin + -hh * cos);
    const x2 = cx + (hw * cos - hh * sin);
    const y2 = cy + (hw * sin + hh * cos);
    const x3 = cx + (-hw * cos - hh * sin);
    const y3 = cy + (-hw * sin + hh * cos);

    const uL = flipX === 1 ? reg.u0 : reg.u1;
    const uR = flipX === 1 ? reg.u1 : reg.u0;
    const vT = reg.v0;
    const vB = reg.v1;

    let o = this.quadCount * 6 * FLOATS_PER_VERTEX;
    const buf = this.vertexData;

    const writeV = (px: number, py: number, u: number, v: number): void => {
      buf[o++] = px;
      buf[o++] = py;
      buf[o++] = u;
      buf[o++] = v;
      buf[o++] = r;
      buf[o++] = g;
      buf[o++] = b;
      buf[o++] = a;
      buf[o++] = hitFlash;
      buf[o++] = sickMix;
      buf[o++] = emissive;
      buf[o++] = zapPulse;
      buf[o++] = flipX;
      buf[o++] = zDepth;
    };

    writeV(x0, y0, uL, vT);
    writeV(x1, y1, uR, vT);
    writeV(x2, y2, uR, vB);

    writeV(x0, y0, uL, vT);
    writeV(x2, y2, uR, vB);
    writeV(x3, y3, uL, vB);

    this.quadCount++;
  }

  private flushBatch(
    gl: WebGL2RenderingContext,
    camera: Camera25D,
    time: number,
    reflectMode: boolean,
  ): void {
    if (this.quadCount === 0 || !this.litProg) return;
    gl.useProgram(this.litProg);
    gl.bindVertexArray(this.quadVao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.diffuseTex);
    gl.uniform1i(gl.getUniformLocation(this.litProg, 'uDiffuse'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.normalTex);
    gl.uniform1i(gl.getUniformLocation(this.litProg, 'uNormal'), 1);

    gl.uniform2f(gl.getUniformLocation(this.litProg, 'uResolution'), ARENA_WIDTH, ARENA_HEIGHT);
    gl.uniform2f(gl.getUniformLocation(this.litProg, 'uCamPos'), camera.x, camera.y);
    gl.uniform1f(gl.getUniformLocation(this.litProg, 'uCamZoom'), camera.zoom);
    gl.uniform2f(gl.getUniformLocation(this.litProg, 'uShake'), camera.shakeX, camera.shakeY);
    gl.uniform1f(gl.getUniformLocation(this.litProg, 'uReflectMode'), reflectMode ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.litProg, 'uTime'), time);
    gl.uniform3f(gl.getUniformLocation(this.litProg, 'uAmbient'), 0.44, 0.34, 0.56);
    gl.uniform3fv(gl.getUniformLocation(this.litProg, 'uLightPos'), this.lightPosData);
    gl.uniform4fv(gl.getUniformLocation(this.litProg, 'uLightColor'), this.lightColData);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    const floatsUsed = this.quadCount * 6 * FLOATS_PER_VERTEX;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertexData.subarray(0, floatsUsed));
    gl.drawArrays(gl.TRIANGLES, 0, this.quadCount * 6);
    this.quadCount = 0;
  }

  private computeDynamicLights(state: MatchState, time: number): { fA: number; fB: number } {
    const fA = Math.sin(time * 17.3) * Math.sin(time * 37.1) > 0.72 ? 0.42 : 1.0;
    const fB = Math.sin(time * 13.1 + 1.4) * Math.sin(time * 29.7) > 0.76 ? 0.36 : 1.0;

    const setLight = (
      idx: number,
      x: number,
      y: number,
      z: number,
      r: number,
      g: number,
      b: number,
      radius: number,
    ): void => {
      this.lightPosData[idx * 3] = x;
      this.lightPosData[idx * 3 + 1] = y;
      this.lightPosData[idx * 3 + 2] = z;
      this.lightColData[idx * 4] = r;
      this.lightColData[idx * 4 + 1] = g;
      this.lightColData[idx * 4 + 2] = b;
      this.lightColData[idx * 4 + 3] = radius;
    };

    // 4 dive-bar architectural neon point lights
    setLight(0, 210, 128, 125, 0.05 * fA, 1.15 * fA, 1.35 * fA, 470); // COLD BEER cyan
    setLight(1, 480, 118, 130, 1.35 * fB, 0.22 * fB, 0.78 * fB, 520); // LAST CALL magenta
    setLight(2, 755, 132, 125, 0.35, 1.25, 0.72, 460); // LUH BAR mint/amber
    setLight(3, 92, 340, 110, 1.25, 0.45, 0.9, 360); // Left Neon Jukebox

    // 2 dynamic combat lights attached to active projectiles or Super bursts!
    let slot = 4;
    if (state.superFreezeSlot !== null) {
      const f = state.fighters[state.superFreezeSlot];
      const def = getFighterDef(f.id);
      setLight(
        slot++,
        f.x,
        FLOOR_SCREEN_Y - f.y - 84,
        105,
        def.palette.rimRgb[0] * 1.9,
        def.palette.rimRgb[1] * 1.9,
        def.palette.rimRgb[2] * 1.9,
        540,
      );
    }
    for (const p of state.projectiles) {
      if (slot >= 6) break;
      setLight(
        slot++,
        p.x,
        FLOOR_SCREEN_Y - p.y,
        90,
        p.lightRgb[0] * 1.65,
        p.lightRgb[1] * 1.65,
        p.lightRgb[2] * 1.65,
        360,
      );
    }
    while (slot < 6) {
      setLight(slot++, 0, 0, 0, 0, 0, 0, 0);
    }

    return { fA, fB };
  }

  private enqueueFighter(f: FighterState, time: number): void {
    const def = getFighterDef(f.id);
    const [pr, pg, pb] = hexToRgb(def.palette.primary);
    const [sr, sg, sb] = hexToRgb(def.palette.secondary);
    const [ar, ag, ab] = hexToRgb(def.palette.accent);

    const baseX = f.x;
    const baseY = FLOOR_SCREEN_Y - f.y;
    const dir = f.facing;
    const crouchScale = f.action === 'crouch' ? 0.74 : 1;
    const breathe = f.action === 'idle' ? Math.sin(time * 6.5 + f.slot * 2.1) * 3.5 : 0;
    const walkPhase = f.action === 'walk' ? Math.sin(time * 18) : 0;

    let bodyTilt = 0;
    let bodyDrop = 0;
    let armPunch = 0;
    let kickExt = 0;

    if (f.action === 'walk') {
      bodyTilt = dir * 0.08;
    } else if (f.action === 'block') {
      bodyTilt = -dir * 0.14;
    } else if (f.action === 'hitstun') {
      bodyTilt = -dir * 0.34;
    } else if (f.action === 'knockdown' || f.action === 'ko') {
      bodyTilt = -dir * 1.42;
      bodyDrop = 46;
    } else if (f.action === 'victory') {
      bodyDrop = -Math.abs(Math.sin(time * 8)) * 18;
    } else if (f.action === 'attack' && f.move) {
      const m = def.moves[f.move];
      const active = f.actionTick >= m.startup && f.actionTick < m.startup + m.active;
      const windup = f.actionTick < m.startup;
      if (f.move === 'sweep' || f.move === 'crouchLight') {
        kickExt = active ? 1 : windup ? -0.35 : 0.25;
        bodyDrop = 20;
      } else {
        armPunch = active ? 1 : windup ? -0.45 : 0.25;
        bodyTilt = dir * (active ? 0.22 : -0.14);
      }
    }

    const zapPulse = f.zapTicks > 0 ? 1 : 0;
    const parryGlow = f.parryWindowTicks > 0 || f.action === 'parrySuccess' ? 0.55 : 0;
    const hitFlash = Math.max(f.hitFlash, parryGlow);
    const sx = f.squashX;
    const sy = f.squashY * crouchScale;

    const torsoY = baseY - 56 * sy + breathe + bodyDrop;
    const headY = torsoY - 46 * sy;

    // 1. Back leg (2.5D depth darkened)
    this.pushQuad(
      'leg',
      baseX - dir * (16 + walkPhase * 14),
      baseY - 25 * sy + bodyDrop * 0.4,
      30 * sx,
      56 * sy,
      bodyTilt * 0.6 - walkPhase * 0.42,
      dir,
      -0.12,
      sr * 0.72,
      sg * 0.72,
      sb * 0.78,
      1,
      hitFlash,
      f.sickMix * 0.4,
      0,
      zapPulse,
    );

    // 2. Back arm (recessed brawler guard)
    this.pushQuad(
      'arm',
      baseX - dir * 24,
      torsoY + 2,
      28 * sx,
      52 * sy,
      bodyTilt - dir * (0.55 + walkPhase * 0.35),
      dir,
      -0.1,
      pr * 0.68,
      pg * 0.68,
      pb * 0.75,
      1,
      hitFlash,
      f.sickMix * 0.4,
      0,
      zapPulse,
    );

    // 3. Torso / Dive-Bar Jacket
    this.pushQuad(
      'torso',
      baseX,
      torsoY,
      62 * sx,
      74 * sy,
      bodyTilt,
      dir,
      0.0,
      pr,
      pg,
      pb,
      1,
      hitFlash,
      f.sickMix * 0.45,
      f.meter >= 100 ? 0.14 + Math.sin(time * 10) * 0.08 : 0,
      zapPulse,
    );

    // 4. Crooked tie / neon accent
    this.pushQuad(
      'tie',
      baseX + dir * 8,
      torsoY + 4,
      18 * sx,
      38 * sy,
      bodyTilt + Math.sin(time * 9 + f.slot) * 0.14,
      dir,
      0.03,
      ar,
      ag,
      ab,
      1,
      hitFlash,
      0,
      0.22,
      zapPulse,
    );

    // 5. Front leg (kicks out on sweep / shin kick)
    this.pushQuad(
      'leg',
      baseX + dir * (16 + walkPhase * 14 + kickExt * 36),
      baseY - 25 * sy + bodyDrop * 0.4 - kickExt * 6,
      31 * sx,
      56 * sy,
      bodyTilt * 0.5 + walkPhase * 0.42 - dir * kickExt * 1.25,
      dir,
      0.05,
      sr * 1.15,
      sg * 1.15,
      sb * 1.2,
      1,
      hitFlash,
      f.sickMix * 0.4,
      0,
      zapPulse,
    );

    // 6. Oversized Expressive 3D-Normal-Mapped Buddy / Ape Head!
    const headBoost =
      f.action === 'attack' && f.move === 'super' && f.id === 'jenkins' ? 1.32 : 1.0;
    const headSize = 78 * headBoost;
    this.pushQuad(
      this.atlas.getHeadKey(f.id),
      baseX + dir * (6 + armPunch * 8),
      headY,
      headSize * sx,
      headSize * sy,
      bodyTilt * 0.85,
      dir,
      0.08,
      1,
      1,
      1,
      1,
      hitFlash,
      f.sickMix,
      f.meter >= 100 ? 0.08 : 0,
      zapPulse,
    );

    // 7. Front arm / punching taped brawler fist
    const armX = baseX + dir * (22 + armPunch * 38);
    const armY = torsoY - 4 - (f.move === 'special' && f.id === 'guyborg' ? 24 : 0);
    this.pushQuad(
      'arm',
      armX,
      armY,
      30 * sx,
      54 * sy,
      bodyTilt - dir * (f.action === 'block' ? 1.1 : armPunch * 1.48 - 0.42),
      dir,
      0.1,
      pr * 1.12,
      pg * 1.12,
      pb * 1.15,
      1,
      hitFlash,
      f.sickMix * 0.4,
      armPunch > 0.6 ? 0.35 : 0,
      zapPulse,
    );

    // 8. Neon swing smear arc during active attack frames
    if (armPunch > 0.6 || kickExt > 0.6) {
      const heavy = f.move === 'heavy' || f.move === 'special' || f.move === 'super' || f.move === 'sweep';
      this.pushQuad(
        'fistSwing',
        baseX + dir * (heavy ? 66 : 48),
        kickExt > 0.6 ? baseY - 22 : torsoY - 6,
        heavy ? 88 : 58,
        heavy ? 54 : 34,
        0,
        dir,
        0.14,
        ar,
        ag,
        ab,
        0.85,
        0,
        0,
        1.1,
        0,
      );
    }

    // 9. Crisp cyan parry shield aura when blocking/parrying
    if (f.action === 'block' || f.parryWindowTicks > 0 || f.action === 'parrySuccess') {
      const isParry = f.parryWindowTicks > 0 || f.action === 'parrySuccess';
      this.pushQuad(
        'softGlow',
        baseX + dir * 24,
        torsoY - 8,
        isParry ? 92 : 68,
        isParry ? 116 : 92,
        0,
        dir,
        0.15,
        isParry ? 0.1 : 0.45,
        isParry ? 1.0 : 0.72,
        1.0,
        isParry ? 0.52 : 0.28,
        0,
        0,
        isParry ? 1.2 : 0.4,
        0,
      );
    }
  }

  private enqueueProjectile(p: ProjectileState): void {
    const py = FLOOR_SCREEN_Y - p.y;
    const keyMap: Record<ProjectileState['kind'], SpriteKey> = {
      hat: 'proj_hat',
      bottle: 'proj_bottle',
      puddle: 'proj_puddle',
      vomit: 'proj_vomit',
      laser: 'proj_laser',
      keg: 'keg',
      shockwave: 'proj_shockwave',
    };
    const key = keyMap[p.kind];
    const emissive =
      p.kind === 'laser' || p.kind === 'shockwave'
        ? 1.5
        : p.kind === 'bottle' || p.kind === 'puddle' || p.kind === 'vomit'
          ? 0.65
          : 0.25;
    this.pushQuad(
      key,
      p.x,
      p.kind === 'puddle' ? FLOOR_SCREEN_Y + 4 : py,
      p.width * 1.15,
      p.height * 1.15,
      p.rotation,
      p.facing,
      0.16,
      1,
      1,
      1,
      p.kind === 'puddle' ? Math.min(0.85, p.life / 40) : 1,
      0,
      0,
      emissive,
      0,
    );
  }

  private enqueueParticles(particles: ParticleSystem): void {
    for (const p of particles.particles) {
      if (!p.active) continue;
      const alpha = p.kind === 'ambient' ? 0.24 : Math.max(0, Math.min(1, p.life / p.maxLife));
      const key: SpriteKey =
        p.kind === 'glass' ? 'glassShard' : p.kind === 'vomit' ? 'proj_vomit' : 'softGlow';
      this.pushQuad(
        key,
        p.x,
        p.y,
        p.size * 2.1,
        p.kind === 'vomit' ? p.size * 1.55 : p.size * 2.1,
        p.rotation,
        1,
        0.22,
        p.r,
        p.g,
        p.b,
        alpha,
        0,
        0,
        p.emissive,
        0,
      );
    }
  }

  public render(
    state: MatchState,
    camera: Camera25D,
    particles: ParticleSystem,
    time: number,
  ): void {
    if (!this.gl) {
      this.renderCanvas2DFallback(state, camera, particles);
      return;
    }

    const gl = this.gl;
    if (this.uploadedAtlasVersion !== this.atlas.version) {
      this.uploadAtlasTextures(gl);
    }
    if (!this.sceneFbo || !this.reflectFbo || !this.bloomA || !this.bloomB) {
      this.rebuildFramebuffers(gl, this.canvas.width, this.canvas.height);
    }
    const sceneFbo = this.sceneFbo!;
    const reflectFbo = this.reflectFbo!;
    const bloomA = this.bloomA!;
    const bloomB = this.bloomB!;

    const { fA, fB } = this.computeDynamicLights(state, time);
    const highFx = this.quality === 'high';

    // --- PASS 1: Planar Floor Reflections FBO (inverted fighters + projectiles + neon signs) ---
    if (highFx) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, reflectFbo.fbo);
      gl.viewport(0, 0, reflectFbo.width, reflectFbo.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      this.quadCount = 0;
      this.enqueueFighter(state.fighters[0], time);
      this.enqueueFighter(state.fighters[1], time);
      for (const p of state.projectiles) {
        if (p.kind !== 'puddle') this.enqueueProjectile(p);
      }
      this.flushBatch(gl, camera, time, true);
    }

    // --- PASS 2: Main 2.5D Scene FBO ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fbo);
    gl.viewport(0, 0, sceneFbo.width, sceneFbo.height);
    gl.clearColor(0.035, 0.012, 0.075, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 2a. Deep background exterior window + bar wall + neon signs + props
    this.quadCount = 0;
    this.pushQuad('skyWindow', 480, 148, 1080, 290, 0, 1, -3.5, 1, 1, 1, 1, 0, 0, 0.22, 0);
    this.pushQuad('barWall', 480, 215, 1140, 446, 0, 1, -1.8, 1, 1, 1, 1, 0, 0, 0.04, 0);

    // Flickering dive-bar neon signs framed cleanly below the top HP HUD!
    this.pushQuad('neonColdBeer', 205, 160, 148, 76, -0.05, 1, -1.5, 1, 1, 1, 1, 0, 0, 1.05 * fA, 0);
    this.pushQuad('neonLastCall', 480, 148, 214, 84, 0.02, 1, -1.5, 1, 1, 1, 1, 0, 0, 1.15 * fB, 0);
    this.pushQuad('neonLuhBar', 758, 160, 148, 76, 0.06, 1, -1.5, 1, 1, 1, 1, 0, 0, 1.0, 0);

    // Foreground-mid props flanking the ring
    this.pushQuad('jukebox', 76, 336, 148, 210, 0, 1, -0.8, 1, 1, 1, 1, 0, 0, 0.42, 0);
    this.pushQuad('keg', 886, 392, 88, 102, 0, 1, -0.8, 1, 1, 1, 1, 0, 0, 0.08, 0);
    this.pushQuad('keg', 892, 304, 82, 96, 0.08, 1, -0.8, 1, 1, 1, 1, 0, 0, 0.08, 0);
    this.pushQuad('barstool', 816, 378, 86, 108, -0.04, 1, -0.7, 1, 1, 1, 1, 0, 0, 0.08, 0);
    this.flushBatch(gl, camera, time, false);

    // 2b. True 3D Perspective Tilted Floor + Rippled Puddle Reflections!
    if (this.floorProg) {
      gl.useProgram(this.floorProg);
      gl.bindVertexArray(this.emptyVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, reflectFbo.tex);
      gl.uniform1i(gl.getUniformLocation(this.floorProg, 'uReflectTex'), 0);
      gl.uniform2f(gl.getUniformLocation(this.floorProg, 'uResolution'), ARENA_WIDTH, ARENA_HEIGHT);
      gl.uniform2f(gl.getUniformLocation(this.floorProg, 'uCamPos'), camera.x, camera.y);
      gl.uniform1f(gl.getUniformLocation(this.floorProg, 'uCamZoom'), camera.zoom);
      gl.uniform2f(gl.getUniformLocation(this.floorProg, 'uShake'), camera.shakeX, camera.shakeY);
      gl.uniform1f(gl.getUniformLocation(this.floorProg, 'uTime'), time);
      gl.uniform3fv(gl.getUniformLocation(this.floorProg, 'uLightPos'), this.lightPosData);
      gl.uniform4fv(gl.getUniformLocation(this.floorProg, 'uLightColor'), this.lightColData);
      gl.uniform1f(gl.getUniformLocation(this.floorProg, 'uEnableReflections'), highFx ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 2c. Ground drop shadows + 2.5D fighters + projectiles + particles
    this.quadCount = 0;
    for (const f of state.fighters) {
      const shScale = 1 / (1 + f.y / 210);
      this.pushQuad(
        'softGlow',
        f.x,
        FLOOR_SCREEN_Y + 6,
        106 * shScale,
        24 * shScale,
        0,
        1,
        0,
        0.03,
        0.01,
        0.06,
        0.72 * shScale,
      );
    }

    this.enqueueFighter(state.fighters[0], time);
    this.enqueueFighter(state.fighters[1], time);
    for (const p of state.projectiles) {
      this.enqueueProjectile(p);
    }
    this.enqueueParticles(particles);
    this.flushBatch(gl, camera, time, false);

    // 2d. Volumetric Dive-Bar Smoke & Neon Light Cones
    if (highFx && this.smokeProg) {
      gl.useProgram(this.smokeProg);
      gl.bindVertexArray(this.emptyVao);
      gl.uniform1f(gl.getUniformLocation(this.smokeProg, 'uTime'), time);
      gl.uniform2f(gl.getUniformLocation(this.smokeProg, 'uCamPos'), camera.x, camera.y);
      gl.uniform1f(gl.getUniformLocation(this.smokeProg, 'uFlickerA'), fA);
      gl.uniform1f(gl.getUniformLocation(this.smokeProg, 'uFlickerB'), fB);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // --- PASS 3: Half-Res GPU Neon Bloom ---
    if (highFx && this.bloomExtractProg && this.bloomBlurProg) {
      gl.disable(gl.BLEND);
      // Extract bright neon pixels -> bloomA
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
      gl.viewport(0, 0, bloomA.width, bloomA.height);
      gl.useProgram(this.bloomExtractProg);
      gl.bindVertexArray(this.emptyVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneFbo.tex);
      gl.uniform1i(gl.getUniformLocation(this.bloomExtractProg, 'uScene'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Horizontal blur -> bloomB
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.fbo);
      gl.useProgram(this.bloomBlurProg);
      gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
      gl.uniform1i(gl.getUniformLocation(this.bloomBlurProg, 'uTex'), 0);
      gl.uniform2f(gl.getUniformLocation(this.bloomBlurProg, 'uDir'), 2.0 / bloomA.width, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Vertical blur -> bloomA
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, bloomB.tex);
      gl.uniform2f(gl.getUniformLocation(this.bloomBlurProg, 'uDir'), 0, 2.0 / bloomA.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
    }

    // --- PASS 4: Final Post-Process Composite to Screen ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (this.postProg) {
      gl.disable(gl.BLEND);
      gl.useProgram(this.postProg);
      gl.bindVertexArray(this.emptyVao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneFbo.tex);
      gl.uniform1i(gl.getUniformLocation(this.postProg, 'uScene'), 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
      gl.uniform1i(gl.getUniformLocation(this.postProg, 'uBloom'), 1);

      gl.uniform2f(gl.getUniformLocation(this.postProg, 'uResolution'), this.canvas.width, this.canvas.height);
      gl.uniform1f(gl.getUniformLocation(this.postProg, 'uTime'), time);
      gl.uniform1f(gl.getUniformLocation(this.postProg, 'uBloomStrength'), highFx ? 0.68 : 0.0);
      gl.uniform1f(gl.getUniformLocation(this.postProg, 'uChromatic'), highFx ? camera.chromatic : 0);
      gl.uniform4f(
        gl.getUniformLocation(this.postProg, 'uFlash'),
        camera.flashRgb[0],
        camera.flashRgb[1],
        camera.flashRgb[2],
        camera.flashAlpha,
      );

      this.shockData.fill(0);
      const waves = camera.getShockwaves();
      for (let i = 0; i < Math.min(3, waves.length); i++) {
        const sw = waves[i]!;
        this.shockData[i * 4] = sw.x;
        this.shockData[i * 4 + 1] = sw.y;
        this.shockData[i * 4 + 2] = sw.age / sw.duration;
        this.shockData[i * 4 + 3] = highFx ? sw.strength : 0;
      }
      gl.uniform4fv(gl.getUniformLocation(this.postProg, 'uShockwaves'), this.shockData);
      gl.uniform1f(gl.getUniformLocation(this.postProg, 'uScanlines'), highFx ? 1 : 0);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
    }
  }

  private renderCanvas2DFallback(
    state: MatchState,
    camera: Camera25D,
    particles: ParticleSystem,
  ): void {
    const ctx = this.ctx2d;
    if (!ctx) return;
    const scaleX = this.canvas.width / ARENA_WIDTH;
    const scaleY = this.canvas.height / ARENA_HEIGHT;

    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.fillStyle = '#12071f';
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Draw atlas barWall and checkered floor cleanly in Canvas2D fallback
    const wall = this.atlas.regions.barWall;
    ctx.drawImage(this.atlas.diffuseCanvas, wall.x, wall.y, wall.w, wall.h, 0, 0, ARENA_WIDTH, 430);
    ctx.fillStyle = '#1c0f24';
    ctx.fillRect(0, 424, ARENA_WIDTH, ARENA_HEIGHT - 424);

    ctx.translate(camera.shakeX, camera.shakeY);
    for (const f of state.fighters) {
      const head = this.atlas.regions[this.atlas.getHeadKey(f.id)];
      const def = getFighterDef(f.id);
      const fy = FLOOR_SCREEN_Y - f.y;
      ctx.fillStyle = def.palette.primary;
      ctx.fillRect(f.x - 24, fy - 92, 48, 72);
      ctx.drawImage(
        this.atlas.diffuseCanvas,
        head.x,
        head.y,
        head.w,
        head.h,
        f.x - 36,
        fy - 144,
        72,
        72,
      );
    }
    for (const p of particles.particles) {
      if (!p.active) continue;
      ctx.fillStyle = `rgb(${Math.round(p.r * 255)}, ${Math.round(p.g * 255)}, ${Math.round(p.b * 255)})`;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.restore();
  }
}
