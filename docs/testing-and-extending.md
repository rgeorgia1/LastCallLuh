# Testing Strategy & Extension Cookbook

This guide covers how **Last Call Luh** tests its fighting engine, rollback netcode, shaders, audio, and protocol in ~240ms without a browser — plus step-by-step recipes for extending the game safely.

---

## 1. Headless Vitest Architecture (`tests/`)

Every core algorithm is decoupled from browser globals so `pnpm test` runs deterministically in Node:

| Suite | What It Verifies |
|---|---|
| [tests/sim.test.ts](../tests/sim.test.ts) | Bit-for-bit determinism across 400 ticks, melee hitboxes, Hype meter gain, Tap-Parry invulnerability + counter-stagger, all 5 fighters' Specials & Supers, and comedic slow-mo barf KO transitions. |
| [tests/rollback.test.ts](../tests/rollback.test.ts) | Simulates 260 ticks with 5-tick delayed remote inputs + 3-tick tail redundancy, proving `RollbackController` converges to the **exact same FNV-1a checksum** as zero-latency ground truth, plus stall detection past 24 ticks. |
| [tests/ai.test.ts](../tests/ai.test.ts) | Runs a 3,600-tick `CpuController` vs `CpuController` brawl asserting valid 9-bit masks, zero `NaN` coordinates, and active combat hits. |
| [tests/normalMap.test.ts](../tests/normalMap.test.ts) | Validates `generateNormalMapRGBA()` bevel slopes (left edge tilts left, right edge tilts right), alpha=0 masking, and specular channel packing. |
| [tests/audio.test.ts](../tests/audio.test.ts) | Guarantees non-repeating clip selection, `[0.94..1.06]` pitch jitter bounds, MIDI-to-Hz tuning, and 64-step synthwave pattern lengths / BPM progression. |
| [tests/worker.test.ts](../tests/worker.test.ts) | Verifies unambiguous 4-char room code normalization/rejection (`0/O/1/I`) and strict runtime rejection of malformed WebSocket JSON payloads. |

---

## 2. Tuning & Extension Cookbook

### Adding a 6th Fighter
1. Drop a transparent `160x160` PNG into `public/characters/<id>.png`.
2. Add `<id>` to `FighterId` in [src/shared/types.ts](../src/shared/types.ts).
3. Add their `FighterDef` (HP, walkSpeed, palette, voicePitch, and custom `moves` overrides) to `FIGHTER_ROSTER` & `isFighterId()` in [src/shared/roster.ts](../src/shared/roster.ts).
4. Reserve a `160x160` slot in `AtlasBaker.ts` (`head_<id>`) and optionally add a custom projectile spawn in `spawnSignatureProjectile()` in [src/shared/sim.ts](../src/shared/sim.ts).
5. Run `pnpm run typecheck && pnpm test` — `sim.test.ts` automatically exercises every fighter in `FIGHTER_ROSTER`!

### Tuning Combat Balance & Game Feel
- **Move frame data / damage / reach:** Edit `makeBaseMoves()` or per-fighter overrides in [src/shared/roster.ts](../src/shared/roster.ts).
- **Parry window or hitstop feel:** Adjust `PARRY_WINDOW_TICKS` (`9` ticks = `150ms`), `KNOCKDOWN_TICKS`, or `hitstop` values in [src/shared/sim.ts](../src/shared/sim.ts).
- **CPU Difficulty:** Edit `DIFFICULTY_TUNING` (`tipsy`, `buzzed`, `blackout`) in [src/shared/cpuAi.ts](../src/shared/cpuAi.ts).

### Tweaking Shaders, Lighting & Music
- **Neon sign glow / floor puddle shininess / scanlines:** Edit `FLOOR_3D_FRAG`, `LIT_25D_FRAG`, or `POST_FRAG` in [src/client/render/shaders.ts](../src/client/render/shaders.ts).
- **Fighting soundtrack melody or tempo:** Edit `FIGHT_BASS_PATTERN`, `FIGHT_LEAD_PATTERN`, or `getModeBpm()` in [src/client/audio/SynthwaveMusicEngine.ts](../src/client/audio/SynthwaveMusicEngine.ts).

### Deploying to Cloudflare Workers
1. Ensure you're authenticated with Wrangler (`pnpm exec wrangler login`) or connect your GitHub repo (`rgeorgia1/LastCallLuh`) in the Cloudflare Workers dashboard with build command `pnpm run build` and deploy command `npx wrangler deploy`.
2. Verify live health and room creation after deploy:
   - `GET https://<your-worker>.workers.dev/api/health`
   - Open `https://<your-worker>.workers.dev/` on two devices, click **ONLINE 1V1 → CREATE BARROOM**, and share the `?room=CODE` link!
