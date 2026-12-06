# Last Call Luh — Architecture & Engineering Guide

This guide explains **how** and **why** Last Call Luh was engineered the way it is: why we split simulation, WebGL2 rendering, and Cloudflare Workers into strict compilation boundaries, how we achieve a 3D-in-2D arcade look without heavy engines, and how online 1v1 rollback netcode fits comfortably inside Cloudflare's Free Plan.

### Deep-Dive Guides
- [Fighting Engine, Frame Data & Rollback Netcode](./docs/fighting-engine-and-rollback.md) — Pure `60Hz` deterministic simulation, `xorshift32` PRNG, Tap-Parry, hit-cancels, and 24-tick snapshot rollback.
- [WebGL2 2.5D Shaders & Normal-Mapped Rendering](./docs/webgl2-shaders-and-25d-rendering.md) — Auto-baked 3D normal/specular maps, single-atlas zero-stall batching, perspective floor reflections, GPU bloom, and shockwaves.
- [Web Audio, iOS Safari & Dynamic Synthwave OST](./docs/audio-and-synthwave-ost.md) — Silent-switch unlock, character-pitched `"Luh"` vocals, mix ducking, and the lookahead 4-state arcade music sequencer.
- [Cloudflare Durable Objects, WebSockets & PWA Deployment](./docs/cloudflare-durable-objects-and-pwa.md) — Hibernating SQLite `FightRoomDO`, delta-only input relay, `run_worker_first`, `wrangler types`, and Workbox precaching.
- [Testing Strategy & Extension Cookbook](./docs/testing-and-extending.md) — Headless Vitest architecture and step-by-step recipes for adding fighters, moves, shaders, or music patterns.

---

## 1. Stack & Tooling Decisions

| Tool / Choice | Role | Why It Was Chosen (and What Was Omitted) |
|---|---|---|
| **Strict TypeScript (`tsconfig.client.json` + `tsconfig.worker.json`)** | Language & boundaries | Separate configs enforce that `src/shared/` never accidentally imports DOM/WebGL or `cloudflare:workers` globals. `noUncheckedIndexedAccess: true` and `noImplicitOverride: true` catch subtle state/array bugs at compile time. |
| **Custom WebGL2 Renderer (No Three.js / PixiJS / Phaser)** | 2.5D Graphics & Shaders | A purpose-built ~550-line WebGL2 pipeline gives us exact control over 2.5D perspective floor math, Sobel/bevel normal maps, planar reflections, bloom, and shockwaves in **39.87 kB gzipped JS total** — 10–20× lighter than shipping a general-purpose 3D engine. |
| **Vanilla DOM UI (No React / Vue)** | Menus & Touch Pad | The canvas owns the `60Hz` render loop. Thin imperative DOM modules (`LobbyOverlay.ts`, `TouchPad.ts`) avoid virtual-DOM reconciliation overhead during touch combat. |
| **Vite 8 + `vite-plugin-pwa`** | Bundler & Offline PWA | Instant HMR, build-time `virtual:luh-sounds` WAV discovery, `/api` dev proxying to `wrangler dev`, and Workbox precaching (`dist/sw.js`) for instant offline play. |
| **Cloudflare Workers + SQLite Durable Objects** | Online 1v1 Backend | Deterministic per-room routing (`env.FIGHT_ROOM.getByName(code)`) with WebSocket Hibernation and embedded SQLite — available on Cloudflare's **Free Plan** with zero external database setup. |
| **Web Audio API (No MP3/OGG Music Files)** | SFX & Fighting OST | Pre-decoded 16-bit PCM `.wav` clips for the custom `"Luh"` voice plus a procedural lookahead synthwave sequencer give sub-10ms latency, iOS Safari reliability, and zero megabyte soundtrack downloads. |
| **pnpm + Vitest** | Package Manager & Tests | Strict dependency isolation (`pnpm-workspace.yaml` explicit `allowBuilds`) and ~240ms headless unit tests covering simulation, rollback, AI, normal maps, audio math, and protocol guards. |

---

## 2. High-Level Module Architecture

```mermaid
flowchart TD
    Main["src/client/main.ts<br/>Mount app + Workbox SW"] --> Ctrl["GameController.ts<br/>60Hz fixed loop, mode router, FX dispatch"]
    Ctrl --> SharedSim["src/shared/sim.ts + roster.ts<br/>Pure 60Hz FightSimulation & 5 fighters"]
    Ctrl --> Rollback["src/shared/rollback.ts<br/>24-tick snapshot ring buffer"]
    Ctrl --> AI["src/shared/cpuAi.ts<br/>Tipsy / Buzzed / Blackout bot"]
    Ctrl --> GL["src/client/render/WebGLRenderer.ts<br/>2.5D floor, reflections, 6 lights, bloom, post"]
    GL --> Atlas["AtlasBaker.ts + NormalMapBaker.ts<br/>Single diffuse + 3D normal/specular atlas"]
    Ctrl --> Hud["HudRenderer.ts + Camera25D.ts + ParticleSystem.ts<br/>DPR-locked HUD, dynamic zoom, 320-slot pool"]
    Ctrl --> Audio["AudioManager.ts + SynthwaveMusicEngine.ts<br/>Luh vocals, SFX, 4-state synthwave OST"]
    Ctrl --> Input["TouchPad.ts + inputMap.ts + LobbyOverlay.ts<br/>Landscape virtual pad, 1P/2P keys, room UI"]
    Ctrl <--> Net["RoomClient.ts<br/>HTTP room create + delta WS client"]
    Net <--> Worker["src/worker/index.ts + FightRoomDO.ts<br/>Cloudflare Worker + Hibernating SQLite DO"]
```

### Module Ownership Map

| File | Responsibility |
|---|---|
| [src/shared/types.ts](./src/shared/types.ts) | Shared data contracts (`MatchState`, `FighterState`, `ProjectileState`, `TickEvent`, `InputBit` mask). |
| [src/shared/prng.ts](./src/shared/prng.ts) | Deterministic `xorshift32` PRNG stored directly inside `MatchState` so rollbacks stay bit-identical. |
| [src/shared/roster.ts](./src/shared/roster.ts) | Archetype stats, color palettes, voice pitch signatures, and full move frame tables for all 5 fighters. |
| [src/shared/sim.ts](./src/shared/sim.ts) | Pure `stepMatchTick()` engine: physics, pushboxes, hitboxes, Tap-Parry, hit-cancels, specials, supers, slow-mo KOs, and FNV-1a checksums. |
| [src/shared/rollback.ts](./src/shared/rollback.ts) | GGPO-style rollback controller: snapshot ring buffer, late-input resimulation, stall guard, and `lastEmittedEventTick` deduplication. |
| [src/shared/cpuAi.ts](./src/shared/cpuAi.ts) | Heuristic fighting bot with threat-reaction parry/block, anti-air, zoning, and Super usage across 3 difficulties. |
| [src/shared/protocol.ts](./src/shared/protocol.ts) | Unambiguous 4-char room code validation and strict runtime JSON parsers for WebSocket messages. |
| [src/client/render/NormalMapBaker.ts](./src/client/render/NormalMapBaker.ts) | Pure RGBA normal+specular generator (alpha bevel + spherical dome + Sobel detail). |
| [src/client/render/AtlasBaker.ts](./src/client/render/AtlasBaker.ts) | Bakes dive-bar art, 5 bespoke fighter outfits, multi-bone limb segments, projectiles, procedural Drunk Ape, and buddy PNGs into one `2048x2048` atlas pair. |
| [src/client/render/FighterRig.ts](./src/client/render/FighterRig.ts) | Connected 2-bone hierarchical fighter skeleton (pelvis/torso/neck/head/shoulders/elbows/hips/knees) with unique fighter proportions, props, and per-move keyframed animations. |
| [src/client/render/shaders.ts](./src/client/render/shaders.ts) | All 5 GLSL ES 3.00 shader stages (`lit25d`, `floor3d`, `smokeFog`, `bloom`, `post`). |
| [src/client/render/WebGLRenderer.ts](./src/client/render/WebGLRenderer.ts) | Multi-pass WebGL2 compositor (reflection FBO, scene FBO, half-res bloom ping-pong, post pass) + `Canvas2D` fallback. |
| [src/client/render/Camera25D.ts](./src/client/render/Camera25D.ts) | Dynamic fighting camera (midpoint pan, distance/Super/KO zoom, trauma shake, radial shockwave queue). |
| [src/client/render/HudRenderer.ts](./src/client/render/HudRenderer.ts) | Crisp DPR-locked overlay canvas above post-processing for HP/Hype bars, trailing damage drain, timer, combos, and KO stamps. |
| [src/client/audio/AudioManager.ts](./src/client/audio/AudioManager.ts) | iOS Safari Silent-switch unlock, pre-fetched `.wav` decode, character-pitched `"Luh"` clips, combat SFX, and auto-ducking bus. |
| [src/client/audio/SynthwaveMusicEngine.ts](./src/client/audio/SynthwaveMusicEngine.ts) | Lookahead Web Audio 80s arcade soundtrack (`lobby`, `fight`, `overdrive`, KO tape-stop, victory fanfare). |
| [src/client/GameController.ts](./src/client/GameController.ts) | Browser runtime shell: `rAF` jitter snap, fixed `60Hz` accumulator, mode switching, input polling, and event-to-FX routing. |
| [src/worker/index.ts](./src/worker/index.ts) | Cloudflare Worker fetch entrypoint (`/api/health`, `POST /api/rooms`, `GET /api/rooms/:code/ws`, `ASSETS` fallback). |
| [src/worker/FightRoomDO.ts](./src/worker/FightRoomDO.ts) | SQLite-backed Hibernating WebSocket Durable Object coordinating room state, input relay, rematch voting, and Alarm cleanup. |

---

## 3. Core Architectural Patterns

1. **Zero-Coupling Headless Simulation (`src/shared/`):** Because `sim.ts` touches zero browser APIs and stores its PRNG seed inside `MatchState`, the exact same simulation drives Solo vs. CPU, Local 2P, Online Rollback, and 240ms Vitest suites.
2. **Single-Atlas Zero-Stall WebGL2 Batching:** Uploading canvases to WebGL every frame stalls mobile GPUs. `AtlasBaker` bakes diffuse + normal textures once at startup (patching once when buddy head PNGs finish loading), and `WebGLRenderer` streams up to 768 quads per pass via one pre-allocated `Float32Array` buffer.
3. **Free-Tier Hibernating WebSocket Netcode:** Instead of running a `60Hz` `setInterval` inside a Durable Object (which prevents hibernation and burns GB-seconds), `FightRoomDO` uses Cloudflare's WebSocket Hibernation API (`ctx.acceptWebSocket`) and relays **delta-only input packets** (~6–12 msg/s per player), letting clients resolve latency locally via 24-tick rollback.

---

## 4. Local Development Commands

```powershell
pnpm install          # Install packages
pnpm run cf-typegen   # Regenerate worker-configuration.d.ts after editing wrangler.jsonc
pnpm run typecheck    # Strict TS checks for client + worker
pnpm test             # Run all Vitest suites
pnpm run build        # Typecheck + Vite PWA build into dist/
pnpm run dev:worker   # Run built dist/ + live SQLite FightRoomDO on http://127.0.0.1:8787
pnpm run dev          # Hot-reload frontend on :5173 (proxies /api/* to :8787)
pnpm run deploy       # Build and deploy to Cloudflare Workers
```
