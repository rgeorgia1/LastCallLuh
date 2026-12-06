/**
 * GLSL ES 3.00 shaders for Last Call Luh's 2.5D dive-bar arena:
 * 1. lit25d      - Normal-mapped multi-point-light sprite shader with rim, flash, sick & zap FX
 * 2. floor3d     - True perspective tilted checkered linoleum floor + rippled wet puddle reflections
 * 3. smokeFog    - Volumetric scrolling dive-bar smoke haze & overhead neon light cones
 * 4. bloom       - Half-resolution emissive extraction + separable GPU glow blur
 * 5. post        - Final composite with radial impact shockwaves, chromatic aberration & subtle CRT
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

export const LIT_25D_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;     // World/screen space pos in logical 960x540 coords
layout(location = 1) in vec2 aUv;      // Atlas UV
layout(location = 2) in vec4 aColor;   // RGBA tint (RGB tint, A opacity)
layout(location = 3) in vec4 aFx;      // x=hitFlash, y=sickMix, z=emissiveBoost, w=zapPulse
layout(location = 4) in vec2 aNormalFlip; // x=flipX (+1/-1), y=zDepth (-4..+1)

uniform vec2 uResolution;
uniform vec2 uCamPos;
uniform float uCamZoom;
uniform vec2 uShake;
uniform float uReflectMode; // 0 = normal, 1 = floor reflection pass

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

  // 2.5D parallax shift based on depth layer (aNormalFlip.y)
  float parallax = clamp(1.0 + aNormalFlip.y * 0.16, 0.35, 1.25);
  vec2 camOffset = (uCamPos - uResolution * 0.5) * parallax;
  vec2 screenPos = (aPos - (uResolution * 0.5 + camOffset)) * uCamZoom + uResolution * 0.5 + uShake * parallax;

  if (uReflectMode > 0.5) {
    // Project inverted sprites smoothly into the perspective floor reflection target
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
uniform vec3 uLightPos[6];   // xy in logical 960x540, z = light height/radius
uniform vec4 uLightColor[6]; // rgb * intensity, w = radius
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

  // Sample paired auto-baked 3D normal & specular map
  vec4 nSample = texture(uNormal, vUv);
  vec3 N = normalize(nSample.rgb * 2.0 - 1.0);
  N.x *= vNormalFlip.x;
  float specMask = nSample.a;

  // Dynamic 2.5D multi-point lighting (neon signs + projectiles + Supers)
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

    float ndotl = max(dot(N, L), 0.0);
    // Subtle wrap lighting keeps 2D sprites vibrant while showing 3D curvature
    float wrapDiff = max((dot(N, L) + 0.32) / 1.32, 0.0);

    vec3 H = normalize(L + viewDir);
    float spec = pow(max(dot(N, H), 0.0), 18.0) * specMask * 0.65;

    // 2.5D colored neon rim highlight on silhouette edges
    float rim = pow(1.0 - max(N.z, 0.0), 2.2) * (0.25 + ndotl * 0.75);

    lighting += lc.rgb * (wrapDiff * 0.92 + spec + rim * 0.42) * atten;
  }

  vec3 lit = base * lighting;

  // Emissive boost (neon signs, lasers, sparks glow cleanly into bloom pass)
  if (vFx.z > 0.01) {
    lit += base * vFx.z;
  }

  // Seasick-green nausea ramp on KO / Ape vomit charge
  if (vFx.y > 0.01) {
    float luma = dot(lit, vec3(0.299, 0.587, 0.114));
    vec3 sickColor = vec3(luma * 0.52 + 0.14, luma * 1.18 + 0.24, luma * 0.24);
    lit = mix(lit, sickColor, clamp(vFx.y * 0.78, 0.0, 0.85));
  }

  // Electric skeleton zap flicker (Guyborg Super!)
  if (vFx.w > 0.01) {
    float pulse = step(0.5, fract(uTime * 22.0));
    vec3 zapCol = mix(vec3(0.05, 0.96, 1.0), vec3(1.0, 1.0, 1.0), pulse);
    lit = mix(lit, zapCol * 1.4, vFx.w * (0.55 + pulse * 0.35));
  }

  // Crisp white/cyan hit flash
  if (vFx.x > 0.01) {
    lit = mix(lit, vec3(1.35, 1.25, 1.45), clamp(vFx.x, 0.0, 1.0));
  }

  if (uReflectMode > 0.5) {
    // Fade wet floor reflection naturally by distance below floor line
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
uniform float uEnableReflections;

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
  // Reconstruct logical screen Y from fragment UV
  vec2 screenPos = vec2(vUv.x * uResolution.x, (1.0 - vUv.y) * uResolution.y);
  vec2 camOffset = uCamPos - uResolution * 0.5;
  vec2 worldScreen = (screenPos - uShake - uResolution * 0.5) / uCamZoom + uResolution * 0.5 + camOffset;

  float floorHorizonY = 424.0;
  if (worldScreen.y < floorHorizonY) discard;

  // True 3D plane perspective projection (Mode-7 / 2.5D tilted bar floor)
  float depth = max(0.04, (worldScreen.y - floorHorizonY) / 140.0);
  float zPlane = 1.0 / depth;
  float worldX3d = (worldScreen.x - uCamPos.x) * (0.48 + 0.52 / max(0.32, depth)) + uCamPos.x;

  // Worn checkered dive-bar linoleum tiles receding into 3D depth
  vec2 tileUv = vec2(worldX3d * 0.022, zPlane * 0.75);
  vec2 cell = floor(tileUv);
  vec2 fCell = fract(tileUv);
  float checker = mod(cell.x + cell.y, 2.0);
  float grout = smoothstep(0.0, 0.05, fCell.x) * smoothstep(0.0, 0.05, fCell.y) *
                smoothstep(0.0, 0.05, 1.0 - fCell.x) * smoothstep(0.0, 0.05, 1.0 - fCell.y);

  vec3 darkTile = vec3(0.07, 0.035, 0.11);
  vec3 lightTile = vec3(0.20, 0.13, 0.24);
  vec3 floorCol = mix(darkTile, lightTile, checker) * (0.72 + 0.28 * grout);

  // Scuffs & sticky spilled-beer puddle map
  float puddleNoise = valueNoise(vec2(worldX3d * 0.012, zPlane * 0.55));
  float puddle = smoothstep(0.50, 0.68, puddleNoise);
  float ripple = sin(worldX3d * 0.09 + uTime * 3.4) * cos(zPlane * 3.8 - uTime * 2.1) * 0.004 * puddle;

  // Dynamic neon point-light specular pools across the sticky floor
  vec3 floorLights = vec3(0.28, 0.18, 0.36);
  for (int i = 0; i < 6; i++) {
    vec4 lc = uLightColor[i];
    if (lc.w <= 1.0) continue;
    float dx = uLightPos[i].x - worldScreen.x;
    float dy = (uLightPos[i].y - worldScreen.y) * 0.65;
    float d = length(vec2(dx, dy));
    float atten = clamp(1.0 - d / (lc.w * 1.15), 0.0, 1.0);
    atten = atten * atten;
    floorLights += lc.rgb * atten * (0.45 + puddle * 0.85);
  }

  vec3 col = floorCol * floorLights;

  // Blend rippled wet-floor planar reflections of fighters & neon signs
  if (uEnableReflections > 0.5) {
    vec2 reflUv = clamp(vUv + vec2(ripple * 2.2, ripple * 0.9), vec2(0.002), vec2(0.998));
    vec4 refl = texture(uReflectTex, reflUv);
    float reflMask = (0.38 + puddle * 0.58) * smoothstep(0.03, 0.24, depth);
    col = mix(col, col + refl.rgb * 1.45, refl.a * reflMask);
  }

  // Neon baseboard seam along the bar floor edge
  float seam = smoothstep(7.0, 0.0, abs(worldScreen.y - (floorHorizonY + 3.0)));
  col += vec3(1.0, 0.18, 0.55) * seam * 0.42;
  float cyanSeam = smoothstep(14.0, 0.0, abs(worldScreen.y - (floorHorizonY + 12.0)));
  col += vec3(0.0, 0.92, 1.0) * cyanSeam * 0.16;

  // Depth fog fade right at the back-bar baseboard
  float edgeFade = smoothstep(floorHorizonY, floorHorizonY + 10.0, worldScreen.y);
  fragColor = vec4(col, edgeFade);
}
`;

export const SMOKE_FOG_FRAG = `#version 300 es
precision highp float;

uniform float uTime;
uniform vec2 uCamPos;
uniform float uFlickerA;
uniform float uFlickerB;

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

  // Volumetric angled neon light cones from overhead dive-bar signs
  float topMask = smoothstep(0.18, 0.96, vUv.y);
  float coneLeft = exp(-pow((vUv.x - 0.24 - (1.0 - vUv.y) * 0.08 + camShift * 0.6) * 4.2, 2.0));
  float coneMid = exp(-pow((vUv.x - 0.52 + camShift * 0.6) * 3.8, 2.0));
  float coneRight = exp(-pow((vUv.x - 0.78 + (1.0 - vUv.y) * 0.08 + camShift * 0.6) * 4.2, 2.0));

  vec3 shaft = vec3(0.0, 0.92, 1.0) * coneLeft * (0.12 * uFlickerA) +
               vec3(1.0, 0.16, 0.56) * coneMid * (0.14 * uFlickerB) +
               vec3(1.0, 0.72, 0.18) * coneRight * 0.10;

  vec3 hazeCol = mix(vec3(0.18, 0.06, 0.26), vec3(0.45, 0.12, 0.42), smoke);
  vec3 finalCol = shaft * (0.55 + smoke * 0.7) * topMask + hazeCol * smoke * 0.08;
  float alpha = clamp((length(shaft) * topMask + smoke * 0.10), 0.0, 0.36);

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
uniform vec2 uDir; // (1/w, 0) or (0, 1/h)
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
uniform vec4 uFlash;          // rgb, alpha
uniform vec4 uShockwaves[3];  // xy=uv, z=progress(0..1), w=strength
uniform float uScanlines;     // 0 or 1

in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(1.0, uResolution.y);
  float extraChroma = 0.0;

  // Radial impact shockwave UV ripple (Heavy hits, Parries, Supers, KOs)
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

  // RGB chromatic aberration burst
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

  // Subtle retro arcade CRT scanlines (crisp & readable on mobile)
  if (uScanlines > 0.5) {
    float scan = 0.96 + 0.04 * sin(vUv.y * uResolution.y * 1.45);
    col *= scan;
  }

  // Impact flash overlay
  col = mix(col, uFlash.rgb, clamp(uFlash.a, 0.0, 0.6));

  // Dive-bar smoky vignette framing
  vec2 vigUv = (vUv - 0.5) * vec2(1.12, 1.25);
  float vig = 1.0 - smoothstep(0.45, 0.92, length(vigUv)) * 0.42;
  col *= vig;

  // Soft ACES-style highlight rolloff so neon bloom stays saturated instead of clipping white
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
