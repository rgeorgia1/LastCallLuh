export interface NormalBakeOptions {
  /** Strength of Sobel luminance detail bumps (0..4). */
  detailStrength: number;
  /** Strength of alpha-edge 3D bevel curvature (0..4). */
  bevelStrength: number;
  /** Soft spherical dome curvature across the sprite bounds (0..1.5). */
  domeStrength: number;
  /** Base specular shininess (0..1) packed into the alpha channel. */
  baseSpecular: number;
}

export const DEFAULT_NORMAL_OPTS: NormalBakeOptions = {
  detailStrength: 1.35,
  bevelStrength: 2.1,
  domeStrength: 0.55,
  baseSpecular: 0.35,
};

/**
 * Generates a paired RGBA normal+specular texture from any 2D sprite's RGBA pixels.
 * RGB encodes tangent-space normal mapped from [-1, 1] -> [0, 255];
 * A encodes per-pixel specular sheen [0, 255].
 * Pure function with zero DOM dependencies so it is unit-tested in Vitest.
 */
export function generateNormalMapRGBA(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  opts: Partial<NormalBakeOptions> = {},
): Uint8ClampedArray {
  const cfg: NormalBakeOptions = { ...DEFAULT_NORMAL_OPTS, ...opts };
  const total = width * height;
  const lum = new Float32Array(total);
  const alphaMask = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const r = (src[o] ?? 0) / 255;
    const g = (src[o + 1] ?? 0) / 255;
    const b = (src[o + 2] ?? 0) / 255;
    const a = (src[o + 3] ?? 0) / 255;
    lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) * a;
    alphaMask[i] = a;
  }

  // Approximate smooth bevel height by blurring alpha mask in two fast separable passes
  const temp = new Float32Array(total);
  const bevel = new Float32Array(total);
  const radius = Math.max(2, Math.min(6, Math.round(Math.min(width, height) * 0.045)));

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let dx = -radius; dx <= radius; dx++) {
        const sx = x + dx;
        if (sx >= 0 && sx < width) {
          sum += alphaMask[row + sx] ?? 0;
          count++;
        }
      }
      temp[row + x] = count > 0 ? sum / count : 0;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const sy = y + dy;
        if (sy >= 0 && sy < height) {
          sum += temp[sy * width + x] ?? 0;
          count++;
        }
      }
      bevel[y * width + x] = count > 0 ? sum / count : 0;
    }
  }

  const out = new Uint8ClampedArray(total * 4);
  const sample = (arr: Float32Array, x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= width ? width - 1 : x;
    const cy = y < 0 ? 0 : y >= height ? height - 1 : y;
    return arr[cy * width + cx] ?? 0;
  };

  const invHalfW = width > 1 ? 2 / (width - 1) : 0;
  const invHalfH = height > 1 ? 2 / (height - 1) : 0;

  for (let y = 0; y < height; y++) {
    const nyDome = (y * invHalfH - 1) * cfg.domeStrength;
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const o = idx * 4;
      const a = alphaMask[idx] ?? 0;
      if (a < 0.01) {
        out[o] = 128;
        out[o + 1] = 128;
        out[o + 2] = 255;
        out[o + 3] = 0;
        continue;
      }

      // Sobel gradients on luminance and alpha bevel
      const lL = sample(lum, x - 1, y);
      const lR = sample(lum, x + 1, y);
      const lU = sample(lum, x, y - 1);
      const lD = sample(lum, x, y + 1);

      const bL = sample(bevel, x - 1, y);
      const bR = sample(bevel, x + 1, y);
      const bU = sample(bevel, x, y - 1);
      const bD = sample(bevel, x, y + 1);

      const nxDome = (x * invHalfW - 1) * cfg.domeStrength;

      let nx = (lL - lR) * cfg.detailStrength + (bL - bR) * cfg.bevelStrength + nxDome;
      let ny = (lU - lD) * cfg.detailStrength + (bU - bD) * cfg.bevelStrength + nyDome;
      let nz = 1.0;

      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      out[o] = Math.round((nx * 0.5 + 0.5) * 255);
      // Flip Y slightly for standard screen-space top-down light direction
      out[o + 1] = Math.round((-ny * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);

      const spec = Math.min(1, cfg.baseSpecular + (lum[idx] ?? 0) * 0.45);
      out[o + 3] = Math.round(spec * 255);
    }
  }

  return out;
}
