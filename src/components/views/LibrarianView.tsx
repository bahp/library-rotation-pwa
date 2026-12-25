import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import { BookCover } from '../common/BookCover.js';
import { FoundBookSheet } from '../modals/FoundBookSheet.js';
import type { FoundBookIntakeOptions } from '../modals/FoundBookSheet.js';
import { BunkoIllustration } from '../librarian/BunkoIllustration.js';
import {
  LibrarianMessageCard,
  LibrarianStepsAccordion,
} from '../librarian/LibrarianMessageCard.js';
import {
  LibrarianHistoryDrawer,
  LibrarianMemorySheet,
  MeetBunkoModal,
} from '../librarian/LibrarianDrawers.js';
import { LibrarianMobileSidebar } from '../librarian/LibrarianMobileSidebar.js';
import { LibrarianBookPickerSheet } from '../librarian/LibrarianBookPickerSheet.js';
import {
  buildForgottenShelf,
  computeBunkoDiscoveries,
  createEmptyLibrarianMemory,
  runLibrarianTurn,
} from '../../features/librarian/librarian-engine.js';
import {
  checkServerLlmStatus,
  resolveLlmAgentStatus,
} from '../../features/llm/llm-client.js';
import {
  createId,
  getBookSeriesName,
  getBookSummaryPitch,
  getBookSynopsis,
  getBookTagSlugs,
  getEffectiveProfileAge,
  normalizeBookTags,
  normalizeCollectionStatus,
} from '../../types/models.js';
import type {
  Book,
  LibrarianBookPick,
  LibrarianConversation,
  LibrarianFocusedBook,
  LibrarianMessage,
  LibrarianProgressStep,
} from '../../types/models.js';
import type { BookCandidate } from '../../features/catalog/normalizer.js';
import { catalogBookRecordToBook } from '../../features/catalog/catalog-loader.js';

type PrimarySectionKey =
  | 'find'
  | 'discover'
  | 'explore'
  | 'rotation'
  | 'taste'
  | 'wishlist';

interface SubMenuOption {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  intent: string;
  prompt: string;
  needsSeedBook?: boolean;
  needsTwoBooks?: boolean;
}

const SUBMENU_CONFIG: Record<
  PrimarySectionKey,
  {
    headline: string;
    categoryLabel: string;
    options: SubMenuOption[];
  }
> = {
  find: {
    headline: 'What are we looking for?',
    categoryLabel: 'Find Books',
    options: [
      {
        id: 'find-subject',
        title: 'Search by title, author or subject',
        subtitle: 'Find books in your library on any topic.',
        icon: 'search',
        intent: 'find-search',
        prompt: 'Search by title, author or subject',
      },
      {
        id: 'find-mood',
        title: 'Search by mood or setting',
        subtitle: 'Cozy bedtime, curious nature, adventure, or calm.',
        icon: 'moon',
        intent: 'find-mood',
        prompt: 'Search by mood or setting',
      },
      {
        id: 'find-author',
        title: 'Other books by an author',
        subtitle: 'Explore titles by a writer already on your shelf.',
        icon: 'bookOpen',
        intent: 'find-author',
        prompt: 'Other books by an author',
      },
      {
        id: 'find-compare',
        title: 'Compare two books',
        subtitle: 'Put two titles side by side by age, stage & themes.',
        icon: 'scale',
        intent: 'compare-books',
        prompt: 'Compare two books from my library',
        needsTwoBooks: true,
      },
    ],
  },
  discover: {
    headline: 'What are you in the mood for?',
    categoryLabel: 'Discover & Recommend',
    options: [
      {
        id: 'disc-surprise',
        title: 'Surprise me',
        subtitle: 'Find something unexpected.',
        icon: 'sparkles',
        intent: 'discover-surprise',
        prompt: 'Surprise me with something from my shelves',
      },
      {
        id: 'disc-similar',
        title: 'Similar to a favourite',
        subtitle: 'Books with the same vibe.',
        icon: 'bookOpen',
        intent: 'discover-similar',
        prompt: 'Find books similar to a favourite',
        needsSeedBook: true,
      },
      {
        id: 'disc-different',
        title: 'Something different',
        subtitle: 'Step outside your comfort zone.',
        icon: 'compass',
        intent: 'discover-different',
        prompt: 'Recommend something outside my usual preferences',
      },
      {
        id: 'disc-gems',
        title: 'Hidden gems',
        subtitle: 'Discover overlooked treasures.',
        icon: 'eye',
        intent: 'discover-hidden-gems',
        prompt: 'Find hidden gems in my collection',
      },
      {
        id: 'disc-new-authors',
        title: 'New authors & genres',
        subtitle: 'Fresh voices to explore next.',
        icon: 'wand',
        intent: 'discover-new-authors',
        prompt: 'Suggest new authors and genres to explore',
      },
    ],
  },
  explore: {
    headline: 'Explore your shelves',
    categoryLabel: 'Explore My Library',
    options: [
      {
        id: 'exp-unread',
        title: 'Show unread books',
        subtitle: 'Stories waiting for their first read together.',
        icon: 'book',
        intent: 'explore-unread',
        prompt: 'Show unread books in my library',
      },
      {
        id: 'exp-forgotten',
        title: 'The forgotten shelf',
        subtitle: 'Books resting longest off-shelf or never rotated.',
        icon: 'clock',
        intent: 'explore-forgotten',
        prompt: 'Show forgotten or neglected books on my shelves',
      },
      {
        id: 'exp-composition',
        title: 'Collection patterns & gaps',
        subtitle: 'Analyse formats, favourite themes, and room to grow.',
        icon: 'layers',
        intent: 'explore-composition',
        prompt: 'Analyse the composition and gaps in my collection',
      },
      {
        id: 'exp-browse',
        title: 'Browse by genre or theme',
        subtitle: 'Wander through the strongest themes on your shelves.',
        icon: 'tag',
        intent: 'explore-browse',
        prompt: 'Explore my library by theme',
      },
    ],
  },
  rotation: {
    headline: 'Shape a new rotation',
    categoryLabel: 'Rotations & Curation',
    options: [
      {
        id: 'rot-new',
        title: 'Create a balanced rotation',
        subtitle: 'Curate a fresh mix ready to review and add.',
        icon: 'rotations',
        intent: 'rotation-create',
        prompt: 'Create a balanced new book rotation',
      },
      {
        id: 'rot-seasonal',
        title: 'Monthly or seasonal rotation',
        subtitle: 'Books tuned to the current season and rhythm.',
        icon: 'leaf',
        intent: 'rotation-seasonal',
        prompt: 'Suggest a seasonal book rotation',
      },
      {
        id: 'rot-comeback',
        title: 'Bring back rested books',
        subtitle: 'Rotate in neglected gems from the back of the box.',
        icon: 'refresh',
        intent: 'rotation-comeback',
        prompt: 'Suggest books to bring back into rotation',
      },
      {
        id: 'rot-refresh',
        title: 'Refresh current shelf',
        subtitle: 'Fresh off-shelf picks that avoid your active rotation.',
        icon: 'shuffle',
        intent: 'rotation-refresh',
        prompt: 'Refresh my existing rotation with new picks',
      },
    ],
  },
  taste: {
    headline: 'Understand your reading taste',
    categoryLabel: 'Reading Taste',
    options: [
      {
        id: 'taste-analyze',
        title: 'Analyse reading preferences',
        subtitle: 'See patterns across loved & top-rated books.',
        icon: 'heart',
        intent: 'taste-analyze',
        prompt: 'Analyse my reading preferences and patterns',
      },
      {
        id: 'taste-path',
        title: 'Build a reading path',
        subtitle: 'An ordered 3–4 book journey on any theme.',
        icon: 'footprints',
        intent: 'reading-path',
        prompt: 'Build a gentle reading path from my books',
      },
      {
        id: 'taste-pairing',
        title: 'Unexpected pairing',
        subtitle: 'Two contrasting books joined by a surprising thread.',
        icon: 'sparkles',
        intent: 'unexpected-pairing',
        prompt: 'Give me an unexpected pairing from my library',
      },
      {
        id: 'taste-stretch',
        title: 'Stretch outside comfort zone',
        subtitle: 'Gentle new directions beyond usual favourites.',
        icon: 'compass',
        intent: 'taste-stretch',
        prompt: 'Recommend books outside my comfort zone',
      },
    ],
  },
  wishlist: {
    headline: 'Build your collection',
    categoryLabel: 'Wishlist & Collection',
    options: [
      {
        id: 'wl-ideas',
        title: 'Find books for my wishlist',
        subtitle: 'Thoughtful additions tailored to your reader.',
        icon: 'wishlist',
        intent: 'wishlist-ideas',
        prompt: 'Find books to add to my wishlist',
      },
      {
        id: 'wl-from',
        title: 'Recommend from my wishlist',
        subtitle: 'Books inspired by what is already saved there.',
        icon: 'bookmark',
        intent: 'wishlist-from-wishlist',
        prompt: 'Recommend books based on my existing wishlist',
      },
      {
        id: 'wl-series',
        title: 'Find missing series books',
        subtitle: 'Check owned series for other volumes to collect.',
        icon: 'list',
        intent: 'wishlist-series-missing',
        prompt: 'Find missing books in my series',
      },
      {
        id: 'wl-complement',
        title: 'Complement my collection',
        subtitle: 'Fill developmental, format, or theme gaps.',
        icon: 'layers',
        intent: 'wishlist-complement',
        prompt: 'Suggest books that complement my existing collection',
      },
    ],
  },
};

function pickToCandidate(pick: LibrarianBookPick): BookCandidate {
  if (pick.candidate) {
    return {
      candidateKey: pick.candidate.candidateKey || pick.key,
      isbn13: pick.candidate.isbn13 || '',
      title: pick.candidate.title || pick.title,
      authors: pick.candidate.authors || pick.authors || ['Unknown Author'],
      coverUrl: pick.candidate.coverUrl || pick.coverUrl,
      spineColor: pick.candidate.spineColor || pick.spineColor || 'teal',
      format: pick.candidate.format || (pick.format as Book['format']) || 'hardcover',
      readingStage:
        pick.candidate.readingStage ||
        (pick.readingStage as Book['readingStage']) ||
        'picture-book',
      ageMin: pick.candidate.ageMin ?? pick.ageMin,
      ageMax: pick.candidate.ageMax ?? pick.ageMax,
      pageCount: pick.candidate.pageCount ?? pick.pageCount,
      publishedYear: pick.candidate.publishedYear ?? pick.publishedYear,
      tags: normalizeBookTags(pick.candidate.tags || pick.tags || [], { defaultSource: 'gemini' }),
      subjects: Array.isArray(pick.candidate.subjects) ? pick.candidate.subjects : [],
      synopsis: pick.candidate.synopsis || pick.whyText,
      sources: pick.candidate.sources || [
        { provider: 'ai:bunko', fetchedAt: new Date().toISOString() },
      ],
    };
  }
  return {
    candidateKey: pick.key,
    isbn13: '',
    title: pick.title,
    authors: pick.authors || ['Unknown Author'],
    coverUrl: pick.coverUrl,
    spineColor: pick.spineColor || 'teal',
    format: (pick.format as Book['format']) || 'hardcover',
    readingStage: (pick.readingStage as Book['readingStage']) || 'picture-book',
    ageMin: pick.ageMin,
    ageMax: pick.ageMax,
    pageCount: pick.pageCount,
    publishedYear: pick.publishedYear,
    tags: normalizeBookTags(pick.tags || [], { defaultSource: 'gemini' }),
    subjects: [],
    synopsis: pick.whyText,
    sources: [{ provider: 'ai:bunko', fetchedAt: new Date().toISOString() }],
  };
}

function pickToFocusedBook(
  pick: LibrarianBookPick,
  existing?: Book
): LibrarianFocusedBook {
  const source = existing || pick;
  const pitch = existing
    ? getBookSummaryPitch(existing)
    : pick.candidate
      ? getBookSummaryPitch(pick.candidate)
      : '';
  const synopsis = existing
    ? getBookSynopsis(existing)
    : pick.candidate
      ? getBookSynopsis(pick.candidate)
      : '';
  return {
    key: pick.key,
    ...(existing?.id || pick.bookId ? { bookId: existing?.id || pick.bookId } : {}),
    title: source.title || pick.title,
    authors:
      Array.isArray(source.authors) && source.authors.length > 0
        ? source.authors
        : ['Unknown Author'],
    ...(source.coverUrl ? { coverUrl: source.coverUrl } : {}),
    ...(existing?.isbn13 || pick.candidate?.isbn13
      ? { isbn13: existing?.isbn13 || pick.candidate?.isbn13 }
      : {}),
    ...(typeof source.ageMin === 'number' ? { ageMin: source.ageMin } : {}),
    ...(typeof source.ageMax === 'number' ? { ageMax: source.ageMax } : {}),
    ...(source.readingStage ? { readingStage: source.readingStage } : {}),
    ...(source.format ? { format: source.format } : {}),
    tags: existing ? getBookTagSlugs(existing) : pick.tags || [],
    ...(getBookSeriesName(existing || pick)
      ? { seriesName: getBookSeriesName(existing || pick) }
      : {}),
    ...(pitch ? { summaryPitch: pitch } : {}),
    ...(synopsis ? { synopsis } : {}),
    ...(typeof source.publishedYear === 'number' ? { publishedYear: source.publishedYear } : {}),
    ...(typeof source.pageCount === 'number' ? { pageCount: source.pageCount } : {}),
    ...(typeof existing?.averageRating === 'number'
      ? { averageRating: existing.averageRating }
      : typeof pick.candidate?.averageRating === 'number'
        ? { averageRating: pick.candidate.averageRating }
        : {}),
    ...(typeof existing?.ratingsCount === 'number'
      ? { ratingsCount: existing.ratingsCount }
      : typeof pick.candidate?.ratingsCount === 'number'
        ? { ratingsCount: pick.candidate.ratingsCount }
        : {}),
    matchSource: pick.matchSource,
  };
}

const LIBRARIAN_GEMINI_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon' },
] as const;

const LANDING_ACTION_CARDS: Array<{
  section: PrimarySectionKey;
  title: string;
  subtitle: string;
  icon: string;
  iconClass: string;
}> = [
  {
    section: 'find',
    title: 'Find a book',
    subtitle: 'Search by title, mood or author',
    icon: 'search',
    iconClass: 'text-ink-secondary',
  },
  {
    section: 'discover',
    title: 'Discover something',
    subtitle: 'Surprises, gems & similar reads',
    icon: 'sparkles',
    iconClass: 'text-primary',
  },
  {
    section: 'explore',
    title: 'Explore my library',
    subtitle: 'Unread, forgotten & patterns',
    icon: 'library',
    iconClass: 'text-ink-secondary',
  },
  {
    section: 'rotation',
    title: 'Create a rotation',
    subtitle: 'Balanced or seasonal shelves',
    icon: 'rotations',
    iconClass: 'text-ink-secondary',
  },
  {
    section: 'taste',
    title: 'Reading taste',
    subtitle: 'Patterns, paths & pairings',
    icon: 'heart',
    iconClass: 'text-primary',
  },
  {
    section: 'wishlist',
    title: 'Wishlist & series',
    subtitle: 'Missing volumes & collection gaps',
    icon: 'wishlist',
    iconClass: 'text-accent',
  },
];

export const LibrarianView: React.FC = () => {
  const {
    state,
    store,
    activeProfile,
    catalogBooks,
    catalogService,
    pwaStatus,
    routeParams,
    navigate,
    goBackOrNavigate,
    setInspectedBookId,
    openManualAddModal,
  } = useApp();

  const profileId = activeProfile?.id || state.activeProfileId || 'default';
  const coverAspectRatio = state.settings?.coverAspectRatio || 'square';

  const profileMemory = useMemo(() => {
    const existing = state.librarianMemoryByProfile?.[profileId];
    return existing || createEmptyLibrarianMemory(profileId);
  }, [state.librarianMemoryByProfile, profileId]);

  const savedConversations = useMemo(() => {
    const map = state.librarianConversationsByProfile || {};
    return Array.isArray(map[profileId]) ? map[profileId] : [];
  }, [state.librarianConversationsByProfile, profileId]);

  const booksById = useMemo(
    () => new Map(state.books.map((b) => [b.id, b])),
    [state.books]
  );

  // View state
  const [mode, setMode] = useState<'landing' | 'submenu' | 'chat'>('landing');
  const [activeSubmenu, setActiveSubmenu] = useState<PrimarySectionKey>('discover');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [draftMessages, setDraftMessages] = useState<LibrarianMessage[]>([]);
  const [focusedBook, setFocusedBook] = useState<LibrarianFocusedBook | null>(null);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [thinkingSteps, setThinkingSteps] = useState<LibrarianProgressStep[]>([]);
  const [discoveriesSalt, setDiscoveriesSalt] = useState(0);
  const [serverLlmStatus, setServerLlmStatus] = useState<{
    serverKeyConfigured?: boolean;
    model?: string;
    activeModel?: string;
  } | null>(null);
  const [isAttachmentMenuOpen, setIsAttachmentMenuOpen] = useState(false);
  const [isBookPickerOpen, setIsBookPickerOpen] = useState(false);
  const [typingMessageId, setTypingMessageId] = useState<string | null>(null);
  const [showSuggestionsBar, setShowSuggestionsBar] = useState(false);
  const [isMultilineComposer, setIsMultilineComposer] = useState(false);
  const [isInsightsOpen, setIsInsightsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const isClosingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const closeSafetyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (closeSafetyTimerRef.current !== null) {
        window.clearTimeout(closeSafetyTimerRef.current);
        closeSafetyTimerRef.current = null;
      }
    };
  }, []);

  const handleCloseLibrarian = () => {
    if (isClosingRef.current) return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (!isMobile || prefersReducedMotion) {
      goBackOrNavigate('home');
      return;
    }

    isClosingRef.current = true;
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      goBackOrNavigate('home');
    }, 220);
    closeSafetyTimerRef.current = window.setTimeout(() => {
      closeSafetyTimerRef.current = null;
      isClosingRef.current = false;
      setIsClosing(false);
    }, 650);
  };

  // Inline pickers inside submenu
  const [pickerMode, setPickerMode] = useState<'none' | 'seed-similar' | 'compare-two'>('none');
  const [compareSelection, setCompareSelection] = useState<string[]>([]);
  const prevModeRef = useRef<'landing' | 'submenu' | 'chat'>(mode);
  const skipNextModeAnimRef = useRef(false);
  const [modeAnimClass, setModeAnimClass] = useState<string>('');
  const prevPickerRef = useRef<'none' | 'seed-similar' | 'compare-two'>(pickerMode);
  const [pickerAnimClass, setPickerAnimClass] = useState<string>('');

  useEffect(() => {
    const prev = prevModeRef.current;
    if (prev !== mode) {
      if (skipNextModeAnimRef.current) {
        skipNextModeAnimRef.current = false;
        setModeAnimClass('');
      } else {
        const rank: Record<'landing' | 'submenu' | 'chat', number> = {
          landing: 0,
          submenu: 1,
          chat: 2,
        };
        setModeAnimClass(rank[mode] >= rank[prev] ? 'animate-slide-in-right' : 'animate-slide-in-left');
      }
      prevModeRef.current = mode;
    }
  }, [mode]);

  useEffect(() => {
    const prev = prevPickerRef.current;
    if (prev !== pickerMode) {
      if (pickerMode !== 'none' && prev === 'none') {
        setPickerAnimClass('animate-slide-in-right');
      } else if (pickerMode === 'none' && prev !== 'none') {
        setPickerAnimClass('animate-slide-in-left');
      } else {
        setPickerAnimClass('animate-slide-in-right');
      }
      prevPickerRef.current = pickerMode;
    }
  }, [pickerMode]);

  useEffect(() => {
    if (!pwaStatus.isOnline) return;
    let cancelled = false;
    checkServerLlmStatus()
      .then((res) => {
        if (!cancelled && res) setServerLlmStatus(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [state.settings?.llmProvider, pwaStatus.isOnline]);

  const llmAgentStatus = useMemo(
    () => resolveLlmAgentStatus(state.settings, serverLlmStatus),
    [state.settings, serverLlmStatus]
  );

  // Drawers & Modals
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isAgentMenuOpen, setIsAgentMenuOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isMemoryOpen, setIsMemoryOpen] = useState(false);
  const [isMeetBunkoOpen, setIsMeetBunkoOpen] = useState(false);
  const [inspectedPickCandidate, setInspectedPickCandidate] = useState<BookCandidate | null>(null);

  const threadEndRef = useRef<HTMLDivElement>(null);
  const threadScrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const attachmentMenuContainerRef = useRef<HTMLDivElement>(null);
  const mobileAgentMenuRef = useRef<HTMLDivElement>(null);
  const desktopAgentMenuRef = useRef<HTMLDivElement>(null);
  const suggestionsHoverTimeoutRef = useRef<number | null>(null);

  const openSuggestions = () => {
    if (suggestionsHoverTimeoutRef.current !== null) {
      window.clearTimeout(suggestionsHoverTimeoutRef.current);
      suggestionsHoverTimeoutRef.current = null;
    }
    setIsAttachmentMenuOpen(false);
    setShowSuggestionsBar(true);
  };

  const scheduleCloseSuggestions = () => {
    if (suggestionsHoverTimeoutRef.current !== null) {
      window.clearTimeout(suggestionsHoverTimeoutRef.current);
    }
    suggestionsHoverTimeoutRef.current = window.setTimeout(() => {
      setShowSuggestionsBar(false);
      suggestionsHoverTimeoutRef.current = null;
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (suggestionsHoverTimeoutRef.current !== null) {
        window.clearTimeout(suggestionsHoverTimeoutRef.current);
      }
    };
  }, []);

  // Active conversation messages synced from store or draft
  const activeConversation = useMemo(
    () => savedConversations.find((c) => c.id === activeConversationId) || null,
    [savedConversations, activeConversationId]
  );

  useEffect(() => {
    if (activeConversation && draftMessages.length === 0) {
      setDraftMessages(activeConversation.messages);
      if (activeConversation.focusedBook) {
        setFocusedBook(activeConversation.focusedBook);
      }
    }
  }, [activeConversation, draftMessages.length]);

  const messages = draftMessages.length > 0 ? draftMessages : (activeConversation ? activeConversation.messages : []);

  const activeConvStorageKey = `bunko_librarian_active_conv_${profileId}`;
  const persistActiveConversationId = useCallback(
    (id: string | null) => {
      try {
        if (typeof window === 'undefined' || !window.sessionStorage) return;
        if (id) {
          window.sessionStorage.setItem(activeConvStorageKey, id);
        } else {
          window.sessionStorage.removeItem(activeConvStorageKey);
        }
      } catch {
        // Ignore storage quota/privacy mode failures
      }
    },
    [activeConvStorageKey]
  );

  // Reset active thread cleanly only when switching reader profile (never on initial mount / StrictMode remount)
  const prevProfileIdRef = useRef<string>(profileId);
  const appliedRouteBookIdRef = useRef<string>('');
  const restoredSessionConvRef = useRef<string>('');
  useEffect(() => {
    if (prevProfileIdRef.current === profileId) return;
    prevProfileIdRef.current = profileId;
    appliedRouteBookIdRef.current = '';
    restoredSessionConvRef.current = '';
    setActiveConversationId(null);
    setDraftMessages([]);
    setFocusedBook(null);
    setTypingMessageId(null);
    skipNextModeAnimRef.current = true;
    setMode('landing');
    setPickerMode('none');
    setCompareSelection([]);
    setIsAttachmentMenuOpen(false);
    setIsBookPickerOpen(false);
    setShowSuggestionsBar(false);
    setIsMobileSidebarOpen(false);
  }, [profileId]);

  // Restore last active conversation when returning to Librarian without a specific bookId param
  useEffect(() => {
    if (routeParams.get('bookId')?.trim()) return;
    if (activeConversationId || messages.length > 0 || focusedBook) return;
    if (restoredSessionConvRef.current === profileId) return;
    if (savedConversations.length === 0) return;

    let storedId = '';
    try {
      storedId =
        typeof window !== 'undefined' && window.sessionStorage
          ? window.sessionStorage.getItem(activeConvStorageKey) || ''
          : '';
    } catch {
      storedId = '';
    }
    if (!storedId) {
      restoredSessionConvRef.current = profileId;
      return;
    }
    const found = savedConversations.find((c) => c.id === storedId);
    restoredSessionConvRef.current = profileId;
    if (found) {
      setActiveConversationId(found.id);
      setDraftMessages(found.messages);
      setFocusedBook(found.focusedBook || null);
      skipNextModeAnimRef.current = true;
      setMode('chat');
    }
  }, [
    routeParams,
    profileId,
    activeConvStorageKey,
    activeConversationId,
    messages.length,
    focusedBook,
    savedConversations,
  ]);

  // Pre-select a book when arriving from Book Detail ("Ask Librarian")
  useEffect(() => {
    const paramBookId = routeParams.get('bookId')?.trim() || '';
    if (!paramBookId) {
      appliedRouteBookIdRef.current = '';
      return;
    }
    const effectKey = `${profileId}::${paramBookId}`;
    if (appliedRouteBookIdRef.current === effectKey) return;

    const libraryMatch = booksById.get(paramBookId);
    let targetBook: Book | null = libraryMatch || null;
    let matchSource: LibrarianFocusedBook['matchSource'] = libraryMatch
      ? normalizeCollectionStatus(libraryMatch.collectionStatus)
      : 'external';

    if (!targetBook) {
      const cleanKey = paramBookId.replace(/^cat_/, '');
      const catalogMatch = catalogBooks.find(
        (r) =>
          r.id === paramBookId ||
          r.book_key === paramBookId ||
          r.book_key === cleanKey ||
          r.canonical_id === paramBookId ||
          r.canonical_id === cleanKey
      );
      if (catalogMatch) {
        targetBook = catalogBookRecordToBook(catalogMatch) as Book;
        matchSource = 'external';
      }
    }

    if (!targetBook) return;
    appliedRouteBookIdRef.current = effectKey;
    restoredSessionConvRef.current = profileId;

    // Reopen existing conversation for this book if one already exists
    const existingConv = savedConversations.find(
      (c) =>
        c.focusedBook &&
        (c.focusedBook.bookId === targetBook!.id || c.focusedBook.key === targetBook!.id)
    );
    if (existingConv && existingConv.messages.length > 0) {
      setActiveConversationId(existingConv.id);
      persistActiveConversationId(existingConv.id);
      setDraftMessages(existingConv.messages);
      setFocusedBook(existingConv.focusedBook || null);
      setTypingMessageId(null);
      skipNextModeAnimRef.current = true;
      setMode('chat');
      setPickerMode('none');
      setIsAttachmentMenuOpen(false);
      return;
    }

    const pitch = getBookSummaryPitch(targetBook);
    const synopsis = getBookSynopsis(targetBook);
    const seriesName = getBookSeriesName(targetBook);
    const focused: LibrarianFocusedBook = {
      key: targetBook.id,
      ...(libraryMatch ? { bookId: targetBook.id } : {}),
      title: targetBook.title,
      authors:
        Array.isArray(targetBook.authors) && targetBook.authors.length > 0
          ? targetBook.authors
          : ['Unknown Author'],
      ...(targetBook.coverUrl ? { coverUrl: targetBook.coverUrl } : {}),
      ...(targetBook.isbn13 ? { isbn13: targetBook.isbn13 } : {}),
      ...(typeof targetBook.ageMin === 'number' ? { ageMin: targetBook.ageMin } : {}),
      ...(typeof targetBook.ageMax === 'number' ? { ageMax: targetBook.ageMax } : {}),
      ...(targetBook.readingStage ? { readingStage: targetBook.readingStage } : {}),
      ...(targetBook.format ? { format: targetBook.format } : {}),
      tags: getBookTagSlugs(targetBook),
      ...(seriesName ? { seriesName } : {}),
      ...(pitch ? { summaryPitch: pitch } : {}),
      ...(synopsis ? { synopsis } : {}),
      ...(typeof targetBook.publishedYear === 'number'
        ? { publishedYear: targetBook.publishedYear }
        : {}),
      ...(typeof targetBook.pageCount === 'number' ? { pageCount: targetBook.pageCount } : {}),
      ...(typeof targetBook.averageRating === 'number'
        ? { averageRating: targetBook.averageRating }
        : {}),
      ...(typeof targetBook.ratingsCount === 'number'
        ? { ratingsCount: targetBook.ratingsCount }
        : {}),
      matchSource,
    };

    setActiveConversationId(null);
    persistActiveConversationId(null);
    setDraftMessages([]);
    setFocusedBook(focused);
    setTypingMessageId(null);
    skipNextModeAnimRef.current = true;
    setMode('chat');
    setPickerMode('none');
    setIsAttachmentMenuOpen(false);
    window.setTimeout(() => inputRef.current?.focus(), 60);
  }, [
    routeParams,
    profileId,
    booksById,
    catalogBooks,
    savedConversations,
    persistActiveConversationId,
  ]);

  // Close popovers (+ menu, quick suggestions, agent status menu) on outside click or Escape
  useEffect(() => {
    if (!isAttachmentMenuOpen && !showSuggestionsBar && !isAgentMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const container = attachmentMenuContainerRef.current;
      if (container && !container.contains(event.target as Node)) {
        setIsAttachmentMenuOpen(false);
        setShowSuggestionsBar(false);
      }
      const inMobileAgent = mobileAgentMenuRef.current?.contains(event.target as Node);
      const inDesktopAgent = desktopAgentMenuRef.current?.contains(event.target as Node);
      if (!inMobileAgent && !inDesktopAgent) {
        setIsAgentMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAttachmentMenuOpen(false);
        setShowSuggestionsBar(false);
        setIsAgentMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAttachmentMenuOpen, showSuggestionsBar, isAgentMenuOpen]);

  // Adapt composer between inline (between + and Send) and full-width multi-line above them
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;

    if (!inputText) {
      setIsMultilineComposer(false);
      setShowSuggestionsBar(false);
      el.style.height = '40px';
      el.style.overflowY = 'hidden';
      return;
    }

    if (inputText.includes('\n') && !isMultilineComposer) {
      setIsMultilineComposer(true);
    }

    el.style.height = 'auto';
    const scrollH = el.scrollHeight;
    if (!isMultilineComposer && scrollH > 44) {
      setIsMultilineComposer(true);
    }

    const maxHeight = 148;
    const minHeight = isMultilineComposer ? 42 : 40;
    const nextHeight = Math.min(scrollH, maxHeight);
    el.style.height = `${Math.max(minHeight, nextHeight)}px`;
    el.style.overflowY = scrollH > maxHeight ? 'auto' : 'hidden';
  }, [inputText, isMultilineComposer]);

  useEffect(() => {
    if (mode === 'chat') {
      const scroller = threadScrollRef.current;
      if (scroller) {
        scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
      }
    }
  }, [messages.length, isThinking, mode]);

  // Companion Rail Data (Desktop lg+) — only computed when the insights rail is open
  const bunkoDiscoveries = useMemo(
    () =>
      isInsightsOpen
        ? computeBunkoDiscoveries({
            books: state.books,
            rotations: state.rotations,
            profile: activeProfile,
            memory: profileMemory,
            salt: discoveriesSalt > 0 ? `refresh:${discoveriesSalt}` : '',
            limit: 3,
          })
        : [],
    [isInsightsOpen, state.books, state.rotations, activeProfile, profileMemory, discoveriesSalt]
  );

  const forgottenShelf = useMemo(
    () =>
      isInsightsOpen
        ? buildForgottenShelf({
            books: state.books,
            rotations: state.rotations,
            profile: activeProfile,
            memory: profileMemory,
            staleBookDays: state.settings?.staleBookDays ?? 10,
            limit: 3,
          })
        : [],
    [
      isInsightsOpen,
      state.books,
      state.rotations,
      activeProfile,
      profileMemory,
      state.settings?.staleBookDays,
    ]
  );

  const ownedBooks = useMemo(
    () =>
      state.books.filter((b) => {
        const st = normalizeCollectionStatus(b.collectionStatus);
        return st === 'owned' || st === 'library';
      }),
    [state.books]
  );

  const favoriteOrOwnedForPicker = useMemo(() => {
    const favs = ownedBooks.filter((b) => b.loved);
    const rest = ownedBooks.filter((b) => !b.loved);
    return [...favs, ...rest].slice(0, 10);
  }, [ownedBooks]);

  // Contextual follow-up suggestion chips above bottom composer
  const focusedBookStarterPrompts = useMemo(() => {
    if (!focusedBook) return [];
    const readerAgeNum = activeProfile ? getEffectiveProfileAge(activeProfile) : null;
    const ageFitPrompt = activeProfile
      ? `Will my ${readerAgeNum}yo (${activeProfile.name}) like "${focusedBook.title}"?`
      : `Will a 2–4 year old like "${focusedBook.title}"?`;
    return [
      'What is it about?',
      'Provide me some reviews?',
      ageFitPrompt,
      'Find books like this',
    ];
  }, [focusedBook, activeProfile]);

  const contextualSuggestions = useMemo(() => {
    if (focusedBook && focusedBookStarterPrompts.length > 0) {
      return focusedBookStarterPrompts;
    }
    if (mode === 'chat' && messages.length > 0) {
      const lastBunko = [...messages].reverse().find((m) => m.role === 'bunko');
      if (lastBunko?.followUpSuggestions && lastBunko.followUpSuggestions.length > 0) {
        return lastBunko.followUpSuggestions;
      }
      return ['Something like that!', 'Create a rotation', 'Unexpected pairing'];
    }
    if (mode === 'submenu') {
      return SUBMENU_CONFIG[activeSubmenu].options.slice(0, 3).map((o) => o.title);
    }
    return [
      'What should we read tonight?',
      'Show unread books',
      'Unexpected pairing',
      'Find missing series books',
    ];
  }, [focusedBook, activeProfile, mode, messages, activeSubmenu]);

  // Dynamic edge fade mask for the suggestion pills strip (left fade only appears once scrolled right)
  const suggestionsScrollRef = useRef<HTMLDivElement | null>(null);
  const suggestionsRafRef = useRef<number | null>(null);
  const [suggestionScrollEdges, setSuggestionScrollEdges] = useState<{
    left: boolean;
    right: boolean;
  }>({ left: false, right: false });

  const updateSuggestionScrollEdges = useCallback(() => {
    const el = suggestionsScrollRef.current;
    if (!el) {
      setSuggestionScrollEdges((prev) =>
        prev.left || prev.right ? { left: false, right: false } : prev
      );
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 4;
    const right = maxScroll > 4 && el.scrollLeft < maxScroll - 4;
    setSuggestionScrollEdges((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    );
  }, []);

  const handleSuggestionsScroll = useCallback(() => {
    if (suggestionsRafRef.current !== null) return;
    suggestionsRafRef.current = window.requestAnimationFrame(() => {
      suggestionsRafRef.current = null;
      updateSuggestionScrollEdges();
    });
  }, [updateSuggestionScrollEdges]);

  useEffect(() => {
    if (inputText) return;
    updateSuggestionScrollEdges();
    const el = suggestionsScrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateSuggestionScrollEdges());
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (suggestionsRafRef.current !== null) {
        window.cancelAnimationFrame(suggestionsRafRef.current);
        suggestionsRafRef.current = null;
      }
    };
  }, [contextualSuggestions, inputText, showSuggestionsBar, updateSuggestionScrollEdges]);

  const suggestionMaskClass =
    suggestionScrollEdges.left && suggestionScrollEdges.right
      ? '[mask-image:linear-gradient(to_right,transparent_0%,black_12%,black_88%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_12%,black_88%,transparent_100%)]'
      : suggestionScrollEdges.left
        ? '[mask-image:linear-gradient(to_right,transparent_0%,black_12%,black_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_12%,black_100%)]'
        : suggestionScrollEdges.right
          ? '[mask-image:linear-gradient(to_right,black_0%,black_88%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,black_0%,black_88%,transparent_100%)]'
          : '[mask-image:none] [-webkit-mask-image:none]';

  const executeTurn = async (params: {
    userText: string;
    intentOverride?: string;
    categoryHint?: string;
    seedBookId?: string;
    focusedBookOverride?: LibrarianFocusedBook | null;
    compareBookIds?: [string, string];
    topicHint?: string;
    startFreshThread?: boolean;
  }) => {
    const cleanPrompt = params.userText.trim();
    if (!cleanPrompt && !params.intentOverride) return;

    const effectiveFocusedBook =
      params.focusedBookOverride !== undefined
        ? params.focusedBookOverride
        : params.startFreshThread
          ? null
          : focusedBook;

    const nowIso = new Date().toISOString();
    const convId =
      params.startFreshThread || !activeConversationId
        ? createId('lconv')
        : activeConversationId;

    const userMsg: LibrarianMessage = {
      id: createId('lmsg'),
      role: 'user',
      text: cleanPrompt,
      createdAt: nowIso,
      intent: params.intentOverride,
      category: params.categoryHint,
    };

    const baseMessages = params.startFreshThread ? [] : messages;
    const optimisticMessages = [...baseMessages, userMsg];

    if (params.startFreshThread && params.focusedBookOverride === undefined) {
      setFocusedBook(null);
    }
    setMode('chat');
    setPickerMode('none');
    setCompareSelection([]);
    setInputText('');
    setDraftMessages(optimisticMessages);
    setActiveConversationId(convId);
    persistActiveConversationId(convId);
    const initialStep: LibrarianProgressStep = {
      phase: 'shelf',
      label: effectiveFocusedBook
        ? `Checking details for "${effectiveFocusedBook.title}"…`
        : 'Scanning household shelves…',
      sourceKind: 'local',
    };
    const recordedSteps: LibrarianProgressStep[] = [initialStep];
    setThinkingSteps([initialStep]);
    setIsThinking(true);

    // Yield one frame so React paints the chat view & thinking animation immediately on tap
    // before synchronous shelf analysis and network calls begin.
    await new Promise<void>((resolve) => {
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 0);
      }
    });

    try {
      const reply = await runLibrarianTurn({
        query: cleanPrompt,
        intentOverride: params.intentOverride,
        categoryHint: params.categoryHint,
        seedBookId: params.seedBookId,
        focusedBook: effectiveFocusedBook,
        compareBookIds: params.compareBookIds,
        topicHint: params.topicHint,
        books: state.books,
        rotations: state.rotations,
        profiles: state.profiles,
        activeProfileId: profileId,
        memory: profileMemory,
        settings: state.settings,
        catalogService,
        catalogBooks,
        isOnline: pwaStatus.isOnline,
        llmAgentStatus,
        discoveriesSalt: discoveriesSalt > 0 ? `refresh:${discoveriesSalt}` : '',
        onProgress: (step: LibrarianProgressStep) => {
          const existingRecordedIdx = recordedSteps.findIndex((p) => p.phase === step.phase);
          if (existingRecordedIdx >= 0) {
            recordedSteps[existingRecordedIdx] = step;
          } else {
            recordedSteps.push(step);
          }
          setThinkingSteps((prev) => {
            const idx = prev.findIndex((p) => p.phase === step.phase);
            if (idx >= 0) {
              if (
                prev[idx].label === step.label &&
                prev[idx].detail === step.detail
              ) {
                return prev;
              }
              const next = [...prev];
              next[idx] = step;
              return next;
            }
            return [...prev, step];
          });
        },
        conversationMessages: optimisticMessages,
      });

      const resolvedProgressTrace =
        Array.isArray(reply.progressTrace) && reply.progressTrace.length > 0
          ? reply.progressTrace
          : recordedSteps;
      const replyWithTrace: LibrarianMessage =
        reply.progressTrace === resolvedProgressTrace
          ? reply
          : { ...reply, progressTrace: resolvedProgressTrace };

      const finalMessages = [...optimisticMessages, replyWithTrace];
      const existingTitle =
        !params.startFreshThread && activeConversation?.title
          ? activeConversation.title
          : effectiveFocusedBook
            ? `About "${effectiveFocusedBook.title}"`.slice(0, 46)
            : cleanPrompt.slice(0, 46);

      const conversationPayload: LibrarianConversation = {
        id: convId,
        profileId,
        title: existingTitle,
        category: params.categoryHint || replyWithTrace.category,
        focusedBook: effectiveFocusedBook || null,
        messages: finalMessages,
        createdAt: activeConversation?.createdAt || nowIso,
        updatedAt: new Date().toISOString(),
      };

      setTypingMessageId(replyWithTrace.id);
      setDraftMessages(finalMessages);
      await store.saveLibrarianConversation(profileId, conversationPayload);
    } catch (_) {
      const errorMsg: LibrarianMessage = {
        id: createId('lmsg'),
        role: 'bunko',
        text: 'I had a quiet hiccup reaching the shelves. Try asking again or choose one of the guided options.',
        createdAt: new Date().toISOString(),
        isErrorState: true,
        followUpSuggestions: ['Show unread books', 'Surprise me'],
      };
      setDraftMessages([...optimisticMessages, errorMsg]);
    } finally {
      setIsThinking(false);
      setThinkingSteps([]);
    }
  };

  const handleComposerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isThinking) return;
    setIsAttachmentMenuOpen(false);
    void executeTurn({ userText: inputText.trim() });
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (inputText.trim() && !isThinking) {
        setIsAttachmentMenuOpen(false);
        void executeTurn({ userText: inputText.trim() });
      }
    }
  };

  const handleOpenSubmenu = (section: PrimarySectionKey) => {
    setActiveSubmenu(section);
    setPickerMode('none');
    setCompareSelection([]);
    setMode('submenu');
  };

  const handleSelectSubmenuOption = (opt: SubMenuOption) => {
    if (opt.needsSeedBook && ownedBooks.length > 0) {
      setPickerMode('seed-similar');
      return;
    }
    if (opt.needsTwoBooks && ownedBooks.length >= 2) {
      setCompareSelection([]);
      setPickerMode('compare-two');
      return;
    }
    void executeTurn({
      userText: opt.prompt,
      intentOverride: opt.intent,
      categoryHint: SUBMENU_CONFIG[activeSubmenu].categoryLabel,
      startFreshThread: mode !== 'chat',
    });
  };

  const handleApplyRotationProposal = async (
    messageId: string,
    proposal: NonNullable<LibrarianMessage['rotationProposal']>,
    activateNow: boolean
  ) => {
    try {
      const created = await store.saveCuratedRotation({
        title: proposal.title,
        objective: proposal.objective,
        bookIds: proposal.bookIds,
        profileId,
        setActive: activateNow,
        swapDays: proposal.swapDays,
        cooldownDays: proposal.cooldownDays,
        preferredTags: proposal.preferredTags,
      });
      if (activeConversationId && created?.id) {
        await store.markLibrarianProposalApplied(
          profileId,
          activeConversationId,
          messageId,
          created.id
        );
      }
      for (const bid of proposal.bookIds.slice(0, 5)) {
        await store.recordLibrarianFeedback(profileId, {
          bookId: bid,
          vote: 'accept',
          styleTag: 'rotation-proposal',
        });
      }
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handlePickFeedback = async (
    pick: LibrarianBookPick,
    vote: 'like' | 'dislike',
    messageId: string
  ) => {
    await store.recordLibrarianFeedback(profileId, {
      bookId: pick.bookId,
      vote,
      authors: pick.authors,
      tags: pick.tags,
      conversationId: activeConversationId || undefined,
      messageId,
      pickKey: pick.key,
    });
    store.notify(
      vote === 'like'
        ? `Noted — Bunko will remember you enjoyed "${pick.title}".`
        : `Got it — Bunko will lean away from picks like "${pick.title}".`,
      'info'
    );
  };

  const handleAddExternalToWishlist = async (pick: LibrarianBookPick) => {
    try {
      const added = await store.addRecommendedBookToWishlist(
        {
          title: pick.title,
          author: pick.authors?.[0] || 'Unknown Author',
          readingStage: pick.readingStage || 'picture-book',
          reason: pick.whyText,
          category: pick.tags?.[0],
        },
        profileId
      );
      if (added?.id) {
        await store.recordLibrarianFeedback(profileId, {
          bookId: added.id,
          vote: 'accept',
          authors: pick.authors,
          tags: pick.tags,
        });
      }
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleAddCandidateFromSheet = async (
    cand: BookCandidate,
    status: 'owned' | 'wishlist' | 'interested',
    opts?: FoundBookIntakeOptions
  ) => {
    try {
      const saved = await store.addBookFromCandidate(cand, {
        collectionStatus: status,
        condition: opts?.condition || 'good',
        owners: opts?.owners || (activeProfile ? [activeProfile.id, 'shared'] : ['shared']),
        loved: opts?.loved || false,
        alreadyRead: status === 'owned' ? Boolean(opts?.alreadyRead) : false,
        readByProfileId: activeProfile?.id,
        dominantColor: opts?.dominantColor,
        dominantColorSwatches: opts?.dominantColorSwatches,
        dominantColorMode: opts?.dominantColorMode,
      });
      setInspectedPickCandidate(null);
      if (saved?.id) {
        await store.recordLibrarianFeedback(profileId, {
          bookId: saved.id,
          vote: status === 'interested' ? 'like' : 'accept',
          authors: cand.authors,
          tags: getBookTagSlugs(cand),
        });
      }
      store.notify(`Added "${cand.title}" to your library.`, 'success');
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleStartNewChat = () => {
    appliedRouteBookIdRef.current = '';
    setActiveConversationId(null);
    persistActiveConversationId(null);
    setDraftMessages([]);
    setFocusedBook(null);
    setTypingMessageId(null);
    setPickerMode('none');
    setCompareSelection([]);
    setIsAttachmentMenuOpen(false);
    setMode('landing');
    if (routeParams.get('bookId')) {
      navigate('librarian', undefined, { replace: true });
    }
  };

  const handleAttachLibraryBook = (book: Book) => {
    const pitch = getBookSummaryPitch(book);
    const synopsis = getBookSynopsis(book);
    const seriesName = getBookSeriesName(book);
    const nextFocused: LibrarianFocusedBook = {
      key: book.id,
      bookId: book.id,
      title: book.title,
      authors:
        Array.isArray(book.authors) && book.authors.length > 0
          ? book.authors
          : ['Unknown Author'],
      ...(book.coverUrl ? { coverUrl: book.coverUrl } : {}),
      ...(book.isbn13 ? { isbn13: book.isbn13 } : {}),
      ...(typeof book.ageMin === 'number' ? { ageMin: book.ageMin } : {}),
      ...(typeof book.ageMax === 'number' ? { ageMax: book.ageMax } : {}),
      ...(book.readingStage ? { readingStage: book.readingStage } : {}),
      ...(book.format ? { format: book.format } : {}),
      tags: getBookTagSlugs(book),
      ...(seriesName ? { seriesName } : {}),
      ...(pitch ? { summaryPitch: pitch } : {}),
      ...(synopsis ? { synopsis } : {}),
      ...(typeof book.publishedYear === 'number' ? { publishedYear: book.publishedYear } : {}),
      ...(typeof book.pageCount === 'number' ? { pageCount: book.pageCount } : {}),
      ...(typeof book.averageRating === 'number' ? { averageRating: book.averageRating } : {}),
      ...(typeof book.ratingsCount === 'number' ? { ratingsCount: book.ratingsCount } : {}),
      matchSource: normalizeCollectionStatus(book.collectionStatus),
    };
    setIsBookPickerOpen(false);
    setFocusedBook(nextFocused);
    setMode('chat');
    setPickerMode('none');
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleChatAboutBook = (pick: LibrarianBookPick) => {
    const existing = pick.bookId ? booksById.get(pick.bookId) : undefined;
    const nextFocused = pickToFocusedBook(pick, existing);
    setFocusedBook(nextFocused);
    setMode('chat');
    setIsAttachmentMenuOpen(false);
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleSelectDisambiguation = (option: {
    id: string;
    label: string;
    bookId?: string;
    kind: 'book' | 'author' | 'genre';
    targetAction: string;
  }) => {
    if (option.targetAction === 'compare-books' && option.bookId) {
      const otherBook =
        ownedBooks.find((b) => b.id !== option.bookId) || null;
      if (otherBook) {
        void executeTurn({
          userText: `Compare "${option.label}" and "${otherBook.title}"`,
          intentOverride: 'compare-books',
          compareBookIds: [option.bookId, otherBook.id],
        });
        return;
      }
    }
    if (option.kind === 'book' && option.bookId) {
      void executeTurn({
        userText: `Find books similar to "${option.label}"`,
        intentOverride: option.targetAction,
        seedBookId: option.bookId,
      });
      return;
    }
    if (option.kind === 'author') {
      void executeTurn({
        userText: `Other books by ${option.label}`,
        intentOverride: 'find-author',
        topicHint: option.label,
      });
      return;
    }
    if (option.targetAction === 'find-mood') {
      const moodKeywords = option.id.startsWith('mood:')
        ? option.id.slice('mood:'.length).trim()
        : option.label;
      void executeTurn({
        userText: `${option.label} books`,
        intentOverride: 'find-mood',
        topicHint: moodKeywords,
      });
      return;
    }
    void executeTurn({
      userText: option.label,
      intentOverride: option.targetAction || 'find-search',
      topicHint: option.label,
    });
  };

  const headerTitle =
    mode === 'submenu'
      ? SUBMENU_CONFIG[activeSubmenu].categoryLabel
      : mode === 'chat'
        ? activeConversation?.title || 'Bunko'
        : 'Bunko';

  const translucentTopBar =
    state.settings?.translucentTopBar ?? (state.settings?.nativeAppStyle !== false);

  const isComposerStacked = isMultilineComposer || Boolean(focusedBook);

  const composerNode = (
    <div className="space-y-2">
      {/* Adaptive Composer: Inline between + and Send while 1 line; stacks textarea above when multiline or a book pill is attached */}
      <div
        ref={attachmentMenuContainerRef}
        className="relative"
      >
        {/* Subtle floating Lamp + AI silhouette on desktop (hover/click reveals pills); in-flow above composer on phones so messages never overlap pills */}
        {!inputText && (
          <div
            onMouseEnter={openSuggestions}
            onMouseLeave={scheduleCloseSuggestions}
            className="static pb-2 pt-1 md:pt-2 md:absolute md:bottom-full md:left-0 md:right-0 z-20 flex items-center"
          >
            <button
              type="button"
              onClick={() => {
                setIsAttachmentMenuOpen(false);
                setShowSuggestionsBar((prev) => !prev);
              }}
              aria-expanded={showSuggestionsBar}
              aria-label={showSuggestionsBar ? 'Hide quick ideas' : 'Show quick ideas'}
              title="Quick ideas"
              className={`hidden md:flex relative w-7 h-7 rounded-full items-center justify-center shrink-0 transition-opacity duration-150 cursor-pointer ${
                showSuggestionsBar
                  ? 'text-primary/90 opacity-100'
                  : 'text-ink-muted/65 opacity-75 hover:opacity-100 hover:text-ink-secondary'
              }`}
            >
              <Icon name="lightbulb" className="w-4 h-4 shrink-0" strokeWidth={1.65} />
              <Icon
                name="sparkles"
                className="w-2.5 h-2.5 text-primary/75 absolute top-0.5 right-0.5 pointer-events-none"
                strokeWidth={1.8}
              />
            </button>

            <div
              ref={suggestionsScrollRef}
              onScroll={handleSuggestionsScroll}
              className={`flex-1 min-w-0 md:pl-1.5 overflow-x-auto no-scrollbar ${suggestionMaskClass} transition-all duration-200 origin-left ${
                showSuggestionsBar
                  ? 'opacity-100 translate-x-0 pointer-events-auto'
                  : 'opacity-100 translate-x-0 pointer-events-auto md:opacity-0 md:-translate-x-2 md:pointer-events-none'
              }`}
            >
              <div className="flex items-center justify-start gap-1.5 py-0.5 pr-4 w-max">
                {contextualSuggestions.map((label) => (
                  <button
                    key={label}
                    type="button"
                    disabled={isThinking}
                    onClick={() => {
                      setShowSuggestionsBar(false);
                      void executeTurn({ userText: label });
                    }}
                    className="min-h-[32px] px-3 py-1 rounded-full bg-surface/95 hover:bg-surface-elevated border border-edge text-xs font-medium text-ink-secondary hover:text-ink whitespace-nowrap shrink-0 transition-colors cursor-pointer shadow-xs"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {isAttachmentMenuOpen && (
          <div
            role="menu"
            aria-label="Ask Bunko quick topics"
            className="absolute bottom-full mb-2 left-0 w-max min-w-[290px] sm:min-w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl bg-surface border border-edge p-2 shadow-xl z-20 space-y-1"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-secondary px-2 py-1">
              Ask about...
            </p>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsAttachmentMenuOpen(false);
                setIsBookPickerOpen(true);
              }}
              className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-surface-elevated flex items-center gap-2.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Icon name="book" className="w-4 h-4 text-primary shrink-0" />
              <span>A specific book from my library</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsAttachmentMenuOpen(false);
                void executeTurn({ userText: 'Show unread books in my library', intentOverride: 'explore-unread' });
              }}
              className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-surface-elevated flex items-center gap-2.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Icon name="clock" className="w-4 h-4 text-ink-secondary shrink-0" />
              <span>Unread books &amp; neglected shelves</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsAttachmentMenuOpen(false);
                void executeTurn({ userText: 'Suggest a seasonal book rotation', intentOverride: 'rotation-seasonal' });
              }}
              className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-surface-elevated flex items-center gap-2.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Icon name="rotations" className="w-4 h-4 text-accent shrink-0" />
              <span>Create or refresh a book rotation</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsAttachmentMenuOpen(false);
                void executeTurn({ userText: 'Find books to add to my wishlist', intentOverride: 'wishlist-ideas' });
              }}
              className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-surface-elevated flex items-center gap-2.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Icon name="wishlist" className="w-4 h-4 text-primary shrink-0" />
              <span>Wishlist &amp; missing series books</span>
            </button>
          </div>
        )}

        <form
          onSubmit={handleComposerSubmit}
          className={`rounded-2xl bg-surface border border-edge shadow-sm focus-within:border-primary/70 focus-within:shadow-md transition-all grid grid-cols-[auto_minmax(0,1fr)_auto] items-center ${
            isComposerStacked
              ? 'gap-x-2 px-2 pb-2 pt-1'
              : mode === 'landing'
                ? 'gap-x-1.5 px-2.5 py-2 md:py-2.5'
                : 'gap-x-1.5 px-2 py-1.5'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setShowSuggestionsBar(false);
              setIsAttachmentMenuOpen((prev) => !prev);
            }}
            aria-label="Add book or topic"
            aria-expanded={isAttachmentMenuOpen}
            aria-haspopup="menu"
            title="Add book or topic"
            className={`min-h-[40px] min-w-[40px] rounded-xl text-ink-secondary hover:text-ink hover:bg-surface-subtle flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isComposerStacked ? 'row-start-2 col-start-1' : 'row-start-1 col-start-1'
            }`}
          >
            <Icon name="plus" className="w-4 h-4" />
          </button>

          <textarea
            ref={inputRef}
            rows={1}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleComposerKeyDown}
            onFocus={() => setIsAttachmentMenuOpen(false)}
            placeholder={
              focusedBook
                ? `Ask about "${focusedBook.title}"…`
                : mode === 'chat'
                  ? 'Ask another question...'
                  : 'Ask Bunko anything...'
            }
            aria-label="Ask Bunko anything"
            className={`min-w-0 w-full bg-transparent text-sm leading-5 text-ink placeholder:text-ink-muted resize-none overflow-x-hidden break-words focus:outline-none block ${
              isComposerStacked
                ? 'row-start-1 col-start-1 col-span-3 min-h-[42px] max-h-[148px] px-2 pt-2 pb-1.5'
                : 'row-start-1 col-start-2 min-h-[40px] max-h-[148px] py-2.5 px-1'
            }`}
          />

          {/* Attached Book Context Pill nested inside composer between + and Send */}
          {focusedBook && (
            <div className="row-start-2 col-start-2 min-w-0 flex items-center">
              <div
                data-librarian-focused-book={focusedBook.title}
                className="inline-flex items-center gap-1 max-w-full h-8 pl-1 pr-1.5 rounded-full bg-surface-subtle border border-edge text-xs font-medium text-ink-secondary"
              >
                <button
                  type="button"
                  data-action="inspect-focused-book-pill"
                  onClick={() => setInspectedBookId(focusedBook.bookId || focusedBook.key)}
                  aria-label={`View details for ${focusedBook.title}`}
                  title={`View ${focusedBook.title}`}
                  className="inline-flex items-center gap-1.5 min-w-0 h-full pr-0.5 rounded-full hover:text-ink transition-colors active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {focusedBook.coverUrl ? (
                    <span className="w-6 h-6 rounded-full overflow-hidden shrink-0 ring-1 ring-hairline bg-surface">
                      <img
                        src={focusedBook.coverUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </span>
                  ) : (
                    <span className="w-6 h-6 rounded-full bg-surface ring-1 ring-hairline text-ink-muted flex items-center justify-center shrink-0">
                      <Icon name="bookOpen" className="w-3 h-3" />
                    </span>
                  )}
                  <span className="truncate min-w-0">{focusedBook.title}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    appliedRouteBookIdRef.current = '';
                    setFocusedBook(null);
                    if (routeParams.get('bookId')) {
                      navigate('librarian', undefined, { replace: true });
                    }
                  }}
                  aria-label="Clear focused book"
                  title="Remove attached book"
                  className="w-5 h-5 rounded-full text-ink-muted hover:text-ink hover:bg-surface-elevated flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Icon name="close" className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          <div
            className={`flex items-center gap-1 shrink-0 ${
              isComposerStacked ? 'row-start-2 col-start-3 justify-self-end' : 'row-start-1 col-start-3'
            }`}
          >
            <button
              type="submit"
              disabled={!inputText.trim() || isThinking}
              aria-label="Send message to Bunko"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-40 text-primary-fg flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Icon name="send" className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return (
    <div
      className={`relative flex-1 min-h-0 flex flex-col w-full overflow-hidden overscroll-none ${
        isClosing ? 'animate-librarian-exit' : ''
      }`}
    >
      {/* Main Chat Canvas (Slides fully right on mobile when sidebar opens; untouched on desktop lg+) */}
      <div
        className={`relative flex-1 min-h-0 flex flex-col w-full overflow-hidden overscroll-none pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] lg:pb-2 transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)] ${
          isMobileSidebarOpen
            ? 'translate-x-full pointer-events-none lg:translate-x-0 lg:pointer-events-auto'
            : ''
        }`}
      >
        {/* Minimal Translucent Top Bar (overlays scroll area so conversation glides beneath) */}
        <div
          data-librarian-top-bar="true"
          data-translucent-top={translucentTopBar ? 'true' : 'false'}
          className={`absolute top-0 left-0 right-0 z-30 pt-safe lg:pt-0 ${
            translucentTopBar
              ? 'lr-top-bar-glass'
              : 'bg-canvas lg:bg-surface lg:border-b lg:border-edge-subtle'
          }`}
        >
          <div className="px-safe">
          <div className="h-14 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
          {(() => {
            const renderAgentControl = (placement: 'mobile' | 'desktop') => {
              if (!pwaStatus.isOnline) {
                return (
                  <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-ink-muted">
                    Offline
                  </span>
                );
              }

              if (!llmAgentStatus.connected) {
                return (
                  <div
                    ref={placement === 'mobile' ? mobileAgentMenuRef : desktopAgentMenuRef}
                    className="relative"
                  >
                    <button
                      type="button"
                      data-librarian-agent-menu-trigger="true"
                      onClick={() => setIsAgentMenuOpen((prev) => !prev)}
                      aria-expanded={isAgentMenuOpen}
                      aria-haspopup="menu"
                      className="inline-flex items-center gap-1 min-h-[36px] pl-1.5 pr-1.5 py-1 rounded-lg text-[13px] font-medium text-ink-secondary hover:text-ink hover:bg-surface-elevated/70 transition-colors cursor-pointer"
                    >
                      <span className="truncate max-w-[175px] sm:max-w-[210px]">
                        No agent connected
                      </span>
                      <Icon
                        name="chevronDown"
                        className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform duration-150 ${
                          isAgentMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isAgentMenuOpen && (
                      <div
                        role="menu"
                        data-librarian-agent-menu="true"
                        className={`absolute ${
                          placement === 'mobile' ? 'left-0' : 'right-0'
                        } top-full mt-1.5 w-64 rounded-2xl bg-surface border border-edge shadow-lg p-3 space-y-2.5 z-50`}
                      >
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-ink">
                            No AI agent connected
                          </p>
                          <p className="text-[11px] text-ink-secondary leading-snug">
                            Replies currently use your local household shelves. Connect an agent to unlock AI chat models.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsAgentMenuOpen(false);
                            navigate('settings', { section: 'ai' });
                          }}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Icon name="settings" className="w-3.5 h-3.5" />
                          <span>Connect an agent</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              const llmProvider = state.settings?.llmProvider || 'server-gemini';
              const rawModel = state.settings?.llmModel?.trim() || 'gemini-4-hydrogen';
              const activeModel =
                rawModel === 'gemini-2.5-flash' || rawModel === 'gemini-3.8-flash'
                  ? 'gemini-4-hydrogen'
                  : rawModel;

              if (llmProvider === 'byok-openai') {
                return (
                  <span
                    title="Configured custom OpenAI-compatible model"
                    className="inline-flex items-center gap-1 px-2 py-1 text-[13px] font-medium text-ink-secondary truncate max-w-[180px]"
                  >
                    <span className="truncate">{activeModel}</span>
                  </span>
                );
              }

              const selectedModelLabel =
                LIBRARIAN_GEMINI_MODELS.find((m) => m.id === activeModel)?.label || activeModel;

              return (
                <div className="relative inline-flex items-center min-w-0 rounded-lg hover:bg-surface-elevated/70 transition-colors focus-within:ring-2 focus-within:ring-primary/40">
                  <span className="inline-flex items-center gap-1 min-h-[36px] pl-1.5 pr-1.5 py-1 text-[13px] font-medium text-ink-secondary hover:text-ink max-w-[190px] sm:max-w-[240px] pointer-events-none select-none">
                    <span className="truncate">{selectedModelLabel}</span>
                    <Icon
                      name="chevronDown"
                      className="w-3.5 h-3.5 text-ink-muted shrink-0"
                    />
                  </span>
                  <select
                    value={activeModel}
                    onChange={(e) => {
                      void store.updateSettings({ llmModel: e.target.value });
                    }}
                    aria-label="Select AI model"
                    title="AI model used by Bunko"
                    className="absolute inset-0 w-full h-full opacity-0 bg-none cursor-pointer focus:outline-none"
                  >
                    {LIBRARIAN_GEMINI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                    {!LIBRARIAN_GEMINI_MODELS.some((m) => m.id === activeModel) && (
                      <option value={activeModel}>{activeModel}</option>
                    )}
                  </select>
                </div>
              );
            };

            return (
              <>
                <div className="flex items-center gap-2 min-w-0">
                  {/* Mobile Circular Top-Left Sidebar Trigger (slides whole chat right) */}
                  {mode !== 'submenu' ? (
                    <button
                      type="button"
                      data-librarian-mobile-menu="true"
                      onClick={() => setIsMobileSidebarOpen(true)}
                      aria-label="Open Bunko menu and conversations"
                      className="lg:hidden w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer shrink-0"
                    >
                      <Icon name="panelLeft" className="w-[18px] h-[18px]" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('landing');
                        setPickerMode('none');
                      }}
                      aria-label="Back to Bunko home"
                      className="lg:hidden w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer shrink-0"
                    >
                      <Icon name="arrowLeft" className="w-[18px] h-[18px]" />
                    </button>
                  )}

                  {/* Mobile Agent / Model Control on Left (replaces conversation title) */}
                  <div className="lg:hidden min-w-0">{renderAgentControl('mobile')}</div>

                  {/* Desktop Top-Left Controls (unchanged) */}
                  {mode !== 'landing' ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (mode === 'chat' && pickerMode === 'none') {
                          setMode('landing');
                        } else {
                          setMode('landing');
                          setPickerMode('none');
                        }
                      }}
                      aria-label="Back to Bunko home"
                      className="hidden lg:flex min-h-[44px] min-w-[44px] -ml-2 rounded-full text-ink hover:bg-surface-elevated items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <Icon name="arrowLeft" className="w-5 h-5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsMeetBunkoOpen(true)}
                      aria-label="About Bunko"
                      className="hidden lg:flex min-h-[44px] items-center gap-2.5 rounded-xl pr-2 hover:bg-surface-subtle transition-colors cursor-pointer shrink-0"
                    >
                      <BunkoIllustration variant="avatar" className="w-8 h-8 shrink-0" />
                      <div className="text-left">
                        <span className="font-display text-lg font-semibold text-ink leading-none block">
                          Bunko
                        </span>
                        <span className="text-[10px] font-medium text-ink-secondary leading-tight block">
                          {activeProfile ? `For ${activeProfile.name}` : 'Personal Librarian'}
                        </span>
                      </div>
                    </button>
                  )}

                  {mode !== 'landing' && (
                    <div className="hidden lg:block min-w-0">
                      <h1 className="font-display text-base sm:text-lg font-semibold text-ink truncate">
                        {headerTitle}
                      </h1>
                      {activeProfile && (
                        <p className="text-[10px] text-ink-secondary truncate">
                          Reader: {activeProfile.name}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                  {/* Mobile Circular Top-Right Close Button (matches Settings) */}
                  <button
                    type="button"
                    data-librarian-mobile-close="true"
                    onClick={handleCloseLibrarian}
                    aria-label="Close Librarian"
                    className="lg:hidden w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer shrink-0"
                  >
                    <Icon name="close" className="w-5 h-5" />
                  </button>

                  {/* Desktop Agent / Model Control & Toolbar (unchanged) */}
                  <div className="hidden lg:block mr-0.5">{renderAgentControl('desktop')}</div>

                  {mode === 'chat' && (
                    <button
                      type="button"
                      onClick={handleStartNewChat}
                      aria-label="New conversation"
                      title="New conversation"
                      className="hidden lg:flex min-h-[44px] min-w-[44px] rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated items-center justify-center transition-colors cursor-pointer"
                    >
                      <Icon name="plus" className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsHistoryOpen(true)}
            aria-label="Conversation history"
            title="Conversation history"
            className="hidden lg:flex min-h-[44px] min-w-[44px] rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated items-center justify-center transition-colors cursor-pointer"
          >
            <Icon name="clock" className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setIsMemoryOpen(true)}
            aria-label="Bunko memory and preferences"
            title="Bunko memory & preferences"
            className="hidden lg:flex min-h-[44px] min-w-[44px] rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated items-center justify-center transition-colors cursor-pointer"
          >
            <Icon name="settings" className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setIsInsightsOpen((prev) => !prev)}
            aria-expanded={isInsightsOpen}
            aria-label={isInsightsOpen ? 'Hide shelf insights' : 'Show shelf insights'}
            title={isInsightsOpen ? 'Hide shelf insights' : 'Shelf insights & discoveries'}
            className={`hidden lg:flex min-h-[44px] min-w-[44px] rounded-full items-center justify-center transition-colors cursor-pointer ${
              isInsightsOpen
                ? 'bg-primary/12 text-primary'
                : 'text-ink-secondary hover:text-ink hover:bg-surface-elevated'
            }`}
          >
            <Icon name="panelRight" className="w-5 h-5" />
          </button>
                </div>
              </>
            );
          })()}
        </div>
        </div>
      </div>

      {/* Main Responsive Workspace (Centered single-column by default; optional right companion rail via top-bar toggle) */}
      <div
        className={`flex-1 min-h-0 ${
          isInsightsOpen
            ? 'grid grid-cols-1 lg:grid-cols-12 gap-6'
            : 'flex flex-col'
        }`}
      >
        {/* Primary Canvas */}
        <div
          className={`min-h-0 flex flex-col flex-1 ${
            isInsightsOpen ? 'lg:col-span-8' : 'w-full'
          }`}
        >
          {(() => {
            const localOnlyBanner =
              !pwaStatus.isOnline || !llmAgentStatus.connected ? (
                <div
                  data-librarian-agent-status="local-only"
                  className={`mb-2.5 rounded-xl bg-surface-subtle/80 border border-edge-subtle px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
                    isInsightsOpen ? '' : 'max-w-3xl mx-auto w-full'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 text-ink-secondary">
                    <Icon name="info" className="w-3.5 h-3.5 text-accent shrink-0" />
                    <span className="truncate">
                      {!pwaStatus.isOnline
                        ? 'Offline — Bunko is answering from your saved shelves & offline catalog.'
                        : 'No AI agent connected — replies use deterministic local shelf logic.'}
                    </span>
                  </div>
                  {pwaStatus.isOnline && (
                    <button
                      type="button"
                      onClick={() => navigate('settings', { section: 'ai' })}
                      className="text-xs font-semibold text-primary hover:underline shrink-0 cursor-pointer"
                    >
                      Connect AI Agent
                    </button>
                  )}
                </div>
              ) : null;

            return mode === 'landing' ? (
              <div key="librarian-landing" className={`flex-1 min-h-0 flex flex-col px-safe overflow-hidden ${modeAnimClass}`}>
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden lg:overflow-y-auto px-4 sm:px-6 lg:px-8 pt-[calc(3.5rem+env(safe-area-inset-top,0px)+0.75rem)] lg:pt-[calc(3.5rem+1.25rem)]">
                {localOnlyBanner}
                <div className="flex-1 min-h-0 flex flex-col lg:flex-none lg:my-auto w-full max-w-2xl mx-auto py-2 lg:py-8">
                {/* 1. Calm Greeting (Top on mobile, centered above composer on desktop) */}
                <section className="order-1 shrink-0 text-center space-y-2.5 pt-3 pb-4 md:pt-0 md:pb-10">
                  <button
                    type="button"
                    onClick={() => setIsMeetBunkoOpen(true)}
                    aria-label="Meet Bunko"
                    title="Meet Bunko"
                    className="mx-auto block rounded-full transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                  >
                    <BunkoIllustration variant="avatar" className="w-12 h-12 sm:w-14 sm:h-14" />
                  </button>
                  <div className="space-y-1">
                    <h1 className="font-display text-2xl sm:text-[34px] font-semibold text-ink tracking-tight leading-tight text-balance">
                      Hello, I’m Bunko.
                    </h1>
                    <p className="text-sm sm:text-base text-ink-secondary">
                      How can I help you explore{activeProfile ? ` for ${activeProfile.name}` : ' your shelves'}?
                    </p>
                  </div>
                </section>

                {/* 2. Compact Action Grid (Scrollable middle on mobile; neatly below centered composer on desktop) */}
                <div className="order-2 flex-1 min-h-0 overflow-y-auto overscroll-y-contain py-1 pb-3 md:order-3 md:flex-none md:overflow-visible md:py-0 md:mt-5">
                  <section aria-label="Librarian capabilities" className="grid grid-cols-2 gap-2">
                    {LANDING_ACTION_CARDS.map((item) => (
                      <button
                        key={item.section}
                        type="button"
                        onClick={() => handleOpenSubmenu(item.section)}
                        className="min-h-[48px] sm:min-h-[54px] rounded-xl bg-surface hover:bg-surface-elevated border border-edge/85 px-2.5 py-2.5 sm:px-3.5 flex items-center justify-between gap-2 text-left transition-colors active:scale-[0.99] cursor-pointer"
                      >
                        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                          <Icon name={item.icon} className={`w-4 h-4 ${item.iconClass} shrink-0`} />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-ink truncate">
                              {item.title}
                            </p>
                            <p className="hidden sm:block text-[11px] text-ink-secondary truncate">
                              {item.subtitle}
                            </p>
                          </div>
                        </div>
                        <Icon
                          name="chevronRight"
                          className="hidden sm:block w-4 h-4 text-ink-muted shrink-0"
                        />
                      </button>
                    ))}
                  </section>
                </div>

                {/* 3. Chat Composer (Docked at bottom on mobile; centered right under greeting on desktop) */}
                <div className="order-3 shrink-0 pt-2 md:order-2 md:pt-0 md:mt-10">
                  {composerNode}
                </div>
              </div>
            </div>
            </div>
          ) : (
            <>
              {/* Scrollable Submenu / Chat Thread (scrolls smoothly underneath the full-bleed translucent top bar) */}
              <div
                ref={threadScrollRef}
                className="flex-1 min-h-0 overflow-y-auto overflow-x-clip overscroll-y-contain pt-[calc(3.5rem+env(safe-area-inset-top,0px)+0.75rem)] lg:pt-[calc(3.5rem+1.25rem)] pb-6 sm:pb-5"
              >
                {localOnlyBanner && (
                  <div className="px-safe">
                    <div className="px-4 sm:px-6 lg:px-8">{localOnlyBanner}</div>
                  </div>
                )}
                <div
                  key={`librarian-${mode}`}
                  className={`space-y-5 pt-1 px-4 sm:px-6 ${
                    isInsightsOpen
                      ? 'lg:pl-8 lg:pr-0 max-w-2xl mx-auto lg:mx-0 lg:max-w-none'
                      : 'lg:px-8 max-w-3xl mx-auto w-full'
                  } ${modeAnimClass}`}
                >
                  {mode === 'submenu' && (
                    <div className="space-y-5">
                      {/* Screen 4 Illustrated Header */}
                      <div className="flex items-center gap-4 px-1">
                        <BunkoIllustration
                          variant="curious-butterfly"
                          className="w-20 sm:w-24 h-auto shrink-0"
                        />
                        <div className="space-y-1">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
                            {SUBMENU_CONFIG[activeSubmenu].categoryLabel}
                          </p>
                          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-ink leading-tight text-balance">
                            {SUBMENU_CONFIG[activeSubmenu].headline}
                          </h1>
                        </div>
                      </div>

                {/* Inline Pickers when user chose Similar to Favourite or Compare Two Books */}
                {pickerMode === 'seed-similar' ? (
                  <section key="picker-seed-similar" className={`rounded-2xl bg-surface border border-edge p-4 space-y-3 ${pickerAnimClass}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-ink">
                        Pick a favourite book to match
                      </p>
                      <button
                        type="button"
                        onClick={() => setPickerMode('none')}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Back to options
                      </button>
                    </div>
                    <div className="divide-y divide-edge-subtle rounded-xl border border-edge-subtle overflow-hidden">
                      {favoriteOrOwnedForPicker.map((book) => (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() =>
                            void executeTurn({
                              userText: `Find books similar to "${book.title}"`,
                              intentOverride: 'discover-similar',
                              categoryHint: 'Discover & Recommend',
                              seedBookId: book.id,
                              startFreshThread: true,
                            })
                          }
                          className="w-full min-h-[52px] px-3 py-2 bg-surface hover:bg-surface-elevated flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <BookCover book={book} size="xs" aspectRatio={coverAspectRatio} />
                            <div className="min-w-0">
                              <p className="font-display text-sm font-semibold text-ink truncate">
                                {book.title}
                              </p>
                              <p className="text-xs text-ink-secondary truncate">
                                {book.authors.join(', ')}
                              </p>
                            </div>
                          </div>
                          <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
                        </button>
                      ))}
                    </div>
                  </section>
                ) : pickerMode === 'compare-two' ? (
                  <section key="picker-compare-two" className={`rounded-2xl bg-surface border border-edge p-4 space-y-3 ${pickerAnimClass}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-ink">
                        Select 2 books to compare ({compareSelection.length}/2)
                      </p>
                      <button
                        type="button"
                        onClick={() => setPickerMode('none')}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Back to options
                      </button>
                    </div>
                    <div className="divide-y divide-edge-subtle rounded-xl border border-edge-subtle overflow-hidden">
                      {favoriteOrOwnedForPicker.map((book) => {
                        const isPicked = compareSelection.includes(book.id);
                        return (
                          <button
                            key={book.id}
                            type="button"
                            onClick={() => {
                              const next = isPicked
                                ? compareSelection.filter((id) => id !== book.id)
                                : [...compareSelection, book.id].slice(-2);
                              setCompareSelection(next);
                              if (next.length === 2) {
                                const b1 = booksById.get(next[0]);
                                const b2 = booksById.get(next[1]);
                                void executeTurn({
                                  userText: `Compare "${b1?.title || ''}" and "${b2?.title || ''}"`,
                                  intentOverride: 'compare-books',
                                  categoryHint: 'Compare Books',
                                  compareBookIds: [next[0], next[1]],
                                  startFreshThread: true,
                                });
                              }
                            }}
                            className={`w-full min-h-[52px] px-3 py-2 flex items-center justify-between gap-3 text-left cursor-pointer ${
                              isPicked ? 'bg-primary/10' : 'bg-surface hover:bg-surface-elevated'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <BookCover book={book} size="xs" aspectRatio={coverAspectRatio} />
                              <div className="min-w-0">
                                <p className="font-display text-sm font-semibold text-ink truncate">
                                  {book.title}
                                </p>
                                <p className="text-xs text-ink-secondary truncate">
                                  {book.authors.join(', ')}
                                </p>
                              </div>
                            </div>
                            <Icon
                              name={isPicked ? 'checkCircle' : 'plus'}
                              className={`w-4 h-4 shrink-0 ${
                                isPicked ? 'text-primary' : 'text-ink-muted'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ) : (
                  /* Guided Progressive Disclosure Rows */
                  <div className="space-y-2">
                    {SUBMENU_CONFIG[activeSubmenu].options.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectSubmenuOption(opt)}
                        className="w-full min-h-[58px] rounded-xl bg-surface hover:bg-surface-elevated border border-edge/85 px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors active:scale-[0.99] cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <Icon name={opt.icon} className="w-4 h-4 text-primary shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-ink">{opt.title}</p>
                            <p className="text-xs text-ink-secondary truncate">{opt.subtitle}</p>
                          </div>
                        </div>
                        <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {mode === 'chat' && (
              <div className="space-y-5">
                {focusedBook && (
                  <section
                    data-librarian-focused-empty="true"
                    className={`${
                      messages.length === 0 ? 'py-6 sm:py-10' : 'pt-2 pb-4 border-b border-edge-subtle'
                    } flex flex-col items-center text-center gap-3.5`}
                  >
                    <button
                      type="button"
                      data-action="inspect-focused-book-card"
                      onClick={() => setInspectedBookId(focusedBook.bookId || focusedBook.key)}
                      aria-label={`View details for ${focusedBook.title}`}
                      className="group flex flex-col items-center text-center gap-3 cursor-pointer rounded-2xl p-1.5 -m-1.5 transition-all active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <div className="w-20 sm:w-24 rounded-xl overflow-hidden shadow-cover ring-1 ring-hairline group-hover:ring-primary/50 bg-surface-subtle transition-all">
                        <BookCover
                          book={{
                            id: focusedBook.bookId || focusedBook.key,
                            title: focusedBook.title,
                            authors: focusedBook.authors,
                            coverUrl: focusedBook.coverUrl,
                            isbn13: focusedBook.isbn13,
                          } as Book}
                          size="grid"
                          aspectRatio={coverAspectRatio}
                          noShadow
                        />
                      </div>
                      <div className="space-y-1 max-w-md">
                        <h2 className="font-display text-lg sm:text-xl font-semibold text-ink group-hover:text-primary transition-colors leading-tight">
                          {focusedBook.title}
                        </h2>
                        {focusedBook.authors.length > 0 && (
                          <p className="text-xs sm:text-sm text-ink-secondary italic font-serif-italic">
                            by {focusedBook.authors.join(', ')}
                          </p>
                        )}
                      </div>
                    </button>
                    <p className="text-xs text-ink-muted -mt-2 max-w-md">
                      Ask anything about this book, or pick a prompt to get started.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 max-w-lg pt-0.5">
                      {focusedBookStarterPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          disabled={isThinking}
                          onClick={() => void executeTurn({ userText: prompt })}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-surface hover:bg-surface-elevated border border-edge text-xs font-medium text-ink disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {messages.map((msg) => (
                  <LibrarianMessageCard
                    key={msg.id}
                    message={msg}
                    booksById={booksById}
                    activeProfile={activeProfile}
                    coverAspectRatio={coverAspectRatio}
                    isTypingNew={msg.role === 'bunko' && msg.id === typingMessageId}
                    onTypingComplete={(doneId) => {
                      setTypingMessageId((prev) => (prev === doneId ? null : prev));
                    }}
                    onInspectBook={(bookId) => setInspectedBookId(bookId)}
                    onInspectCandidate={(pick) =>
                      setInspectedPickCandidate(pickToCandidate(pick))
                    }
                    onAddExternalToWishlist={(pick) => void handleAddExternalToWishlist(pick)}
                    onFeedback={(pick, vote, messageId) =>
                      void handlePickFeedback(pick, vote, messageId)
                    }
                    onApplyRotationProposal={(messageId, proposal, activateNow) =>
                      void handleApplyRotationProposal(messageId, proposal, activateNow)
                    }
                    onNavigateRoute={(route) => navigate(route)}
                    onSelectDisambiguationOption={handleSelectDisambiguation}
                    onSendFollowUp={(prompt, intentOverride) =>
                      void executeTurn({ userText: prompt, intentOverride })
                    }
                    onChatAboutBook={handleChatAboutBook}
                  />
                ))}

                {isThinking && (
                  <div
                    role="status"
                    aria-live="polite"
                    data-librarian-thinking="true"
                    className="flex items-start gap-2.5 sm:gap-3"
                  >
                    <div className="hidden sm:block shrink-0 mt-0.5">
                      <BunkoIllustration variant="avatar" className="w-8 h-8 sm:w-9 sm:h-9" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <LibrarianStepsAccordion
                        steps={thinkingSteps}
                        isLoading
                      />
                    </div>
                  </div>
                )}

                  <div ref={threadEndRef} />
                </div>
              )}
                </div>
              </div>

              {/* Sticky Bottom Composer in Submenu / Chat */}
              <div
                className={`shrink-0 pt-2 px-4 sm:px-6 bg-transparent ${
                  isInsightsOpen ? 'lg:pl-8 lg:pr-0 w-full' : 'lg:px-8 max-w-3xl mx-auto w-full'
                }`}
              >
                {composerNode}
              </div>
            </>
            );
          })()}
        </div>

        {/* Desktop Companion Rail (Hidden by default; toggled via top-bar insights icon) */}
        {isInsightsOpen && (
          <aside
            aria-label="Bunko companion insights"
            className="hidden lg:flex lg:flex-col lg:col-span-4 min-h-0 overflow-y-auto lg:pt-[calc(3.5rem+1.25rem)] lg:pr-8 space-y-4 pb-2"
          >
          {/* Bunko's Discoveries */}
          <section className="rounded-2xl bg-surface border border-edge p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-primary">
                  Bunko’s Discoveries
                </p>
                <p className="text-xs text-ink-secondary">Fresh picks for today</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDiscoveriesSalt((prev) => prev + 1)}
                  aria-label="Refresh Bunko's daily discoveries"
                  title="Shuffle fresh daily discoveries"
                  className="min-h-[28px] min-w-[28px] rounded-lg text-ink-secondary hover:text-primary hover:bg-surface-subtle flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Icon name="refresh" className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void executeTurn({
                      userText: 'Show me today’s Bunko discoveries',
                      intentOverride: 'bunko-discoveries',
                      startFreshThread: true,
                    })
                  }
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Explore
                </button>
              </div>
            </div>

            {bunkoDiscoveries.length > 0 ? (
              <div className="divide-y divide-edge-subtle">
                {bunkoDiscoveries.map((pick) => {
                  const book = pick.bookId ? booksById.get(pick.bookId) : undefined;
                  if (!book) return null;
                  return (
                    <button
                      key={pick.key}
                      type="button"
                      onClick={() => setInspectedBookId(book.id)}
                      className="w-full py-2.5 first:pt-0 last:pb-0 flex items-center gap-3 text-left hover:bg-surface-subtle/50 rounded-lg px-1 transition-colors cursor-pointer"
                    >
                      <BookCover book={book} size="xs" aspectRatio={coverAspectRatio} />
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-xs font-semibold text-ink truncate">
                          {book.title}
                        </p>
                        <p className="text-[11px] text-ink-secondary line-clamp-1">
                          {pick.whyText}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Add books to your library to unlock daily Bunko picks.
              </p>
            )}
          </section>

          {/* The Forgotten Shelf */}
          <section className="rounded-2xl bg-surface border border-edge p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
                  The Forgotten Shelf
                </p>
                <p className="text-xs text-ink-secondary">Books resting longest</p>
              </div>
              {forgottenShelf.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    void executeTurn({
                      userText: 'Bring forgotten books back into a rotation',
                      intentOverride: 'rotation-comeback',
                      startFreshThread: true,
                    })
                  }
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Rotate back
                </button>
              )}
            </div>

            {forgottenShelf.length > 0 ? (
              <div className="divide-y divide-edge-subtle">
                {forgottenShelf.map((pick) => {
                  const book = pick.bookId ? booksById.get(pick.bookId) : undefined;
                  if (!book) return null;
                  return (
                    <button
                      key={pick.key}
                      type="button"
                      onClick={() => setInspectedBookId(book.id)}
                      className="w-full py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-left hover:bg-surface-subtle/50 rounded-lg px-1 cursor-pointer"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-display text-xs font-semibold text-ink truncate">
                          {book.title}
                        </p>
                        <div className="flex items-center gap-1.5 min-w-0">
                          {pick.restingLabel && (
                            <span
                              className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.2 rounded border ${
                                pick.restingLabel === 'Never rotated'
                                  ? 'bg-surface-subtle text-ink-secondary border-edge-subtle'
                                  : 'bg-primary/10 text-primary border-primary/25'
                              }`}
                            >
                              {pick.restingLabel}
                            </span>
                          )}
                          <p className="text-[11px] text-ink-muted truncate">{pick.whyText}</p>
                        </div>
                      </div>
                      <Icon name="chevronRight" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                All rotatable books have visited a shelf recently.
              </p>
            )}
          </section>

          {/* Bunko Remembers Snapshot */}
          <section className="rounded-2xl bg-surface border border-edge p-4 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
                Bunko Remembers
              </p>
              <button
                type="button"
                onClick={() => setIsMemoryOpen(true)}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {profileMemory.memoryEnabled === false
                ? `Learning is paused for ${activeProfile?.name || 'this reader'}.`
                : profileMemory.preferredGenres.length > 0 || profileMemory.preferredAuthors.length > 0
                  ? `Warmly tuned to ${[
                      ...profileMemory.preferredGenres.slice(0, 2),
                      ...profileMemory.preferredAuthors.slice(0, 1),
                    ].join(', ')}.`
                  : `Give thumbs up or down on any suggestion so Bunko learns ${activeProfile?.name || 'your reader'}’s taste.`}
            </p>
          </section>
        </aside>
        )}
      </div>
      </div>

      {/* Full-Screen Mobile Sidebar (slides in from left while chat slides right; hidden on lg+) */}
      <LibrarianMobileSidebar
        isOpen={isMobileSidebarOpen}
        profile={activeProfile}
        conversations={savedConversations}
        activeConversationId={activeConversationId}
        onOpenMemory={() => setIsMemoryOpen(true)}
        onSelectConversation={(conv) => {
          setActiveConversationId(conv.id);
          persistActiveConversationId(conv.id);
          setDraftMessages(conv.messages);
          setFocusedBook(conv.focusedBook || null);
          setTypingMessageId(null);
          setMode('chat');
        }}
        onDeleteConversation={(id) => {
          if (id === activeConversationId) {
            handleStartNewChat();
          }
          void store.deleteLibrarianConversation(profileId, id);
        }}
        onNewChat={handleStartNewChat}
        onExitToHome={handleCloseLibrarian}
        onClose={() => setIsMobileSidebarOpen(false)}
      />

      {/* Drawers & Modals */}
      <LibrarianHistoryDrawer
        isOpen={isHistoryOpen}
        conversations={savedConversations}
        activeConversationId={activeConversationId}
        profile={activeProfile}
        onSelectConversation={(conv) => {
          setActiveConversationId(conv.id);
          persistActiveConversationId(conv.id);
          setDraftMessages(conv.messages);
          setFocusedBook(conv.focusedBook || null);
          setTypingMessageId(null);
          setMode('chat');
        }}
        onDeleteConversation={(id) => {
          if (id === activeConversationId) {
            handleStartNewChat();
          }
          void store.deleteLibrarianConversation(profileId, id);
        }}
        onClearAll={() => {
          handleStartNewChat();
          void store.clearLibrarianConversations(profileId);
        }}
        onNewChat={handleStartNewChat}
        onClose={() => setIsHistoryOpen(false)}
      />

      <LibrarianMemorySheet
        isOpen={isMemoryOpen}
        memory={profileMemory}
        profile={activeProfile}
        onToggleMemoryEnabled={(enabled) =>
          void store.updateLibrarianMemorySettings(profileId, { memoryEnabled: enabled })
        }
        onRemoveTrait={(patch) => void store.updateLibrarianMemorySettings(profileId, patch)}
        onResetMemory={() => void store.resetLibrarianMemory(profileId)}
        onOpenAppSettings={() => navigate('settings')}
        onClose={() => setIsMemoryOpen(false)}
      />

      <MeetBunkoModal isOpen={isMeetBunkoOpen} onClose={() => setIsMeetBunkoOpen(false)} />

      <LibrarianBookPickerSheet
        isOpen={isBookPickerOpen}
        books={state.books}
        coverAspectRatio={coverAspectRatio}
        onSelectBook={handleAttachLibraryBook}
        onClose={() => setIsBookPickerOpen(false)}
      />

      <FoundBookSheet
        candidate={inspectedPickCandidate}
        isOpen={Boolean(inspectedPickCandidate)}
        onAddOwned={(cand, opts) => void handleAddCandidateFromSheet(cand, 'owned', opts)}
        onAddWishlist={(cand, opts) => void handleAddCandidateFromSheet(cand, 'wishlist', opts)}
        onAddInterested={(cand, opts) =>
          void handleAddCandidateFromSheet(cand, 'interested', opts)
        }
        onEditManual={(cand) => {
          setInspectedPickCandidate(null);
          openManualAddModal({
            title: cand.title,
            authors: cand.authors.join(', '),
            isbn: cand.isbn13 || cand.isbn10 || '',
          });
        }}
        onClose={() => setInspectedPickCandidate(null)}
      />
    </div>
  );
};
