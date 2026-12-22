import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../common/Icon.js';
import { useBodyScrollLock } from '../../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../../hooks/useSheetExit.js';
import { formatStorageBytes, getBookAudioBlob } from '../../../core/storage.js';
import type { Book, ChildProfile } from '../../../types/models.js';

export type StorageMediaMode = 'photos' | 'audio' | null;

interface StorageMediaSheetProps {
  mode: StorageMediaMode;
  onClose: () => void;
  books: Book[];
  profiles: ChildProfile[];
  audioSizesById: Record<string, number>;
  onRemoveCoverPhoto: (bookId: string) => Promise<void>;
  onRemoveNotePhoto: (bookId: string, noteId: string, hasText: boolean) => Promise<void>;
  onRemoveAudio: (bookId: string, recordingId: string) => Promise<void>;
  onRemoveOrphanAudio: (recordingId: string) => Promise<void>;
  onOpenBook?: (bookId: string) => void;
}

interface PhotoItem {
  key: string;
  kind: 'cover' | 'note';
  bookId: string;
  bookTitle: string;
  noteId?: string;
  hasNoteText?: boolean;
  subtitle: string;
  dataUrl: string;
  bytes: number;
}

interface AudioItem {
  key: string;
  recordingId: string;
  bookId: string | null;
  bookTitle: string;
  title: string;
  subtitle: string;
  durationSec: number;
  bytes: number;
  createdAt: string;
  isOrphan: boolean;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export const StorageMediaSheet: React.FC<StorageMediaSheetProps> = ({
  mode,
  onClose,
  books,
  profiles,
  audioSizesById,
  onRemoveCoverPhoto,
  onRemoveNotePhoto,
  onRemoveAudio,
  onRemoveOrphanAudio,
  onOpenBook,
}) => {
  const isOpen = mode !== null;
  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<PhotoItem | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const [audioError, setAudioError] = useState('');

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlMapRef = useRef<Record<string, string>>({});

  const stopPlayback = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = '';
      audioElRef.current = null;
    }
    setPlayingId(null);
  };

  useEffect(() => {
    if (!isOpen) {
      stopPlayback();
      setPreviewPhoto(null);
      setAudioError('');
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      stopPlayback();
      for (const url of Object.values(audioUrlMapRef.current)) {
        URL.revokeObjectURL(url);
      }
      audioUrlMapRef.current = {};
    };
  }, []);

  const profileNameMap = useMemo(
    () => new Map(profiles.map((p) => [p.id, p.name])),
    [profiles]
  );

  const photoItems = useMemo<PhotoItem[]>(() => {
    if (mode !== 'photos') return [];
    const items: PhotoItem[] = [];
    for (const book of books) {
      if (typeof book.coverUrl === 'string' && book.coverUrl.startsWith('data:image/')) {
        items.push({
          key: `cover:${book.id}`,
          kind: 'cover',
          bookId: book.id,
          bookTitle: book.title,
          subtitle: `Cover Photo · ${book.authors?.[0] || 'Book'}`,
          dataUrl: book.coverUrl,
          bytes: book.coverUrl.length,
        });
      }
      if (Array.isArray(book.bookNotes)) {
        for (const note of book.bookNotes) {
          if (typeof note?.imageDataUrl === 'string' && note.imageDataUrl.startsWith('data:image/')) {
            const snippet = note.text?.trim()
              ? `“${note.text.trim().slice(0, 48)}${note.text.trim().length > 48 ? '…' : ''}”`
              : 'Photo memory';
            items.push({
              key: `note:${book.id}:${note.id}`,
              kind: 'note',
              bookId: book.id,
              bookTitle: book.title,
              noteId: note.id,
              hasNoteText: Boolean(note.text && note.text.trim().length > 0),
              subtitle: `Note Photo · ${snippet}`,
              dataUrl: note.imageDataUrl,
              bytes: note.imageDataUrl.length,
            });
          }
        }
      }
    }
    items.sort((a, b) => b.bytes - a.bytes || a.bookTitle.localeCompare(b.bookTitle));
    return items;
  }, [mode, books]);

  const audioItems = useMemo<AudioItem[]>(() => {
    if (mode !== 'audio') return [];
    const items: AudioItem[] = [];
    const referencedIds = new Set<string>();

    for (const book of books) {
      if (!Array.isArray(book.recordings)) continue;
      for (const rec of book.recordings) {
        if (!rec?.id) continue;
        referencedIds.add(rec.id);
        const byName = rec.authorProfileId ? profileNameMap.get(rec.authorProfileId) : undefined;
        const forName = rec.forProfileId ? profileNameMap.get(rec.forProfileId) : undefined;
        const metaParts = [
          book.title,
          byName ? `by ${byName}` : undefined,
          forName ? `for ${forName}` : undefined,
          rec.createdAt ? new Date(rec.createdAt).toLocaleDateString() : undefined,
        ].filter(Boolean);

        items.push({
          key: `rec:${book.id}:${rec.id}`,
          recordingId: rec.id,
          bookId: book.id,
          bookTitle: book.title,
          title: rec.title?.trim() || 'Voice Note',
          subtitle: metaParts.join(' · '),
          durationSec: rec.durationSec || 0,
          bytes: audioSizesById[rec.id] || 0,
          createdAt: rec.createdAt || '',
          isOrphan: false,
        });
      }
    }

    for (const [orphanId, orphanBytes] of Object.entries(audioSizesById)) {
      if (referencedIds.has(orphanId)) continue;
      items.push({
        key: `orphan:${orphanId}`,
        recordingId: orphanId,
        bookId: null,
        bookTitle: 'Unlinked Recording',
        title: 'Orphaned Audio Clip',
        subtitle: 'Clip no longer attached to any book',
        durationSec: 0,
        bytes: orphanBytes || 0,
        createdAt: '',
        isOrphan: true,
      });
    }

    items.sort(
      (a, b) =>
        b.bytes - a.bytes ||
        b.createdAt.localeCompare(a.createdAt) ||
        a.title.localeCompare(b.title)
    );
    return items;
  }, [mode, books, profileNameMap, audioSizesById]);

  if (!shouldRender) return null;

  const totalBytes =
    mode === 'photos'
      ? photoItems.reduce((sum, item) => sum + item.bytes, 0)
      : audioItems.reduce((sum, item) => sum + item.bytes, 0);

  const handleTogglePlay = async (recordingId: string) => {
    setAudioError('');
    if (playingId === recordingId) {
      stopPlayback();
      return;
    }

    stopPlayback();
    setLoadingAudioId(recordingId);
    try {
      let url = audioUrlMapRef.current[recordingId];
      if (!url) {
        const blob = await getBookAudioBlob(recordingId);
        if (!blob) {
          setAudioError('Audio file could not be found on this device.');
          return;
        }
        url = URL.createObjectURL(blob);
        audioUrlMapRef.current[recordingId] = url;
      }

      const audio = new Audio(url);
      audioElRef.current = audio;
      audio.onended = () => {
        setPlayingId((curr) => (curr === recordingId ? null : curr));
      };
      audio.onerror = () => {
        setAudioError('Could not play this audio recording.');
        setPlayingId(null);
      };
      await audio.play();
      setPlayingId(recordingId);
    } catch {
      setAudioError('Audio playback was blocked or unavailable.');
      setPlayingId(null);
    } finally {
      setLoadingAudioId(null);
    }
  };

  const handleRemovePhoto = async (item: PhotoItem) => {
    setBusyKey(item.key);
    try {
      if (item.kind === 'cover') {
        await onRemoveCoverPhoto(item.bookId);
      } else if (item.noteId) {
        await onRemoveNotePhoto(item.bookId, item.noteId, Boolean(item.hasNoteText));
      }
      if (previewPhoto?.key === item.key) {
        setPreviewPhoto(null);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveAudioItem = async (item: AudioItem) => {
    if (playingId === item.recordingId) {
      stopPlayback();
    }
    setBusyKey(item.key);
    try {
      if (item.isOrphan || !item.bookId) {
        await onRemoveOrphanAudio(item.recordingId);
      } else {
        await onRemoveAudio(item.bookId, item.recordingId);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const itemCount = mode === 'photos' ? photoItems.length : audioItems.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="storage-media-sheet-title"
      data-storage-media-sheet={mode}
      ref={backdropRef}
      className={`sheet-backdrop fixed inset-0 z-50 bg-scrim backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4${
        isClosing ? ' is-closing' : ''
      }`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-xl bg-surface rounded-t-2xl sm:rounded-xl border border-edge shadow-2xl px-5 pt-3 pb-5 sm:p-6 pb-safe sm:pb-6 flex flex-col max-h-[88vh]"
      >
        <div
          className="w-10 h-1 bg-edge rounded-full mx-auto mb-3 sm:hidden shrink-0"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-edge-subtle gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-surface-elevated border border-edge text-primary flex items-center justify-center shrink-0">
              <Icon name={mode === 'photos' ? 'photo' : 'mic'} className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="storage-media-sheet-title"
                className="font-display text-lg font-semibold text-ink truncate"
              >
                {mode === 'photos' ? 'Saved Photos' : 'Voice Notes & Read-Alouds'}
              </h2>
              <p className="text-[11px] font-mono-tabular text-ink-muted truncate">
                {itemCount} {itemCount === 1 ? 'item' : 'items'} · {formatStorageBytes(totalBytes)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close media storage manager"
            className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-all active:scale-95 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Icon name="close" className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        {/* Lightbox / Expanded Photo Preview */}
        {mode === 'photos' && previewPhoto && (
          <div className="mt-3 rounded-xl border border-edge bg-surface-subtle p-3 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink truncate">{previewPhoto.bookTitle}</p>
                <p className="text-[11px] text-ink-secondary truncate">
                  {previewPhoto.subtitle} ·{' '}
                  <span className="font-mono-tabular">{formatStorageBytes(previewPhoto.bytes)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                aria-label="Collapse photo preview"
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-surface border border-edge text-[11px] font-semibold text-ink-secondary hover:text-ink cursor-pointer shrink-0"
              >
                Hide
              </button>
            </div>
            <div className="rounded-lg overflow-hidden bg-surface border border-edge-subtle flex items-center justify-center max-h-56">
              <img
                src={previewPhoto.dataUrl}
                alt={previewPhoto.bookTitle}
                className="max-h-56 w-auto object-contain"
              />
            </div>
          </div>
        )}

        {audioError && (
          <div className="mt-3 px-3 py-2 rounded-lg bg-danger/10 border border-danger/35 text-xs text-danger shrink-0">
            {audioError}
          </div>
        )}

        {/* Scrollable Media List */}
        <div className="flex-1 overflow-y-auto py-3 space-y-2">
          {mode === 'photos' ? (
            photoItems.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-semibold text-ink">No inline photos stored</p>
                <p className="text-xs text-ink-secondary max-w-xs mx-auto">
                  Uploaded cover snapshots and note photos saved on this device will appear here.
                </p>
              </div>
            ) : (
              photoItems.map((item) => {
                const isBusy = busyKey === item.key;
                const isPreviewing = previewPhoto?.key === item.key;
                return (
                  <div
                    key={item.key}
                    data-storage-photo-item={item.key}
                    className={`rounded-xl border p-2.5 flex items-center gap-3 transition-colors ${
                      isPreviewing
                        ? 'border-primary bg-surface-elevated'
                        : 'border-edge-subtle bg-surface-subtle/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto(isPreviewing ? null : item)}
                      aria-label={`Preview photo for ${item.bookTitle}`}
                      className="w-12 h-14 rounded-lg overflow-hidden border border-edge bg-surface shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                    >
                      <img
                        src={item.dataUrl}
                        alt={item.bookTitle}
                        className="w-full h-full object-cover"
                      />
                    </button>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {onOpenBook ? (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenBook(item.bookId);
                            }}
                            className="text-xs sm:text-sm font-semibold text-ink hover:text-primary truncate text-left cursor-pointer"
                          >
                            {item.bookTitle}
                          </button>
                        ) : (
                          <p className="text-xs sm:text-sm font-semibold text-ink truncate">
                            {item.bookTitle}
                          </p>
                        )}
                      </div>
                      <p className="text-[11px] text-ink-secondary truncate">{item.subtitle}</p>
                      <p className="text-[11px] font-mono-tabular text-ink-muted">
                        {formatStorageBytes(item.bytes)}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      data-action="remove-storage-photo"
                      onClick={() => handleRemovePhoto(item)}
                      aria-label={`Remove ${item.kind === 'cover' ? 'cover' : 'note'} photo from ${item.bookTitle}`}
                      className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-lg border border-danger/35 bg-surface hover:bg-danger-solid hover:text-danger-solid-fg hover:border-danger-solid disabled:opacity-50 text-xs font-semibold text-danger inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                    >
                      <Icon name="trash" className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{isBusy ? 'Removing…' : 'Remove'}</span>
                    </button>
                  </div>
                );
              })
            )
          ) : audioItems.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-ink">No voice notes or read-alouds stored</p>
              <p className="text-xs text-ink-secondary max-w-xs mx-auto">
                Recordings captured inside book details will appear here so you can play or remove them individually.
              </p>
            </div>
          ) : (
            audioItems.map((item) => {
              const isBusy = busyKey === item.key;
              const isPlaying = playingId === item.recordingId;
              const isLoading = loadingAudioId === item.recordingId;
              return (
                <div
                  key={item.key}
                  data-storage-audio-item={item.recordingId}
                  className="rounded-xl border border-edge-subtle bg-surface-subtle/60 p-2.5 flex items-center gap-2.5"
                >
                  <button
                    type="button"
                    disabled={isLoading || isBusy}
                    data-action="toggle-storage-audio-play"
                    onClick={() => handleTogglePlay(item.recordingId)}
                    aria-label={isPlaying ? `Stop ${item.title}` : `Play ${item.title}`}
                    className={`min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      isPlaying
                        ? 'bg-primary text-primary-fg border-primary'
                        : 'bg-surface hover:bg-surface-elevated border-edge text-ink'
                    }`}
                  >
                    <Icon
                      name={isLoading ? 'refresh' : isPlaying ? 'square' : 'playFilled'}
                      className={isLoading ? 'w-4 h-4 animate-spin' : 'w-4 h-4'}
                    />
                  </button>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    {item.bookId && onOpenBook ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenBook(item.bookId!);
                        }}
                        className="text-xs sm:text-sm font-semibold text-ink hover:text-primary truncate text-left block max-w-full cursor-pointer"
                      >
                        {item.title}
                      </button>
                    ) : (
                      <p className="text-xs sm:text-sm font-semibold text-ink truncate">
                        {item.title}
                      </p>
                    )}
                    <p className="text-[11px] text-ink-secondary truncate">{item.subtitle}</p>
                    <p className="text-[11px] font-mono-tabular text-ink-muted">
                      {item.durationSec > 0 ? `${formatDuration(item.durationSec)} · ` : ''}
                      {item.bytes > 0 ? formatStorageBytes(item.bytes) : 'IndexedDB audio'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    data-action="remove-storage-audio"
                    onClick={() => handleRemoveAudioItem(item)}
                    aria-label={`Remove recording ${item.title}`}
                    className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-lg border border-danger/35 bg-surface hover:bg-danger-solid hover:text-danger-solid-fg hover:border-danger-solid disabled:opacity-50 text-xs font-semibold text-danger inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                  >
                    <Icon name="trash" className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{isBusy ? 'Removing…' : 'Remove'}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-edge-subtle flex items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-ink-muted">
            {mode === 'photos'
              ? 'Removing a cover or note photo keeps the book and note text intact.'
              : 'Removing a recording permanently frees its offline IndexedDB audio file.'}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink transition-colors shrink-0 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
