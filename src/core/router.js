/**
 * @fileoverview Hash-based SPA router compatible with static hosting and GitHub Pages subpaths.
 */

/** @type {Set<import('../types/models.js').RouteId>} */
const VALID_ROUTES = new Set([
  'home',
  'library',
  'librarian',
  'scan',
  'rotations',
  'presets',
  'play',
  'profiles',
  'settings',
]);

/** @type {Record<import('../types/models.js').RouteId, string>} */
const ROUTE_TITLES = {
  home: 'Home Shelf · Library Rotation',
  library: 'Family Library · Library Rotation',
  librarian: 'Librarian · Library Rotation',
  scan: 'Add & Scan Books · Library Rotation',
  rotations: 'Rotations · Library Rotation',
  presets: 'Collection Presets · Library Rotation',
  play: 'Play & Storytime · Library Rotation',
  profiles: 'Reader Profiles · Library Rotation',
  settings: 'Settings · Library Rotation',
};

/**
 * Parses a location hash string (e.g. "#/scan?mode=isbn-ocr") into route ID and search params.
 * @param {string} rawHash
 * @returns {{ route: import('../types/models.js').RouteId, params: URLSearchParams }}
 */
export function parseHashRoute(rawHash) {
  const cleaned = String(rawHash || '')
    .replace(/^#\/?/, '')
    .trim();
  const [pathSegment, queryString = ''] = cleaned.split('?');
  const candidate = /** @type {import('../types/models.js').RouteId} */ (
    pathSegment.split('/')[0].toLowerCase()
  );
  const route = VALID_ROUTES.has(candidate) ? candidate : 'home';
  return {
    route,
    params: new URLSearchParams(queryString),
  };
}

/**
 * Creates a client-side hash router instance with per-route scroll memory and replace/back support.
 */
export function createRouter() {
  /** @typedef {'forward' | 'replace' | 'pop'} NavigationType */
  /** @type {Set<(state: { route: import('../types/models.js').RouteId, params: URLSearchParams, navigationType: NavigationType }) => void>} */
  const listeners = new Set();

  /** @type {Map<import('../types/models.js').RouteId, number>} */
  const savedScrollByRoute = new Map();
  /** @type {import('../types/models.js').RouteId} */
  let currentRouteTracked = 'home';
  /** @type {Record<string, string>} */
  let currentQueryTracked = {};
  /** @type {Array<{ route: import('../types/models.js').RouteId, query: Record<string, string> }>} */
  const routeHistoryStack = [];
  /** @type {import('../types/models.js').RouteId | null} */
  let lastOriginRoute = null;
  let sessionHistoryDepth = 0;
  let sameRouteSubNavCount = 0;
  /** @type {NavigationType | null} */
  let pendingNavType = null;
  let pendingPreserveScroll = false;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let backFallbackTimer = null;

  function clearBackFallbackTimer() {
    if (backFallbackTimer !== null) {
      clearTimeout(backFallbackTimer);
      backFallbackTimer = null;
    }
  }

  function getCurrent() {
    if (typeof window === 'undefined') {
      return {
        route: /** @type {import('../types/models.js').RouteId} */ ('home'),
        params: new URLSearchParams(),
      };
    }
    return parseHashRoute(window.location.hash);
  }

  function syncDocumentTitle() {
    if (typeof document !== 'undefined') {
      const { route } = getCurrent();
      document.title = ROUTE_TITLES[route] || 'Library Rotation';
    }
  }

  /**
   * @param {import('../types/models.js').RouteId} route
   * @returns {number}
   */
  function getSavedScroll(route) {
    return savedScrollByRoute.get(route) || 0;
  }

  /**
   * @param {import('../types/models.js').RouteId} route
   * @param {number} y
   */
  function saveScroll(route, y) {
    if (typeof y === 'number' && Number.isFinite(y) && y >= 0) {
      savedScrollByRoute.set(route, y);
    }
  }

  function handleHashChange() {
    clearBackFallbackTimer();
    syncDocumentTitle();
    const current = getCurrent();
    const navType = pendingNavType || 'pop';
    const preserveScroll = pendingPreserveScroll;
    pendingNavType = null;
    pendingPreserveScroll = false;

    const prevRoute = currentRouteTracked;
    const prevQuery = currentQueryTracked;
    const nextQuery = Object.fromEntries(current.params.entries());
    if (prevRoute !== current.route && navType === 'forward') {
      routeHistoryStack.push({ route: prevRoute, query: prevQuery });
      if (routeHistoryStack.length > 25) {
        routeHistoryStack.shift();
      }
      lastOriginRoute = prevRoute;
      sessionHistoryDepth += 1;
      sameRouteSubNavCount = 0;
    } else if (prevRoute === current.route && navType === 'forward') {
      sameRouteSubNavCount += 1;
    } else if (navType === 'pop') {
      if (sameRouteSubNavCount > 0) {
        sameRouteSubNavCount -= 1;
      } else if (sessionHistoryDepth > 0) {
        sessionHistoryDepth -= 1;
        if (routeHistoryStack.length > 0) {
          routeHistoryStack.pop();
        }
      }
    }

    currentRouteTracked = current.route;
    currentQueryTracked = nextQuery;

    if (typeof window !== 'undefined' && navType === 'forward' && !preserveScroll) {
      saveScroll(current.route, 0);
    }

    for (const listener of listeners) {
      listener({
        ...current,
        navigationType: navType,
      });
    }

    if (typeof window !== 'undefined') {
      if (navType === 'forward' && !preserveScroll) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    }
  }

  /**
   * Navigates to a route with optional query parameters and history/scroll behavior.
   * @param {import('../types/models.js').RouteId} route
   * @param {Record<string, string>} [query]
   * @param {{ replace?: boolean, preserveScroll?: boolean }} [options]
   */
  function navigate(route, query, options = {}) {
    clearBackFallbackTimer();
    const safeRoute = VALID_ROUTES.has(route) ? route : 'home';
    const search = query ? new URLSearchParams(query).toString() : '';
    const nextHash = search ? `#/${safeRoute}?${search}` : `#/${safeRoute}`;

    if (typeof window !== 'undefined') {
      saveScroll(currentRouteTracked, window.scrollY);
      const replace = Boolean(options.replace);
      pendingNavType = replace ? 'replace' : 'forward';
      pendingPreserveScroll = Boolean(options.preserveScroll);

      if (window.location.hash === nextHash) {
        handleHashChange();
      } else if (replace && window.history?.replaceState) {
        window.history.replaceState(window.history.state, '', nextHash);
        handleHashChange();
      } else {
        window.location.hash = nextHash;
      }
    }
  }

  /**
   * Navigates back via browser history if we pushed the current route in-session,
   * otherwise navigates to `fallbackRoute` while preserving its last scroll position.
   * Includes a safety fallback so a stale pushState entry or swallowed history.back()
   * can never leave the user stuck on the current route.
   * @param {import('../types/models.js').RouteId} [fallbackRoute='home']
   * @param {Record<string, string>} [fallbackQuery]
   */
  function goBackOrNavigate(fallbackRoute = 'home', fallbackQuery) {
    clearBackFallbackTimer();
    const originRoute = currentRouteTracked;
    const prevEntry =
      routeHistoryStack.length > 0 ? routeHistoryStack[routeHistoryStack.length - 1] : null;
    const resolvedFallbackRoute = prevEntry ? prevEntry.route : fallbackRoute;
    const resolvedFallbackQuery = prevEntry
      ? Object.keys(prevEntry.query).length > 0
        ? prevEntry.query
        : undefined
      : fallbackQuery;

    if (
      typeof window !== 'undefined' &&
      sameRouteSubNavCount === 0 &&
      sessionHistoryDepth > 0 &&
      (lastOriginRoute === fallbackRoute || Boolean(prevEntry)) &&
      window.history &&
      typeof window.history.back === 'function'
    ) {
      window.history.back();
      backFallbackTimer = setTimeout(() => {
        backFallbackTimer = null;
        if (currentRouteTracked === originRoute && originRoute !== resolvedFallbackRoute) {
          if (routeHistoryStack.length > 0) {
            routeHistoryStack.pop();
          }
          sessionHistoryDepth = Math.max(0, sessionHistoryDepth - 1);
          lastOriginRoute =
            routeHistoryStack.length > 0
              ? routeHistoryStack[routeHistoryStack.length - 1].route
              : null;
          sameRouteSubNavCount = 0;
          navigate(resolvedFallbackRoute, resolvedFallbackQuery, {
            replace: true,
            preserveScroll: true,
          });
        }
      }, 160);
      return;
    }

    if (prevEntry && prevEntry.route !== originRoute) {
      routeHistoryStack.pop();
      sessionHistoryDepth = Math.max(0, sessionHistoryDepth - 1);
      lastOriginRoute =
        routeHistoryStack.length > 0
          ? routeHistoryStack[routeHistoryStack.length - 1].route
          : null;
      sameRouteSubNavCount = 0;
      navigate(resolvedFallbackRoute, resolvedFallbackQuery, {
        replace: true,
        preserveScroll: true,
      });
      return;
    }

    sessionHistoryDepth = 0;
    lastOriginRoute = null;
    sameRouteSubNavCount = 0;
    navigate(fallbackRoute, fallbackQuery, { preserveScroll: true });
  }

  /**
   * Subscribes to route transitions.
   * @param {(state: { route: import('../types/models.js').RouteId, params: URLSearchParams, navigationType: NavigationType }) => void} callback
   * @returns {() => void}
   */
  function subscribe(callback) {
    listeners.add(callback);
    return () => listeners.delete(callback);
  }

  function start() {
    if (typeof window === 'undefined') return;
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#/home');
    }
    const initial = getCurrent();
    currentRouteTracked = initial.route;
    currentQueryTracked = Object.fromEntries(initial.params.entries());
    syncDocumentTitle();
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener(
      'scroll',
      () => {
        saveScroll(currentRouteTracked, window.scrollY);
      },
      { passive: true }
    );
  }

  return {
    getCurrent,
    navigate,
    goBackOrNavigate,
    getSavedScroll,
    saveScroll,
    subscribe,
    start,
  };
}
