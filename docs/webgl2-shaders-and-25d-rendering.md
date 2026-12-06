# Deep Dive: WebGL2 2.5D Shaders & Normal-Mapped Rendering

This guide explains how **Last Call Luh** achieves a 3D-in-2D arcade aesthetic (perspective wet-floor reflections, normal-mapped neon lighting on 2D buddy heads, GPU bloom, and radial shockwaves) while staying locked at `60fps` on mobile Safari.

---

## 1. Why Single-Atlas Baking + Normal-Map Synthesis?

A common pitfall when adding WebGL shaders to a 2D game is drawing onto a 2D `<canvas>` and calling `gl.texImage2D(canvas)` every frame. On mobile GPUs, re-uploading a `1920x1080` texture 60 times/sec causes CPU-GPU sync stalls and heats up the phone.

Instead, [AtlasBaker.ts](../src/client/render/AtlasBaker.ts) and [NormalMapBaker.ts](../src/client/render/NormalMapBaker.ts) do all heavy texture work **once at startup**:

1. **Diffuse Atlas (`2048x1024`):** Procedurally draws the exterior synthwave sunset window, brick bar wall, illuminated liquor shelves, neon signs, jukebox, kegs, barstools, taped brawler fists, leather boots, procedural Drunk Ape, and projectiles into one offscreen `<canvas>`. When the 4 real `160x160` buddy PNGs (`jenkins.png`, `d-rock.png`, `doinsumfn.png`, `guyborg.png`) finish loading asynchronously, they patch cleanly into their reserved slots and bump `atlas.version` once.
2. **Auto-Generated 3D Normal + Specular Atlas (`generateNormalMapRGBA`):** Every packed sprite is run through a pure-TypeScript normal baker combining:
   - **Alpha-Edge Distance Bevel:** Two separable box-blur passes on the alpha channel give sprite silhouettes smooth rounded 3D edges.
   - **Spherical Dome Curvature:** Gives the 160×160 buddy heads gentle convex volume so neon lights sweep naturally across cheeks, beards, and trucker hats.
   - **Sobel Luminance Micro-Bumps:** Extracts brick mortar grooves, keg ribs, and facial line depth.
   - **Specular Mask in Alpha (`A`):** Gives glass bottles, wet puddles, and steel kegs sharper specular sheen than matte brick.

---

## 2. The 5-Pass WebGL2 Render Pipeline ([WebGLRenderer.ts](../src/client/render/WebGLRenderer.ts))

```mermaid
flowchart LR
    P1["Pass 1: Reflection FBO (0.5x)<br/>Inverted fighters & projectiles"] --> P2
    P2["Pass 2: Main Scene FBO<br/>Parallax walls + 3D Floor + Lit Sprites + Smoke"] --> P3
    P3["Pass 3: Bloom Extract & Blur (0.5x)<br/>Emissive neon glow ping-pong"] --> P4
    P2 --> P4["Pass 4: Post Composite<br/>Shockwaves + Chromatic Aberration + ACES + Vignette"]
    P4 --> HUD["Pass 5: Sharp Canvas2D HUD Overlay<br/>HP bars, timer, combos, KO stamps"]
```

### Pass Highlights ([shaders.ts](../src/client/render/shaders.ts))
- **`LIT_25D_VERT` & `LIT_25D_FRAG` (Multi-Light 2.5D Sprites):**
  - Streams up to `768` rotated/scaled quads per flush using a single pre-allocated `Float32Array` (`zero GC` per frame).
  - Applies depth parallax from `aNormalFlip.y` (`z = -3.5` exterior sky → `z = -1.8` brick wall → `z = -0.8` jukebox/kegs → `z = 0` fighters).
  - Evaluates **6 simultaneous colored point lights** (`uLightPos[6]`, `uLightColor[6]`): 4 architectural neon lights (`COLD BEER` cyan, `LAST CALL` magenta, `LUH BAR` mint, left jukebox) + **2 dynamic combat lights** that follow flying bottles, spinning trucker hats, laser eye-beams, and Super bursts!
  - Per-quad `aFx` vector drives `hitFlash` (white/cyan pop), `sickMix` (toxic neon-green KO nausea ramp), `emissiveBoost` (feeds bloom), and `zapPulse` (Guyborg's electric skeleton flicker).
- **`FLOOR_3D_FRAG` (Perspective Floor & Wet Reflections):**
  - Projects screen pixels onto a tilted 3D floor plane (`zPlane = 1.0 / depth`) to tile worn checkered linoleum into depth.
  - Generates procedural spilled-beer puddles with animated ripples that distort the sampled **Reflection FBO** and amplify specular pools from the 6 scene lights.
- **`SMOKE_FOG_FRAG` (Volumetric Dive-Bar Atmosphere):**
  - 3-octave scrolling fBM smoke haze plus 3 angled neon light cones that flicker in sync with the overhead neon signs.
- **`BLOOM_EXTRACT_FRAG` + `BLOOM_BLUR_FRAG` + `POST_FRAG`:**
  - Half-resolution separable GPU blur gives neon signs and Supers genuine arcade bloom (faster and richer than Canvas `shadowBlur`).
  - `POST_FRAG` applies up to 3 simultaneous radial impact **shockwave rings**, RGB **chromatic aberration** bursts, subtle arcade scanlines, smoky bar vignette, and ACES highlight rolloff so bright neon never clips muddy white.
- **Un-Blurred HUD Layer ([HudRenderer.ts](../src/client/render/HudRenderer.ts)):**
  - Composites on a transparent DPR-locked `<canvas>` above the WebGL2 canvas so text, HP bars, and KO stamps stay razor-sharp.

---

## 3. Mobile Safari Guardrails & Fallback

- **DPR Capping:** Both WebGL2 and HUD backing buffers cap `devicePixelRatio` at `2` (avoiding 2.25× unnecessary pixel fill on `3x` iPhones), while reflection and bloom FBOs run at `0.5x`.
- **`FX: HIGH / LITE` Toggle:** Persisted in `localStorage` (`lcl_fx_quality_v1`). Switching to `LITE` disables reflections, volumetric smoke, bloom, and scanlines while keeping normal-mapped 2.5D lighting and perspective floor tiles.
- **`Canvas2D` Fallback:** If `canvas.getContext('webgl2')` returns `null`, `WebGL25DRenderer` automatically renders cleanly via its built-in `renderCanvas2DFallback()` path.
