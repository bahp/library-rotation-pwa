import React, { useState, useEffect, useMemo } from 'react';
import { useCatalogData, useLibraryData } from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import { BookListItem } from '../common/BookListItem.js';
import { resolveAvatarToneClass } from '../common/OwnerAvatar.js';
import { PROFILE_AVATAR_TONE_OPTIONS } from '../../config/index.js';
import {
  computeAgeFromBirthDate,
  inferReadingStageFromAge,
} from '../../types/models.js';
import type { Book, ReadingStage } from '../../types/models.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../hooks/useSheetExit.js';
import { catalogBookRecordToBook } from '../../features/catalog/catalog-loader.js';
import { selectClusterDiverseStarterBooks } from '../../features/tagging/vector-store.js';
import { ModalShell } from '../common/ModalShell';
import { ModalCloseButton } from '../common/ModalCloseButton';

interface ProfileFormSheetProps {
  isOpen: boolean;
  editingProfileId: string | null;
  onClose: () => void;
}

const COMMON_TOPICS = [
  'bedtime',
  'animals',
  'dinosaurs',
  'vehicles',
  'space',
  'nature',
  'stem',
  'adventure',
  'feelings',
  'humor',
  'friendship',
  'fairy-tales',
];

export const ProfileFormSheet: React.FC<ProfileFormSheetProps> = ({
  isOpen,
  editingProfileId,
  onClose,
}) => {
  const { state, store } = useLibraryData();
  const { catalogBooks } = useCatalogData();

  const existingProfile = editingProfileId
    ? state.profiles.find((p) => p.id === editingProfileId)
    : null;

  const canUseWizard = !existingProfile && state.settings?.showMiniWizards !== false;
  const [wizardMode, setWizardMode] = useState(true);
  const [wizardStep, setWizardStep] = useState<1 | 2>(1);

  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [readingStage, setReadingStage] = useState<ReadingStage>('picture-book');
  const [avatarTone, setAvatarTone] = useState('teal');
  const [favoriteTopics, setFavoriteTopics] = useState<string[]>([]);
  const [customTopicDraft, setCustomTopicDraft] = useState('');
  const [defaultRotationSize, setDefaultRotationSize] = useState(5);
  const [cooldownDays, setCooldownDays] = useState(14);
  const [tasteVotes, setTasteVotes] = useState<Record<string, 'like' | 'dislike'>>({});
  const [excludedStarterIds, setExcludedStarterIds] = useState<string[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (existingProfile) {
      setName(existingProfile.name);
      setBirthDate(existingProfile.birthDate || '');
      setReadingStage(existingProfile.readingStage);
      setAvatarTone(existingProfile.avatarTone || 'teal');
      setFavoriteTopics(existingProfile.favoriteTopics || []);
      setDefaultRotationSize(existingProfile.defaultRotationSize || 5);
      setCooldownDays(existingProfile.cooldownDays ?? 14);
      setWizardMode(false);
    } else {
      setName('');
      setBirthDate('');
      setReadingStage('picture-book');
      setAvatarTone('teal');
      setFavoriteTopics(['bedtime', 'animals']);
      setDefaultRotationSize(5);
      setCooldownDays(14);
      setWizardMode(state.settings?.showMiniWizards !== false);
      setWizardStep(1);
    }
    setTasteVotes({});
    setExcludedStarterIds([]);
    setCustomTopicDraft('');
    setError('');
  }, [existingProfile, isOpen, state.settings?.showMiniWizards]);

  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen);

  const computedAge = birthDate ? computeAgeFromBirthDate(birthDate) : null;

  const starterPool = useMemo(() => {
    const catalogPool = catalogBooks.map((r) => catalogBookRecordToBook(r));
    const seen = new Set<string>();
    const combined: Book[] = [];
    for (const b of [...state.books, ...catalogPool]) {
      const k = b.isbn13 ? `isbn:${b.isbn13}` : `ta:${b.title.toLowerCase()}|${(b.authors?.[0] || '').toLowerCase()}`;
      if (seen.has(k)) continue;
      seen.add(k);
      combined.push(b);
    }
    return combined;
  }, [state.books, catalogBooks]);

  const calibrationBooks = useMemo(() => {
    if (existingProfile) return [];
    return selectClusterDiverseStarterBooks(starterPool, {
      count: 6,
      age: computedAge,
      readingStage,
      excludeBookIds: excludedStarterIds,
    });
  }, [existingProfile, starterPool, computedAge, readingStage, excludedStarterIds]);

  if (!shouldRender) return null;
  const isGuidedSteps = canUseWizard && wizardMode;

  const handleBirthDateChange = (val: string) => {
    setBirthDate(val);
    if (val) {
      const age = computeAgeFromBirthDate(val);
      if (age !== null) {
        setReadingStage(inferReadingStageFromAge(age));
      }
    }
  };

  const handleToggleTopic = (topic: string) => {
    setFavoriteTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const handleAddCustomTopic = () => {
    const clean = customTopicDraft.trim().toLowerCase().replace(/^#+/, '');
    if (!clean) return;
    if (!favoriteTopics.includes(clean)) {
      setFavoriteTopics((prev) => [...prev, clean]);
    }
    setCustomTopicDraft('');
  };

  const handleWizardNext = () => {
    if (!name.trim()) {
      setError('Please enter a reader name.');
      return;
    }
    setError('');
    setWizardStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (isGuidedSteps && wizardStep === 1) {
      handleWizardNext();
      return;
    }

    if (!name.trim()) {
      setError('Please enter a reader name.');
      if (isGuidedSteps) setWizardStep(1);
      return;
    }

    try {
      if (existingProfile) {
        await store.updateProfile(existingProfile.id, {
          name: name.trim(),
          birthDate: birthDate || undefined,
          readingStage,
          avatarTone,
          favoriteTopics,
          defaultRotationSize: Number(defaultRotationSize),
          cooldownDays: Number(cooldownDays),
        });
      } else {
        const created = await store.addProfile({
          name: name.trim(),
          birthDate: birthDate || undefined,
          readingStage,
          avatarTone,
          favoriteTopics,
          defaultRotationSize: Number(defaultRotationSize),
          cooldownDays: Number(cooldownDays),
        });
        if (created?.id) {
          const poolById = new Map(starterPool.map((b) => [b.id, b]));
          const voteEntries = Object.entries(tasteVotes)
            .map(([bookId, vote]) => {
              const book = poolById.get(bookId);
              return book ? { book, vote } : null;
            })
            .filter((x): x is { book: Book; vote: 'like' | 'dislike' } => Boolean(x));
          if (voteEntries.length > 0) {
            await store.applyTasteCalibrationVotes(created.id, voteEntries);
          }
        }
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleTasteVote = (bookId: string, vote: 'like' | 'dislike') => {
    setTasteVotes((prev) => {
      const next = { ...prev };
      if (next[bookId] === vote) delete next[bookId];
      else next[bookId] = vote;
      return next;
    });
  };

  const handleRefreshStarterBooks = () => {
    const displayedIds = calibrationBooks.map((b) => b.id);
    const nextExcluded = Array.from(new Set([...excludedStarterIds, ...displayedIds]));
    const remaining = starterPool.filter((b) => !nextExcluded.includes(b.id)).length;
    setExcludedStarterIds(remaining >= 4 ? nextExcluded : []);
  };

  const allTopicOptions = Array.from(new Set([...COMMON_TOPICS, ...favoriteTopics]));

  const renderIdentityFields = () => (
    <div className="space-y-4">
      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted mb-1">
          Reader Name
        </label>
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Maya, Lucas, Leo"
          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-canvas border border-edge text-sm focus:outline-2 focus:outline-primary text-ink placeholder:text-ink-muted"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="profile-birth-date"
              className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted"
            >
              Birth Date
            </label>
            {computedAge !== null && (
              <span className="text-xs font-mono-tabular font-semibold text-primary">
                {computedAge} yrs
              </span>
            )}
          </div>

          <input
            type="date"
            id="profile-birth-date"
            value={birthDate}
            onChange={(e) => handleBirthDateChange(e.target.value)}
            className="w-full min-h-[44px] text-left px-3.5 py-2.5 rounded-xl bg-canvas border border-edge text-sm focus:outline-2 focus:outline-primary text-ink"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted mb-1">
            Reading Stage
          </label>
          <select
            value={readingStage}
            onChange={(e) => setReadingStage(e.target.value as ReadingStage)}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-canvas border border-edge text-sm focus:outline-2 focus:outline-primary text-ink"
          >
            <option value="board-toddler">Board Book (Ages 0–3)</option>
            <option value="picture-book">Picture Book (Ages 3–6)</option>
            <option value="early-reader">Early Reader (Ages 5–8)</option>
            <option value="chapter-book">Chapter Book (Ages 7–12)</option>
            <option value="middle-grade">Middle Grade (Ages 9–12)</option>
            <option value="teen-ya">Teen / YA (Ages 13–17)</option>
            <option value="adult">Adult Reader (Ages 18+)</option>
          </select>
        </div>
      </div>

      {/* Avatar Color Swatch Picker */}
      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted mb-2">
          Avatar Color
        </label>
        <div className="flex items-center gap-3 flex-wrap">
          {PROFILE_AVATAR_TONE_OPTIONS.map((opt) => {
            const isSelected = avatarTone === opt.id;
            const toneStyle = resolveAvatarToneClass(opt.id);

            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAvatarTone(opt.id)}
                aria-label={`Select ${opt.label} color`}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer ${toneStyle} ${
                  isSelected
                    ? 'ring-2 ring-offset-2 ring-offset-surface ring-primary scale-105'
                    : 'opacity-80 hover:opacity-100'
                }`}
              >
                {isSelected && <Icon name="check" className="w-4 h-4" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const renderInterestsAndRulesFields = () => (
    <div className="space-y-4">
      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted mb-2">
          Favorite Topics &amp; Themes
        </label>
        <div className="flex flex-wrap gap-1.5">
          {allTopicOptions.map((topic) => {
            const isSelected = favoriteTopics.includes(topic);
            return (
              <button
                key={topic}
                type="button"
                onClick={() => handleToggleTopic(topic)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-primary text-primary-fg shadow-2xs'
                    : 'bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink-secondary'
                }`}
              >
                #{topic}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 mt-2.5">
          <input
            type="text"
            value={customTopicDraft}
            onChange={(e) => setCustomTopicDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCustomTopic();
              }
            }}
            placeholder="Add custom interest (e.g. ocean, cooking)…"
            className="flex-1 px-3 py-2 rounded-lg bg-canvas border border-edge text-xs text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-primary"
          />
          <button
            type="button"
            onClick={handleAddCustomTopic}
            className="px-3 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink cursor-pointer"
          >
            Add
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 pt-1">
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted mb-1">
            Default Shelf Books
          </label>
          <input
            type="number"
            min={3}
            max={15}
            value={defaultRotationSize}
            onChange={(e) => setDefaultRotationSize(Number(e.target.value))}
            className="w-full px-3.5 py-2 rounded-lg bg-canvas border border-edge text-sm font-mono-tabular font-semibold text-ink focus:outline-2 focus:outline-primary"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted mb-1">
            Cooldown (Days)
          </label>
          <input
            type="number"
            min={0}
            max={90}
            value={cooldownDays}
            onChange={(e) => setCooldownDays(Number(e.target.value))}
            className="w-full px-3.5 py-2 rounded-lg bg-canvas border border-edge text-sm font-mono-tabular font-semibold text-ink focus:outline-2 focus:outline-primary"
          />
        </div>
      </div>

      {!existingProfile && calibrationBooks.length > 0 && (
        <div
          data-taste-calibration="profile-form"
          className="pt-3 border-t border-edge-subtle space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                Quick Book Taste Check
              </p>
              <p className="text-[11px] text-ink-secondary">
                Mark a few diverse books so recommendations adapt immediately.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefreshStarterBooks}
              className="text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Icon name="refresh" className="w-3 h-3" />
              <span>Refresh</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {calibrationBooks.map((book) => {
              const vote = tasteVotes[book.id];
              return (
                <BookListItem
                  key={book.id}
                  book={book}
                  as="div"
                  coverSize="grid"
                  coverWrapperClassName="w-10 aspect-[3/4] rounded border border-edge-subtle"
                  coverNoShadow
                  aspectRatio="portrait"
                  titleClassName="text-xs font-semibold text-ink leading-tight"
                  authorFallback="Classic"
                  className={`rounded-lg border p-2 ${
                    vote === 'like'
                      ? 'bg-primary/8 border-primary/50'
                      : vote === 'dislike'
                        ? 'bg-surface-subtle/60 border-edge opacity-65'
                        : 'bg-surface-subtle/40 border-edge'
                  }`}
                  trailing={
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-pressed={vote === 'like'}
                        aria-label={`Interested: ${book.title}`}
                        title="Interested"
                        onClick={() => handleToggleTasteVote(book.id, 'like')}
                        className={`w-9 h-9 rounded-full sm:w-auto sm:h-8 sm:px-2.5 sm:rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1 touch-manipulation transition-all active:scale-95 cursor-pointer ${
                          vote === 'like'
                            ? 'bg-primary border-transparent text-primary-fg shadow-2xs'
                            : 'bg-surface hover:bg-surface-elevated border-edge text-ink-secondary hover:text-ink'
                        }`}
                      >
                        <Icon
                          name={vote === 'like' ? 'check' : 'bookmark'}
                          className="w-3.5 h-3.5 shrink-0"
                        />
                        <span className="hidden sm:inline">Like</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={vote === 'dislike'}
                        aria-label={`Not interested: ${book.title}`}
                        title="Not interested"
                        onClick={() => handleToggleTasteVote(book.id, 'dislike')}
                        className={`w-9 h-9 rounded-full sm:w-auto sm:h-8 sm:px-2.5 sm:rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1 touch-manipulation transition-all active:scale-95 cursor-pointer ${
                          vote === 'dislike'
                            ? 'bg-danger-solid border-danger-solid text-danger-solid-fg shadow-2xs'
                            : 'bg-surface hover:bg-surface-elevated border-edge text-ink-secondary hover:text-danger'
                        }`}
                      >
                        <Icon name="eyeOff" className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden sm:inline">Skip</span>
                      </button>
                    </div>
                  }
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <ModalShell
      scroll="hidden"
      isClosing={isClosing}
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-form-title"
      ref={backdropRef}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-lg sm:max-w-xl h-[92dvh] sm:h-auto sm:max-h-[88dvh] bg-surface rounded-t-3xl sm:rounded-2xl border border-edge shadow-2xl flex flex-col overflow-hidden pb-safe sm:pb-0"
      >
        <div
          className="w-10 h-1.5 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden"
          aria-hidden="true"
        />

        {/* Pinned Header */}
        <div className="px-5 pt-3.5 pb-3 border-b border-edge-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-surface-elevated border border-edge text-primary flex items-center justify-center shrink-0">
              <Icon name="profiles" className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="profile-form-title"
                className="font-display text-lg sm:text-xl font-semibold text-ink leading-tight truncate"
              >
                {existingProfile ? `Edit ${existingProfile.name}` : 'Add Profile'}
              </h2>
              {isGuidedSteps ? (
                <p className="text-xs text-ink-secondary mt-0.5 truncate">
                  Step {wizardStep} of 2 · {wizardStep === 1 ? 'Details & stage' : 'Interests & shelf rules'}
                </p>
              ) : (
                <p className="text-xs text-ink-secondary mt-0.5 truncate">
                  {existingProfile ? 'Update reading stage & shelf rules' : 'Personalize shelves & recommendations'}
                </p>
              )}
            </div>
          </div>

          <ModalCloseButton
            onClick={onClose}
            aria-label="Close profile form"
          />
        </div>

        {/* Optional compact step/mode bar */}
        {canUseWizard && (
          <div className="px-5 py-2 bg-surface-subtle/60 border-b border-edge-subtle flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span
                className={`h-1.5 rounded-full transition-all ${
                  !isGuidedSteps || wizardStep === 1 ? 'w-6 bg-primary' : 'w-2 bg-primary/35'
                }`}
              />
              {isGuidedSteps && (
                <span
                  className={`h-1.5 rounded-full transition-all ${
                    wizardStep === 2 ? 'w-6 bg-primary' : 'w-2 bg-edge'
                  }`}
                />
              )}
            </div>
            <button
              type="button"
              onClick={() => setWizardMode((m) => !m)}
              className="text-xs font-semibold text-primary hover:underline py-0.5 cursor-pointer"
            >
              {wizardMode ? 'Show full form' : 'Use guided steps'}
            </button>
          </div>
        )}

        {/* Scrollable Form Body */}
        <form
          id="profile-form"
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5"
        >
          {error && (
            <div className="p-3 rounded-xl bg-danger/10 border border-danger/35 text-xs text-danger font-medium">
              {error}
            </div>
          )}

          {isGuidedSteps ? (
            wizardStep === 1 ? (
              renderIdentityFields()
            ) : (
              renderInterestsAndRulesFields()
            )
          ) : (
            <>
              {renderIdentityFields()}
              <div className="pt-3 border-t border-edge-subtle">
                {renderInterestsAndRulesFields()}
              </div>
            </>
          )}
        </form>

        {/* Pinned Footer Actions */}
        <div className="px-5 pt-3 pb-4 border-t border-edge-subtle bg-surface shrink-0 flex items-center justify-between gap-2.5">
          <div>
            {isGuidedSteps && wizardStep === 2 && (
              <button
                type="button"
                onClick={() => setWizardStep(1)}
                className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-edge bg-surface-subtle hover:bg-surface-elevated text-xs font-semibold text-ink active:scale-[0.98] transition-all cursor-pointer"
              >
                ← Back
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold text-ink-secondary hover:text-ink hover:bg-surface-subtle active:scale-[0.98] transition-all cursor-pointer"
            >
              Cancel
            </button>

            {isGuidedSteps && wizardStep === 1 ? (
              <button
                key="wizard-next-step"
                type="button"
                onClick={handleWizardNext}
                className="min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg font-semibold text-xs shadow-xs transition-all active:scale-[0.98] cursor-pointer"
              >
                Next: Interests →
              </button>
            ) : (
              <button
                key="wizard-submit-profile"
                type="submit"
                form="profile-form"
                className="min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg font-semibold text-xs shadow-xs transition-all active:scale-[0.98] cursor-pointer"
              >
                {existingProfile ? 'Save Changes' : 'Add Profile'}
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
