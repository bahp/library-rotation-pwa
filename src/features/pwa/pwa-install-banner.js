/**
 * @fileoverview Pure, framework-agnostic PWA Home Screen install banner & state controller.
 * Kept free of Vite-only virtual imports (`virtual:pwa-register`) so views and Node ESM unit
 * tests can render and exercise Home Screen bookmark flows directly.
 */

export const PWA_BANNER_DISMISSED_STORAGE_KEY = 'lr_dismissed_pwa_banner_v1';

/**
 * @typedef {Event & {
 *   prompt: () => Promise<void>,
 *   userChoice: Promise<{ outcome: 'accepted' | 'dismissed', platform: string }>
 * }} BeforeInstallPromptEvent
 */

/**
 * Loads whether the user previously dismissed the Home Screen PWA install banner.
 * @returns {boolean}
 */
export function loadPwaBannerDismissed() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(PWA_BANNER_DISMISSED_STORAGE_KEY) === '1';
  } catch (_) {
    return false;
  }
}

/**
 * Persists user dismissal of the Home Screen PWA install banner.
 * @param {boolean} [dismissed=true]
 */
export function savePwaBannerDismissed(dismissed = true) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (dismissed) {
        window.localStorage.setItem(PWA_BANNER_DISMISSED_STORAGE_KEY, '1');
      } else {
        window.localStorage.removeItem(PWA_BANNER_DISMISSED_STORAGE_KEY);
      }
    }
  } catch (_) {}
}

/**
 * Populates the `'app-shell-runtime'` CacheStorage with already-loaded same-origin
 * scripts, styles, manifest, and icons when the Service Worker activates.
 * Ensures assets loaded prior to first-visit SW `clientsClaim()` (especially in Vite
 * dev mode) remain available if the user closes and reopens the app offline.
 *
 * @param {{
 *   cacheStorage?: CacheStorage,
 *   fetcher?: typeof fetch,
 *   origin?: string,
 *   baseHref?: string,
 *   resourceUrls?: string[],
 * }} [deps]
 * @returns {Promise<number>}
 */
export async function warmAppShellRuntimeCache(deps = {}) {
  const cacheApi =
    deps.cacheStorage ?? (typeof caches !== 'undefined' ? caches : undefined);
  const fetchImpl =
    deps.fetcher ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
  const origin =
    deps.origin ??
    (typeof window !== 'undefined' && window.location ? window.location.origin : '');
  const baseHref =
    deps.baseHref ??
    (typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : typeof window !== 'undefined' && window.location
        ? window.location.href
        : '');

  if (!cacheApi || !fetchImpl || !origin) return 0;

  /** @type {Set<string>} */
  const candidates = new Set();

  const shouldCacheUrl = (/** @type {string} */ rawUrl) => {
    try {
      const parsed = new URL(rawUrl, baseHref || origin);
      if (parsed.origin !== origin) return null;
      const p = parsed.pathname;
      if (
        p.includes('/api/') ||
        p.endsWith('/sw.js') ||
        p.endsWith('/dev-sw.js') ||
        p.includes('/workbox-') ||
        p.endsWith('/registerSW.js')
      ) {
        return null;
      }
      return parsed.href;
    } catch (_) {
      return null;
    }
  };

  const loadedUrls = Array.isArray(deps.resourceUrls)
    ? deps.resourceUrls
    : typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function'
      ? performance
          .getEntriesByType('resource')
          .map((entry) => String(entry?.name || ''))
          .filter(Boolean)
      : [];

  for (const raw of loadedUrls) {
    const clean = shouldCacheUrl(raw);
    if (clean) candidates.add(clean);
  }

  for (const rel of [
    'manifest.webmanifest',
    'icon.svg',
    'apple-touch-icon.png',
    'pwa-192x192.png',
    'pwa-512x512.png',
    'pwa-maskable-512x512.png',
  ]) {
    const clean = shouldCacheUrl(rel);
    if (clean) candidates.add(clean);
  }

  if (candidates.size === 0) return 0;

  let cachedCount = 0;
  try {
    const runtimeCache = await cacheApi.open('app-shell-runtime');
    const urls = Array.from(candidates);
    const BATCH_SIZE = 6;
    for (let i = 0; i < urls.length; i += BATCH_SIZE) {
      const batch = urls.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (url) => {
          try {
            const existing = await cacheApi.match(url, { ignoreVary: true });
            if (existing) return;
            const res = await fetchImpl(url, { credentials: 'same-origin' });
            if (res && res.ok) {
              await runtimeCache.put(url, res.clone());
              cachedCount += 1;
            }
          } catch (_) {
            // Skip transient errors cleanly without disrupting app boot
          }
        })
      );
    }
  } catch (_) {
    return cachedCount;
  }
  return cachedCount;
}

/**
 * Creates a testable PWA install & connectivity controller.
 * @param {{
 *   registerSWFn?: ((opts: { immediate?: boolean, onOfflineReady?: () => void, onRegistered?: () => void }) => unknown) | null,
 *   engagementDelayMs?: number
 * }} [options]
 */
export function createPwaInstallController(options = {}) {
  const { registerSWFn = null, engagementDelayMs = 10_500 } = options;

  /** @type {BeforeInstallPromptEvent | null} */
  let deferredPrompt = null;
  let isInstalled = false;
  let isIOS = false;
  let isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  let swReady = false;
  let showIosInstructions = false;
  let promptReady = false;
  let shellCacheWarmed = false;
  let shellCacheWarming = false;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let engagementTimer = null;

  /** @type {Set<() => void>} */
  const listeners = new Set();

  let initialized = false;

  function emit() {
    for (const cb of listeners) {
      cb();
    }
  }

  function triggerShellCacheWarmup() {
    if (shellCacheWarmed || shellCacheWarming || !isOnline || !swReady) return;
    if (typeof caches === 'undefined' || typeof fetch !== 'function') return;
    shellCacheWarming = true;
    void warmAppShellRuntimeCache()
      .then(() => {
        shellCacheWarmed = true;
      })
      .catch(() => {})
      .finally(() => {
        shellCacheWarming = false;
      });
  }

  function init() {
    if (typeof window === 'undefined') return;

    const nav = /** @type {Navigator & { standalone?: boolean }} */ (window.navigator);
    isOnline = nav?.onLine !== false;

    if (initialized) {
      emit();
      return;
    }
    initialized = true;

    isInstalled =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches) ||
      nav?.standalone === true;

    const ua = String(nav?.userAgent || '').toLowerCase();
    const isIpadDesktopMode = /macintosh/.test(ua) && Number(nav?.maxTouchPoints) > 1;
    isIOS = /iphone|ipad|ipod/.test(ua) || isIpadDesktopMode;

    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferredPrompt = /** @type {BeforeInstallPromptEvent} */ (event);
      promptReady = true;
      emit();
    });

    window.addEventListener('appinstalled', () => {
      isInstalled = true;
      deferredPrompt = null;
      promptReady = false;
      showIosInstructions = false;
      emit();
    });

    window.addEventListener('online', () => {
      isOnline = true;
      emit();
      triggerShellCacheWarmup();
    });

    window.addEventListener('offline', () => {
      isOnline = false;
      emit();
    });

    // Respectful non-arrival notification timing on mobile/desktop browsers after first interaction + brief dwell
    if (!isInstalled) {
      const markEngaged = () => {
        window.removeEventListener('pointerdown', markEngaged);
        window.removeEventListener('keydown', markEngaged);
        if (isInstalled || promptReady) return;
        engagementTimer = setTimeout(() => {
          if (!isInstalled) {
            promptReady = true;
            emit();
          }
        }, engagementDelayMs);
      };
      window.addEventListener('pointerdown', markEngaged, { passive: true, once: true });
      window.addEventListener('keydown', markEngaged, { passive: true, once: true });
    }

    if (nav?.serviceWorker) {
      if (nav.serviceWorker.controller) {
        swReady = true;
        triggerShellCacheWarmup();
      } else if (typeof nav.serviceWorker.getRegistration === 'function') {
        nav.serviceWorker
          .getRegistration()
          .then((reg) => {
            if (reg?.active && !swReady) {
              swReady = true;
              emit();
              triggerShellCacheWarmup();
            }
          })
          .catch(() => {});
      }

      if (typeof nav.serviceWorker.addEventListener === 'function') {
        nav.serviceWorker.addEventListener('controllerchange', () => {
          if (!swReady) {
            swReady = true;
            emit();
          }
          triggerShellCacheWarmup();
        });
      }
    }

    if (typeof registerSWFn === 'function') {
      try {
        registerSWFn({
          immediate: true,
          onOfflineReady() {
            swReady = true;
            emit();
            triggerShellCacheWarmup();
          },
          onRegistered() {
            swReady = true;
            emit();
            triggerShellCacheWarmup();
          },
        });
      } catch (_) {
        // Service worker registration skipped in unsupported environments
      }
    }

    emit();
  }

  async function triggerInstall() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        isInstalled = true;
        deferredPrompt = null;
        promptReady = false;
        emit();
        return 'accepted';
      }
      return 'dismissed';
    }
    if (!isInstalled) {
      showIosInstructions = true;
      emit();
      return isIOS ? 'ios-guide' : 'install-guide';
    }
    return 'unavailable';
  }

  function closeIosGuide() {
    if (engagementTimer) {
      clearTimeout(engagementTimer);
      engagementTimer = null;
    }
    showIosInstructions = false;
    emit();
  }

  function getStatus() {
    return {
      isInstallable: Boolean(deferredPrompt),
      isInstalled,
      isIOS,
      isOnline,
      swReady,
      showIosInstructions,
      promptReady: !isInstalled && (Boolean(deferredPrompt) || promptReady),
    };
  }

  return {
    init,
    triggerInstall,
    closeIosGuide,
    getStatus,
    subscribe: (/** @type {() => void} */ cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}
