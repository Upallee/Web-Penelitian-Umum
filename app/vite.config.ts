import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as { version: string };
const APP_VERSION = (process.env.VITE_APP_VERSION || pkg.version).replace(/^v/i, '');
const BUILD_ID = new Date().toISOString();

function emitVersionJsonPlugin(): Plugin {
  return {
    name: 'emit-version-json',
    closeBundle() {
      const outPath = resolve(__dirname, 'dist', 'version.json');
      try {
        writeFileSync(
          outPath,
          JSON.stringify(
            {
              version: APP_VERSION,
              buildId: BUILD_ID,
              notes: 'Pembaruan aplikasi & perbaikan login Google AgroNote.',
            },
            null,
            2
          )
        );
      } catch {
        // Ignore if dist not present during test runs
      }
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __APP_BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['logo.png', 'pwa-192x192.png', 'pwa-512x512.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'AgroNote — Catatan Penelitian Agroteknologi',
        short_name: 'AgroNote',
        description: 'Aplikasi pencatatan data penelitian lapangan agroteknologi — offline-first, kolaborasi tim, template komunitas, dan rekap Excel instan.',
        theme_color: '#2C4A2E',
        background_color: '#F3F4EE',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        cleanupOutdatedCaches: true,
        navigateFallbackDenylist: [/^\/version\.json/, /^\/api/, /^\/privacy\.html/, /^\/terms\.html/, /^\/oauth-bridge\.html/, /^\/download\.html/, /^\/google[a-z0-9]+\.html/],
      },
    }),
    emitVersionJsonPlugin(),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
