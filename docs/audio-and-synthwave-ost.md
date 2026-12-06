# Deep Dive: Web Audio, iOS Safari & Dynamic Synthwave OST

This guide explains how [AudioManager.ts](../src/client/audio/AudioManager.ts) and [SynthwaveMusicEngine.ts](../src/client/audio/SynthwaveMusicEngine.ts) combine your custom `"Luh"` vocal clips with a reactive 80s synthwave fighting soundtrack while avoiding every iOS Safari audio trap.

---

## 1. iOS Safari Unlock & Hardware Silent-Switch Bypass

Mobile Safari enforces two strict audio rules that desktop browsers ignore:
1. `AudioContext` starts `suspended` and frequently rejects `pointerdown` as a trusted activation event — it expects synchronous unlock inside `touchstart` / `touchend` / `click` / `keydown`.
2. Web Audio defaults to iOS's `ambient` session, which is **completely muted** whenever the iPhone's physical Silent/Ringer switch is flipped on.

`AudioManager.unlock()` solves both synchronously on first touch:
- Sets `navigator.audioSession.type = 'playback'` (iOS 17+).
- Fires a 1-sample silent HTML5 `<audio>` kick (`SILENT_WAV_DATA_URI`) once on first gesture so older iOS versions also switch CoreAudio to `playback`.
- Resumes `AudioContext` (including recovering from `'interrupted'` after phone calls) and decodes raw `.wav` `ArrayBuffer`s that were already pre-fetched on page load (`prefetchRawBytes()`), eliminating first-tap latency.

---

## 2. Character-Pitched `"Luh"` Vocals & Auto-Ducking Mix

The Vite virtual plugin `virtual:luh-sounds` ([vite.config.ts](../vite.config.ts)) discovers `public/sounds/luh-1.wav`–`luh-6.wav` automatically at build time and routes them by combat intensity:

| Clips | Combat Role |
|---|---|
| `luh-1.wav` – `luh-3.wav` | Light hits, jumps, heavy swings (non-repeating modular RNG via `pickNonRepeatingIndex`) |
| `luh-4.wav` | Signature specials, heavy hit reactions, and `<28% HP` stressed staggers |
| `luh-5.wav` – `luh-6.wav` | Super activations and comedic barf KO finishes |

Each fighter multiplies the `[0.94..1.06]` pitch jitter by their own `voicePitch` signature (`Jenkins 1.07`, `D-Rock 1.00`, `DoinSumfn 0.88`, `Guyborg 0.94`, `Drunk Ape 1.03`) so the same 6 recordings give every buddy a distinct voice!

### Mix Bus & Auto-Ducking
`AudioManager` routes SFX through `sfxGain` and music through `musicGain` (`0.52` nominal gain). Whenever a stressed/crash `"Luh"` clip, heavy hit, parry, or Super fires, `duckMusic()` smoothly dips `musicGain` to `0.24–0.30` for `120–180ms` and recovers — ensuring your voice clips always punch cleanly through the drums and synths.

---

## 3. The 4-State Lookahead Synthwave OST ([SynthwaveMusicEngine.ts](../src/client/audio/SynthwaveMusicEngine.ts))

Rather than shipping multi-megabyte MP3 loops, the fighting soundtrack is synthesized in real time using Chris Wilson's **"Tale of Two Clocks"** lookahead pattern (`setInterval` every `25ms` scheduling notes `110ms` ahead onto `ctx.currentTime`), keeping beat timing sample-accurate even during hitstop or heavy GPU frames.

| Music Mode | Tempo | Instrumentation & Trigger |
|---|---|---|
| **`lobby`** (*"2AM Neon Jukebox"*) | `108 BPM` | Warm Juno-style D-minor saw pads (`Dm9 → Bbmaj7 → Gm7 → A7`), pulsing 8th-note sub-bass, laid-back retro drums while browsing menus or waiting in a room. |
| **`fight`** (*"Last Call Throwdown"*) | `134 BPM` | Driving 64-step octave sawtooth bassline with resonant lowpass filter punch, 16th-note shimmer arps, punchy kick + **80s gated-reverb snare**, and a dual-saw arcade lead hook with slapback echo. |
| **`overdrive`** (*"Cut-Off Overdrive"*) | `146 BPM` | Automatically triggers when either fighter drops `<= 30% HP` or enters Round 3 / `"DRINK-OFF"` sudden death — ramps tempo, opens filter cutoff, adds double-time hats and FM brass stabs. |
| **KO & Victory Stingers** | One-shot | `playKoTapeStop()` sweeps pitch down like a vinyl brake synced with slow-mo KO; `playVictoryFanfare()` plays an 80s neon power-chord win riff. |
