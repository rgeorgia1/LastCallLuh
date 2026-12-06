import { describe, expect, it } from 'vitest';
import { generateNormalMapRGBA } from '../src/client/render/NormalMapBaker';

describe('NormalMapBaker 3D normal & specular synthesis', () => {
  it('generates unit-length normals with smooth bevel slopes on opaque shapes and masks alpha=0 pixels', () => {
    const w = 16;
    const h = 16;
    const src = new Uint8ClampedArray(w * h * 4);
    // Draw an 8x8 centered white square
    for (let y = 4; y < 12; y++) {
      for (let x = 4; x < 12; x++) {
        const o = (y * w + x) * 4;
        src[o] = 220;
        src[o + 1] = 200;
        src[o + 2] = 240;
        src[o + 3] = 255;
      }
    }

    const out = generateNormalMapRGBA(src, w, h);
    expect(out.length).toBe(w * h * 4);

    // Transparent corner stays flat neutral normal with specular=0
    expect(out[0]).toBe(128);
    expect(out[1]).toBe(128);
    expect(out[2]).toBe(255);
    expect(out[3]).toBe(0);

    // Left edge pixel tilts left (nx < 0 -> R < 128); right edge pixel tilts right (nx > 0 -> R > 128)
    const leftEdgeR = out[(8 * w + 4) * 4]!;
    const rightEdgeR = out[(8 * w + 11) * 4]!;
    expect(leftEdgeR).toBeLessThan(128);
    expect(rightEdgeR).toBeGreaterThan(128);

    // Center pixel has positive Z and nonzero specular sheen
    const centerO = (8 * w + 8) * 4;
    expect(out[centerO + 2]!).toBeGreaterThan(200);
    expect(out[centerO + 3]!).toBeGreaterThan(80);
  });
});
