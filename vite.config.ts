import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * Emits <link rel="preload"> for the two typefaces that set above-the-fold
 * text. Without it they are only discovered once the CSS has parsed, and the
 * swap from the fallback nudges the layout. Filenames are content-hashed at
 * build time, so the tags are generated from the actual bundle rather than
 * hard-coded and left to rot.
 *
 * Only the Latin cuts are preloaded, and only two families: preloading every
 * subset would compete with the JavaScript for bandwidth and cost more than the
 * shift it prevents.
 */
function preloadCriticalFonts(): Plugin {
  const critical = [/fraunces-latin-wght-normal/, /archivo-latin-wght-normal/];
  return {
    name: 'mycelia:preload-critical-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {}).filter(
          (file) => file.endsWith('.woff2') && critical.some((pattern) => pattern.test(file)),
        );
        return files.map((file) => ({
          tag: 'link',
          attrs: {
            rel: 'preload',
            as: 'font',
            type: 'font/woff2',
            href: `/${file}`,
            crossorigin: '',
          },
          injectTo: 'head-prepend' as const,
        }));
      },
    },
  };
}

/**
 * The app talks to public APIs directly from the browser. The bundled proxy in
 * `server/` is optional; when it is running, `/api/*` is forwarded to it so the
 * shared server-side cache absorbs upstream calls during development too.
 */
export default defineConfig({
  plugins: [react(), tailwindcss(), preloadCriticalFonts()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.MYCELIA_PROXY_TARGET ?? 'http://127.0.0.1:8787',
        changeOrigin: true,
        // A missing proxy must not crash dev; the client falls back to direct calls.
        configure: (proxy) => proxy.on('error', () => {}),
      },
    },
  },
  build: {
    target: 'es2022',
    cssTarget: 'chrome111',
    sourcemap: false,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        // Split by path rather than by package name: `react-dom/client` does
        // not resolve to a module id of literally "react-dom", so a name-keyed
        // map silently leaves the renderer in the app chunk.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react-router')) return 'router';
          if (id.includes('react-dom') || id.includes('scheduler') || /node_modules\/react\//.test(id)) {
            return 'react';
          }
          return undefined;
        },
      },
    },
  },
});
