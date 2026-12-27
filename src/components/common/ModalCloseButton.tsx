import React from 'react';
import { Icon } from './Icon.js';

export type ModalCloseButtonVariant = 'flat' | 'floating';

export interface ModalCloseButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /**
   * `flat` (default): Calm, borderless circular close button for standard modal/sheet headers.
   * `floating`: Translucent bordered pill for close buttons floating over tinted/image heroes.
   */
  variant?: ModalCloseButtonVariant;
  iconClassName?: string;
}

/**
 * Shared modal/sheet close button with consistent touch target, hover fill,
 * active press scale feedback, and accessible focus ring.
 */
export const ModalCloseButton: React.FC<ModalCloseButtonProps> = ({
  variant = 'flat',
  iconClassName = 'w-5 h-5',
  className = '',
  type = 'button',
  'aria-label': ariaLabel = 'Close',
  ...rest
}) => {
  const variantClasses =
    variant === 'floating'
      ? 'pointer-events-auto w-11 h-11 rounded-full bg-surface-subtle/95 hover:bg-surface-elevated border border-edge shadow-float text-ink-secondary hover:text-ink active:scale-90'
      : 'w-10 h-10 rounded-full text-ink-secondary hover:text-ink hover:bg-surface-subtle active:bg-surface-elevated active:scale-90';

  return (
    <button
      type={type}
      aria-label={ariaLabel}
      className={`inline-flex items-center justify-center shrink-0 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50 disabled:pointer-events-none touch-manipulation cursor-pointer ${variantClasses} ${className}`}
      {...rest}
    >
      <Icon name="close" className={iconClassName} />
    </button>
  );
};
