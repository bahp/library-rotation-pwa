export interface SearchIconOrigin {
  centerX: number;
  centerY: number;
  size: number;
  timestamp: number;
  animated: boolean;
}

let pendingOrigin: SearchIconOrigin | null = null;

/**
 * Records the viewport coordinates of the tapped search icon so SearchModal
 * can animate the magnifying glass smoothly into its input position.
 */
export function captureSearchIconOrigin(el: Element | null, animated = true): void {
  if (!el || typeof el.getBoundingClientRect !== 'function') {
    pendingOrigin = null;
    return;
  }
  const target = (el.tagName?.toLowerCase() === 'svg' ? el : el.querySelector?.('svg')) || el;
  const rect = target.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    pendingOrigin = null;
    return;
  }
  pendingOrigin = {
    centerX: rect.left + rect.width / 2,
    centerY: rect.top + rect.height / 2,
    size: rect.width,
    timestamp: Date.now(),
    animated,
  };
}

/**
 * Peeks at the pending search icon launch coordinates without clearing them.
 */
export function peekSearchIconOrigin(): SearchIconOrigin | null {
  if (!pendingOrigin) return null;
  if (Date.now() - pendingOrigin.timestamp > 1000) {
    pendingOrigin = null;
    return null;
  }
  return pendingOrigin;
}

/**
 * Reads and clears the pending search icon launch coordinates (valid for 1s).
 */
export function consumeSearchIconOrigin(): SearchIconOrigin | null {
  const current = pendingOrigin;
  pendingOrigin = null;
  if (!current) return null;
  if (Date.now() - current.timestamp > 1000) return null;
  return current;
}
