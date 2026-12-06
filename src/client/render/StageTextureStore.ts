import { STAGE_LIST } from '../../shared/stages';
import type { StageId } from '../../shared/types';
import { generateNormalMapRGBA } from './NormalMapBaker';

export interface StageGpuTextures {
  diffuse: WebGLTexture;
  normal: WebGLTexture;
  loaded: boolean;
}

/**
 * Loads the 3 illustrated comic-arcade stage backdrops into dedicated WebGL2
 * diffuse + auto-baked normal textures once at startup so switching stages is instant
 * and the painted art reacts to live moving neon lights and beat pulses.
 */
export class StageTextureStore {
  private readonly gl: WebGL2RenderingContext | null;
  private readonly gpuMap = new Map<StageId, StageGpuTextures>();
  private readonly imageMap = new Map<StageId, HTMLImageElement>();

  constructor(gl: WebGL2RenderingContext | null) {
    this.gl = gl;
    if (typeof window === 'undefined' || typeof Image === 'undefined') return;

    for (const st of STAGE_LIST) {
      if (gl) {
        const diffuse = this.createPlaceholderTex(gl, [18, 8, 32, 255]);
        const normal = this.createPlaceholderTex(gl, [128, 128, 255, 48]);
        this.gpuMap.set(st.id, { diffuse, normal, loaded: false });
      }

      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.imageMap.set(st.id, img);
        if (this.gl) {
          this.uploadStage(this.gl, st.id, img);
        }
      };
      img.src = st.imageUrl;
    }
  }

  public getGpu(id: StageId): StageGpuTextures | undefined {
    return this.gpuMap.get(id);
  }

  public getImage(id: StageId): HTMLImageElement | undefined {
    return this.imageMap.get(id);
  }

  private createPlaceholderTex(
    gl: WebGL2RenderingContext,
    rgba: [number, number, number, number],
  ): WebGLTexture {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array(rgba),
    );
    return tex;
  }

  private uploadStage(gl: WebGL2RenderingContext, id: StageId, img: HTMLImageElement): void {
    const entry = this.gpuMap.get(id);
    if (!entry) return;

    gl.bindTexture(gl.TEXTURE_2D, entry.diffuse);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

    // Bake crisp stage normal map at 480x270 (fast <8ms on mobile, silky bilinear lighting!)
    const nw = 480;
    const nh = 270;
    const tmp = document.createElement('canvas');
    tmp.width = nw;
    tmp.height = nh;
    const ctx = tmp.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, nw, nh);
      const src = ctx.getImageData(0, 0, nw, nh).data;
      const norm = generateNormalMapRGBA(src, nw, nh, {
        detailStrength: 2.1,
        bevelStrength: 0.0,
        domeStrength: 0.0,
        baseSpecular: 0.25,
      });
      gl.bindTexture(gl.TEXTURE_2D, entry.normal);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, nw, nh, 0, gl.RGBA, gl.UNSIGNED_BYTE, norm);
    }

    entry.loaded = true;
  }
}
