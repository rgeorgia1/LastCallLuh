# Deep Dive: Fighting Engine, Frame Data & Rollback Netcode

This guide covers how [sim.ts](../src/shared/sim.ts), [roster.ts](../src/shared/roster.ts), [prng.ts](../src/shared/prng.ts), and [rollback.ts](../src/shared/rollback.ts) deliver responsive arcade combat that stays bit-for-bit identical across Local, CPU, and Online 1v1 play.

---

## 1. Why a Pure Fixed-Timestep `60Hz` Engine?

Fighting games live or die by frame-exact rules: a 4-frame jab (`66.7ms`) must always beat a 12-frame haymaker (`200ms`) regardless of whether P1 is on a 60Hz laptop and P2 is on a 120Hz ProMotion iPhone.

- [GameController.ts](../src/client/GameController.ts) clamps incoming `requestAnimationFrame` deltas to `0.05s`, snaps `frameDt` near `1/60s` and `1/120s` (eliminating iOS Safari rAF phase jitter), and steps `stepMatchTick()` in a fixed `FIXED_DT = 1/60` accumulator.
- **Ground-Relative Altitude (`y >= 0`):** Fighter `y = 0` is always the sticky bar floor, and positive `y` is height above the floor. Gravity subtracts from `vy` (`vy -= def.gravity * FIXED_DT`). This makes jumping physics, ground drop-shadow scaling (`1 / (1 + f.y / 210)`), and 2.5D reflection projection trivial and immune to screen-height changes.
- **Deterministic PRNG (`xorshift32`):** Calling `Math.random()` inside gameplay code breaks rollback because resimulating tick 140 would pick different random numbers than the first run. Storing `rngState` right inside `MatchState` guarantees identical KO stamp picks and state checksums every time.

---

## 2. Combat Mechanics & Frame Data

Every fighter in [roster.ts](../src/shared/roster.ts) defines 8 moves (`light`, `crouchLight`, `airLight`, `heavy`, `sweep`, `airHeavy`, `special`, `super`) with explicit `startup`, `active`, and `recovery` frame counts:

| Mechanic | Implementation in [sim.ts](../src/shared/sim.ts) | Why It Feels Good |
|---|---|---|
| **Hit-Cancels** | Grounded `light` / `crouchLight` can cancel on hit (`moveHitApplied === true`) into `heavy`, `sweep`, `special`, or `super`. | Lets casual players mash `Jab -> Heavy -> Special` into crunchy 3-hit combos without strict 1-frame links. |
| **Dedicated Block + Tap-Parry** | Holding `BLOCK` guards mids/highs/lows cleanly (essential for mobile touch). Pressing `BLOCK` freshly opens a `9`-tick (`150ms`) `parryWindowTicks` window. | Rewards timing with 0 damage, `+16` Hype meter, cyan flash + shockwave, and `16`-tick attacker stagger. |
| **Super-Armor & Anti-Air Invuln** | DoinSumfn's `heavy` & `special` set `armorStartup: true`; Guyborg's `Shoryu-Borg Uppercut` sets `invulnStartup: true`. | Gives each crew member an authentic fighting-game identity beyond cosmetic skins. |
| **Combo Damage Scaling & Wakeup i-Frames** | Each hit scales by `max(0.55, 1 - comboCount * 0.10)`, and standing up from knockdown grants `22` ticks of `invulnTicks`. | Prevents infinite corner touch-of-death loops while keeping comebacks exciting. |
| **Hitstop & Super Freeze** | `hitstopTicks` (`3–14` ticks) pauses physics on impact; `superFreezeTicks` (`18` ticks) zooms the camera onto the Super attacker before launch. | Gives hits unmistakable arcade weight and telegraphing. |
| **Comedic Slow-Mo Barf KO** | When `hp <= 0`, `phase` enters `'ko_slowmo'` (`60` ticks), stepping physics every 3rd tick (`1/3` speed) while `sickMix = 1` and `koVomitTicks = 96`. | Turns every round finish into a hilarious dive-bar highlight reel. |

---

## 3. GGPO-Style Deterministic Rollback (`rollback.ts`)

Waiting for a network round-trip before executing your own punch makes a fighting game feel underwater. Instead, [RollbackController](../src/shared/rollback.ts) runs your local inputs immediately with **0 frames of local delay** and corrects the past whenever remote inputs arrive late:

```mermaid
sequenceDiagram
    participant Local as Local Sim (Tick 105)
    participant Buf as Snapshot Ring Buffer (24 ticks)
    participant Net as Remote Input Arrives (Tick 100)

    Local->>Buf: Save MatchState snapshot every tick
    Net->>Local: Remote pressed HEAVY at tick 100 (predicted IDLE)
    Local->>Buf: Restore snapshot at tick 100
    Local->>Local: Re-simulate ticks 100..105 with real remote input (<0.2ms)
    Note over Local: Suppress duplicate SFX/VFX via lastEmittedEventTick
```

### Three Critical Safeguards
1. **Fast Explicit Cloning (`cloneMatchState`):** Copies fighters and projectiles explicitly without `structuredClone` overhead, keeping a 6-tick rollback under `0.2ms` in JavaScript.
2. **Audio/VFX Event Deduplication:** `lastEmittedEventTick` ensures that re-simulating ticks `100..105` never double-triggers punch sounds, screen shake, or shockwaves for already-played ticks.
3. **Mobile Tab-Switch Stall Guard:** If a buddy backgrounds mobile Safari and lags more than `MAX_ROLLBACK_TICKS` (`24` ticks = `400ms`), `isWaitingForRemote()` smoothly pauses the ahead client (`"WAITING FOR BUDDY SYNC..."`) instead of desyncing permanently.
