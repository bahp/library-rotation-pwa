import React, { useEffect, useMemo, useState } from 'react';
import { useLibraryData } from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import {
  BookAgePill,
  BookListItem,
  BookListSignalIcons,
  ListSelectionTick,
  type BookListItemMetaPart,
} from '../common/BookListItem.js';
import { extractBookPublicationYear } from '../common/BookCoverCard.js';
import { ClearableInput } from '../common/ClearableInput.js';
import { AiListSkeleton } from '../common/SkeletonLoaders.js';
import {
  countMatchingCatalogBooksForPreset,
  formatMonthDayLabel,
  getAllRotationPresets,
} from '../../features/rotations/rotation-presets.js';
import { buildRotationMatchPreview } from '../../features/rotations/rotation-engine.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../hooks/useSheetExit.js';
import {
  formatBookAgeLabel,
  formatBookBinding,
  getBookTagSlugs,
  humanizeTagSlug,
  isBookLovedForProfile,
  isBookRotatable,
} from '../../types/models.js';
import type { RotationPreset } from '../../types/models.js';
import { ModalShell } from '../common/ModalShell';
import { ModalCloseButton } from '../common/ModalCloseButton';
import { ToggleSwitch } from '../common/ToggleSwitch';
import { RotationMatchReviewPanel } from './RotationMatchReviewPanel.js';

export type QuickRuleId =
  | 'random-unread'
  | 'seasonal-match'
  | 'least-recently-read'
  | 'never-rotated'
  | 'reader-favorites'
  | 'variety-mix';

export const QUICK_RULE_OPTIONS: ReadonlyArray<{
  id: QuickRuleId;
  label: string;
  subtitle: string;
  objective: string;
  icon: string;
}> = [
  {
    id: 'random-unread',
    label: 'Random Unread',
    subtitle: 'Fresh titles not read yet',
    objective: 'Random mix of unread books from your library',
    icon: 'shuffle',
  },
  {
    id: 'seasonal-match',
    label: 'Seasonal Match',
    subtitle: 'Tied to this time of year',
    objective: 'Seasonal themes matched to the current calendar window',
    icon: 'calendar',
  },
  {
    id: 'least-recently-read',
    label: 'Least Recently Read',
    subtitle: 'Longest off the shelf',
    objective: 'Books that have waited longest off your active shelves',
    icon: 'clock',
  },
  {
    id: 'never-rotated',
    label: 'Never Rotated',
    subtitle: 'Unseen library gems',
    objective: 'Fresh library books never placed in a rotation yet',
    icon: 'sparkles',
  },
  {
    id: 'reader-favorites',
    label: 'Reader Favorites',
    subtitle: 'Loved books & top topics',
    objective: 'Loved books and favorite reader topics',
    icon: 'heart',
  },
  {
    id: 'variety-mix',
    label: 'Quick Variety Mix',
    subtitle: 'Balanced authors & themes',
    objective: 'Balanced mix across authors, topics, and formats',
    icon: 'dice',
  },
];

type CreationMethod = 'preset' | 'manual' | 'custom' | 'ai';

type WizardStep =
  | 'method'
  | 'preset-pick'
  | 'preset-config'
  | 'preset-review'
  | 'quick-rule-config'
  | 'manual-pick'
  | 'manual-config'
  | 'custom-details'
  | 'custom-rules'
  | 'custom-review'
  | 'ai-prompt'
  | 'ai-review';

interface CreateRotationWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuickRule?: QuickRuleId | null;
  initialPresetId?: string | null;
}

const AI_STARTER_PROMPTS = [
  'Bedtime routines, lullabies & calming stories',
  'Curious science, nature & how things work',
  'Silly read-aloud favorites & big laughs',
  'Kindness, friendship & big feelings',
];

const INPUT_CLASS =
  'w-full h-11 px-3.5 rounded-xl bg-surface-subtle border border-edge/60 text-base sm:text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary';

const NUMBER_INPUT_CLASS =
  'w-full h-11 px-3.5 rounded-xl bg-surface-subtle border border-edge/60 font-mono-tabular text-base sm:text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary';

function ShelfStatusControl({
  value,
  onChange,
}: {
  value: 'active' | 'saved';
  onChange: (next: 'active' | 'saved') => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="font-semibold text-ink">Shelf Status</p>
      <div
        role="radiogroup"
        aria-label="New shelf initial state"
        className="grid grid-cols-2 p-1 rounded-xl bg-surface-subtle"
      >
        <button
          type="button"
          role="radio"
          aria-checked={value === 'active'}
          onClick={() => onChange('active')}
          className={`min-h-[40px] rounded-lg font-semibold transition-colors cursor-pointer ${
            value === 'active'
              ? 'bg-primary text-primary-fg shadow-2xs'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          Active Shelf
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={value === 'saved'}
          onClick={() => onChange('saved')}
          className={`min-h-[40px] rounded-lg font-semibold transition-colors cursor-pointer ${
            value === 'saved'
              ? 'bg-surface text-ink shadow-2xs'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          Save for Later
        </button>
      </div>
    </div>
  );
}

export const CreateRotationWizardModal: React.FC<CreateRotationWizardModalProps> = ({
  isOpen,
  onClose,
  initialQuickRule = null,
  initialPresetId = null,
}) => {
  const { state, store, activeProfile } = useLibraryData();
  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen);

  // Core wizard state
  const [method, setMethod] = useState<CreationMethod>('preset');
  const [step, setStep] = useState<WizardStep>('method');
  const [targetStatus, setTargetStatus] = useState<'active' | 'saved'>('active');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Quick rule direct branch state
  const [quickRuleId, setQuickRuleId] = useState<QuickRuleId>('random-unread');
  const [quickRuleTitle, setQuickRuleTitle] = useState('');
  const [quickRuleUseLimit, setQuickRuleUseLimit] = useState(true);
  const [quickRuleBookCount, setQuickRuleBookCount] = useState(5);
  const [quickRuleSwapDays, setQuickRuleSwapDays] = useState(14);

  // Preset branch state
  const [presetCategory, setPresetCategory] = useState<string>('all');
  const [presetSearch, setPresetSearch] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [presetTitle, setPresetTitle] = useState('');
  const [presetUseLimit, setPresetUseLimit] = useState(true);
  const [presetBookCount, setPresetBookCount] = useState(5);
  const [presetSwapDays, setPresetSwapDays] = useState(14);
  const [selectedPresetBookIds, setSelectedPresetBookIds] = useState<Set<string>>(new Set());

  // Custom rule branch state
  const [customTitle, setCustomTitle] = useState('');
  const [customObjective, setCustomObjective] = useState('');
  const [customTags, setCustomTags] = useState('');
  const [customUseLimit, setCustomUseLimit] = useState(true);
  const [customBookCount, setCustomBookCount] = useState(activeProfile?.defaultRotationSize || 5);
  const [customSwapDays, setCustomSwapDays] = useState(14);
  const [customCooldownDays, setCustomCooldownDays] = useState(activeProfile?.cooldownDays ?? 14);
  const [customVarietyMix, setCustomVarietyMix] = useState(true);
  const [selectedCustomBookIds, setSelectedCustomBookIds] = useState<Set<string>>(new Set());

  // AI assistant branch state
  const [aiObjective, setAiObjective] = useState(AI_STARTER_PROMPTS[0]);
  const [aiUseLimit, setAiUseLimit] = useState(true);
  const [aiBookCount, setAiBookCount] = useState(activeProfile?.defaultRotationSize || 5);
  const [aiTitle, setAiTitle] = useState('');
  const [isCurating, setIsCurating] = useState(false);
  const [curatorPlan, setCuratorPlan] = useState<{
    themeTitle?: string;
    curatorNote?: string;
    selectedBooks?: Array<{ bookId: string; reason: string }>;
  } | null>(null);
  const [selectedAiBookIds, setSelectedAiBookIds] = useState<Set<string>>(new Set());

  // Manual pick branch state
  const [manualSearch, setManualSearch] = useState('');
  const [manualFilter, setManualFilter] = useState<'all' | 'unread' | 'loved'>('all');
  const [selectedManualBookIds, setSelectedManualBookIds] = useState<Set<string>>(new Set());
  const [manualTitle, setManualTitle] = useState('');
  const [manualSwapDays, setManualSwapDays] = useState(14);

  const allPresets = useMemo(
    () => getAllRotationPresets(state).filter((p) => p.isActive !== false),
    [state]
  );

  const rotatableLibraryBooks = useMemo(
    () => state.books.filter((b) => isBookRotatable(b)),
    [state.books]
  );
  const rotatableLibraryCount = rotatableLibraryBooks.length;

  const manualCandidates = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    const readHistorySet = new Set(activeProfile?.readHistoryBookIds || []);
    return rotatableLibraryBooks.filter((book) => {
      if (manualFilter === 'unread' && readHistorySet.has(book.id)) return false;
      if (manualFilter === 'loved' && !isBookLovedForProfile(book, activeProfile?.id)) return false;
      if (!q) return true;
      const tagLabels = Array.isArray(book.tags)
        ? book.tags
            .map((t) => (typeof t === 'string' ? t : `${t?.label || ''} ${t?.slug || ''}`))
            .join(' ')
        : '';
      const hay = `${book.title} ${book.authors.join(' ')} ${getBookTagSlugs(book).join(' ')} ${tagLabels}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rotatableLibraryBooks, manualSearch, manualFilter, activeProfile]);

  const topLibraryTags = useMemo(() => {
    const counts = new Map<string, { slug: string; label: string; count: number }>();
    for (const book of state.books) {
      const seenForBook = new Set<string>();
      for (const raw of (book.tags || []) as Array<string | { slug?: string; label?: string }>) {
        const slug =
          typeof raw === 'string'
            ? raw.trim().toLowerCase()
            : String(raw?.slug || raw?.label || '').trim().toLowerCase();
        if (!slug || seenForBook.has(slug)) continue;
        seenForBook.add(slug);

        const rawLabel = typeof raw === 'string' ? '' : String(raw?.label || '').trim();
        const label = rawLabel || humanizeTagSlug(slug);
        const existing = counts.get(slug);
        if (existing) {
          existing.count += 1;
          if (!existing.label && label) existing.label = label;
        } else {
          counts.set(slug, { slug, label, count: 1 });
        }
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, 12)
      .map(({ slug, label }) => ({ slug, label }));
  }, [state.books]);

  const selectedTagList = useMemo(
    () =>
      customTags
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    [customTags]
  );

  const filteredPresets = useMemo(() => {
    const q = presetSearch.trim().toLowerCase();
    return allPresets.filter((preset) => {
      if (presetCategory !== 'all' && preset.category !== presetCategory) {
        return false;
      }
      if (!q) return true;
      const hay = `${preset.title} ${preset.description} ${(preset.preferredTags || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allPresets, presetCategory, presetSearch]);

  const selectedPreset: RotationPreset | null = useMemo(
    () => allPresets.find((p) => p.id === selectedPresetId) || null,
    [allPresets, selectedPresetId]
  );

  // Transparent match preview for Custom Rule flow (never blindly adds unrelated books)
  const customMatchPreview = useMemo(() => {
    if (!activeProfile) return null;
    const requestedCount = customUseLimit
      ? Math.max(1, Math.min(20, Number(customBookCount) || 5))
      : Math.max(1, Math.min(20, rotatableLibraryCount || activeProfile.defaultRotationSize || 6));
    return buildRotationMatchPreview({
      books: state.books,
      profile: activeProfile,
      rotations: state.rotations,
      weights: state.settings?.matchingWeights,
      useLimit: customUseLimit,
      rules: {
        count: requestedCount,
        objective: customObjective.trim(),
        preferredTags: selectedTagList,
        cooldownDays: Math.max(0, Math.min(90, Number(customCooldownDays) || 0)),
        swapDays: Math.max(1, Math.min(90, Number(customSwapDays) || 14)),
        varietyMix: customVarietyMix,
      },
    });
  }, [
    activeProfile,
    state.books,
    state.rotations,
    state.settings?.matchingWeights,
    customUseLimit,
    customBookCount,
    customObjective,
    selectedTagList,
    customCooldownDays,
    customSwapDays,
    customVarietyMix,
    rotatableLibraryCount,
  ]);

  // Transparent match preview for Preset flow (uses preferredTags & requiredFormat so preset prose doesn't cause false matches)
  const presetMatchPreview = useMemo(() => {
    if (!activeProfile || !selectedPreset) return null;
    const requestedCount = presetUseLimit
      ? Math.max(1, Math.min(20, Number(presetBookCount) || selectedPreset.count || 5))
      : Math.max(1, Math.min(20, rotatableLibraryCount || selectedPreset.count || 6));
    const hasTags = Array.isArray(selectedPreset.preferredTags) && selectedPreset.preferredTags.length > 0;
    return buildRotationMatchPreview({
      books: state.books,
      profile: activeProfile,
      rotations: state.rotations,
      weights: state.settings?.matchingWeights,
      useLimit: presetUseLimit,
      rules: {
        count: requestedCount,
        objective: hasTags ? '' : selectedPreset.description || '',
        preferredTags: selectedPreset.preferredTags || [],
        cooldownDays: selectedPreset.cooldownDays ?? 14,
        swapDays: Math.max(1, Math.min(90, Number(presetSwapDays) || 14)),
        requiredFormat: selectedPreset.requiredFormat,
        varietyMix: selectedPreset.varietyMix !== false,
      },
    });
  }, [
    activeProfile,
    selectedPreset,
    state.books,
    state.rotations,
    state.settings?.matchingWeights,
    presetUseLimit,
    presetBookCount,
    presetSwapDays,
    rotatableLibraryCount,
  ]);

  // Reset wizard cleanly whenever opened
  useEffect(() => {
    if (!isOpen) return;
    const hasActiveForProfile = Boolean(
      activeProfile &&
        state.rotations.some((r) => r.profileId === activeProfile.id && r.status === 'active')
    );
    const defaultSize = activeProfile?.defaultRotationSize || 5;

    setMethod('preset');
    setTargetStatus(
      (initialQuickRule || initialPresetId) && hasActiveForProfile ? 'saved' : 'active'
    );
    setIsSubmitting(false);
    setError('');

    setPresetCategory('all');
    setPresetSearch('');
    const matchedInitialPreset = initialPresetId
      ? allPresets.find((p) => p.id === initialPresetId) || null
      : null;
    const defaultPreset = matchedInitialPreset || allPresets[0] || null;
    setSelectedPresetId(defaultPreset?.id || '');
    setPresetTitle(defaultPreset?.title || '');
    setPresetUseLimit(true);
    setPresetBookCount(defaultPreset?.count || defaultSize);
    setPresetSwapDays(defaultPreset?.swapDays || 14);
    setSelectedPresetBookIds(new Set());

    if (initialPresetId && matchedInitialPreset) {
      setStep('preset-config');
    } else if (initialQuickRule && initialQuickRule !== 'seasonal-match') {
      const ruleMeta =
        QUICK_RULE_OPTIONS.find((r) => r.id === initialQuickRule) || QUICK_RULE_OPTIONS[0];
      setQuickRuleId(ruleMeta.id);
      setQuickRuleTitle(
        ruleMeta.id === 'reader-favorites'
          ? `${activeProfile?.name || 'Reader'}’s Favorites`
          : ruleMeta.label
      );
      setQuickRuleUseLimit(true);
      setQuickRuleBookCount(defaultSize);
      setQuickRuleSwapDays(14);
      setStep('quick-rule-config');
    } else {
      setStep('method');
    }

    setCustomTitle('');
    setCustomObjective('');
    setCustomTags('');
    setCustomUseLimit(true);
    setCustomBookCount(defaultSize);
    setCustomSwapDays(14);
    setCustomCooldownDays(activeProfile?.cooldownDays ?? 14);
    setCustomVarietyMix(true);
    setSelectedCustomBookIds(new Set());

    setAiObjective(AI_STARTER_PROMPTS[0]);
    setAiUseLimit(true);
    setAiBookCount(defaultSize);
    setAiTitle('');
    setIsCurating(false);
    setCuratorPlan(null);
    setSelectedAiBookIds(new Set());

    setManualSearch('');
    setManualFilter('all');
    setSelectedManualBookIds(new Set());
    setManualTitle('');
    setManualSwapDays(14);
  }, [isOpen, activeProfile?.id, initialQuickRule, initialPresetId]);

  const aiMatchedRows = useMemo(() => {
    if (!curatorPlan?.selectedBooks) return [];
    const byId = new Map(state.books.map((b) => [b.id, b]));
    return curatorPlan.selectedBooks
      .map((slot) => {
        const book = byId.get(slot.bookId);
        if (!book) return null;
        return { book, matchLabel: slot.reason };
      })
      .filter((row): row is { book: (typeof state.books)[number]; matchLabel: string } =>
        Boolean(row)
      );
  }, [curatorPlan?.selectedBooks, state.books]);

  const aiOtherBooks = useMemo(() => {
    const aiSet = new Set(aiMatchedRows.map((r) => r.book.id));
    return rotatableLibraryBooks.filter((b) => !aiSet.has(b.id));
  }, [rotatableLibraryBooks, aiMatchedRows]);

  if (!shouldRender) return null;

  const selectPreset = (preset: RotationPreset) => {
    setSelectedPresetId(preset.id);
    setPresetTitle(preset.title);
    setPresetBookCount(preset.count || 5);
    setPresetSwapDays(preset.swapDays || 14);
    setError('');
  };

  const toggleSuggestedTag = (tag: string) => {
    const lower = tag.toLowerCase();
    const next = selectedTagList.includes(lower)
      ? selectedTagList.filter((t) => t !== lower)
      : [...selectedTagList, lower];
    setCustomTags(next.join(', '));
  };

  const toggleSetId = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    id: string
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runAiCuration = async () => {
    if (!aiObjective.trim()) {
      setError('Describe a theme or goal for the AI assistant.');
      return;
    }
    setError('');
    setStep('ai-review');
    setIsCurating(true);
    setCuratorPlan(null);

    try {
      const effectiveCount = aiUseLimit
        ? Math.max(2, Math.min(20, Number(aiBookCount) || 5))
        : Math.max(4, Math.min(12, rotatableLibraryCount || 6));
      const plan = await store.curateRotationWithLlm({
        objective: aiObjective.trim(),
        count: effectiveCount,
      });
      setCuratorPlan(plan);
      setAiTitle(plan.themeTitle || 'AI Curated Shelf');
      const ids = Array.isArray(plan.selectedBooks)
        ? plan.selectedBooks.map((s) => s.bookId).filter(Boolean)
        : [];
      setSelectedAiBookIds(new Set(ids));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsCurating(false);
    }
  };

  const handleBack = () => {
    setError('');
    switch (step) {
      case 'preset-pick':
      case 'quick-rule-config':
      case 'manual-pick':
      case 'custom-details':
      case 'ai-prompt':
        setStep('method');
        return;
      case 'preset-config':
        setStep('preset-pick');
        return;
      case 'preset-review':
        setStep('preset-config');
        return;
      case 'manual-config':
        setStep('manual-pick');
        return;
      case 'custom-rules':
        setStep('custom-details');
        return;
      case 'custom-review':
        setStep('custom-rules');
        return;
      case 'ai-review':
        setStep('ai-prompt');
        return;
      default:
        onClose();
    }
  };

  const handleContinue = async () => {
    setError('');
    if (step === 'method') {
      if (method === 'preset') setStep('preset-pick');
      else if (method === 'manual') setStep('manual-pick');
      else if (method === 'custom') setStep('custom-details');
      else setStep('ai-prompt');
      return;
    }

    if (step === 'manual-pick') {
      if (selectedManualBookIds.size === 0) {
        setError('Select at least one book for this shelf.');
        return;
      }
      setManualTitle((prev) => prev || `${activeProfile?.name || 'Custom'}’s Shelf`);
      setStep('manual-config');
      return;
    }

    if (step === 'preset-pick') {
      if (!selectedPreset) {
        setError('Pick a preset to continue.');
        return;
      }
      setPresetTitle(selectedPreset.title);
      setPresetBookCount(selectedPreset.count || 5);
      setPresetSwapDays(selectedPreset.swapDays || 14);
      setStep('preset-config');
      return;
    }

    if (step === 'preset-config') {
      if (!selectedPreset) return;
      const preselected = presetMatchPreview?.preselectedBookIds || [];
      setSelectedPresetBookIds(new Set(preselected));
      setStep('preset-review');
      return;
    }

    if (step === 'preset-review') {
      if (!selectedPreset) return;
      if (selectedPresetBookIds.size === 0) {
        setError('Select at least one book for this shelf.');
        return;
      }
      setIsSubmitting(true);
      try {
        await store.saveCuratedRotation({
          title: presetTitle.trim() || selectedPreset.title,
          objective: selectedPreset.description,
          bookIds: Array.from(selectedPresetBookIds),
          preferredTags: selectedPreset.preferredTags || [],
          cooldownDays: selectedPreset.cooldownDays ?? 14,
          swapDays: Math.max(1, Math.min(90, Number(presetSwapDays) || 14)),
          varietyMix: selectedPreset.varietyMix !== false,
          requiredFormat: selectedPreset.requiredFormat,
          setActive: targetStatus === 'active',
          keepOtherActive: true,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (step === 'custom-details') {
      setStep('custom-rules');
      return;
    }

    if (step === 'custom-rules') {
      const preselected = customMatchPreview?.preselectedBookIds || [];
      setSelectedCustomBookIds(new Set(preselected));
      setStep('custom-review');
      return;
    }

    if (step === 'custom-review') {
      if (!activeProfile) return;
      if (selectedCustomBookIds.size === 0) {
        setError('Select at least one book for this shelf.');
        return;
      }
      setIsSubmitting(true);
      try {
        await store.saveCuratedRotation({
          title: customTitle.trim() || `${activeProfile.name}’s Custom Rotation`,
          objective: customObjective.trim() || 'Custom rotation shelf',
          bookIds: Array.from(selectedCustomBookIds),
          preferredTags: selectedTagList,
          cooldownDays: Math.max(0, Math.min(90, Number(customCooldownDays) || 0)),
          swapDays: Math.max(1, Math.min(90, Number(customSwapDays) || 14)),
          varietyMix: customVarietyMix,
          setActive: targetStatus === 'active',
          keepOtherActive: true,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (step === 'ai-prompt') {
      await runAiCuration();
      return;
    }

    if (step === 'quick-rule-config') {
      if (!activeProfile) {
        setError('Select or create a reader profile first.');
        return;
      }
      const rotatable = state.books.filter((b) => isBookRotatable(b));
      if (rotatable.length === 0) {
        setError('Add owned books to your library before creating a rotation.');
        return;
      }

      setIsSubmitting(true);
      try {
        const ruleMeta =
          QUICK_RULE_OPTIONS.find((r) => r.id === quickRuleId) || QUICK_RULE_OPTIONS[0];
        const effectiveCount = quickRuleUseLimit
          ? Math.max(1, Math.min(rotatable.length, Math.min(20, Number(quickRuleBookCount) || 5)))
          : Math.min(rotatable.length, 20);
        const swapDays = Math.max(1, Math.min(90, Number(quickRuleSwapDays) || 14));
        const finalTitle = quickRuleTitle.trim() || ruleMeta.label;
        const setActive = targetStatus === 'active';

        const activeBookIdSet = new Set(
          state.rotations
            .filter((r) => r.profileId === activeProfile.id && r.status === 'active')
            .flatMap((r) => r.bookIds)
        );
        const readHistorySet = new Set(activeProfile.readHistoryBookIds || []);
        const favoriteTagSet = new Set(
          (activeProfile.favoriteTopics || []).map((t) => t.toLowerCase().trim())
        );

        const shuffle = <T,>(items: T[]): T[] => {
          const copy = [...items];
          for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
          }
          return copy;
        };

        const pickWithPoolPriority = (
          primary: typeof rotatable,
          fallback: typeof rotatable
        ): string[] => {
          const seen = new Set<string>();
          const out: string[] = [];
          for (const b of [...primary, ...fallback]) {
            if (seen.has(b.id)) continue;
            seen.add(b.id);
            out.push(b.id);
            if (out.length >= effectiveCount) break;
          }
          return out;
        };

        if (quickRuleId === 'random-unread') {
          const offShelfUnread = shuffle(
            rotatable.filter((b) => !readHistorySet.has(b.id) && !activeBookIdSet.has(b.id))
          );
          const anyUnread = shuffle(rotatable.filter((b) => !readHistorySet.has(b.id)));
          const offShelfAny = shuffle(rotatable.filter((b) => !activeBookIdSet.has(b.id)));
          const bookIds = pickWithPoolPriority(
            [...offShelfUnread, ...anyUnread],
            [...offShelfAny, ...shuffle(rotatable)]
          );
          await store.saveCuratedRotation({
            title: finalTitle,
            objective: ruleMeta.objective,
            bookIds,
            swapDays,
            setActive,
            keepOtherActive: true,
          });
        } else if (quickRuleId === 'least-recently-read') {
          const sortedByAge = [...rotatable].sort((a, b) => {
            const aOff = activeBookIdSet.has(a.id) ? 1 : 0;
            const bOff = activeBookIdSet.has(b.id) ? 1 : 0;
            if (aOff !== bOff) return aOff - bOff;
            const aMs = a.lastRotatedAt ? Date.parse(a.lastRotatedAt) : 0;
            const bMs = b.lastRotatedAt ? Date.parse(b.lastRotatedAt) : 0;
            return (Number.isFinite(aMs) ? aMs : 0) - (Number.isFinite(bMs) ? bMs : 0);
          });
          await store.saveCuratedRotation({
            title: finalTitle,
            objective: ruleMeta.objective,
            bookIds: sortedByAge.slice(0, effectiveCount).map((b) => b.id),
            swapDays,
            setActive,
            keepOtherActive: true,
          });
        } else if (quickRuleId === 'never-rotated') {
          const sortedNever = [...rotatable].sort((a, b) => {
            const aNever = !a.lastRotatedAt && (a.rotationCount || 0) === 0 ? 0 : 1;
            const bNever = !b.lastRotatedAt && (b.rotationCount || 0) === 0 ? 0 : 1;
            if (aNever !== bNever) return aNever - bNever;
            const aCount = a.rotationCount || 0;
            const bCount = b.rotationCount || 0;
            if (aCount !== bCount) return aCount - bCount;
            const aAgeFit =
              typeof a.ageMin === 'number' &&
              typeof a.ageMax === 'number' &&
              activeProfile.age >= a.ageMin &&
              activeProfile.age <= a.ageMax
                ? 0
                : 1;
            const bAgeFit =
              typeof b.ageMin === 'number' &&
              typeof b.ageMax === 'number' &&
              activeProfile.age >= b.ageMin &&
              activeProfile.age <= b.ageMax
                ? 0
                : 1;
            return aAgeFit - bAgeFit;
          });
          await store.saveCuratedRotation({
            title: finalTitle,
            objective: ruleMeta.objective,
            bookIds: sortedNever.slice(0, effectiveCount).map((b) => b.id),
            swapDays,
            setActive,
            keepOtherActive: true,
          });
        } else if (quickRuleId === 'reader-favorites') {
          const lovedPool = shuffle(
            rotatable.filter(
              (b) => isBookLovedForProfile(b, activeProfile.id) && !activeBookIdSet.has(b.id)
            )
          );
          const anyLoved = shuffle(
            rotatable.filter((b) => isBookLovedForProfile(b, activeProfile.id))
          );
          const topicMatch = shuffle(
            rotatable.filter((b) =>
              getBookTagSlugs(b).some((slug) => favoriteTagSet.has(slug))
            )
          );
          const bookIds = pickWithPoolPriority(
            [...lovedPool, ...anyLoved, ...topicMatch],
            []
          );
          if (bookIds.length === 0) {
            setError('No favorite or topic-matched books yet. Mark a book as Loved or try Quick Variety Mix.');
            return;
          }
          await store.saveCuratedRotation({
            title: finalTitle,
            objective: ruleMeta.objective,
            bookIds,
            swapDays,
            setActive,
            keepOtherActive: true,
          });
        } else {
          await store.generateRotation({
            title: finalTitle,
            objective: ruleMeta.objective,
            status: targetStatus,
            count: effectiveCount,
            swapDays,
            varietyMix: true,
            seed: `quick-mix-${Date.now()}`,
            keepOtherActive: true,
          });
        }
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (step === 'manual-config') {
      if (selectedManualBookIds.size === 0) {
        setError('Select at least one book for this shelf.');
        return;
      }
      setIsSubmitting(true);
      try {
        await store.saveCuratedRotation({
          title: manualTitle.trim() || `${activeProfile?.name || 'Custom'}’s Shelf`,
          objective: 'Manually selected shelf',
          bookIds: Array.from(selectedManualBookIds),
          swapDays: Math.max(1, Math.min(90, Number(manualSwapDays) || 14)),
          setActive: targetStatus === 'active',
          keepOtherActive: true,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (step === 'ai-review') {
      if (selectedAiBookIds.size === 0) {
        setError('Keep at least one book selected for this rotation.');
        return;
      }
      setIsSubmitting(true);
      try {
        await store.saveCuratedRotation({
          title: aiTitle.trim() || curatorPlan?.themeTitle || 'AI Curated Shelf',
          objective: aiObjective.trim(),
          bookIds: Array.from(selectedAiBookIds),
          setActive: targetStatus === 'active',
          keepOtherActive: true,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const stepMeta = (() => {
    switch (step) {
      case 'method':
        return { title: 'Create New Rotation', subtitle: 'Choose how to build your shelf' };
      case 'preset-pick':
        return { title: 'Use a Preset', subtitle: 'Step 2 of 4 · Pick a collection template' };
      case 'preset-config':
        return { title: 'Use a Preset', subtitle: 'Step 3 of 4 · Name & pacing' };
      case 'preset-review':
        return {
          title: 'Review Matches',
          subtitle: `Step 4 of 4 · ${selectedPresetBookIds.size} selected`,
        };
      case 'manual-pick':
        return {
          title: 'Pick Manually',
          subtitle: `Step 2 of 3 · ${selectedManualBookIds.size} selected`,
        };
      case 'manual-config':
        return { title: 'Pick Manually', subtitle: 'Step 3 of 3 · Name & shelf pacing' };
      case 'quick-rule-config': {
        const ruleMeta =
          QUICK_RULE_OPTIONS.find((r) => r.id === quickRuleId) || QUICK_RULE_OPTIONS[0];
        return { title: ruleMeta.label, subtitle: 'Quick Rule · Customize & create shelf' };
      }
      case 'custom-details':
        return { title: 'Customize Rule', subtitle: 'Step 2 of 4 · Name & topics' };
      case 'custom-rules':
        return { title: 'Customize Rule', subtitle: 'Step 3 of 4 · Book limit & pacing' };
      case 'custom-review':
        return {
          title: 'Review Matches',
          subtitle: `Step 4 of 4 · ${selectedCustomBookIds.size} selected`,
        };
      case 'ai-prompt':
        return { title: 'Ask AI Assistant', subtitle: 'Step 2 of 3 · Describe shelf mood' };
      case 'ai-review':
        return {
          title: 'Review Picks',
          subtitle: `Step 3 of 3 · ${selectedAiBookIds.size} selected`,
        };
    }
  })();

  const isFinalStep =
    step === 'preset-review' ||
    step === 'manual-config' ||
    step === 'quick-rule-config' ||
    step === 'custom-review' ||
    step === 'ai-review';

  const continueDisabled =
    isSubmitting ||
    isCurating ||
    (step === 'preset-pick' && !selectedPreset) ||
    (step === 'preset-review' && selectedPresetBookIds.size === 0) ||
    (step === 'custom-review' && selectedCustomBookIds.size === 0) ||
    (step === 'manual-pick' && selectedManualBookIds.size === 0) ||
    (step === 'ai-review' && (!curatorPlan || selectedAiBookIds.size === 0));

  const continueLabel = (() => {
    if (isSubmitting) return 'Creating…';
    if (isCurating) return 'Curating…';
    if (step === 'preset-review') {
      const n = selectedPresetBookIds.size;
      const base = targetStatus === 'active' ? 'Create & Activate' : 'Create & Save';
      return n > 0 ? `${base} (${n})` : base;
    }
    if (step === 'custom-review') {
      const n = selectedCustomBookIds.size;
      const base = targetStatus === 'active' ? 'Create & Activate' : 'Create & Save';
      return n > 0 ? `${base} (${n})` : base;
    }
    if (step === 'ai-review') {
      const n = selectedAiBookIds.size;
      const base = targetStatus === 'active' ? 'Create & Activate' : 'Create & Save';
      return n > 0 ? `${base} (${n})` : base;
    }
    if (isFinalStep) {
      return targetStatus === 'active' ? 'Create & Activate' : 'Create & Save';
    }
    if (step === 'preset-config') {
      const count = presetMatchPreview?.matchedCandidates.length ?? 0;
      return `Review Matches (${count})`;
    }
    if (step === 'custom-rules') {
      const count = customMatchPreview?.matchedCandidates.length ?? 0;
      return customMatchPreview?.hasExplicitCriteria
        ? `Review Matches (${count})`
        : 'Review Books';
    }
    if (step === 'ai-prompt') return 'Find Books';
    return 'Continue';
  })();

  const presetRuleSummary = selectedPreset
    ? [
        selectedPreset.preferredTags?.length
          ? `Topics: ${selectedPreset.preferredTags.join(', ')}`
          : '',
        selectedPreset.requiredFormat && selectedPreset.requiredFormat !== 'any'
          ? `Binding: ${formatBookBinding(selectedPreset.requiredFormat)}`
          : '',
        `${presetSwapDays}d cycle`,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  const customRuleSummary = [
    customObjective.trim(),
    selectedTagList.length > 0 ? `Topics: ${selectedTagList.join(', ')}` : '',
    `${customSwapDays}d cycle`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ModalShell
      layer="top"
      isClosing={isClosing}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-rotation-wizard-title"
      onClick={onClose}
      ref={backdropRef}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-create-rotation-wizard="true"
        className="animate-sheet-up w-full sm:max-w-xl h-[92dvh] sm:h-[680px] sm:max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
      >
        {/* Mobile Drag Handle */}
        <div
          className="w-10 h-1.5 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden"
          aria-hidden="true"
        />

        {/* Pinned Header */}
        <div className="px-4 sm:px-5 pt-3 pb-3 border-b border-edge-subtle flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2
              id="create-rotation-wizard-title"
              className="font-display text-xl sm:text-2xl font-semibold text-ink truncate leading-tight"
            >
              {stepMeta.title}
            </h2>
            <p className="text-xs text-ink-secondary truncate mt-0.5">{stepMeta.subtitle}</p>
          </div>

          <ModalCloseButton
            iconClassName="w-5 h-5 sm:w-4 sm:h-4"
            onClick={onClose}
            aria-label="Close wizard"
          />
        </div>

        {/* Fixed-Height Scrollable Body (flat surface, hairline dividers — no cards inside cards) */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
          {error && (
            <div className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-xs font-medium text-danger">
              {error}
            </div>
          )}

          {/* STEP 1: Choose Creation Method */}
          {step === 'method' && (
            <div className="space-y-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-ink leading-snug">
                  How would you like to create a new rotation?
                </h3>
                <p className="text-xs text-ink-secondary mt-1">
                  Pick a starting path for {activeProfile?.name || 'your reader'}.
                </p>
              </div>

              <div
                role="radiogroup"
                aria-label="Rotation creation method"
                className="divide-y divide-edge-subtle -mx-4 sm:-mx-5 border-y border-edge-subtle"
              >
                {[
                  {
                    id: 'preset' as const,
                    title: 'Use a Preset',
                    desc: 'Seasonal themes, cultural celebrations, and evergreen rules.',
                    icon: 'calendar',
                  },
                  {
                    id: 'manual' as const,
                    title: 'Pick Manually',
                    desc: 'Choose the exact books from your library to place on this shelf.',
                    icon: 'checklist',
                  },
                  {
                    id: 'custom' as const,
                    title: 'Customize Rule',
                    desc: 'Define your own name, topics, book limit, and cycle rules.',
                    icon: 'sliders',
                  },
                  {
                    id: 'ai' as const,
                    title: 'Ask AI Assistant',
                    desc: 'Describe a mood or reading goal and let AI pick matching books.',
                    icon: 'sparkles',
                  },
                ].map((opt) => {
                  const selected = method === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-wizard-method={opt.id}
                      onClick={() => setMethod(opt.id)}
                      className={`w-full text-left px-4 sm:px-5 py-3.5 transition-colors flex items-center gap-3.5 cursor-pointer ${
                        selected
                          ? 'bg-primary/10 text-ink'
                          : 'hover:bg-surface-subtle/70 text-ink'
                      }`}
                    >
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                          selected
                            ? 'bg-primary text-primary-fg'
                            : 'bg-surface-subtle text-primary'
                        }`}
                      >
                        <Icon name={opt.icon} className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-sans text-sm sm:text-base font-semibold leading-tight">
                          {opt.title}
                        </p>
                        <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                          {opt.desc}
                        </p>
                      </div>
                      <ListSelectionTick selected={selected} />
                    </button>
                  );
                })}
              </div>

              <p className="text-xs text-ink-secondary leading-relaxed flex items-start gap-2">
                <Icon name="info" className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>
                  You’ll only see relevant matches for your rules, and you can add, swap, or remove any book anytime.
                </span>
              </p>
            </div>
          )}

          {/* BRANCH A · STEP 2: Pick Preset */}
          {step === 'preset-pick' && (
            <div className="space-y-3">
              <ClearableInput
                id="wizard-preset-search"
                value={presetSearch}
                onValueChange={setPresetSearch}
                leadingIcon={<Icon name="search" className="w-4 h-4" />}
                placeholder="Search presets or topics..."
                className="h-10 rounded-xl bg-surface-subtle text-base sm:text-sm text-ink placeholder:text-ink-muted"
              />

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'seasonal-holidays', label: 'Seasonal' },
                  { id: 'evergreen', label: 'Evergreen' },
                  { id: 'cultural-traditions', label: 'Cultural' },
                  { id: 'calendar-events', label: 'Calendar' },
                ].map((cat) => {
                  const active = presetCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setPresetCategory(cat.id)}
                      className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'bg-primary text-primary-fg'
                          : 'bg-surface-subtle text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <div className="divide-y divide-edge-subtle -mx-4 sm:-mx-5 border-t border-edge-subtle">
                {filteredPresets.length > 0 ? (
                  filteredPresets.map((preset) => {
                    const selected = preset.id === selectedPresetId;
                    const matchCounts = countMatchingCatalogBooksForPreset(state.books, preset);
                    const dateLabel = preset.suggestedStartMonthDay
                      ? formatMonthDayLabel(preset.suggestedStartMonthDay)
                      : 'Anytime';

                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => selectPreset(preset)}
                        className={`w-full text-left px-4 sm:px-5 py-3.5 transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                          selected
                            ? 'bg-primary/8 hover:bg-primary/10'
                            : 'hover:bg-surface-subtle/60'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <p className="font-sans text-sm font-semibold text-ink truncate">
                              {preset.title}
                            </p>
                            <span className="text-[11px] font-mono-tabular text-ink-muted shrink-0">
                              {dateLabel}
                            </span>
                          </div>
                          <p className="text-xs text-ink-secondary line-clamp-2 leading-snug">
                            {preset.description}
                          </p>
                          <p className="text-[11px] font-mono-tabular text-ink-muted">
                            {preset.count} target · {preset.swapDays}d cycle ·{' '}
                            <span
                              className={
                                matchCounts.thematicMatchCount > 0
                                  ? 'text-primary font-semibold'
                                  : ''
                              }
                            >
                              {matchCounts.thematicMatchCount} library{' '}
                              {matchCounts.thematicMatchCount === 1 ? 'match' : 'matches'}
                            </span>
                          </p>
                        </div>

                        <ListSelectionTick selected={selected} />
                      </button>
                    );
                  })
                ) : (
                  <p className="text-xs text-ink-secondary text-center py-8 px-4">
                    No presets match “{presetSearch}”.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* BRANCH A2 · DIRECT QUICK RULE CONFIG */}
          {step === 'quick-rule-config' && (() => {
            const ruleMeta =
              QUICK_RULE_OPTIONS.find((r) => r.id === quickRuleId) || QUICK_RULE_OPTIONS[0];
            return (
              <div className="space-y-5 text-xs">
                <div className="pb-4 border-b border-edge-subtle space-y-1">
                  <p className="font-display text-base font-semibold text-ink">
                    {ruleMeta.label}
                  </p>
                  <p className="text-ink-secondary leading-relaxed">{ruleMeta.objective}</p>
                </div>

                <div>
                  <label htmlFor="wizard-quick-rule-name" className="block font-semibold text-ink mb-1.5">
                    Rotation Name
                  </label>
                  <input
                    id="wizard-quick-rule-name"
                    type="text"
                    value={quickRuleTitle}
                    onChange={(e) => setQuickRuleTitle(e.target.value)}
                    placeholder={ruleMeta.label}
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="pt-4 border-t border-edge-subtle space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p id="wizard-quick-limit-label" className="font-semibold text-ink">
                        Book limit
                      </p>
                      <p className="text-[11px] text-ink-secondary">
                        Cap how many books are placed on this shelf
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={quickRuleUseLimit}
                      onChange={() => setQuickRuleUseLimit((prev) => !prev)}
                      ariaLabelledBy="wizard-quick-limit-label"
                    />
                  </div>

                  {quickRuleUseLimit && (
                    <div>
                      <label
                        htmlFor="wizard-quick-book-count"
                        className="block font-semibold text-ink-secondary mb-1"
                      >
                        Books on Shelf
                      </label>
                      <input
                        id="wizard-quick-book-count"
                        type="number"
                        min={1}
                        max={20}
                        value={quickRuleBookCount}
                        onChange={(e) => setQuickRuleBookCount(Number(e.target.value))}
                        className={NUMBER_INPUT_CLASS}
                      />
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-edge-subtle">
                  <label
                    htmlFor="wizard-quick-swap-days"
                    className="block font-semibold text-ink mb-1.5"
                  >
                    Swap Cycle (Days)
                  </label>
                  <input
                    id="wizard-quick-swap-days"
                    type="number"
                    min={1}
                    max={90}
                    value={quickRuleSwapDays}
                    onChange={(e) => setQuickRuleSwapDays(Number(e.target.value))}
                    className={NUMBER_INPUT_CLASS}
                  />
                  <p className="text-[11px] text-ink-secondary mt-1">
                    How many days before this shelf is due for a refresh.
                  </p>
                </div>

                <div className="pt-4 border-t border-edge-subtle">
                  <ShelfStatusControl value={targetStatus} onChange={setTargetStatus} />
                </div>
              </div>
            );
          })()}

          {/* BRANCH A · STEP 3: Configure Preset */}
          {step === 'preset-config' && selectedPreset && (
            <div className="space-y-5 text-xs">
              <div className="pb-4 border-b border-edge-subtle space-y-1">
                <p className="font-display text-base font-semibold text-ink">
                  {selectedPreset.title}
                </p>
                <p className="text-ink-secondary leading-relaxed">{selectedPreset.description}</p>
                {presetMatchPreview && (
                  <p className="text-[11px] font-medium text-primary pt-1">
                    {presetMatchPreview.matchedCandidates.length}{' '}
                    {presetMatchPreview.matchedCandidates.length === 1 ? 'book' : 'books'} in your
                    library match this preset
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="wizard-preset-name" className="block font-semibold text-ink mb-1.5">
                  Rotation Name
                </label>
                <input
                  id="wizard-preset-name"
                  type="text"
                  value={presetTitle}
                  onChange={(e) => setPresetTitle(e.target.value)}
                  placeholder={selectedPreset.title}
                  className={INPUT_CLASS}
                />
              </div>

              <div className="pt-4 border-t border-edge-subtle space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p id="wizard-preset-limit-label" className="font-semibold text-ink">
                      Book limit
                    </p>
                    <p className="text-[11px] text-ink-secondary">
                      Maximum matching books to pre-select
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={presetUseLimit}
                    onChange={() => setPresetUseLimit((prev) => !prev)}
                    ariaLabelledBy="wizard-preset-limit-label"
                  />
                </div>

                {presetUseLimit && (
                  <div>
                    <label
                      htmlFor="wizard-preset-book-count"
                      className="block font-semibold text-ink-secondary mb-1"
                    >
                      Target Books
                    </label>
                    <input
                      id="wizard-preset-book-count"
                      type="number"
                      min={1}
                      max={20}
                      value={presetBookCount}
                      onChange={(e) => setPresetBookCount(Number(e.target.value))}
                      className={NUMBER_INPUT_CLASS}
                    />
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-edge-subtle">
                <label
                  htmlFor="wizard-preset-swap-days"
                  className="block font-semibold text-ink mb-1.5"
                >
                  Swap Cycle (Days)
                </label>
                <input
                  id="wizard-preset-swap-days"
                  type="number"
                  min={1}
                  max={90}
                  value={presetSwapDays}
                  onChange={(e) => setPresetSwapDays(Number(e.target.value))}
                  className={NUMBER_INPUT_CLASS}
                />
                <p className="text-[11px] text-ink-secondary mt-1">
                  How many days before this shelf is due for a refresh.
                </p>
              </div>

              <div className="pt-4 border-t border-edge-subtle">
                <ShelfStatusControl value={targetStatus} onChange={setTargetStatus} />
              </div>
            </div>
          )}

          {/* BRANCH A · STEP 4: Review Preset Matches */}
          {step === 'preset-review' &&
            (selectedPreset && presetMatchPreview ? (
              <RotationMatchReviewPanel
                title={presetTitle.trim() || selectedPreset.title}
                ruleSummary={presetRuleSummary}
                hasExplicitCriteria={presetMatchPreview.hasExplicitCriteria}
                targetCount={presetUseLimit ? presetMatchPreview.requestedCount : null}
                matchedRows={presetMatchPreview.matchedCandidates.map((entry) => ({
                  book: entry.book,
                  matchLabel: entry.ruleMatchReasons[0] || entry.matchedReasons[0],
                  inCooldown: entry.inCooldown,
                }))}
                otherBooks={presetMatchPreview.otherCandidates.map((entry) => entry.book)}
                selectedIds={selectedPresetBookIds}
                activeProfileId={activeProfile?.id}
                onToggleBook={(id) => toggleSetId(setSelectedPresetBookIds, id)}
                onSelectAllMatches={() =>
                  setSelectedPresetBookIds(
                    new Set(presetMatchPreview.matchedCandidates.map((c) => c.book.id))
                  )
                }
                onClearSelection={() => setSelectedPresetBookIds(new Set())}
              />
            ) : (
              <div className="py-10 text-center space-y-1.5">
                <p className="text-sm font-semibold text-ink">Add a reader profile first</p>
                <p className="text-xs text-ink-secondary">
                  Create a reader profile so rotations can match books from your library.
                </p>
              </div>
            ))}

          {/* BRANCH M · STEP 2: Manual Book Selection */}
          {step === 'manual-pick' && (
            <div className="space-y-3 text-xs">
              <ClearableInput
                id="wizard-manual-search"
                value={manualSearch}
                onValueChange={setManualSearch}
                placeholder="Search owned books by title, author, or topic…"
                className="h-10 px-3.5 rounded-xl bg-surface-subtle text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
              />

              <div className="flex items-center justify-between gap-2">
                <div
                  className="flex items-center gap-1.5"
                  role="group"
                  aria-label="Filter library books"
                >
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'unread', label: 'Unread' },
                      { id: 'loved', label: 'Loved' },
                    ] as const
                  ).map((f) => {
                    const active = manualFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setManualFilter(f.id)}
                        className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary text-primary-fg'
                            : 'bg-surface-subtle hover:bg-surface-elevated text-ink-secondary'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>

                {selectedManualBookIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedManualBookIds(new Set())}
                    className="text-xs font-semibold text-ink-secondary hover:text-danger transition-colors cursor-pointer"
                  >
                    Clear ({selectedManualBookIds.size})
                  </button>
                )}
              </div>

              {manualCandidates.length === 0 ? (
                <div className="py-10 text-center text-ink-secondary space-y-1">
                  <p className="font-semibold text-ink">No matching owned books found.</p>
                  <p className="text-[11px] text-ink-muted">
                    Try clearing your search or switching the filter above.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-edge-subtle -mx-4 sm:-mx-5 border-t border-edge-subtle">
                  {manualCandidates.map((book) => {
                    const isChecked = selectedManualBookIds.has(book.id);
                    const ageText = formatBookAgeLabel(book.ageMin, book.ageMax, {
                      withPrefix: false,
                    });
                    const yearText = extractBookPublicationYear(book);
                    const formatText = formatBookBinding(book.format);
                    const metaParts: BookListItemMetaPart[] = [
                      ...(yearText ? [{ text: yearText, className: 'font-mono-tabular' }] : []),
                      ...(formatText ? [{ text: formatText }] : []),
                    ];
                    const topicLabels = Array.isArray(book.tags)
                      ? book.tags
                          .map((t) =>
                            typeof t === 'string'
                              ? humanizeTagSlug(t)
                              : t?.label || humanizeTagSlug(t?.slug || '')
                          )
                          .filter(Boolean)
                          .slice(0, 3)
                      : [];

                    return (
                      <BookListItem
                        key={book.id}
                        book={book}
                        as="button"
                        ariaPressed={isChecked}
                        coverSize="sm"
                        aspectRatio="portrait"
                        titleBadge={
                          <BookListSignalIcons
                            book={book}
                            activeProfileId={activeProfile?.id}
                            showOwnership={false}
                          />
                        }
                        metaLeading={ageText ? <BookAgePill label={ageText} /> : undefined}
                        metaParts={metaParts}
                        onClick={() => toggleSetId(setSelectedManualBookIds, book.id)}
                        trailing={<ListSelectionTick selected={isChecked} />}
                        className={`group min-h-[60px] px-4 sm:px-5 py-2.5 ${
                          isChecked
                            ? 'bg-primary/8 hover:bg-primary/10'
                            : 'hover:bg-surface-subtle/60'
                        }`}
                      >
                        {topicLabels.length > 0 && (
                          <p className="text-[11px] text-ink-muted truncate mt-0.5 leading-tight">
                            {topicLabels.join(' · ')}
                          </p>
                        )}
                      </BookListItem>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* BRANCH M · STEP 3: Manual Shelf Config */}
          {step === 'manual-config' && (
            <div className="space-y-5 text-xs">
              <div className="pb-4 border-b border-edge-subtle space-y-1">
                <p className="font-display text-base font-semibold text-ink font-mono-tabular">
                  {selectedManualBookIds.size}{' '}
                  {selectedManualBookIds.size === 1 ? 'book' : 'books'} selected
                </p>
                <p className="text-ink-secondary leading-relaxed">
                  You can always add, swap, or remove books later from the shelf editor.
                </p>
              </div>

              <div>
                <label htmlFor="wizard-manual-name" className="block font-semibold text-ink mb-1.5">
                  Rotation Name
                </label>
                <input
                  id="wizard-manual-name"
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder={`${activeProfile?.name || 'Custom'}’s Shelf`}
                  className={INPUT_CLASS}
                />
              </div>

              <div className="pt-4 border-t border-edge-subtle">
                <label
                  htmlFor="wizard-manual-swap-days"
                  className="block font-semibold text-ink mb-1.5"
                >
                  Swap Cycle (Days)
                </label>
                <input
                  id="wizard-manual-swap-days"
                  type="number"
                  min={1}
                  max={90}
                  value={manualSwapDays}
                  onChange={(e) => setManualSwapDays(Number(e.target.value))}
                  className={NUMBER_INPUT_CLASS}
                />
                <p className="text-[11px] text-ink-secondary mt-1">
                  How many days before this shelf is due for a refresh.
                </p>
              </div>

              <div className="pt-4 border-t border-edge-subtle">
                <ShelfStatusControl value={targetStatus} onChange={setTargetStatus} />
              </div>
            </div>
          )}

          {/* BRANCH B · STEP 2: Custom Details & Topics */}
          {step === 'custom-details' && (
            <div className="space-y-5 text-xs">
              <div>
                <label htmlFor="wizard-custom-name" className="block font-semibold text-ink mb-1.5">
                  Name
                </label>
                <input
                  id="wizard-custom-name"
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder={`e.g. ${activeProfile?.name || 'Reader'}’s Animals Shelf`}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="wizard-custom-rule"
                  className="block font-semibold text-ink mb-1.5"
                >
                  Rule / Objective
                </label>
                <textarea
                  id="wizard-custom-rule"
                  rows={2}
                  value={customObjective}
                  onChange={(e) => setCustomObjective(e.target.value)}
                  placeholder="e.g. animals, or hardcover + bedtime stories"
                  className="w-full p-3.5 rounded-xl bg-surface-subtle border border-edge/60 text-base sm:text-sm text-ink placeholder:text-ink-muted resize-none focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>

              {topLibraryTags.length > 0 && (
                <div className="pt-4 border-t border-edge-subtle space-y-2">
                  <p className="font-semibold text-ink">Pick Topics from Your Library</p>
                  <div className="flex flex-wrap gap-1.5">
                    {topLibraryTags.map((tag) => {
                      const active = selectedTagList.includes(tag.slug);
                      return (
                        <button
                          key={tag.slug}
                          type="button"
                          onClick={() => toggleSuggestedTag(tag.slug)}
                          aria-pressed={active}
                          className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-primary text-primary-fg'
                              : 'bg-surface-subtle hover:bg-surface-elevated text-ink'
                          }`}
                        >
                          {tag.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="wizard-custom-tags"
                  className="block font-semibold text-ink-secondary mb-1.5"
                >
                  Additional Topics (comma-separated)
                </label>
                <input
                  id="wizard-custom-tags"
                  type="text"
                  value={customTags}
                  onChange={(e) => setCustomTags(e.target.value)}
                  placeholder="animals, space, seasons"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          )}

          {/* BRANCH B · STEP 3: Custom Rules & Book Limit */}
          {step === 'custom-rules' && (
            <div className="space-y-5 text-xs">
              {customMatchPreview && (
                <div className="pb-4 border-b border-edge-subtle space-y-1">
                  <p className="font-semibold text-ink">
                    {customMatchPreview.hasExplicitCriteria
                      ? `${customMatchPreview.matchedCandidates.length} matching ${
                          customMatchPreview.matchedCandidates.length === 1 ? 'book' : 'books'
                        } found in your library`
                      : `${rotatableLibraryCount} eligible books available in your library`}
                  </p>
                  <p className="text-[11px] text-ink-secondary leading-relaxed">
                    {customMatchPreview.hasExplicitCriteria
                      ? 'Next, you’ll review exact matches only — unrelated books won’t be added automatically.'
                      : 'Add a topic or objective on the previous step to narrow this shelf.'}
                  </p>
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p id="wizard-custom-limit-label" className="font-semibold text-ink">
                      Book limit
                    </p>
                    <p className="text-[11px] text-ink-secondary">
                      {customUseLimit
                        ? `Pre-select up to ${customBookCount} matching books`
                        : `Pre-select all matching books (up to ${Math.min(20, rotatableLibraryCount || 6)})`}
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={customUseLimit}
                    onChange={() => setCustomUseLimit((prev) => !prev)}
                    ariaLabelledBy="wizard-custom-limit-label"
                  />
                </div>

                {customUseLimit && (
                  <div>
                    <label
                      htmlFor="wizard-custom-book-count"
                      className="block font-semibold text-ink-secondary mb-1"
                    >
                      Target Number of Books
                    </label>
                    <input
                      id="wizard-custom-book-count"
                      type="number"
                      min={1}
                      max={20}
                      value={customBookCount}
                      onChange={(e) => setCustomBookCount(Number(e.target.value))}
                      className={NUMBER_INPUT_CLASS}
                    />
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-edge-subtle grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="wizard-custom-swap-days"
                    className="block font-semibold text-ink-secondary mb-1"
                  >
                    Swap Cycle (Days)
                  </label>
                  <input
                    id="wizard-custom-swap-days"
                    type="number"
                    min={1}
                    max={90}
                    value={customSwapDays}
                    onChange={(e) => setCustomSwapDays(Number(e.target.value))}
                    className={NUMBER_INPUT_CLASS}
                  />
                  <p className="text-[11px] text-ink-secondary mt-1">
                    Days before the shelf refreshes.
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="wizard-custom-cooldown-days"
                    className="block font-semibold text-ink-secondary mb-1"
                  >
                    Cooldown (Days)
                  </label>
                  <input
                    id="wizard-custom-cooldown-days"
                    type="number"
                    min={0}
                    max={90}
                    value={customCooldownDays}
                    onChange={(e) => setCustomCooldownDays(Number(e.target.value))}
                    className={NUMBER_INPUT_CLASS}
                  />
                  <p className="text-[11px] text-ink-secondary mt-1">
                    Rest before a book repeats.
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-edge-subtle flex items-center justify-between gap-3">
                <div>
                  <p id="wizard-custom-variety-label" className="font-semibold text-ink">
                    Enforce author &amp; topic variety mix
                  </p>
                  <p className="text-[11px] text-ink-secondary">
                    Spread picks across different authors and themes
                  </p>
                </div>
                <ToggleSwitch
                  checked={customVarietyMix}
                  onChange={() => setCustomVarietyMix((prev) => !prev)}
                  ariaLabelledBy="wizard-custom-variety-label"
                />
              </div>

              <div className="pt-4 border-t border-edge-subtle">
                <ShelfStatusControl value={targetStatus} onChange={setTargetStatus} />
              </div>
            </div>
          )}

          {/* BRANCH B · STEP 4: Review Custom Rule Matches */}
          {step === 'custom-review' &&
            (customMatchPreview ? (
              <RotationMatchReviewPanel
                title={customTitle.trim() || `${activeProfile?.name || 'Custom'}’s Custom Rotation`}
                ruleSummary={customRuleSummary}
                hasExplicitCriteria={customMatchPreview.hasExplicitCriteria}
                targetCount={customUseLimit ? customMatchPreview.requestedCount : null}
                matchedRows={customMatchPreview.matchedCandidates.map((entry) => ({
                  book: entry.book,
                  matchLabel: entry.ruleMatchReasons[0] || entry.matchedReasons[0],
                  inCooldown: entry.inCooldown,
                }))}
                otherBooks={customMatchPreview.otherCandidates.map((entry) => entry.book)}
                selectedIds={selectedCustomBookIds}
                activeProfileId={activeProfile?.id}
                onToggleBook={(id) => toggleSetId(setSelectedCustomBookIds, id)}
                onSelectAllMatches={() =>
                  setSelectedCustomBookIds(
                    new Set(customMatchPreview.matchedCandidates.map((c) => c.book.id))
                  )
                }
                onClearSelection={() => setSelectedCustomBookIds(new Set())}
              />
            ) : (
              <div className="py-10 text-center space-y-1.5">
                <p className="text-sm font-semibold text-ink">Add a reader profile first</p>
                <p className="text-xs text-ink-secondary">
                  Create a reader profile so rotations can match books from your library.
                </p>
              </div>
            ))}

          {/* BRANCH C · STEP 2: AI Prompt */}
          {step === 'ai-prompt' && (
            <div className="space-y-5 text-xs">
              <div>
                <label
                  htmlFor="wizard-ai-objective"
                  className="block font-semibold text-ink mb-1.5"
                >
                  What kind of rotation are you looking for?
                </label>
                <textarea
                  id="wizard-ai-objective"
                  rows={3}
                  value={aiObjective}
                  onChange={(e) => setAiObjective(e.target.value)}
                  placeholder="Describe themes, reading mood, or favorite topics..."
                  className="w-full p-3.5 rounded-xl bg-surface-subtle border border-edge/60 text-base sm:text-sm text-ink placeholder:text-ink-muted resize-none focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-ink-secondary">Quick Ideas</p>
                <div className="flex flex-wrap gap-1.5">
                  {AI_STARTER_PROMPTS.map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => setAiObjective(idea)}
                      className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                        aiObjective === idea
                          ? 'bg-primary text-primary-fg'
                          : 'bg-surface-subtle hover:bg-surface-elevated text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-edge-subtle space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p id="wizard-ai-limit-label" className="font-semibold text-ink">
                      Book limit
                    </p>
                    <p className="text-[11px] text-ink-secondary">
                      Maximum matching titles for the assistant to suggest
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={aiUseLimit}
                    onChange={() => setAiUseLimit((prev) => !prev)}
                    ariaLabelledBy="wizard-ai-limit-label"
                  />
                </div>

                {aiUseLimit && (
                  <select
                    value={aiBookCount}
                    onChange={(e) => setAiBookCount(Number(e.target.value))}
                    className={INPUT_CLASS}
                  >
                    {[3, 4, 5, 6, 7, 8, 10].map((n) => (
                      <option key={n} value={n}>
                        Up to {n} books
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="pt-4 border-t border-edge-subtle">
                <ShelfStatusControl value={targetStatus} onChange={setTargetStatus} />
              </div>
            </div>
          )}

          {/* BRANCH C · STEP 3: Review AI Picks */}
          {step === 'ai-review' && (
            <div className="space-y-4 text-xs">
              {isCurating ? (
                <div className="space-y-3 py-2">
                  <p className="text-xs font-semibold text-ink">
                    Reading your library and finding relevant matches for{' '}
                    {activeProfile?.name || 'your reader'}…
                  </p>
                  <AiListSkeleton rows={Math.min(Math.max(aiBookCount, 3), 5)} />
                </div>
              ) : curatorPlan ? (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="wizard-ai-title"
                      className="block font-semibold text-ink mb-1.5"
                    >
                      Rotation Name
                    </label>
                    <input
                      id="wizard-ai-title"
                      type="text"
                      value={aiTitle}
                      onChange={(e) => setAiTitle(e.target.value)}
                      placeholder={curatorPlan.themeTitle || 'AI Curated Shelf'}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <RotationMatchReviewPanel
                    title={aiTitle.trim() || curatorPlan.themeTitle || 'AI Curated Shelf'}
                    ruleSummary={aiObjective.trim()}
                    extraNote={curatorPlan.curatorNote}
                    hasExplicitCriteria
                    targetCount={aiUseLimit ? aiBookCount : null}
                    matchedRows={aiMatchedRows}
                    otherBooks={aiOtherBooks}
                    selectedIds={selectedAiBookIds}
                    activeProfileId={activeProfile?.id}
                    onToggleBook={(id) => toggleSetId(setSelectedAiBookIds, id)}
                    onSelectAllMatches={() =>
                      setSelectedAiBookIds(new Set(aiMatchedRows.map((r) => r.book.id)))
                    }
                    onClearSelection={() => setSelectedAiBookIds(new Set())}
                  />
                </div>
              ) : (
                <div className="py-8 text-center space-y-3">
                  <p className="text-xs text-ink-secondary">
                    Go back to adjust your prompt or retry generating picks.
                  </p>
                  <button
                    type="button"
                    onClick={runAiCuration}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-primary text-primary-fg text-xs font-semibold cursor-pointer"
                  >
                    Try Again
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pinned Footer: Always Cancel / Back + Continue / Create */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-edge-subtle bg-surface shrink-0 flex items-center gap-3">
          <button
            type="button"
            onClick={step === 'method' ? onClose : handleBack}
            className="min-h-[44px] flex-1 px-4 py-2 rounded-xl bg-surface-subtle hover:bg-surface-elevated text-ink font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
          >
            {step === 'method' ? 'Cancel' : 'Back'}
          </button>
          <button
            type="button"
            disabled={continueDisabled}
            onClick={handleContinue}
            className="min-h-[44px] flex-[1.55] px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-fg font-semibold text-sm whitespace-nowrap shadow-xs transition-colors cursor-pointer"
          >
            {continueLabel}
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
