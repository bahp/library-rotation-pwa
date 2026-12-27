import React, { memo, useMemo } from 'react';
import { AVATAR_TONES } from '../../config/index.js';
import { computeOwnerInitials } from '../../types/models.js';
import type { ChildProfile } from '../../types/models.js';

export type OwnerAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

const SIZE_CLASSES: Record<OwnerAvatarSize, string> = {
  xs: 'w-4 h-4 rounded-full text-[9px]',
  sm: 'w-5 h-5 rounded-full text-[10px]',
  md: 'w-6 h-6 rounded-full text-[10px]',
  lg: 'w-7 h-7 rounded-full text-xs',
  xl: 'w-8 h-8 rounded-full text-xs',
  '2xl': 'w-10 h-10 rounded-full text-sm',
  '3xl': 'w-12 h-12 rounded-xl text-xl font-display',
};

/**
 * Single source of truth for mapping a reader tone key to its Tailwind class.
 */
export function resolveAvatarToneClass(
  tone?: string | null,
  fallback: string = 'teal'
): string {
  if (tone && AVATAR_TONES[tone]) return AVATAR_TONES[tone];
  return AVATAR_TONES[fallback] || AVATAR_TONES.teal;
}

export interface ResolvedOwnerAvatar {
  key: string;
  label: string;
  initial: string;
  tone?: string;
  profile?: ChildProfile;
}

/**
 * Looks up an owner ID (case-insensitively) against profiles and resolves its display label,
 * initials, and tone key.
 */
export function resolveOwnerAvatar(
  ownerId: string,
  profiles?: readonly ChildProfile[],
  fallbackTone: string = 'teal'
): ResolvedOwnerAvatar {
  const lower = ownerId.toLowerCase();
  const profile = profiles?.find((p) => p.id.toLowerCase() === lower);
  const label = profile?.name || ownerId;
  return {
    key: ownerId,
    label,
    initial: computeOwnerInitials(label),
    tone: profile ? profile.avatarTone || 'teal' : fallbackTone,
    profile,
  };
}

export interface OwnerAvatarProps {
  /** Optional profile shortcut (supplies name, tone, and title). */
  profile?: Pick<ChildProfile, 'name' | 'avatarTone'> | null;
  /** Explicit display name / tooltip title when no profile object is passed. */
  label?: string;
  /** Explicit initial override (otherwise computed from label/profile name). */
  initial?: string;
  /** Explicit tone key override (otherwise derived from profile.avatarTone). */
  tone?: string | null;
  /** Fallback initial when no label or profile name is present. */
  fallbackInitial?: string;
  /** Fallback tone key when tone is missing or unrecognized. */
  fallbackTone?: string;
  size?: OwnerAvatarSize;
  /** Neutral surface chip (e.g. "Household" fallback). */
  neutral?: boolean;
  /** Adds crisp surface ring + subtle shadow for overlapping stacks and covers. */
  ring?: boolean;
  /** Overrides circle radius to rounded-xl (used on large profile cards). */
  singleInitial?: boolean;
  ariaHidden?: boolean;
  className?: string;
}

const OwnerAvatarBase: React.FC<OwnerAvatarProps> = ({
  profile,
  label,
  initial,
  tone,
  fallbackInitial = '?',
  fallbackTone = 'teal',
  size = 'xs',
  neutral = false,
  ring = false,
  singleInitial,
  ariaHidden,
  className = '',
}) => {
  const displayLabel = label ?? profile?.name;
  const rawInitial =
    initial ?? (displayLabel ? computeOwnerInitials(displayLabel) : fallbackInitial);
  const useSingleChar = singleInitial ?? (size === 'xs' || size === 'sm');
  const renderedInitial = useSingleChar ? rawInitial.charAt(0).toUpperCase() : rawInitial;

  const toneClass = neutral
    ? 'bg-surface-subtle border border-edge text-ink-muted'
    : resolveAvatarToneClass(tone ?? profile?.avatarTone, fallbackTone);
  const ringClass = ring ? 'ring-1 ring-surface shadow-2xs' : '';
  const fontWeightClass = size === '3xl' ? 'font-semibold' : 'font-bold';

  return (
    <span
      title={displayLabel}
      aria-hidden={ariaHidden}
      className={`inline-flex items-center justify-center shrink-0 select-none ${fontWeightClass} ${SIZE_CLASSES[size]} ${ringClass} ${toneClass} ${className}`}
    >
      {renderedInitial}
    </span>
  );
};

export const OwnerAvatar = memo(OwnerAvatarBase);

export interface OwnerAvatarStackProps {
  owners: readonly string[];
  profiles?: readonly ChildProfile[];
  max?: number;
  size?: Extract<OwnerAvatarSize, 'xs' | 'sm' | 'md'>;
  fallbackTone?: string;
  className?: string;
}

const OwnerAvatarStackBase: React.FC<OwnerAvatarStackProps> = ({
  owners,
  profiles,
  max = 2,
  size = 'xs',
  fallbackTone = 'teal',
  className = '',
}) => {
  const items = useMemo(() => {
    if (!owners || owners.length === 0) return [];
    const map = new Map<string, ChildProfile>();
    if (profiles) {
      for (const p of profiles) {
        map.set(p.id.toLowerCase(), p);
      }
    }
    return owners.slice(0, max).map((ownerId) => {
      const profile = map.get(ownerId.toLowerCase());
      const label = profile?.name || ownerId;
      return {
        key: ownerId,
        label,
        tone: profile ? profile.avatarTone || 'teal' : fallbackTone,
      };
    });
  }, [owners, profiles, max, fallbackTone]);

  if (items.length === 0) return null;

  return (
    <div className={`flex -space-x-1 shrink-0 ${className}`}>
      {items.map((item) => (
        <OwnerAvatar
          key={item.key}
          label={item.label}
          tone={item.tone}
          fallbackTone={fallbackTone}
          size={size}
          ring
        />
      ))}
    </div>
  );
};

export const OwnerAvatarStack = memo(OwnerAvatarStackBase);
