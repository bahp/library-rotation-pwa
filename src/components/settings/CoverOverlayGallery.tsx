import React, { useMemo } from 'react';
import { BookCover } from '../common/BookCover.js';
import { BookCoverCard } from '../common/BookCoverCard.js';
import { CoverBadgeChip, getCornerPositionClass } from '../common/CoverBadgeChip.js';
import { Icon } from '../common/Icon.js';
import {
  CoverBadgeSettingsProvider,
  useCoverBadgeSettings,
  type CoverBadgeItemConfig,
  type CoverBadgeKey,
} from '../../context/CoverBadgeContext.js';
import { normalizeBookTags } from '../../types/models.js';
import type { Book, ChildProfile, CoverAspectRatio, CoverCornerStyle } from '../../types/models.js';

interface CoverOverlayGalleryProps {
  sampleBook: Book | null;
  profiles: ChildProfile[];
  aspectRatio: CoverAspectRatio;
  cornerStyle?: CoverCornerStyle;
}

function buildDemoBook(base: Book | null, overrides: Partial<Book> & { id: string }): Book {
  const fallback: Book = {
    id: overrides.id,
    isbn13: '9780000000099',
    title: 'The Midnight Orchard',
    authors: ['Clara Finch'],
    publishedYear: 2021,
    pageCount: 32,
    format: 'hardcover',
    ageMin: 3,
    ageMax: 7,
    readingStage: 'picture-book',
    tags: normalizeBookTags(['nature', 'bedtime']),
    subjects: ['Nature'],
    collectionStatus: 'owned',
    condition: 'good',
    loved: false,
    owners: ['shared'],
    spineColor: 'teal',
    rotationCount: 2,
    sources: [],
    addedAt: '',
  };

  if (!base) {
    return { ...fallback, ...overrides };
  }

  return {
    ...base,
    id: overrides.id,
    collectionStatus: overrides.collectionStatus ?? 'owned',
    condition: overrides.condition ?? 'good',
    loved: overrides.loved ?? false,
    owners: overrides.owners ?? ['shared'],
    rotationCount: overrides.rotationCount ?? 2,
  };
}

export const CoverOverlayGallery: React.FC<CoverOverlayGalleryProps> = ({
  sampleBook,
  profiles,
  aspectRatio,
  cornerStyle = 'sharp',
}) => {
  const { badgeStyle, topScrim, badgePlacement, flushShape, showPill, showBorder, keepIconColor, badgeConfig } =
    useCoverBadgeSettings();
  const galleryBadgeConfig = useMemo(() => {
    const next = {} as Record<CoverBadgeKey, CoverBadgeItemConfig>;
    for (const key of Object.keys(badgeConfig) as CoverBadgeKey[]) {
      next[key] = { ...badgeConfig[key], enabled: true };
    }
    return next;
  }, [badgeConfig]);
  const isFlush = badgePlacement === 'flush';
  const demoProfiles: ChildProfile[] =
    profiles.length >= 2
      ? profiles.slice(0, 2)
      : [
          profiles[0] || {
            id: 'demo-a',
            name: 'Leo',
            avatarTone: 'teal',
            ageYears: 5,
            ageMonths: 0,
            readHistoryBookIds: [],
          } as unknown as ChildProfile,
          {
            id: 'demo-b',
            name: 'Maya',
            avatarTone: 'amber',
            ageYears: 3,
            ageMonths: 0,
            readHistoryBookIds: [],
          } as unknown as ChildProfile,
        ];

  const primaryOwner = demoProfiles[0].id;
  const bothOwners = [demoProfiles[0].id, demoProfiles[1].id];

  const rankOneBook = buildDemoBook(sampleBook, { id: 'badge-rank-1', rotationCount: 1 });
  const rankTenBook = buildDemoBook(sampleBook, { id: 'badge-rank-10', rotationCount: 1 });
  const combinedBook = buildDemoBook(sampleBook, {
    id: 'badge-combined',
    loved: true,
    owners: bothOwners,
    rotationCount: 1,
  });

  const singleStates: Array<{
    key: string;
    label: string;
    slot: string;
    render: () => React.ReactNode;
  }> = [
    {
      key: 'rank-1',
      label: 'Rank #1',
      slot: 'Top-left',
      render: () => (
        <BookCoverCard
          book={rankOneBook}
          layout="grid"
          size="compact"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          infoPlacement="cover-only"
          cardFrame="borderless"
          showCoverOverlays={false}
          rankNumber={1}
          onInspect={() => {}}
        />
      ),
    },
    {
      key: 'rank-10',
      label: 'Rank #10',
      slot: 'Top-left',
      render: () => (
        <BookCoverCard
          book={rankTenBook}
          layout="grid"
          size="compact"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          infoPlacement="cover-only"
          cardFrame="borderless"
          showCoverOverlays={false}
          rankNumber={10}
          onInspect={() => {}}
        />
      ),
    },
    {
      key: 'wishlist',
      label: 'Wishlist',
      slot: 'Top-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-wish', collectionStatus: 'wishlist' })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          hideRotationAdorno
        />
      ),
    },
    {
      key: 'loan',
      label: 'Loan',
      slot: 'Top-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-loan', collectionStatus: 'library' })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          hideRotationAdorno
        />
      ),
    },
    {
      key: 'owned',
      label: 'Owned (At home)',
      slot: 'Top-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-owned', collectionStatus: 'owned' })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          hideRotationAdorno
        />
      ),
    },
    {
      key: 'torn',
      label: 'Torn',
      slot: 'Top-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-torn', condition: 'torn' })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          hideRotationAdorno
        />
      ),
    },
    {
      key: 'damaged',
      label: 'Broken',
      slot: 'Top-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-broken', condition: 'broken' })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          hideRotationAdorno
        />
      ),
    },
    {
      key: 'loved',
      label: 'Loved',
      slot: 'Top-right',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-loved', loved: true })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          hideRotationAdorno
        />
      ),
    },
    {
      key: 'picked',
      label: 'Picked',
      slot: 'Bottom-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-picked' })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          isPickedInRotation
        />
      ),
    },
    {
      key: 'on-shelf',
      label: 'On shelf',
      slot: 'Bottom-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-shelf' })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          isOnActiveShelf
        />
      ),
    },
    {
      key: 'read',
      label: 'Read',
      slot: 'Bottom-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-read' })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          isReadOnActiveShelf
        />
      ),
    },
    {
      key: 'stale',
      label: 'Stale shelf',
      slot: 'Bottom-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-stale' })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          isStaleUnread
          staleShelfDays={21}
        />
      ),
    },
    {
      key: 'cooldown',
      label: 'Cooldown',
      slot: 'Bottom-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-rest' })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
          cooldownDaysRemaining={7}
        />
      ),
    },
    {
      key: 'new',
      label: 'New',
      slot: 'Bottom-left',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-new', rotationCount: 0 })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          showBadges
        />
      ),
    },
    {
      key: 'owners',
      label: 'Readers',
      slot: 'Bottom-right',
      render: () => (
        <BookCover
          book={buildDemoBook(sampleBook, { id: 'badge-owners', owners: bothOwners })}
          size="grid"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          profiles={demoProfiles}
          showBadges
          hideRotationAdorno
        />
      ),
    },
    {
      key: 'add-rotation',
      label: 'Add to rotation',
      slot: 'Bottom-right',
      render: () => (
        <BookCoverCard
          book={buildDemoBook(sampleBook, { id: 'badge-add-rot' })}
          layout="grid"
          size="compact"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          infoPlacement="cover-only"
          cardFrame="borderless"
          showCoverOverlays={false}
          onInspect={() => {}}
          bottomRightCoverAction={
            <span className="pointer-events-none absolute bottom-1.5 right-1.5 z-20 w-7 h-7 rounded-full bg-surface/95 border border-edge text-ink shadow-xs flex items-center justify-center">
              <Icon name="plus" className="w-3.5 h-3.5" />
            </span>
          }
        />
      ),
    },
    {
      key: 'combined',
      label: 'All 4 corners',
      slot: 'Crowded check',
      render: () => (
        <BookCoverCard
          book={combinedBook}
          profiles={demoProfiles}
          layout="grid"
          size="compact"
          aspectRatio={aspectRatio}
          cornerStyle={cornerStyle}
          infoPlacement="cover-only"
          cardFrame="borderless"
          showCoverOverlays
          rankNumber={1}
          isOnShelf
          onInspect={() => {}}
          topRightCoverAction={
            <div className={getCornerPositionClass('top-right', badgePlacement)}>
              <CoverBadgeChip badgeKey="loved" corner="top-right" />
            </div>
          }
          bottomLeftCoverAction={
            <div className={getCornerPositionClass('bottom-left', badgePlacement)}>
              <CoverBadgeChip badgeKey="on-shelf" corner="bottom-left" />
            </div>
          }
          bottomRightCoverAction={
            <span className={`pointer-events-none absolute ${isFlush ? 'bottom-1 right-1' : 'bottom-1.5 right-1.5'} z-20 flex -space-x-1`}>
              {[primaryOwner, demoProfiles[1].id].map((ownerId, idx) => (
                <span
                  key={ownerId}
                  className={`w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center shadow-xs border border-surface ${
                    idx === 0 ? 'bg-reader-teal text-reader-teal-fg' : 'bg-reader-amber text-reader-amber-fg'
                  }`}
                >
                  {demoProfiles[idx].name.charAt(0).toUpperCase()}
                </span>
              ))}
            </span>
          }
        />
      ),
    },
  ];

  return (
    <div
      data-cover-overlay-gallery="true"
      className="space-y-3"
    >
      <div>
        <p className="text-sm font-semibold text-ink">Cover Badge &amp; Overlay Reference</p>
        <p className="text-xs text-ink-secondary mt-0.5">
          Every tag, ranking corner, status mark, and owner monogram shown live on a sample cover.
        </p>
      </div>

      <CoverBadgeSettingsProvider
        badgeStyle={badgeStyle}
        topScrim={topScrim}
        badgePlacement={badgePlacement}
        flushShape={flushShape}
        showPill={showPill}
        showBorder={showBorder}
        keepIconColor={keepIconColor}
        showOwners={true}
        badgeConfig={galleryBadgeConfig}
      >
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3 sm:gap-4">
          {singleStates.map((item) => (
            <figure key={item.key} className="min-w-0 space-y-1.5">
              <div className={`lr-cover-shadow bg-surface-subtle overflow-hidden ${cornerStyle === 'rounded' ? 'rounded-lg' : 'rounded-none'}`}>{item.render()}</div>
              <figcaption className="min-w-0 leading-tight">
                <p className="text-[11px] font-semibold text-ink truncate">{item.label}</p>
                <p className="text-[10px] text-ink-muted truncate">{item.slot}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </CoverBadgeSettingsProvider>
    </div>
  );
};
