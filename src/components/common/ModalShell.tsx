import React from 'react';

export type ModalShellLayer = 'base' | 'nested' | 'top';
export type ModalShellScrim = 'default' | 'dense';
export type ModalShellAlign =
  | 'sheet'
  | 'sheet-fullscreen'
  | 'sheet-mobile'
  | 'center';
export type ModalShellScroll = 'none' | 'hidden' | 'auto';

const LAYER_CLASSES: Record<ModalShellLayer, string> = {
  base: 'z-[var(--z-modal-base,50)]',
  nested: 'z-[var(--z-modal-nested,60)]',
  top: 'z-[var(--z-modal-top,75)]',
};

const SCRIM_CLASSES: Record<ModalShellScrim, string> = {
  default: 'bg-scrim',
  dense: 'bg-scrim-dense',
};

const ALIGN_CLASSES: Record<ModalShellAlign, string> = {
  sheet:
    'items-end sm:items-center justify-center pt-[env(safe-area-inset-top,0px)] pb-0 px-0 sm:p-4',
  'sheet-fullscreen': 'items-end sm:items-center justify-center p-0 sm:p-4',
  'sheet-mobile':
    'items-end justify-center pt-[env(safe-area-inset-top,0px)] pb-0 px-0 md:hidden',
  center:
    'items-center justify-center p-[max(1rem,env(safe-area-inset-top,0px))] sm:p-4',
};

const SCROLL_CLASSES: Record<ModalShellScroll, string> = {
  none: '',
  hidden: 'overflow-hidden',
  auto: 'overflow-y-auto',
};

export interface ModalShellProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'className'> {
  /** Semantic stacking layer: base (50), nested (60), top (75). */
  layer?: ModalShellLayer;
  /** Backdrop scrim opacity preset from the active theme. */
  scrim?: ModalShellScrim;
  /** Mobile/desktop placement & safe-area behavior. */
  align?: ModalShellAlign;
  /** Overflow behavior on the backdrop container itself. */
  scroll?: ModalShellScroll;
  /** Triggers `.sheet-backdrop.is-closing` exit animation. */
  isClosing?: boolean;
  /** Optional responsive visibility or layout overrides (e.g. `lg:hidden`). */
  className?: string;
}

/**
 * Shared modal/sheet backdrop shell standardizing stacking layer, scrim,
 * desktop backdrop blur (mobile blur is stripped in CSS for performance),
 * and safe-area top clearance across all sheets and dialogs.
 */
export const ModalShell = React.forwardRef<HTMLDivElement, ModalShellProps>(
  (
    {
      layer = 'base',
      scrim = 'default',
      align = 'sheet',
      scroll = 'none',
      isClosing = false,
      className,
      children,
      ...rest
    },
    ref
  ) => {
    const classes = [
      'sheet-backdrop fixed inset-0 flex text-left sm:backdrop-blur-xs',
      LAYER_CLASSES[layer],
      SCRIM_CLASSES[scrim],
      ALIGN_CLASSES[align],
      SCROLL_CLASSES[scroll],
      isClosing ? 'is-closing' : '',
      className || '',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div ref={ref} className={classes} {...rest}>
        {children}
      </div>
    );
  }
);

ModalShell.displayName = 'ModalShell';
