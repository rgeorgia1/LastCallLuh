# Last Call Luh

A funny, mobile-first **2.5D synthwave dive-bar arcade fighting game** starring the crew from `Luh` — built with strict TypeScript, a custom **WebGL2 GLSL shader pipeline** (normal-mapped neon lighting, perspective wet-floor reflections, GPU bloom, and impact shockwaves), a procedural **80s Synthwave Fighting OST**, custom `"Luh"` vocal clips, PWA offline caching, and **Cloudflare Workers + SQLite Durable Objects** room-code multiplayer.

## Key Features
- **Illustrated Comic-Arcade 2.5D Stages & Shaders:** 3 selectable painted comic-ink stages (**2AM Main Bar**, **Back-Alley Patio**, **Last Call Billiards**) lit in real time by auto-baked WebGL2 normal maps, 6 dynamic colored point lights, beat-synced neon pulsing, perspective wet-floor puddle reflections, GPU bloom, impact shockwaves, and cheering bar crowd silhouettes (with `FX: HIGH / LITE` toggle + `Canvas2D` fallback).
- **5 Unique Comic-Inked Fighters (Connected 2-Bone Rigs + Ghost Trails):**
  - **Jenkins** (*Wired Speedster*, `950 HP`) — *Trucker Hat Boomerang* & *2AM Laser Stare*
  - **D-Rock** (*Tipsy Bottle-Zoner*, `1000 HP`) — *Last-Call Bottle Lob* (shatters into slippery puddle) & *Keg Stand Crush*
  - **DoinSumfn** (*Heavyweight Anchor*, `1120 HP`, armored Heavy) — *Barstool Command Slam* & *Bouncer's Closing Time*
  - **Guyborg** (*Cyborg Counter-Tech*, `1020 HP`) — *Shoryu-Borg Uppercut* & *Short-Circuit Overload* (cartoon electric skeleton zap!)
  - **Drunk Ape** (*House Chaos Mascot*, `1000 HP`) — *Seasick Projectile Spew* & *Last Call Rampage*
- **Deep Arcade Combat & Presentation:** 3-hit alternating light target combos, Forward+Heavy lunges, double-tap/`Shift` Dash & Backdash with neon afterimage ghosts, unblockable Barroom Collar Throw, corner **Wall-Bounce** combo extenders with smashable Jukebox record-scratch & shattering bottles, **Guilty Gear-style diagonal Super Cut-Ins**, and an animated **VS Splash Screen**.
- **3 Game Modes:** **VS CPU** (`TIPSY` / `BUZZED` / `BLACKOUT`), **Local 2P Shared Keyboard**, and **Online 1v1 Room-Code Multiplayer** with stage sync, `?room=CODE` invite links, and 24-tick deterministic rollback netcode.
- **3 Full 8-Bar Synthwave Stage OSTs + `"Luh"` Vocals:** Lookahead Web Audio sequencer featuring *Last Call Throwdown* (`134 BPM`), *Neon Dumpster Drift* (`128 BPM`), and *Eight-Ball Overdrive* (`138 BPM`) — each with Verse + Chorus, drum fills, Overdrive mode (`<30% HP` / Round 3), live beat-sync pulse, auto-ducking behind character-pitched `luh-1.wav`–`luh-6.wav` clips, slow-mo KO pitch-drop, and iOS Safari Silent-switch unlock.

## Controls
- **Mobile Landscape:** Left thumb 8-way virtual arcade stick + right thumb diamond buttons (`JAB`, `HEAVY`, `SPEC`, `PARRY`, and pulsing `SUPER!` at 100% Hype).
- **Desktop (1P / Online):** `WASD` or `Arrows` (2×Tap or `Shift` to Dash) + `J` (3-Hit Jab), `K` (Heavy / `D+K` Lunge / `S+K` Sweep), `L` (Special), `E` (Throw), `Space` / `U` (Block & Tap-Parry), `I` (Super), `?` (Toggle Full Controls Modal).
- **Local 2P Shared Keyboard:**
  - **P1:** `WASD` + `Q` (Dash), `E` (Throw), `F` (3-Hit Jab), `G` (Heavy), `H` (Special), `T` (Block/Parry), `R` (Super)
  - **P2:** `Arrows` + `O` (Dash), `P` (Throw), `J` (3-Hit Jab), `K` (Heavy), `L` (Special), `U` (Block/Parry), `I` (Super)

## Quick Start

```powershell
pnpm install          # Install dependencies (approves esbuild & workerd via pnpm-workspace.yaml)
pnpm test             # Run headless Vitest suite (sim, rollback, AI, normal maps, audio, worker protocol)
pnpm run typecheck    # Strict TypeScript check across both client and Cloudflare Worker tsconfigs
pnpm run build        # Typecheck + production PWA build into dist/
pnpm run dev          # Vite frontend dev server (proxies /api to :8787)
pnpm run dev:worker   # Local Cloudflare Worker + SQLite FightRoomDO on http://127.0.0.1:8787
pnpm run deploy       # Build + deploy Static Assets, Worker, and Durable Object to Cloudflare
```

## Documentation
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System overview, stack choices, module graph, and architectural rationale
- [docs/fighting-engine-and-rollback.md](./docs/fighting-engine-and-rollback.md) — Deterministic `60Hz` combat simulation, frame data, Tap-Parry, and 24-tick rollback netcode
- [docs/webgl2-shaders-and-25d-rendering.md](./docs/webgl2-shaders-and-25d-rendering.md) — Single-atlas normal-map baking, 3D perspective floor reflections, multi-light shaders, bloom, and shockwaves
- [docs/audio-and-synthwave-ost.md](./docs/audio-and-synthwave-ost.md) — iOS Safari unlock, character-pitched `"Luh"` vocals, ducking mix bus, and the 4-state Web Audio synthwave OST
- [docs/cloudflare-durable-objects-and-pwa.md](./docs/cloudflare-durable-objects-and-pwa.md) — Free-tier Hibernating SQLite Durable Objects, delta WebSockets, `wrangler.jsonc`, and Workbox PWA precaching
- [docs/testing-and-extending.md](./docs/testing-and-extending.md) — Headless Vitest strategy and a hands-on Tuning & Extension Cookbook
