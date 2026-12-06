import { getFighterDef } from '../../shared/roster';
import { getStageDef } from '../../shared/stages';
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
import { buildFighterRigQuads, type RigDrawCommand } from './FighterRig';
import { GhostTrailSystem } from './GhostTrailSystem';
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
  STAGE_BG_FRAG,
} from './shaders';
import { StageTextureStore } from './StageTextureStore';

export type FxQuality = 'high' | 'lite';

interface FramebufferTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

const FLOATS_PER_VERTEX = 14;
const MAX_QUADS = 1024;

/**
 * Last Call Luh v2 WebGL2 2.5D Arcade Renderer:
 * - Illustrated comic-arcade stage backdrops with auto-baked normal maps & beat-synced lighting
 * - Beat-bouncing bar crowd silhouettes & smashable corner Jukebox cracks
 * - True perspective 3D stage floor with stage-specific palettes & rippled wet puddle reflections
 * - Connected 2-bone comic-inked fighter rigs + neon afterimage ghost trails
 * - Volumetric smoke & neon light cones, half-res GPU bloom, shockwaves & chromatic aberration
 */
export class WebGL25DRenderer {
  public readonly atlas: AtlasBaker;
  public readonly ghosts = new GhostTrailSystem();
  public readonly isWebGL: boolean;

  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly ctx2d: CanvasRenderingContext2D | null;
  private readonly stages: StageTextureStore;
  private quality: FxQuality = 'high';
  private uploadedAtlasVersion = 0;
  private crowdHype = 0;

  private stageBgProg: WebGLProgram | null = null;
  private litProg: WebGLProgram | null = null;
  private floorProg: WebGLProgram | null = null;
  private smokeProg: WebGLProgram | null = null;
  private bloomExtractProg: WebGLProgram | null = null;
  private bloomBlurProg: WebGLProgram | null = null;
  private postProg: WebGLProgram | null = null;

  private quadVao: WebGLVertexArrayObject | null = null;
  private quadVbo: WebGLBuffer | null = null;
  private emptyVao: WebGLVertexArrayObject | null = null;
  private diffuseTex: WebGLTexture | null = null;
  private normalTex: WebGLTexture | null = null;

  private sceneFbo: FramebufferTarget | null = null;
  private reflectFbo: FramebufferTarget | null = null;
  private bloomA: FramebufferTarget | null = null;
  private bloomB: FramebufferTarget | null = null;

  private readonly vertexData = new Float32Array(MAX_QUADS * 6 * FLOATS_PER_VERTEX);
  private quadCount = 0;
  private readonly lightPosData = new Float32Array(6 * 3);
  private readonly lightColData = new Float32Array(6 * 4);
  private readonly shockData = new Float32Array(3 * 4);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.atlas = new AtlasBaker();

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
      this.stages = new StageTextureStore(gl);
      this.initGL(gl);
    } else {
      this.gl = null;
      this.ctx2d = canvas.getContext('2d');
      this.isWebGL = false;
      this.stages = new StageTextureStore(null);
    }
  }

  public setQuality(quality: FxQuality): void {
    this.quality = quality;
  }

  public getQuality(): FxQuality {
    return this.quality;
  }

  public triggerCrowdHype(amount = 1): void {
    this.crowdHype = Math.min(1.5, Math.max(this.crowdHype, amount));
  }

  public spawnFighterGhost(f: FighterState, time: number): void {
    const def = getFighterDef(f.id);
    const cmds = buildFighterRigQuads(f, time, this.atlas.getHeadKey(f.id));
    this.ghosts.spawn(cmds, def.palette.rimRgb, 0.24);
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
    this.stageBgProg = this.linkProgram(gl, FULLSCREEN_VERT, STAGE_BG_FRAG);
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

  private pushRigCommands(cmds: readonly RigDrawCommand[], alphaScale = 1): void {
    for (let i = 0; i < cmds.length; i++) {
      const c = cmds[i]!;
      this.pushQuad(
        c.key,
        c.cx,
        c.cy,
        c.w,
        c.h,
        c.rot,
        c.flipX,
        c.zDepth,
        c.r,
        c.g,
        c.b,
        c.a * alphaScale,
        c.hitFlash,
        c.sickMix,
        c.emissive,
        c.zapPulse,
      );
    }
  }

  private flushBatch(
    gl: WebGL2RenderingContext,
    camera: Camera25D,
    time: number,
    reflectMode: boolean,
    ambientRgb: [number, number, number],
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
    gl.uniform3f(
      gl.getUniformLocation(this.litProg, 'uAmbient'),
      ambientRgb[0],
      ambientRgb[1],
      ambientRgb[2],
    );
    gl.uniform3fv(gl.getUniformLocation(this.litProg, 'uLightPos'), this.lightPosData);
    gl.uniform4fv(gl.getUniformLocation(this.litProg, 'uLightColor'), this.lightColData);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    const floatsUsed = this.quadCount * 6 * FLOATS_PER_VERTEX;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertexData.subarray(0, floatsUsed));
    gl.drawArrays(gl.TRIANGLES, 0, this.quadCount * 6);
    this.quadCount = 0;
  }

  private computeDynamicLights(
    state: MatchState,
    time: number,
    beatPulse: number,
  ): { fA: number; fB: number } {
    const stageDef = getStageDef(state.stageId);
    const fA = Math.sin(time * 17.3) * Math.sin(time * 37.1) > 0.75 ? 0.55 : 1.0;
    const fB = Math.sin(time * 13.1 + 1.4) * Math.sin(time * 29.7) > 0.78 ? 0.5 : 1.0;
    const bp = 1 + beatPulse * 0.24;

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

    const la = stageDef.lightA;
    const lb = stageDef.lightB;
    const lc = stageDef.lightC;

    setLight(0, 220, 145, 130, la[0] * fA * bp, la[1] * fA * bp, la[2] * fA * bp, 500);
    setLight(1, 480, 140, 135, lb[0] * fB * bp, lb[1] * fB * bp, lb[2] * fB * bp, 540);
    setLight(2, 745, 145, 130, lc[0] * bp, lc[1] * bp, lc[2] * bp, 490);
    setLight(3, 86, 330, 115, 1.15 * bp, 0.42 * bp, 0.92 * bp, 380);

    let slot = 4;
    if (state.superFreezeSlot !== null) {
      const f = state.fighters[state.superFreezeSlot];
      const def = getFighterDef(f.id);
      setLight(
        slot++,
        f.x,
        FLOOR_SCREEN_Y - f.y - 84,
        105,
        def.palette.rimRgb[0] * 2.1,
        def.palette.rimRgb[1] * 2.1,
        def.palette.rimRgb[2] * 2.1,
        560,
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

  private enqueueLivingBarOverlay(
    state: MatchState,
    time: number,
    beatPulse: number,
  ): void {
    // Beat-bouncing foreground/midground bar crowd silhouettes cheering on hype moments!
    const bounce = beatPulse * 10 + this.crowdHype * Math.abs(Math.sin(time * 16)) * 16;
    const patrons = [
      { x: 145, y: 406, scale: 0.72, flip: 1 as const, phase: 0 },
      { x: 255, y: 410, scale: 0.68, flip: -1 as const, phase: 1.4 },
      { x: 705, y: 408, scale: 0.7, flip: 1 as const, phase: 2.2 },
      { x: 822, y: 404, scale: 0.74, flip: -1 as const, phase: 0.8 },
    ];
    for (const p of patrons) {
      const sway = Math.sin(time * 4.5 + p.phase) * 0.06;
      this.pushQuad(
        'crowdPatron',
        p.x,
        p.y - bounce * (0.65 + (p.phase % 0.5)),
        88 * p.scale,
        118 * p.scale,
        sway,
        p.flip,
        -0.55,
        0.55,
        0.45,
        0.72,
        0.62,
      );
    }

    // Cracked glass overlay on left corner Jukebox / Door when smashed by Wall-Bounce!
    if (state.stageDamage.jukeboxHits > 0) {
      this.pushQuad(
        'crackedGlass',
        78,
        345,
        96,
        96,
        state.stageDamage.jukeboxHits * 0.35,
        1,
        -0.4,
        1,
        1,
        1,
        Math.min(0.95, 0.55 + state.stageDamage.jukeboxHits * 0.2),
        0,
        0,
        0.8,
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
      const alpha = p.kind === 'ambient' ? 0.22 : Math.max(0, Math.min(1, p.life / p.maxLife));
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
    dt: number,
    beatPulse: number,
  ): void {
    this.ghosts.update(dt);
    this.crowdHype = Math.max(0, this.crowdHype - dt * 1.15);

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

    const stageDef = getStageDef(state.stageId);
    const { fA, fB } = this.computeDynamicLights(state, time, beatPulse);
    const highFx = this.quality === 'high';
    const superDarken = state.superFreezeSlot !== null ? 0.78 : 0.0;

    // --- PASS 1: Planar Floor Reflections FBO ---
    if (highFx) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, reflectFbo.fbo);
      gl.viewport(0, 0, reflectFbo.width, reflectFbo.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      this.quadCount = 0;
      this.pushRigCommands(buildFighterRigQuads(state.fighters[0], time, this.atlas.getHeadKey(state.fighters[0].id)));
      this.pushRigCommands(buildFighterRigQuads(state.fighters[1], time, this.atlas.getHeadKey(state.fighters[1].id)));
      for (const p of state.projectiles) {
        if (p.kind !== 'puddle') this.enqueueProjectile(p);
      }
      this.flushBatch(gl, camera, time, true, stageDef.ambientRgb);
    }

    // --- PASS 2: Main 2.5D Scene FBO ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fbo);
    gl.viewport(0, 0, sceneFbo.width, sceneFbo.height);
    gl.clearColor(0.035, 0.012, 0.075, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 2a. Illustrated Comic-Arcade Stage Backdrop with live 6-light Normal Map lighting!
    const stageGpu = this.stages.getGpu(state.stageId);
    if (this.stageBgProg && stageGpu && stageGpu.loaded) {
      gl.disable(gl.BLEND);
      gl.useProgram(this.stageBgProg);
      gl.bindVertexArray(this.emptyVao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, stageGpu.diffuse);
      gl.uniform1i(gl.getUniformLocation(this.stageBgProg, 'uStageDiffuse'), 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, stageGpu.normal);
      gl.uniform1i(gl.getUniformLocation(this.stageBgProg, 'uStageNormal'), 1);

      gl.uniform2f(gl.getUniformLocation(this.stageBgProg, 'uResolution'), ARENA_WIDTH, ARENA_HEIGHT);
      gl.uniform2f(gl.getUniformLocation(this.stageBgProg, 'uCamPos'), camera.x, camera.y);
      gl.uniform1f(gl.getUniformLocation(this.stageBgProg, 'uCamZoom'), camera.zoom);
      gl.uniform2f(gl.getUniformLocation(this.stageBgProg, 'uShake'), camera.shakeX, camera.shakeY);
      gl.uniform3fv(gl.getUniformLocation(this.stageBgProg, 'uLightPos'), this.lightPosData);
      gl.uniform4fv(gl.getUniformLocation(this.stageBgProg, 'uLightColor'), this.lightColData);
      gl.uniform3f(
        gl.getUniformLocation(this.stageBgProg, 'uAmbient'),
        stageDef.ambientRgb[0],
        stageDef.ambientRgb[1],
        stageDef.ambientRgb[2],
      );
      gl.uniform1f(gl.getUniformLocation(this.stageBgProg, 'uBeatPulse'), beatPulse);
      gl.uniform1f(gl.getUniformLocation(this.stageBgProg, 'uDarken'), superDarken);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
    } else {
      // Brief boot fallback before illustrated stage JPG finishes loading (<50ms)
      this.quadCount = 0;
      this.pushQuad('skyWindow', 480, 148, 1080, 290, 0, 1, -3.5, 1, 1, 1, 1, 0, 0, 0.22, 0);
      this.pushQuad('barWall', 480, 215, 1140, 446, 0, 1, -1.8, 1, 1, 1, 1, 0, 0, 0.04, 0);
      this.flushBatch(gl, camera, time, false, stageDef.ambientRgb);
    }

    // 2b. Living beat-synced bar patrons & smashed corner props
    this.quadCount = 0;
    this.enqueueLivingBarOverlay(state, time, beatPulse);
    this.flushBatch(gl, camera, time, false, stageDef.ambientRgb);

    // 2c. True 3D Perspective Stage Floor + Rippled Wet Puddle Reflections!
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
      gl.uniform3f(
        gl.getUniformLocation(this.floorProg, 'uFloorDark'),
        stageDef.floorDarkRgb[0],
        stageDef.floorDarkRgb[1],
        stageDef.floorDarkRgb[2],
      );
      gl.uniform3f(
        gl.getUniformLocation(this.floorProg, 'uFloorLight'),
        stageDef.floorLightRgb[0],
        stageDef.floorLightRgb[1],
        stageDef.floorLightRgb[2],
      );
      gl.uniform1f(gl.getUniformLocation(this.floorProg, 'uBeatPulse'), beatPulse);
      gl.uniform1f(gl.getUniformLocation(this.floorProg, 'uEnableReflections'), highFx ? 1 : 0);
      gl.uniform1f(gl.getUniformLocation(this.floorProg, 'uDarken'), superDarken);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 2d. Ground shadows + Neon Afterimage Ghost Trails + Connected 2.5D Fighters + Projectiles + Particles
    this.quadCount = 0;
    for (const f of state.fighters) {
      const shScale = 1 / (1 + f.y / 210);
      this.pushQuad(
        'softGlow',
        f.x,
        FLOOR_SCREEN_Y + 6,
        112 * shScale,
        26 * shScale,
        0,
        1,
        0,
        0.03,
        0.01,
        0.06,
        0.74 * shScale,
      );
    }

    for (const g of this.ghosts.ghosts) {
      const fade = Math.max(0, g.life / g.maxLife);
      this.pushRigCommands(g.commands, fade * 0.72);
    }

    this.pushRigCommands(
      buildFighterRigQuads(state.fighters[0], time, this.atlas.getHeadKey(state.fighters[0].id)),
    );
    this.pushRigCommands(
      buildFighterRigQuads(state.fighters[1], time, this.atlas.getHeadKey(state.fighters[1].id)),
    );

    for (const p of state.projectiles) {
      this.enqueueProjectile(p);
    }
    this.enqueueParticles(particles);
    this.flushBatch(gl, camera, time, false, [0.58, 0.5, 0.68]);

    // 2e. Volumetric Dive-Bar Smoke & Beat-Pulsing Neon Light Cones
    if (highFx && this.smokeProg) {
      gl.useProgram(this.smokeProg);
      gl.bindVertexArray(this.emptyVao);
      gl.uniform1f(gl.getUniformLocation(this.smokeProg, 'uTime'), time);
      gl.uniform2f(gl.getUniformLocation(this.smokeProg, 'uCamPos'), camera.x, camera.y);
      gl.uniform1f(gl.getUniformLocation(this.smokeProg, 'uFlickerA'), fA);
      gl.uniform1f(gl.getUniformLocation(this.smokeProg, 'uFlickerB'), fB);
      gl.uniform1f(gl.getUniformLocation(this.smokeProg, 'uBeatPulse'), beatPulse);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // --- PASS 3: Half-Res GPU Neon Bloom ---
    if (highFx && this.bloomExtractProg && this.bloomBlurProg) {
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
      gl.viewport(0, 0, bloomA.width, bloomA.height);
      gl.useProgram(this.bloomExtractProg);
      gl.bindVertexArray(this.emptyVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneFbo.tex);
      gl.uniform1i(gl.getUniformLocation(this.bloomExtractProg, 'uScene'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.fbo);
      gl.useProgram(this.bloomBlurProg);
      gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
      gl.uniform1i(gl.getUniformLocation(this.bloomBlurProg, 'uTex'), 0);
      gl.uniform2f(gl.getUniformLocation(this.bloomBlurProg, 'uDir'), 2.0 / bloomA.width, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, bloomB.tex);
      gl.uniform2f(gl.getUniformLocation(this.bloomBlurProg, 'uDir'), 0, 2.0 / bloomA.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
    }

    // --- PASS 4: Final Post-Process Composite ---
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
      gl.uniform1f(gl.getUniformLocation(this.postProg, 'uBloomStrength'), highFx ? 0.62 : 0.0);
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
    const stageImg = this.stages.getImage(state.stageId);
    if (stageImg) {
      ctx.drawImage(stageImg, 0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    } else {
      ctx.fillStyle = '#12071f';
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    }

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
