/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages serves the app from https://<user>.github.io/drive-player/
// so the production base path must match the repo name. Dev runs from root.
const REPO_BASE = '/drive-player/'

export default defineConfig(({ mode }) => {
  const base = mode === 'production' ? REPO_BASE : '/'
  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        // App-shell precache ONLY. Audiobook blobs are owned by the
        // hand-rolled IndexedDB layer (src/cache), never by Workbox.
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
          // Never let the SW try to cache large media or cross-origin
          // Google API scripts.
          navigateFallbackDenylist: [/^\/api/],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        },
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Drive Player — Audiobooks',
          short_name: 'Drive Player',
          description:
            'Listen to your .m4b audiobooks from Google Drive, offline, with sync.',
          theme_color: '#1f2933',
          background_color: '#1f2933',
          display: 'standalone',
          orientation: 'portrait',
          scope: base,
          start_url: base,
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    test: {
      environment: 'node',
      include: ['src/**/*.{test,spec}.ts'],
    },
  }
})
