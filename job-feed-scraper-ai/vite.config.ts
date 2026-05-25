import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.config';

/**
 * Vite build configuration.
 *
 * We use @crxjs/vite-plugin to handle the MV3-specific build concerns:
 *  - bundling the service worker (ES module) and content scripts (IIFE),
 *  - rewriting HTML entry points referenced by the manifest,
 *  - emitting a valid dist/manifest.json.
 *
 * The HTML pages (popup, options) are normal Vite/React entry points and are
 * discovered automatically because the manifest references them.
 */
export default defineConfig({
  plugins: [react(), crx({ manifest })],
  resolve: {
    alias: { '@': resolve(__dirname, 'src') },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    // Keep chunks small-ish; the service worker must stay a single module graph.
    rollupOptions: {
      output: { chunkFileNames: 'assets/chunk-[hash].js' },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // crxjs uses a dedicated HMR channel for the extension context.
    hmr: { port: 5173 },
  },
});
