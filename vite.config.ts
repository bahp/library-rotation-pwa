import path from 'path';

// Clean up tsx leaking a non-absolute __dirname (e.g. '.') onto globalThis, which breaks
// ESM packages like vite-plugin-pwa that check `typeof __dirname !== 'undefined'` and call createRequire(__dirname).
const leakedDirname = Reflect.get(globalThis, '__dirname');
if (typeof leakedDirname === 'string' && !path.isAbsolute(leakedDirname)) {
  Reflect.deleteProperty(globalThis, '__dirname');
}

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function loadLocaleYamlBundle(): Record<string, string> {
  const localesDir = path.resolve(import.meta.dirname, 'src/config/locales');
  const bundle: Record<string, string> = {};
  for (const code of ['en', 'es', 'it']) {
    const filePath = path.join(localesDir, `${code}.yaml`);
    if (fs.existsSync(filePath)) {
      bundle[code] = fs.readFileSync(filePath, 'utf8');
    }
  }
  return bundle;
}

/**
 * Vite 8 unconditionally injects `/@vite/client` (needed by dev CSS `updateStyle`) even when
 * `server.hmr === false` and `server.ws === false`.
 * - Leaving `createWebSocketModuleRunnerTransport` active causes eager WebSocket dials that fail
 *   with `Error: WebSocket closed without opened.` in iframe/proxy environments where HMR is off.
 * - Skipping `transport.connect(...)` leaves `normalizeModuleRunnerTransport` in `isConnected = false`,
 *   which causes any `import.meta.hot.send(...)` call (e.g. `vite-plugin-pwa`) to throw
 *   `SendBeforeConnectError: send was called before connect`.
 * Returning a synchronous no-op `{ connect() {}, disconnect() {}, send() {} }` transport marks
 * `transport` as connected immediately with zero WebSocket connections and zero send errors.
 */
export function createSuppressDisabledHmrWebSocketPlugin(enableHmr: boolean): Plugin {
  return {
    name: 'suppress-disabled-hmr-websocket',
    apply: 'serve',
    enforce: 'post',
    transform(code, id) {
      if (enableHmr) return null;
      const cleanId = id.split('?')[0].replace(/\\/g, '/');
      if (!cleanId.endsWith('/vite/dist/client/client.mjs')) return null;
      const target = 'const createWebSocketModuleRunnerTransport = (options) => {';
      if (!code.includes(target)) return null;
      return {
        code: code.replace(
          target,
          'const createWebSocketModuleRunnerTransport = (options) => { if (options || true) return { connect() {}, disconnect() {}, send() {} };'
        ),
        map: null,
      };
    },
  };
}

export default defineConfig(() => {
  const base = process.env.BASE_URL || '/';
  const enableHmr = process.env.ENABLE_HMR === 'true';
  const localeYamlBundle = loadLocaleYamlBundle();

  return {
    base,
    define: {
      'globalThis.__BOOK_ROTATION_LOCALE_YAML__': JSON.stringify(localeYamlBundle),
    },
    plugins: [
      createSuppressDisabledHmrWebSocketPlugin(enableHmr),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: base,
          name: 'Library Rotation',
          short_name: 'bunko',
          description:
            "A fast, offline-capable mobile-first PWA for families to catalog children's books, manage multiple reader profiles, and organize curated book rotations.",
          theme_color: '#F6EFE3',
          background_color: '#F6EFE3',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: base,
          scope: base,
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,jpeg,webp,svg,woff,woff2}', 'data/*.json'],
          globIgnores: ['**/assets/illustrations/**', '**/assets/aistudio/**', '**/data/similarity.json'],
          cleanupOutdatedCaches: true,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//, /\/docs\/.*/],
          runtimeCaching: [
            {
              urlPattern: /\/data\/catalog\.json(?:\?.*)?$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'canonical-catalog-json',
                expiration: {
                  maxEntries: 2,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/data\/similarity\.json(?:\?.*)?$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'similarity-json',
                expiration: {
                  maxEntries: 2,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/data\/client_config\.json(?:\?.*)?$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'client-config-json',
                expiration: {
                  maxEntries: 2,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-stylesheets',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/(books\.google\.com|covers\.openlibrary\.org)\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'book-cover-thumbnails',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: ({ url, request, sameOrigin }) =>
                sameOrigin &&
                request.method === 'GET' &&
                request.mode !== 'navigate' &&
                request.destination !== 'image' &&
                !url.pathname.includes('/assets/images/') &&
                !url.pathname.includes('/api/') &&
                !url.pathname.endsWith('/sw.js') &&
                !url.pathname.endsWith('/dev-sw.js') &&
                !url.pathname.includes('/workbox-') &&
                !url.pathname.endsWith('/registerSW.js'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'app-shell-runtime',
                networkTimeoutSeconds: 3,
                matchOptions: {
                  ignoreVary: true,
                },
                expiration: {
                  maxEntries: 600,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'classic',
          navigateFallback: 'index.html',
          navigateFallbackAllowlist: [/^\/(?!api\/|docs\/).*$/],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      modulePreload: {
        polyfill: true,
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      hmr: enableHmr,
      ws: enableHmr ? undefined : (false as const),
      watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
    },
  };
});
