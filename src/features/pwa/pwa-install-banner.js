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
      } else if (typeof nav.serviceWorker.getRegistration === 'function') {
        nav.serviceWorker
          .getRegistration()
          .then((reg) => {
            if (reg?.active && !swReady) {
              swReady = true;
              emit();
            }
          })
          .catch(() => {});
      }
    }

    if (typeof registerSWFn === 'function') {
      try {
        registerSWFn({
          immediate: true,
          onOfflineReady() {
            swReady = true;
            emit();
          },
          onRegistered() {
            swReady = true;
            emit();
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
