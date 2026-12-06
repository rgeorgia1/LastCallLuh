# Deep Dive: Cloudflare Durable Objects, WebSockets & PWA Deployment

This guide explains how **Last Call Luh** hosts both its static offline PWA and live online 1v1 WebSocket multiplayer in a single Cloudflare Workers project within the **Workers Free Plan**.

---

## 1. Single-Project Routing (`wrangler.jsonc`)

In [wrangler.jsonc](../wrangler.jsonc), static frontend assets (`dist/`) and the Worker backend (`src/worker/index.ts`) share one origin:

```jsonc
"assets": {
  "directory": "./dist",
  "binding": "ASSETS",
  "not_found_handling": "single-page-application",
  "run_worker_first": ["/api/*"]
}
```

- **Zero Worker Cost for Static Files:** Requests for `/`, `/assets/*.js`, `/characters/*.png`, `/sounds/*.wav`, and `/sw.js` are served directly from Cloudflare's edge asset cache without invoking the Worker.
- **`run_worker_first: ["/api/*"]`:** Forces `/api/health`, `POST /api/rooms`, and WebSocket upgrades at `GET /api/rooms/:code/ws` to execute [src/worker/index.ts](../src/worker/index.ts) immediately instead of falling into SPA HTML fallback.
- **Generated Binding Types (`wrangler types`):** Running `pnpm run cf-typegen` writes `worker-configuration.d.ts` directly from `wrangler.jsonc`, keeping `env.ASSETS` and `env.FIGHT_ROOM` strictly typed with zero manual drift.

---

## 2. Free-Tier Friendly SQLite Hibernating Durable Object ([FightRoomDO.ts](../src/worker/FightRoomDO.ts))

Cloudflare's Free Plan includes SQLite-backed Durable Objects (`new_sqlite_classes`) capped at **100,000 requests/day** and **13,000 GB-seconds/day**. Two architectural choices keep **Last Call Luh** well within those caps:

1. **WebSocket Hibernation API (`this.ctx.acceptWebSocket`):**
   - `FightRoomDO` runs **zero `setInterval` timers**. When players are picking fighters or between messages, Cloudflare unloads the DO from memory (`0 GB-s` billed) while keeping both WebSocket connections alive at the edge.
   - Room metadata (`phase`, `fighters`, `ready`, `rematchVotes`, `seed`) is persisted synchronously to embedded SQLite (`this.ctx.storage.sql.exec`) before broadcasting, and each socket stores its `PlayerSlot` via `ws.serializeAttachment({ slot })` so it survives hibernation seamlessly.
   - A 5-minute **Alarm** (`this.ctx.storage.setAlarm()`) automatically wipes empty/abandoned rooms from SQLite.
2. **Delta-Only + 3-Tick Tail Input Relay:**
   - Instead of blasting 60 WebSocket messages/sec per player, [GameController.ts](../src/client/GameController.ts) sends `input_delta` **only when the player's input bitmask changes** (plus a 250ms keepalive if idle), embedding the last 3 ticks (`masks: [m0, m1, m2]`).
   - On the hot path (`parsed.type === 'input_delta'`), `FightRoomDO.webSocketMessage()` skips SQLite completely and relays directly to the peer socket (outgoing WebSocket messages are free on Cloudflare).

---

## 3. Room Creation, Deep-Linking & Validation

- `POST /api/rooms` uses `crypto.getRandomValues()` to generate a 4-character code from `ROOM_CODE_ALPHABET` (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789` — excluding confusing `0/O/1/I`).
- Creating or joining a room updates the browser URL to `/?room=CODE` (`COPY LINK` button) so texting a buddy on iMessage drops them straight into your barroom.
- All incoming client WebSocket payloads are validated strictly by `parseClientMessage()` in [src/shared/protocol.ts](../src/shared/protocol.ts) before touching room state or relaying to peers.

---

## 4. Workbox Offline PWA (`vite.config.ts`)

- `VitePWA` generates `dist/manifest.webmanifest` (`orientation: 'landscape'`, `display: 'standalone'`) and `dist/sw.js` with `registerType: 'autoUpdate'`.
- Setting `includeManifestIcons: false` avoids duplicating `icons/icon-192.png` and `icons/icon-512.png` alongside `globPatterns: ['**/*.{js,css,html,ico,png,svg,wav}']`, keeping `dist/sw.js` at exactly **18 unique precached assets**.
- `navigateFallbackDenylist: [/^\/api\//]` ensures the Service Worker never intercepts live room API calls.
