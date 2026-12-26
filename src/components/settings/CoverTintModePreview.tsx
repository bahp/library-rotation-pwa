import React, { useEffect, useMemo, useState } from 'react';
import type { Book, DynamicCoverTintMode } from '../../types/models.js';
import {
  extractAllCoverPalettesFromUrl,
  resolveAccessibleAccentTokens,
} from '../../features/catalog/cover-color-extractor.js';
import { Icon } from '../common/Icon.js';
import { BookCover } from '../common/BookCover.js';

const SAMPLE_COVER_DATA_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160">
      <rect width="120" height="160" fill="#DDE6EC"/>
      <rect y="95" width="120" height="65" fill="#7D98A1"/>
      <circle cx="84" cy="48" r="21" fill="#E35D3F"/>
      <path d="M0 112 Q35 76 74 106 T120 96 V160 H0 Z" fill="#2A5861"/>
      <path d="M0 132 Q48 112 120 136 V160 H0 Z" fill="#1E3942"/>
      <rect x="14" y="20" width="52" height="8" rx="3" fill="#26404A"/>
      <rect x="14" y="34" width="36" height="5" rx="2.5" fill="#526B74"/>
    </svg>`
  );

const MODES: DynamicCoverTintMode[] = ['prominent', 'dominant', 'soft'];

interface PaletteState {
  primary: string | null;
  swatches: string[];
}

export interface CoverTintModePreviewProps {
  books: Book[];
  activeMode: DynamicCoverTintMode;
  tintStyle: 'circular' | 'linear';
  useCoverAccent: boolean;
  isDarkTheme: boolean;
  onSelectMode: (mode: DynamicCoverTintMode) => void;
  onRefreshAllCovers?: (
    onProgress: (info: { done: number; total: number; updated: number; failed: number }) => void
  ) => Promise<{ total: number; updated: number; failed: number }>;
  labels: Record<DynamicCoverTintMode, string>;
}

const MODE_SHORT_DESC: Record<DynamicCoverTintMode, string> = {
  prominent: 'Vivid art hue',
  dominant: 'Largest cover area',
  soft: 'Muted mid-tone',
};

export const CoverTintModePreview: React.FC<CoverTintModePreviewProps> = ({
  books,
  activeMode,
  tintStyle,
  useCoverAccent,
  isDarkTheme,
  onSelectMode,
  onRefreshAllCovers,
  labels,
}) => {
  const coverBooks = useMemo(
    () => books.filter((b) => Boolean(b.coverUrl && b.coverUrl.trim())).slice(0, 24),
    [books]
  );
  const [sampleIndex, setSampleIndex] = useState(0);
  const [sampleNonce, setSampleNonce] = useState(0);

  const safeIndex = coverBooks.length > 0 ? sampleIndex % coverBooks.length : 0;
  const activeBook = coverBooks.length > 0 ? coverBooks[safeIndex] : null;
  const previewCoverUrl = activeBook?.coverUrl?.trim() || SAMPLE_COVER_DATA_URL;
  const previewTitle = activeBook?.title || 'Sample illustrated cover';

  const [palettes, setPalettes] = useState<Record<DynamicCoverTintMode, PaletteState>>({
    prominent: { primary: null, swatches: [] },
    dominant: { primary: null, swatches: [] },
    soft: { primary: null, swatches: [] },
  });
  const [loading, setLoading] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState<{
    running: boolean;
    done: number;
    total: number;
    message: string;
  }>({ running: false, done: 0, total: 0, message: '' });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPalettes({
      prominent: { primary: null, swatches: [] },
      dominant: { primary: null, swatches: [] },
      soft: { primary: null, swatches: [] },
    });

    extractAllCoverPalettesFromUrl(previewCoverUrl, { force: sampleNonce > 0 })
      .then((all) => {
        if (cancelled) return;
        setPalettes({
          prominent: {
            primary: all.prominent?.primary || null,
            swatches: Array.isArray(all.prominent?.swatches)
              ? all.prominent.swatches.slice(0, 4)
              : [],
          },
          dominant: {
            primary: all.dominant?.primary || null,
            swatches: Array.isArray(all.dominant?.swatches)
              ? all.dominant.swatches.slice(0, 4)
              : [],
          },
          soft: {
            primary: all.soft?.primary || null,
            swatches: Array.isArray(all.soft?.swatches)
              ? all.soft.swatches.slice(0, 4)
              : [],
          },
        });
      })
      .catch(() => {
        // Keep null state so UI honestly indicates sampling failure instead of fake fallback hues
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [previewCoverUrl, sampleNonce]);

  const handleRefreshAll = async () => {
    if (!onRefreshAllCovers || refreshStatus.running) return;
    setRefreshStatus({ running: true, done: 0, total: coverBooks.length, message: '' });
    try {
      const result = await onRefreshAllCovers((info) => {
        setRefreshStatus({
          running: true,
          done: info.done,
          total: info.total,
          message: '',
        });
      });
      const summary =
        result.total === 0
          ? 'No auto-tinted covers to refresh.'
          : result.failed > 0
            ? `Updated ${result.updated} of ${result.total} covers (${result.failed} skipped).`
            : `Updated all ${result.updated} covers.`;
      setRefreshStatus({
        running: false,
        done: result.total,
        total: result.total,
        message: summary,
      });
      setSampleNonce((n) => n + 1);
    } catch {
      setRefreshStatus({
        running: false,
        done: 0,
        total: 0,
        message: 'Could not refresh covers right now.',
      });
    }
  };

  return (
    <div
      data-tint-mode-preview="true"
      className="mt-3 rounded-xl bg-surface-subtle/60 border border-edge-subtle p-3 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
            Live Preview
          </p>
          <p className="text-xs text-ink-secondary truncate">{previewTitle}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {coverBooks.length > 1 && (
            <button
              type="button"
              onClick={() => setSampleIndex((i) => (i + 1) % coverBooks.length)}
              className="px-2.5 py-1 rounded-md bg-surface hover:bg-surface-elevated border border-edge text-[11px] font-semibold text-ink-secondary hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Icon name="refresh" className="w-3 h-3" />
              <span>Another cover</span>
            </button>
          )}
          {onRefreshAllCovers && coverBooks.length > 0 && (
            <button
              type="button"
              data-action="refresh-all-cover-tints"
              disabled={refreshStatus.running}
              onClick={handleRefreshAll}
              className="px-2.5 py-1 rounded-md bg-surface hover:bg-surface-elevated border border-edge text-[11px] font-semibold text-primary hover:text-ink disabled:opacity-60 inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Icon
                name="sparkles"
                className={`w-3 h-3 ${refreshStatus.running ? 'animate-pulse' : ''}`}
              />
              <span>
                {refreshStatus.running
                  ? `Updating ${refreshStatus.done}/${refreshStatus.total}…`
                  : 'Refresh all covers'}
              </span>
            </button>
          )}
        </div>
      </div>

      {refreshStatus.message && (
        <p className="text-[11px] text-ink-secondary" role="status">
          {refreshStatus.message}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {MODES.map((mode) => {
          const isActive = activeMode === mode;
          const palette = palettes[mode];
          const primaryHex = palette.primary;
          const swatches = palette.swatches;
          const accentTokens =
            useCoverAccent && primaryHex
              ? resolveAccessibleAccentTokens(primaryHex, isDarkTheme)
              : null;
          const tintGradient = primaryHex
            ? tintStyle === 'linear'
              ? `linear-gradient(180deg, color-mix(in srgb, ${primaryHex} ${isDarkTheme ? 34 : 28}%, transparent) 0%, transparent 92%)`
              : `radial-gradient(circle 88px at 50% 34%, color-mix(in srgb, ${primaryHex} ${isDarkTheme ? 40 : 32}%, transparent) 0%, color-mix(in srgb, ${primaryHex} 12%, transparent) 55%, transparent 100%)`
            : 'none';

          return (
            <button
              key={mode}
              type="button"
              data-tint-preview-card={mode}
              aria-pressed={isActive}
              onClick={() => onSelectMode(mode)}
              className={`relative overflow-hidden rounded-xl border text-left transition-all cursor-pointer p-2.5 space-y-2 ${
                isActive
                  ? 'border-primary ring-1 ring-primary/35 shadow-xs'
                  : 'border-edge hover:border-ink-muted/50'
              }`}
              style={{
                backgroundColor: primaryHex
                  ? `color-mix(in srgb, ${primaryHex} ${isDarkTheme ? 12 : 8}%, var(--surface))`
                  : 'var(--surface)',
              }}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{ backgroundImage: tintGradient }}
              />

              <div className="relative z-10 flex items-start gap-2.5">
                <div className="w-10 h-14 rounded-md overflow-hidden shrink-0 shadow-sm ring-1 ring-hairline bg-surface">
                  <BookCover
                    book={{ title: previewTitle, coverUrl: previewCoverUrl }}
                    alt=""
                    size="fill"
                    flush
                    noShadow
                    hideFallbackText
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-ink truncate">
                      {labels[mode]}
                    </span>
                    {isActive && (
                      <Icon name="check" className="w-3.5 h-3.5 text-primary shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-ink-secondary leading-tight">
                    {MODE_SHORT_DESC[mode]}
                  </p>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <span
                      className="w-3 h-3 rounded-full ring-1 ring-hairline shrink-0"
                      style={{ backgroundColor: primaryHex || 'transparent' }}
                      aria-hidden="true"
                    />
                    <span className="text-[10px] font-mono-tabular font-medium text-ink-secondary truncate">
                      {primaryHex
                        ? primaryHex
                        : loading
                          ? 'Sampling…'
                          : 'Unavailable'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="relative z-10 flex items-center justify-between gap-2 pt-0.5 min-h-[18px]">
                <div className="flex items-center gap-1" aria-label={`${labels[mode]} swatches`}>
                  {swatches.map((hex) => (
                    <span
                      key={`${mode}-${hex}`}
                      className="w-3.5 h-3.5 rounded-full ring-1 ring-hairline"
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                </div>

                {accentTokens && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold leading-none shrink-0"
                    style={{
                      backgroundColor: accentTokens.accent,
                      color: accentTokens.accentFg,
                    }}
                  >
                    Read
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
