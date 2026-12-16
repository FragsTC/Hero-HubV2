// Hero HQ build. `npm run build` writes dist/ for Vercel (see vercel.json); `npm run dev` serves the app with the
// React shell live-reloading. Two pages: the app (index.html) and the shop TV board (tv.html, served at /tv).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import heroLegacy from './_tools/vite-legacy.js';

export default defineConfig({
  // Legacy files are copied by _tools/vite-legacy.js, not from a public/ folder.
  publicDir: false,
  plugins: [
    heroLegacy({ shell: false }),
    react(),
    VitePWA({
      // Our own service worker (service-worker.js) with the build's file list written into it. The page registers
      // it itself (index.html), and manifest.json is the existing file.
      strategies: 'injectManifest',
      srcDir: '.',
      filename: 'service-worker.js',
      injectRegister: false,
      manifest: false,
      injectManifest: {
        rollupFormat: 'iife',
        minify: false,
        // What a phone keeps for offline use. tv.html is left out on purpose: the worker never caches the TV page.
        globPatterns: ['index.html', 'manifest.json', 'js/**/*.js', 'css/**/*.css', 'app/**/*.{js,css}', 'assets/**/*.{svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024
      }
    })
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // React bundles go in app/, away from the legacy assets/ folder.
    assetsDir: 'app',
    sourcemap: true,
    rollupOptions: { input: { main: 'index.html', tv: 'tv.html' } }
  }
});
