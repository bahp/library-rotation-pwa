import { useEffect, useRef, useState } from 'react';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Keeps a sheet/dialog mounted briefly when closing so its CSS exit animation
 * (`.sheet-backdrop.is-closing` + `.is-closing .animate-sheet-up`) plays as the
 * exact mirror of its open animation. Skips the delay if reduced motion is on
 * or if swipe-to-dismiss already faded the backdrop away.
 */
export function useSheetExit(isOpen: boolean, durationMs = 240) {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [isClosing, setIsClosing] = useState(false);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setShouldRender(true);
      setIsClosing(false);
      return;
    }

    if (!shouldRender) return;

    if (
      prefersReducedMotion() ||
      (backdropRef.current && backdropRef.current.style.opacity === '0')
    ) {
      setIsClosing(false);
      setShouldRender(false);
      return;
    }

    setIsClosing(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setIsClosing(false);
      setShouldRender(false);
    }, durationMs);
  }, [isOpen, shouldRender, durationMs]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return { shouldRender, isClosing, backdropRef };
}
