import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const VIRTUAL_SOUNDS_ID = 'virtual:luh-sounds';
const RESOLVED_VIRTUAL_SOUNDS_ID = '\0' + VIRTUAL_SOUNDS_ID;
const LUH_SOUND_RE = /^luh-(\d+)\.(wav|mp3|ogg|m4a|webm)$/i;

/**
 * Scans public/sounds/ at dev and build time so all saved luh-* files are
 * automatically exported via `virtual:luh-sounds`.
 */
function luhSoundManifestPlugin(): Plugin {
  const scanSounds = (): string[] => {
    const dir = path.resolve(process.cwd(), 'public', 'sounds');
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((f) => LUH_SOUND_RE.test(f))
      .sort((a, b) => {
        const na = Number(LUH_SOUND_RE.exec(a)?.[1] ?? 0);
        const nb = Number(LUH_SOUND_RE.exec(b)?.[1] ?? 0);
        return na - nb;
      })
      .map((f) => `/sounds/${f}`);
  };

  return {
    name: 'luh-sound-manifest',
    resolveId(id) {
      if (id === VIRTUAL_SOUNDS_ID) return RESOLVED_VIRTUAL_SOUNDS_ID;
      return null;
    },
    load(id) {
      if (id === RESOLVED_VIRTUAL_SOUNDS_ID) {
        const urls = scanSounds();
        return `export const LUH_SOUND_URLS = ${JSON.stringify(urls)};\n`;
      }
      return null;
    },
  };
}

export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  plugins: [
    luhSoundManifestPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeManifestIcons: false,
      manifest: {
        name: 'Last Call Luh',
        short_name: 'Last Call Luh',
        description: '2.5D Synthwave Dive-Bar Multiplayer Arcade Fighter',
        theme_color: '#12081f',
        background_color: '#090312',
        display: 'standalone',
        orientation: 'landscape',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,wav}'],
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
});
