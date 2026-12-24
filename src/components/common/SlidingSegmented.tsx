import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';

interface IndicatorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SlidingSegmentedProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Key identifying the currently active option; changing it triggers the smooth slide. */
  activeKey: string | number | boolean;
  /** Optional rounded class for the sliding pill thumb (e.g. "rounded-full", "rounded-md", "rounded-lg"). */
  thumbRadiusClass?: string;
  /** Optional color/shadow classes for the sliding pill thumb. */
  thumbClassName?: string;
  children: React.ReactNode;
}

const ACTIVE_SELECTOR =
  '[data-sliding-active="true"], [aria-pressed="true"], [aria-selected="true"], [aria-checked="true"]';

/**
 * Container that renders a single GPU-composited sliding highlight thumb behind
 * whichever child button is currently active. Works for single-row flex/inline-flex
 * pills, horizontally scrolling tab strips, and responsive multi-row grids.
 */
export const SlidingSegmented: React.FC<SlidingSegmentedProps> = ({
  activeKey,
  thumbRadiusClass = 'rounded-md',
  thumbClassName = 'bg-primary shadow-xs',
  className = '',
  children,
  ...rest
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hasMeasuredRef = useRef(false);
  const [rect, setRect] = useState<IndicatorRect | null>(null);
  const [animate, setAnimate] = useState(false);

  const measure = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(ACTIVE_SELECTOR);
    if (!activeEl) {
      setRect(null);
      return;
    }

    const nextRect: IndicatorRect = {
      x: activeEl.offsetLeft,
      y: activeEl.offsetTop,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
    };

    if (nextRect.width <= 0 || nextRect.height <= 0) return;

    setRect((prev) => {
      if (
        prev &&
        prev.x === nextRect.x &&
        prev.y === nextRect.y &&
        prev.width === nextRect.width &&
        prev.height === nextRect.height
      ) {
        return prev;
      }
      return nextRect;
    });

    if (!hasMeasuredRef.current) {
      hasMeasuredRef.current = true;
      // Enable transitions only after the initial position paints so mount never slides from (0,0)
      requestAnimationFrame(() => {
        setAnimate(true);
      });
    }
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [activeKey, measure]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measure();
    });
    ro.observe(container);
    return () => {
      ro.disconnect();
    };
  }, [measure]);

  return (
    <div ref={containerRef} className={`relative ${className}`} {...rest}>
      {rect && (
        <span
          aria-hidden="true"
          data-sliding-thumb="true"
          className={`pointer-events-none absolute top-0 left-0 z-0 ${thumbRadiusClass} ${thumbClassName} ${
            animate
              ? 'transition-[transform,width,height,background-color,border-color] duration-[220ms] ease-[cubic-bezier(0.2,0,0,1)]'
              : ''
          }`}
          style={{
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`,
            willChange: 'transform, width',
          }}
        />
      )}
      {children}
    </div>
  );
};
