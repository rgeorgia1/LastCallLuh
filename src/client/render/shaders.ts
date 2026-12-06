/**
 * GLSL ES 3.00 shaders for Last Call Luh v2:
 * 1. stageBg     - Illustrated comic-arcade stage with normal-mapped 6-light lighting & beat pulse
 * 2. lit25d      - Cel-shaded normal-mapped fighter/prop batch shader with rim, flash, sick & zap FX
 * 3. floor3d     - Perspective tilted stage floor + rippled wet puddle reflections & stage palettes
 * 4. smokeFog    - Volumetric scrolling dive-bar smoke haze & beat-synced neon light cones
 * 5. bloom       - Half-resolution emissive extraction + separable GPU glow blur
 * 6. post        - Final composite with radial impact shockwaves, chromatic aberration & subtle CRT
 */

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

export const STAGE_BG_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uStageDiffuse;
uniform sampler2D uStageNormal;
uniform vec2 uResolution;
uniform vec2 uCamPos;
uniform float uCamZoom;
uniform vec2 uShake;
uniform vec3 uLightPos[6];
uniform vec4 uLightColor[6];
uniform vec3 uAmbient;
uniform float uBeatPulse;
uniform float uDarken; // Super freeze dramatic spotlight dim

in vec2 vUv;
out vec4 fragColor;

void main() {
  // Subtle 2.5D camera parallax framing the illustrated stage backdrop
  vec2 camDelta = (uCamPos - uResolution * 0.5) / uResolution;
  float bgZoom = 1.0 + (uCamZoom - 1.0) * 0.52;
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  uv = (uv - 0.5) / bgZoom + 0.5 + camDelta * vec2(0.24, 0.14) - (uShake / uResolution) * 0.45;
  uv = clamp(uv, vec2(0.002), vec2(0.998));

  vec3 base = texture(uStageDiffuse, uv).rgb;
  vec4 nSample = texture(uStageNormal, uv);
  vec3 N = normalize(nSample.rgb * 2.0 - 1.0);
  float specMask = nSample.a;

  vec2 worldPos = vec2(uv.x * uResolution.x, uv.y * uResolution.y);

  // Dynamic point lights + beat-synced neon glow across painted walls/bottles!
  vec3 lighting = uAmbient * (0.94 + uBeatPulse * 0.08);
  vec3 viewDir = vec3(0.0, 0.0, 1.0);

  for (int i = 0; i < 6; i++) {
    vec4 lc = uLightColor[i];
    if (lc.w <= 1.0) continue;
    vec3 lPos = uLightPos[i];
    vec3 delta = vec3(lPos.xy - worldPos, lPos.z * 1.1);
    float dist = length(delta);
    float atten = clamp(1.0 - dist / (lc.w * 1.15), 0.0, 1.0);
    atten = atten * atten;
    vec3 L = delta / max(dist, 0.001);
    float wrapDiff = max((dot(N, L) + 0.45) / 1.45, 0.0);
    vec3 H = normalize(L + viewDir);
    float spec = pow(max(dot(N, H), 0.0), 14.0) * specMask * 0.42;
    lighting += lc.rgb * (wrapDiff * 0.55 + spec) * atten;
  }

  // Keep painted neon signs luminous so GPU bloom lifts them right off the brick!
  float peak = max(base.r, max(base.g, base.b));
  float neonBoost = smoothstep(0.68, 0.96, peak) * (0.28 + uBeatPulse * 0.24);
  vec3 lit = base * lighting + base * neonBoost;

  // Dramatic Guilty Gear midnight dim during Super Cut-In freeze!
  lit *= mix(1.0, 0.26, uDarken);

  fragColor = vec4(lit, 1.0);
}
`;

export const LIT_25D_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec4 aFx;
layout(location = 4) in vec2 aNormalFlip;

uniform vec2 uResolution;
uniform vec2 uCamPos;
uniform float uCamZoom;
uniform vec2 uShake;
uniform float uReflectMode;

out vec2 vUv;
out vec2 vWorldPos;
out vec4 vColor;
out vec4 vFx;
out vec2 vNormalFlip;

void main() {
  vUv = aUv;
  vWorldPos = aPos;
  vColor = aColor;
  vFx = aFx;
  vNormalFlip = aNormalFlip;

  float parallax = clamp(1.0 + aNormalFlip.y * 0.16, 0.35, 1.25);
  vec2 camOffset = (uCamPos - uResolution * 0.5) * parallax;
  vec2 screenPos = (aPos - (uResolution * 0.5 + camOffset)) * uCamZoom + uResolution * 0.5 + uShake * parallax;

  if (uReflectMode > 0.5) {
    float floorY = 456.0;
    float dy = floorY - aPos.y;
    float reflY = floorY + dy * 0.58;
    vec2 rPos = vec2(aPos.x, reflY);
    screenPos = (rPos - (uResolution * 0.5 + camOffset)) * uCamZoom + uResolution * 0.5 + uShake;
  }

  vec2 ndc = (screenPos / uResolution) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

export const LIT_25D_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uDiffuse;
uniform sampler2D uNormal;
uniform vec3 uLightPos[6];
uniform vec4 uLightColor[6];
uniform vec3 uAmbient;
uniform float uTime;
uniform float uReflectMode;

in vec2 vUv;
in vec2 vWorldPos;
in vec4 vColor;
in vec4 vFx;
in vec2 vNormalFlip;

out vec4 fragColor;

void main() {
  vec4 tex = texture(uDiffuse, vUv);
  if (tex.a < 0.02) discard;

  vec3 base = tex.rgb * vColor.rgb;
  float alpha = tex.a * vColor.a;

  vec4 nSample = texture(uNormal, vUv);
  vec3 N = normalize(nSample.rgb * 2.0 - 1.0);
  N.x *= vNormalFlip.x;
  float specMask = nSample.a;

  vec3 lighting = uAmbient;
  vec3 viewDir = vec3(0.0, 0.0, 1.0);

  for (int i = 0; i < 6; i++) {
    vec4 lc = uLightColor[i];
    if (lc.w <= 1.0) continue;
    vec3 lPos = uLightPos[i];
    vec3 delta = vec3(lPos.xy - vWorldPos, lPos.z);
    float dist = length(delta);
    float atten = clamp(1.0 - dist / lc.w, 0.0, 1.0);
    atten = atten * atten;
    vec3 L = delta / max(dist, 0.001);

    // Subtle arcade comic cel-step blended with smooth 3D wrap lighting
    float rawDiff = max((dot(N, L) + 0.34) / 1.34, 0.0);
    float celDiff = mix(rawDiff, smoothstep(0.18, 0.55, rawDiff) * 0.82 + 0.22, 0.38);

    vec3 H = normalize(L + viewDir);
    float spec = pow(max(dot(N, H), 0.0), 18.0) * specMask * 0.58;

    float rim = pow(1.0 - max(N.z, 0.0), 2.1) * (0.3 + rawDiff * 0.7);
    lighting += lc.rgb * (celDiff * 0.85 + spec + rim * 0.45) * atten;
  }

  // Subtle signature comic cyan-left / magenta-right edge rim matching buddy heads!
  float edgeRim = pow(1.0 - max(N.z, 0.0), 2.4);
  vec3 comicRim = mix(vec3(0.0, 0.9, 1.0), vec3(1.0, 0.16, 0.62), smoothstep(-0.2, 0.2, N.x));
  vec3 lit = base * lighting + comicRim * edgeRim * 0.18 * step(0.12, max(base.r, max(base.g, base.b)));

  if (vFx.z > 0.01) {
    lit += base * vFx.z;
  }

  if (vFx.y > 0.01) {
    float luma = dot(lit, vec3(0.299, 0.587, 0.114));
    vec3 sickColor = vec3(luma * 0.52 + 0.14, luma * 1.18 + 0.24, luma * 0.24);
    lit = mix(lit, sickColor, clamp(vFx.y * 0.78, 0.0, 0.85));
  }

  if (vFx.w > 0.01) {
    float pulse = step(0.5, fract(uTime * 22.0));
    vec3 zapCol = mix(vec3(0.05, 0.96, 1.0), vec3(1.0, 1.0, 1.0), pulse);
    lit = mix(lit, zapCol * 1.4, vFx.w * (0.55 + pulse * 0.35));
  }

  if (vFx.x > 0.01) {
    lit = mix(lit, vec3(1.35, 1.25, 1.45), clamp(vFx.x, 0.0, 1.0));
  }

  if (uReflectMode > 0.5) {
    float fade = clamp(1.0 - max(0.0, 456.0 - vWorldPos.y) / 185.0, 0.0, 1.0);
    fragColor = vec4(lit * 0.92, alpha * fade * 0.72);
    return;
  }

  fragColor = vec4(lit, alpha);
}
`;

export const FLOOR_3D_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uReflectTex;
uniform vec2 uResolution;
uniform vec2 uCamPos;
uniform float uCamZoom;
uniform vec2 uShake;
uniform float uTime;
uniform vec3 uLightPos[6];
uniform vec4 uLightColor[6];
uniform vec3 uFloorDark;
uniform vec3 uFloorLight;
uniform float uBeatPulse;
uniform float uEnableReflections;
uniform float uDarken;

in vec2 vUv;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 screenPos = vec2(vUv.x * uResolution.x, (1.0 - vUv.y) * uResolution.y);
  vec2 camOffset = uCamPos - uResolution * 0.5;
  vec2 worldScreen = (screenPos - uShake - uResolution * 0.5) / uCamZoom + uResolution * 0.5 + camOffset;

  float floorHorizonY = 434.0;
  if (worldScreen.y < floorHorizonY) discard;

  float depth = max(0.04, (worldScreen.y - floorHorizonY) / 136.0);
  float zPlane = 1.0 / depth;
  float worldX3d = (worldScreen.x - uCamPos.x) * (0.48 + 0.52 / max(0.32, depth)) + uCamPos.x;

  // Perspective plank / tile texture
  vec2 tileUv = vec2(worldX3d * 0.022, zPlane * 0.72);
  vec2 cell = floor(tileUv);
  vec2 fCell = fract(tileUv);
  float checker = mod(cell.x + cell.y, 2.0);
  float grout = smoothstep(0.0, 0.05, fCell.x) * smoothstep(0.0, 0.05, fCell.y) *
                smoothstep(0.0, 0.05, 1.0 - fCell.x) * smoothstep(0.0, 0.05, 1.0 - fCell.y);

  vec3 floorCol = mix(uFloorDark, uFloorLight, checker) * (0.72 + 0.28 * grout);

  // Sticky spilled-beer / rain puddle ripples
  float puddleNoise = valueNoise(vec2(worldX3d * 0.012, zPlane * 0.55));
  float puddle = smoothstep(0.48, 0.68, puddleNoise);
  float ripple = sin(worldX3d * 0.09 + uTime * 3.4) * cos(zPlane * 3.8 - uTime * 2.1) * 0.0042 * puddle;

  vec3 floorLights = vec3(0.32, 0.22, 0.42) * (1.0 + uBeatPulse * 0.14);
  for (int i = 0; i < 6; i++) {
    vec4 lc = uLightColor[i];
    if (lc.w <= 1.0) continue;
    float dx = uLightPos[i].x - worldScreen.x;
    float dy = (uLightPos[i].y - worldScreen.y) * 0.65;
    float d = length(vec2(dx, dy));
    float atten = clamp(1.0 - d / (lc.w * 1.18), 0.0, 1.0);
    atten = atten * atten;
    floorLights += lc.rgb * atten * (0.48 + puddle * 0.88);
  }

  vec3 col = floorCol * floorLights;

  if (uEnableReflections > 0.5) {
    vec2 reflUv = clamp(vUv + vec2(ripple * 2.2, ripple * 0.9), vec2(0.002), vec2(0.998));
    vec4 refl = texture(uReflectTex, reflUv);
    float reflMask = (0.42 + puddle * 0.54) * smoothstep(0.03, 0.24, depth);
    col = mix(col, col + refl.rgb * 1.5, refl.a * reflMask);
  }

  // Beat-pulsed neon floor edge sheen
  float seam = smoothstep(7.0, 0.0, abs(worldScreen.y - (floorHorizonY + 3.0)));
  col += vec3(1.0, 0.18, 0.55) * seam * (0.34 + uBeatPulse * 0.22);
  float cyanSeam = smoothstep(14.0, 0.0, abs(worldScreen.y - (floorHorizonY + 12.0)));
  col += vec3(0.0, 0.92, 1.0) * cyanSeam * (0.14 + uBeatPulse * 0.1);

  col *= mix(1.0, 0.28, uDarken);

  float edgeFade = smoothstep(floorHorizonY, floorHorizonY + 12.0, worldScreen.y);
  fragColor = vec4(col, edgeFade * 0.88);
}
`;

export const SMOKE_FOG_FRAG = `#version 300 es
precision highp float;

uniform float uTime;
uniform vec2 uCamPos;
uniform float uFlickerA;
uniform float uFlickerB;
uniform float uBeatPulse;

in vec2 vUv;
out vec4 fragColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p *= 2.04;
    a *= 0.5;
  }
  return v;
}

void main() {
  float camShift = (uCamPos.x - 480.0) * 0.0005;
  vec2 p = vec2(vUv.x * 3.4 + uTime * 0.055 + camShift, vUv.y * 2.2 - uTime * 0.015);
  float smoke = fbm(p);

  float topMask = smoothstep(0.18, 0.96, vUv.y);
  float coneLeft = exp(-pow((vUv.x - 0.24 - (1.0 - vUv.y) * 0.08 + camShift * 0.6) * 4.2, 2.0));
  float coneMid = exp(-pow((vUv.x - 0.52 + camShift * 0.6) * 3.8, 2.0));
  float coneRight = exp(-pow((vUv.x - 0.78 + (1.0 - vUv.y) * 0.08 + camShift * 0.6) * 4.2, 2.0));

  float pulse = 0.92 + uBeatPulse * 0.28;
  vec3 shaft = vec3(0.0, 0.92, 1.0) * coneLeft * (0.11 * uFlickerA * pulse) +
               vec3(1.0, 0.16, 0.56) * coneMid * (0.13 * uFlickerB * pulse) +
               vec3(1.0, 0.72, 0.18) * coneRight * (0.09 * pulse);

  vec3 hazeCol = mix(vec3(0.18, 0.06, 0.26), vec3(0.45, 0.12, 0.42), smoke);
  vec3 finalCol = shaft * (0.55 + smoke * 0.7) * topMask + hazeCol * smoke * 0.07;
  float alpha = clamp((length(shaft) * topMask + smoke * 0.09), 0.0, 0.34);

  fragColor = vec4(finalCol, alpha);
}
`;

export const BLOOM_EXTRACT_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uScene;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec3 col = texture(uScene, vUv).rgb;
  float peak = max(col.r, max(col.g, col.b));
  float contrib = smoothstep(0.76, 1.32, peak);
  fragColor = vec4(col * contrib, 1.0);
}
`;

export const BLOOM_BLUR_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uTex;
uniform vec2 uDir;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

export const POST_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uResolution;
uniform float uTime;
uniform float uBloomStrength;
uniform float uChromatic;
uniform vec4 uFlash;
uniform vec4 uShockwaves[3];
uniform float uScanlines;

in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(1.0, uResolution.y);
  float extraChroma = 0.0;

  for (int i = 0; i < 3; i++) {
    vec4 sw = uShockwaves[i];
    if (sw.w <= 0.001) continue;
    vec2 diff = uv - sw.xy;
    vec2 scaled = vec2(diff.x * aspect, diff.y);
    float dist = length(scaled);
    float radius = sw.z * 0.62;
    float ring = exp(-pow((dist - radius) * 16.0, 2.0)) * (1.0 - sw.z);
    vec2 dir = dist > 0.001 ? diff / dist : vec2(0.0);
    uv -= dir * ring * sw.w * 0.032;
    extraChroma += ring * sw.w * 0.65;
  }

  uv = clamp(uv, vec2(0.001), vec2(0.999));

  float ca = (uChromatic * 0.0075 + extraChroma * 0.006);
  vec2 caOffset = (uv - 0.5) * ca * 2.2;
  vec3 sceneCol;
  if (ca > 0.0004) {
    sceneCol.r = texture(uScene, clamp(uv + caOffset, 0.001, 0.999)).r;
    sceneCol.g = texture(uScene, uv).g;
    sceneCol.b = texture(uScene, clamp(uv - caOffset, 0.001, 0.999)).b;
  } else {
    sceneCol = texture(uScene, uv).rgb;
  }

  vec3 bloomCol = texture(uBloom, uv).rgb;
  vec3 col = sceneCol + bloomCol * uBloomStrength;

  if (uScanlines > 0.5) {
    float scan = 0.97 + 0.03 * sin(vUv.y * uResolution.y * 1.45);
    col *= scan;
  }

  col = mix(col, uFlash.rgb, clamp(uFlash.a, 0.0, 0.6));

  vec2 vigUv = (vUv - 0.5) * vec2(1.12, 1.25);
  float vig = 1.0 - smoothstep(0.48, 0.95, length(vigUv)) * 0.36;
  col *= vig;

  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
