import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  pwaManager,
  useCatalogData,
  useLibraryData,
  useNavigation,
  useUIActions,
} from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import { BotanicalIllustration } from '../common/BotanicalIllustration.js';
import { ToggleSwitch } from '../common/ToggleSwitch.js';
import { SlidingSegmented } from '../common/SlidingSegmented.js';
import { testLlmConnection } from '../../features/llm/llm-client.js';
import {
  getDeviceBooksProxyUrl,
  setDeviceBooksProxyUrl,
} from '../../features/catalog/providers/google-books-provider.js';
import {
  SUPPORTED_LANGUAGES,
  THEME_PRESETS,
  LIGHT_THEME_PRESET_IDS,
  DARK_THEME_PRESET_IDS,
  DEFAULT_LIGHT_THEME_PRESET,
  ALL_BOOK_CARD_FIELDS,
  NUMERIC_BOUNDS,
  normalizeBookCardCustomWidth,
  normalizeDiscoverySettings,
  normalizeLanguage,
  resolveEffectiveBookSearchLanguages,
  resolveEffectiveThemeConfig,
  resolveBookCardDisplayConfig,
} from '../../config/index.js';
import {
  clearVectorCache,
  clearVectorCacheByEngine,
} from '../../features/tagging/vector-store.js';
import { getConfigurableHomeShelves } from '../../features/catalog/book-entity-index.js';
import {
  DEFAULT_LLM_PROMPTS,
  DEFAULT_PRESET_ILLUSTRATION_PROMPT,
  LLM_PROMPT_CATALOG,
  createDefaultLlmPrompts,
} from '../../config/defaults.js';
import {
  BookCoverCard,
  getBookCardWidthTokens,
} from '../common/BookCoverCard.js';
import { CoverOverlayGallery } from '../settings/CoverOverlayGallery.js';
import { CoverBadgeSettingsSection } from '../settings/CoverBadgeSettingsSection.js';
import { CoverTintModePreview } from '../settings/CoverTintModePreview.js';
import {
  getBookSynopsis,
  getBookTagSlugs,
  normalizeBookTags,
  type Book,
  type ThemePresetId,
  type BookDetailStyle,
  type BookViewMode,
  type BookCardSize,
  type BookCardInfoPlacement,
  type BookCardFrame,
  type BookCardMetaField,
  type BookCardSectionKey,
  type BookCardDisplayConfig,
  type BookCardAgeFormat,
  type BookCardTextAlign,
  type BookCardSuggestionHintField,
  type BookCardShadowMode,
  type HomeActiveRotationStyle,
  type HomeActiveRotationProgressStyle,
  type BottomNavStyle,
  type TopNavStyle,
  type SidebarArtworkMode,
  type SidebarArtworkStyle,
  type SidebarDividerStyle,
  type DynamicCoverTintMode,
  type CoverAspectRatio,
  type PresetCornerArtSize,
  type LlmProvider,
} from '../../types/models.js';
import { APP_VERSION, APP_DOCS_LINKS } from '../../version.js';
import {
  estimateAppStorageUsage,
  getDetailedStorageBreakdown,
  formatStorageBytes,
  deleteBookAudioBlob,
} from '../../core/storage.js';
import {
  validateSyncEndpointUrl,
  type SyncStatusSnapshot,
} from '../../core/sync-service.js';
import {
  FIELD_HELP_COPY,
  GOOGLE_CLOUD_CONSOLE_CREDENTIALS_URL,
} from '../../config/help-copy.js';
import {
  ProfilesViewToggle,
  ReaderProfilesSection,
  readSavedProfilesViewMode,
  saveProfilesViewMode,
} from '../profiles/ReaderProfilesSection.js';
import {
  SettingsGroup,
  SettingsMenuRow,
  SettingsSubViewHeader,
  type SettingsSectionId,
  type CatalogSubPageId,
  type AiSubPageId,
} from './settings/SettingsPrimitives.js';
import {
  CatalogSettingsSection,
  CATALOG_SUB_PAGE_TITLES,
} from './settings/CatalogSettingsSection.js';
import {
  AiSettingsSection,
  AI_SUB_PAGE_TITLES,
} from './settings/AiSettingsSection.js';
import {
  WhatsNewSubView,
  IconLegendSubView,
  LegalSubView,
  OtherSubView,
} from './settings/SettingsInfoSections.js';
import { QueryUsageSubView } from './settings/QueryUsageSubView.js';
import { MatchingRulesSubView } from './settings/MatchingRulesSubView.js';
import { StorageMediaSheet, type StorageMediaMode } from './settings/StorageMediaSheet.js';
import { queryLogger } from '../../features/telemetry/query-logger.js';
import { ArtworkPickerModal } from '../presets/ArtworkPickerModal.js';
import {
  DAILY_RANDOM_ARTWORK_ID,
  DEFAULT_SIDEBAR_ARTWORK_ID,
  resolveActiveDividerVariant,
  resolveSidebarArtworkInfo,
} from '../../ui/preset-artwork.js';
import sidebarArtworkImg from '../../assets/images/sidebar_reading_artwork_1794694074246.jpg';

const VALID_SECTIONS = new Set<SettingsSectionId>([
  'profiles',
  'appearance',
  'language',
  'shelf-rules',
  'matching-rules',
  'catalog',
  'ai',
  'query-usage',
  'offline-storage',
  'backup',
  'dev-tools',
  'whats-new',
  'guides',
  'icon-legend',
  'privacy',
  'terms',
  'impressum',
  'rate',
  'feedback',
  'donate',
]);

const VALID_CATALOG_SUBS = new Set<CatalogSubPageId>([
  'search-data',
  'library-sync',
  'providers',
  'google-api',
  'bookstores',
]);

const VALID_AI_SUBS = new Set<AiSubPageId>([
  'local-tagging',
  'discovery',
  'vectors',
  'provider',
  'enrichment',
  'prompts',
]);

const CLOUDFLARE_WORKER_SAMPLE_SCRIPT = [
  'export default {',
  '  async fetch(request, env) {',
  "    const origin = request.headers.get('Origin') || '*';",
  '    const cors = {',
  "      'Access-Control-Allow-Origin': origin,",
  "      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',",
  "      'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',",
  '    };',
  "    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });",
  "    if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: cors });",
  '',
  '    try {',
  '      const body = await request.json();',
  "      const apiKey = env.GEMINI_API_KEY || request.headers.get('x-api-key');",
  "      const model = body.model || 'gemini-4-hydrogen';",
  "      const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey || '');",
  '',
  '      const res = await fetch(url, {',
  "        method: 'POST',",
  "        headers: { 'Content-Type': 'application/json' },",
  '        body: JSON.stringify({',
  '          contents: [{ parts: [{ text: body.prompt }] }],',
  '          systemInstruction: body.systemInstruction ? { parts: [{ text: body.systemInstruction }] } : undefined,',
  "          generationConfig: body.jsonMode ? { responseMimeType: 'application/json' } : undefined,",
  '        }),',
  '      });',
  '',
  '      const data = await res.json();',
  "      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';",
  '      return new Response(JSON.stringify({ ok: true, text, modelUsed: model }), {',
  '        status: res.status,',
  "        headers: { ...cors, 'Content-Type': 'application/json' },",
  '      });',
  '    } catch (err) {',
  '      return new Response(JSON.stringify({ ok: false, error: err.message }), {',
  '        status: 500,',
  "        headers: { ...cors, 'Content-Type': 'application/json' },",
  '      });',
  '    }',
  '  },',
  '};',
].join('\n');

const GOOGLE_BOOKS_WORKER_SAMPLE_SCRIPT = [
  'export default {',
  '  async fetch(request, env) {',
  "    const origin = request.headers.get('Origin') || '';",
  '    const cors = {',
  "      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || origin || '*',",
  "      'Access-Control-Allow-Methods': 'GET, OPTIONS',",
  '    };',
  "    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });",
  '',
  '    const incoming = new URL(request.url);',
  "    const upstream = new URL('https://www.googleapis.com/books/v1/volumes');",
  "    for (const key of ['q', 'maxResults', 'printType']) {",
  '      if (incoming.searchParams.get(key)) upstream.searchParams.set(key, incoming.searchParams.get(key));',
  '    }',
  "    if (env.GOOGLE_BOOKS_API_KEY) upstream.searchParams.set('key', env.GOOGLE_BOOKS_API_KEY);",
  '',
  "    const res = await fetch(upstream.toString(), { headers: { Accept: 'application/json' } });",
  '    return new Response(await res.text(), {',
  '      status: res.status,',
  "      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },",
  '    });',
  '  },',
  '};',
].join('\n');

type AppearancePanelId =
  | 'cardsLayout'
  | 'cardsBadges'
  | 'cardsGallery'
  | 'cardsHomeRotation'
  | 'detailsLayout'
  | 'detailsTint'
  | 'chromeNav'
  | 'chromeSidebar'
  | 'chromePresets';

const AppearanceAccordion: React.FC<{
  id: AppearancePanelId;
  title: string;
  summary: string;
  icon: string;
  isOpen: boolean;
  onToggle: (id: AppearancePanelId) => void;
  children: React.ReactNode;
}> = ({ id, title, summary, icon, isOpen, onToggle, children }) => (
  <div
    data-appearance-panel={id}
    className="rounded-xl border border-edge bg-surface shadow-xs overflow-x-clip"
  >
    <button
      type="button"
      onClick={() => onToggle(id)}
      aria-expanded={isOpen}
      className={`w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-surface-subtle/70 transition-colors cursor-pointer ${
        isOpen ? 'rounded-t-xl' : 'rounded-xl'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-8 h-8 rounded-lg bg-surface-subtle border border-edge-subtle flex items-center justify-center shrink-0 text-ink-secondary">
          <Icon name={icon} className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink truncate">{title}</p>
          <p className="text-xs text-ink-muted truncate mt-0.5">{summary}</p>
        </div>
      </div>
      <Icon
        name="chevronDown"
        className={`w-4 h-4 text-ink-muted shrink-0 transition-transform duration-150 ${
          isOpen ? 'rotate-180' : ''
        }`}
      />
    </button>
    {isOpen && (
      <div className="border-t border-edge-subtle p-4 sm:p-5 space-y-5">{children}</div>
    )}
  </div>
);

const BRIGHT_SAMPLE_COVER_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fffdf8"/><stop offset="48%" stop-color="#f7efe1"/><stop offset="100%" stop-color="#efe0c5"/></linearGradient><radialGradient id="sun" cx="0.72" cy="0.24" r="0.34"><stop offset="0%" stop-color="#ffe7a8"/><stop offset="100%" stop-color="#fffdf8" stop-opacity="0"/></radialGradient></defs><rect width="300" height="400" fill="url(#sky)"/><rect width="300" height="400" fill="url(#sun)"/><path d="M0 300 Q80 262 165 292 T300 282 L300 400 L0 400 Z" fill="#e6cfa8"/><path d="M0 338 Q110 308 215 332 T300 322 L300 400 L0 400 Z" fill="#d9be92"/></svg>'
  );

const FlatCardsSection: React.FC<{
  id: AppearancePanelId;
  index: string;
  title: string;
  summary: string;
  isOpen: boolean;
  onToggle: (id: AppearancePanelId) => void;
  children: React.ReactNode;
}> = ({ id, index, title, summary, isOpen, onToggle, children }) => (
  <div data-appearance-panel={id} className="overflow-x-clip">
    <button
      type="button"
      onClick={() => onToggle(id)}
      aria-expanded={isOpen}
      className={`w-full flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 text-left transition-colors cursor-pointer ${
        isOpen ? 'bg-surface-subtle/55' : 'hover:bg-surface-subtle/40'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <span
          className={`text-[11px] font-mono-tabular font-semibold pt-0.5 shrink-0 transition-colors ${
            isOpen ? 'text-primary' : 'text-ink-muted'
          }`}
        >
          {index}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink truncate leading-snug">{title}</p>
          <p className="text-xs text-ink-muted truncate mt-0.5">{summary}</p>
        </div>
      </div>
      <Icon
        name="chevronDown"
        className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
          isOpen ? 'rotate-180 text-primary' : 'text-ink-muted'
        }`}
      />
    </button>
    {isOpen && (
      <div className="border-t border-edge-subtle px-4 sm:px-5 py-5">{children}</div>
    )}
  </div>
);

export const SettingsView: React.FC = () => {
  const { state, store, catalogService, pwaStatus, activeProfile, hasQaSnapshot, t } =
    useLibraryData();
  const { clientConfig } = useCatalogData();
  const { routeParams, navigate, goBackOrNavigate, activeReturnTarget, returnToCallerOrNavigate } =
    useNavigation();
  const { setInspectedBookId, setIsWelcomeModalOpen } = useUIActions();

  const lang = normalizeLanguage(state.settings.language);
  const currentLanguageOption = useMemo(
    () => SUPPORTED_LANGUAGES.find((item) => item.code === lang) || SUPPORTED_LANGUAGES[0],
    [lang]
  );

  // Hierarchical sub-menu navigation synced with URL query (?section=...&sub=...)
  const rawSection = routeParams.get('section') as SettingsSectionId | null;
  const activeSection: SettingsSectionId | null =
    rawSection && VALID_SECTIONS.has(rawSection) ? rawSection : null;

  const rawSub = routeParams.get('sub');
  const activeCatalogSub: CatalogSubPageId | null =
    activeSection === 'catalog' && rawSub && VALID_CATALOG_SUBS.has(rawSub as CatalogSubPageId)
      ? (rawSub as CatalogSubPageId)
      : null;
  const activeAiSub: AiSubPageId | null =
    activeSection === 'ai' && rawSub && VALID_AI_SUBS.has(rawSub as AiSubPageId)
      ? (rawSub as AiSubPageId)
      : null;
  const activeSubPage: string | null = activeCatalogSub || activeAiSub;

  const prevNavKeyRef = useRef<string>(
    `${activeSection || ''}:${activeSubPage || ''}`
  );
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [navDirection, setNavDirection] = useState<'initial' | 'forward' | 'back'>('initial');
  const [isMobileHeaderScrolled, setIsMobileHeaderScrolled] = useState(false);
  const [profilesViewMode, setProfilesViewMode] = useState<'grid' | 'list'>(() =>
    readSavedProfilesViewMode('grid')
  );

  const handleProfilesViewModeChange = (mode: 'grid' | 'list') => {
    setProfilesViewMode(mode);
    saveProfilesViewMode(mode);
  };

  useEffect(() => {
    const nextKey = `${activeSection || ''}:${activeSubPage || ''}`;
    const prevKey = prevNavKeyRef.current;
    if (prevKey !== nextKey) {
      const [prevSec, prevSub] = prevKey.split(':');
      if (activeSection !== null && (prevSec === '' || (!prevSub && activeSubPage))) {
        setNavDirection('forward');
      } else if (activeSection === null || (prevSub && !activeSubPage)) {
        setNavDirection('back');
      }
      prevNavKeyRef.current = nextKey;
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
      setIsMobileHeaderScrolled(false);
    }
  }, [activeSection, activeSubPage]);

  const openSection = (section: SettingsSectionId) => {
    setNavDirection('forward');
    navigate('settings', { section });
  };

  const openSubPage = (section: 'catalog' | 'ai', sub: string) => {
    setNavDirection('forward');
    navigate('settings', { section, sub });
  };

  const goBackToRoot = () => {
    if (activeReturnTarget) {
      returnToCallerOrNavigate('settings');
      return;
    }
    setNavDirection('back');
    navigate('settings', undefined, { replace: true });
  };

  const goBackToHub = (section: 'catalog' | 'ai') => {
    setNavDirection('back');
    navigate('settings', { section }, { replace: true });
  };

  const getMobileSectionTitle = (section: SettingsSectionId): string => {
    if (section === 'catalog' && activeCatalogSub) {
      return CATALOG_SUB_PAGE_TITLES[activeCatalogSub];
    }
    if (section === 'ai' && activeAiSub) {
      return AI_SUB_PAGE_TITLES[activeAiSub];
    }
    switch (section) {
      case 'profiles':
        return t('settings.profilesHeading');
      case 'appearance':
        return t('settings.appearanceHeading');
      case 'language':
        return t('settings.languageHeading');
      case 'shelf-rules':
        return t('settings.rowShelfRulesTitle');
      case 'matching-rules':
        return t('settings.rowMatchingRulesTitle');
      case 'catalog':
        return t('settings.rowCatalogTitle');
      case 'ai':
        return t('settings.rowAiTitle');
      case 'query-usage':
        return t('settings.rowQueryUsageTitle');
      case 'offline-storage':
        return t('settings.rowOfflineStorageTitle');
      case 'backup':
        return t('settings.rowBackupTitle');
      case 'dev-tools':
        return t('settings.rowDevToolsTitle');
      case 'whats-new':
        return t('settings.rowWhatsNewTitle');
      case 'guides':
        return t('settings.rowGuidesTitle');
      case 'icon-legend':
        return 'Icon Legend';
      case 'privacy':
        return t('settings.rowPrivacyTitle');
      case 'terms':
        return t('settings.rowTermsTitle');
      case 'impressum':
        return t('settings.rowImpressumTitle');
      case 'rate':
        return t('settings.rowRateAppTitle');
      case 'feedback':
        return t('settings.rowSendFeedbackTitle');
      case 'donate':
        return t('settings.rowDonateTitle');
      default:
        return t('settings.heading');
    }
  };

  const handleScrollContainer = (e: React.UIEvent<HTMLDivElement>) => {
    setIsMobileHeaderScrolled(e.currentTarget.scrollTop > 8);
  };

  const renderMobileTopBar = (section: SettingsSectionId | null) => {
    const isRoot = section === null;
    const title = isRoot ? t('settings.heading') : getMobileSectionTitle(section);
    const translucentTopBar =
      state.settings.translucentTopBar ?? (state.settings.nativeAppStyle !== false);
    const isProfilesSection = section === 'profiles';
    return (
      <header
        data-settings-mobile-bar="true"
        data-translucent-top={translucentTopBar ? 'true' : 'false'}
        className={`lg:hidden absolute top-0 left-0 right-0 z-30 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-1.5 transition-colors duration-200 ${
          isMobileHeaderScrolled
            ? translucentTopBar
              ? 'lr-top-bar-glass'
              : 'bg-canvas'
            : 'bg-transparent'
        }`}
      >
        <div className="px-safe">
          <div
            className={`px-3 sm:px-5 grid items-center h-14 gap-2 ${
              isProfilesSection
                ? 'grid-cols-[minmax(44px,1fr)_minmax(0,auto)_minmax(82px,1fr)]'
                : 'grid-cols-[44px_1fr_44px]'
            }`}
          >
          <div className="flex items-center justify-start">
            {!isRoot && (
              <button
                type="button"
                data-settings-mobile-back="true"
                onClick={() => {
                  if (section === 'catalog' && activeCatalogSub) {
                    goBackToHub('catalog');
                  } else if (section === 'ai' && activeAiSub) {
                    goBackToHub('ai');
                  } else {
                    goBackToRoot();
                  }
                }}
                aria-label={
                  section === 'catalog' && activeCatalogSub
                    ? `Back to ${t('settings.rowCatalogTitle')}`
                    : section === 'ai' && activeAiSub
                      ? `Back to ${t('settings.rowAiTitle')}`
                      : activeReturnTarget?.label
                        ? `Back to ${activeReturnTarget.label}`
                        : activeReturnTarget
                          ? 'Back'
                          : t('settings.backToSettings')
                }
                className="w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer"
              >
                <Icon name="chevronLeft" className="w-5 h-5" />
              </button>
            )}
          </div>

          <h1 className="font-sans text-[15px] font-semibold text-ink text-center truncate px-1 min-w-0">
            {title}
          </h1>

          <div className="flex items-center justify-end">
            {isRoot && (
              <button
                type="button"
                data-settings-mobile-close="true"
                onClick={() => goBackOrNavigate('home')}
                aria-label="Close settings"
                className="w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer"
              >
                <Icon name="close" className="w-5 h-5" />
              </button>
            )}
            {isProfilesSection && (
              <ProfilesViewToggle
                viewMode={profilesViewMode}
                onChange={handleProfilesViewModeChange}
                variant="header"
              />
            )}
          </div>
          </div>
        </div>
      </header>
    );
  };

  // Field Help Popover state
  const [openHelpKeys, setOpenHelpKeys] = useState<Record<string, boolean>>({});
  const toggleHelp = (key: string) => {
    setOpenHelpKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Query usage live updates
  const [, setQueryUsageTick] = useState(0);
  useEffect(() => {
    return queryLogger.subscribe(() => setQueryUsageTick((t) => t + 1));
  }, []);

  // Inline confirmation for Reset Sample Data & Clear All Test Data
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);

  // Dev Mode 5-tap unlock

  const [versionTapCount, setVersionTapCount] = useState(0);
  const isDevToolsVisible = Boolean(
    (import.meta as any).env?.DEV || state.settings.devModeUnlocked
  );

  const handleVersionTap = async () => {
    if (isDevToolsVisible) return;
    const next = versionTapCount + 1;
    if (next >= 5) {
      setVersionTapCount(0);
      await store.updateSettings({ devModeUnlocked: true });
      store.notify(t('devTools.unlockNotice'), 'success');
    } else {
      setVersionTapCount(next);
    }
  };

  // Google Books state
  const [proxyUrl, setProxyUrl] = useState(() => getDeviceBooksProxyUrl());
  const [proxyError, setProxyError] = useState('');
  const [checkingGoogle, setCheckingGoogle] = useState(false);
  const [googleReport, setGoogleReport] = useState('');
  const [googleTone, setGoogleTone] = useState<'idle' | 'success' | 'error'>('idle');
  const [googleKeyStatus, setGoogleKeyStatus] = useState<
    'unknown' | 'configured' | 'shared-quota' | 'static-host' | 'device-proxy'
  >(() => (getDeviceBooksProxyUrl() ? 'device-proxy' : 'unknown'));

  // Catalog Metadata Sync state
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [catalogSyncProgress, setCatalogSyncProgress] = useState('');
  const [catalogSyncReport, setCatalogSyncReport] = useState('');
  const [catalogSyncTone, setCatalogSyncTone] = useState<'idle' | 'success' | 'error'>('idle');

  // Server Sync & Reconciliation outbox state
  const [syncEndpointDraft, setSyncEndpointDraft] = useState(state.settings.syncEndpointUrl || '');
  const [syncEndpointError, setSyncEndpointError] = useState('');
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot | null>(null);
  const [syncReport, setSyncReport] = useState('');
  const [syncReportTone, setSyncReportTone] = useState<'idle' | 'success' | 'error'>('idle');

  useEffect(() => {
    setSyncEndpointDraft(state.settings.syncEndpointUrl || '');
  }, [state.settings.syncEndpointUrl]);

  useEffect(() => {
    let cancelled = false;
    const syncSvc = store.getSyncService?.();
    if (!syncSvc) return;
    const refresh = () => {
      syncSvc
        .getStatus()
        .then((snap) => {
          if (!cancelled) setSyncStatus(snap);
        })
        .catch(() => {});
    };
    refresh();
    const unsub = syncSvc.subscribe(refresh);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [store, state.settings.syncEndpointUrl, activeSection]);

  // Gift & Bookstore Links state
  const [customStoreNameDraft, setCustomStoreNameDraft] = useState(
    state.settings.customGiftStoreName || ''
  );
  const [customStoreUrlDraft, setCustomStoreUrlDraft] = useState(
    state.settings.customGiftStoreUrl || ''
  );
  useEffect(() => {
    setCustomStoreNameDraft(state.settings.customGiftStoreName || '');
    setCustomStoreUrlDraft(state.settings.customGiftStoreUrl || '');
  }, [state.settings.customGiftStoreName, state.settings.customGiftStoreUrl]);

  // LLM State
  const [selectedLlmProvider, setSelectedLlmProvider] = useState<LlmProvider>(
    state.settings.llmProvider || 'server-gemini'
  );
  const [llmCloudflareUrl, setLlmCloudflareUrl] = useState(state.settings.llmCloudflareUrl || '');
  const [llmBaseUrl, setLlmBaseUrl] = useState(state.settings.llmBaseUrl || '');
  const [llmModel, setLlmModel] = useState(state.settings.llmModel || 'gemini-4-hydrogen');
  const [llmApiKey, setLlmApiKey] = useState(state.settings.llmApiKey || '');
  const [showLlmApiKey, setShowLlmApiKey] = useState(false);
  const [llmCustomPromptHint, setLlmCustomPromptHint] = useState(
    state.settings.llmCustomPromptHint || ''
  );
  const [llmPromptsDraft, setLlmPromptsDraft] = useState<Record<string, string>>(() => ({
    ...createDefaultLlmPrompts(),
    ...(state.settings.llmPrompts || {}),
  }));
  useEffect(() => {
    setLlmPromptsDraft({
      ...createDefaultLlmPrompts(),
      ...(state.settings.llmPrompts || {}),
    });
  }, [state.settings.llmPrompts]);
  const [testingLlm, setTestingLlm] = useState(false);
  const [llmReport, setLlmReport] = useState('');
  const [llmTone, setLlmTone] = useState<'idle' | 'success' | 'error'>('idle');

  // Tagging & AI enrichment state
  const [customEndpointUrl, setCustomEndpointUrl] = useState(state.settings.aiEndpointUrl || '');
  const [customEndpointTimeout, setCustomEndpointTimeout] = useState(
    state.settings.aiTimeoutMs || 6000
  );
  const [customEndpointError, setCustomEndpointError] = useState('');
  const [testingAdapter, setTestingAdapter] = useState(false);
  const [enrichingCatalog, setEnrichingCatalog] = useState(false);
  const [lastAdapterTestReport, setLastAdapterTestReport] = useState('');

  // Copy feedback & refresh state
  const [copiedLlmScript, setCopiedLlmScript] = useState(false);
  const [copiedBooksScript, setCopiedBooksScript] = useState(false);
  const [refreshingApp, setRefreshingApp] = useState(false);
  const [isSidebarArtworkPickerOpen, setIsSidebarArtworkPickerOpen] = useState(false);
  const [appearanceTab, setAppearanceTab] = useState<'themes' | 'cards' | 'details' | 'chrome'>(
    'themes'
  );
  const [appearanceTabDir, setAppearanceTabDir] = useState<'initial' | 'forward' | 'back'>(
    'initial'
  );
  const handleSelectAppearanceTab = (next: 'themes' | 'cards' | 'details' | 'chrome') => {
    const order = ['themes', 'cards', 'details', 'chrome'] as const;
    const prevIdx = order.indexOf(appearanceTab);
    const nextIdx = order.indexOf(next);
    if (nextIdx === prevIdx) return;
    setAppearanceTabDir(nextIdx > prevIdx ? 'forward' : 'back');
    setAppearanceTab(next);
  };
  const [appearanceOpenPanels, setAppearanceOpenPanels] = useState<
    Record<AppearancePanelId, boolean>
  >({
    cardsLayout: true,
    cardsBadges: false,
    cardsGallery: false,
    cardsHomeRotation: false,
    detailsLayout: true,
    detailsTint: false,
    chromeNav: true,
    chromeSidebar: false,
    chromePresets: false,
  });
  const toggleAppearancePanel = (id: AppearancePanelId) => {
    const cardsPanels: AppearancePanelId[] = [
      'cardsLayout',
      'cardsBadges',
      'cardsGallery',
      'cardsHomeRotation',
    ];
    if (cardsPanels.includes(id)) {
      setAppearanceOpenPanels((prev) => {
        const willOpen = !prev[id];
        return {
          ...prev,
          cardsLayout: willOpen && id === 'cardsLayout',
          cardsBadges: willOpen && id === 'cardsBadges',
          cardsGallery: willOpen && id === 'cardsGallery',
          cardsHomeRotation: willOpen && id === 'cardsHomeRotation',
        };
      });
      return;
    }
    setAppearanceOpenPanels((prev) => ({ ...prev, [id]: !prev[id] }));
  };
  const [cardConfigScope, setCardConfigScope] = useState<'global' | BookCardSectionKey>('global');
  const [cardPreviewLayout, setCardPreviewLayout] = useState<'grid' | 'list'>('grid');
  const [cardsPreviewSurface, setCardsPreviewSurface] = useState<'book' | 'bright'>('book');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Storage and sync metrics — computed lazily outside render so Settings toggles stay instant
  const [storageRefreshTick, setStorageRefreshTick] = useState(0);
  const [storageUsage, setStorageUsage] = useState<{
    stateBytes: number;
    auxBytes: number;
    totalBytes: number;
    coverDataUrlBytes: number;
    notePhotoDataUrlBytes: number;
    formatted: string;
  }>({
    stateBytes: 0,
    auxBytes: 0,
    totalBytes: 0,
    coverDataUrlBytes: 0,
    notePhotoDataUrlBytes: 0,
    formatted: '—',
  });
  const stateRefForStorage = useRef(state);
  stateRefForStorage.current = state;
  const storageCacheKey = `${state.books.length}|${state.profiles.length}|${state.rotations.length}|${state.notifications?.length || 0}|${storageRefreshTick}`;

  useEffect(() => {
    if (activeSection !== null && activeSection !== 'offline-storage') return;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      setStorageUsage(estimateAppStorageUsage(stateRefForStorage.current));
    };
    const idleTimer =
      typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function'
        ? window.requestIdleCallback(run, { timeout: 600 })
        : null;
    const fallbackTimer =
      idleTimer === null ? setTimeout(run, 120) : null;
    return () => {
      cancelled = true;
      if (idleTimer !== null && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleTimer);
      }
      if (fallbackTimer !== null) clearTimeout(fallbackTimer);
    };
  }, [activeSection, storageCacheKey]);

  const [storageMediaMode, setStorageMediaMode] = useState<StorageMediaMode>(null);
  const [detailedStorage, setDetailedStorage] = useState<Awaited<
    ReturnType<typeof getDetailedStorageBreakdown>
  > | null>(null);

  useEffect(() => {
    if (activeSection !== 'offline-storage') return;
    let cancelled = false;
    getDetailedStorageBreakdown(stateRefForStorage.current)
      .then((res) => {
        if (!cancelled) setDetailedStorage(res);
      })
      .catch(() => {
        if (!cancelled) setDetailedStorage(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSection, storageCacheKey]);

  const adapterDiagnostics = useMemo(
    () =>
      activeSection === 'ai' || activeSection === null || activeSection === 'dev-tools'
        ? store.getTaggingService().getAdapterDiagnostics(state.settings)
        : [],
    [
      store,
      activeSection,
      state.settings.aiAdapterId,
      state.settings.aiEndpointUrl,
      state.settings.llmProvider,
      state.settings.llmCloudflareUrl,
      state.settings.llmBaseUrl,
    ]
  );
  const selectedAdapter = useMemo(
    () =>
      adapterDiagnostics.find((a) => a.id === state.settings.aiAdapterId) ||
      adapterDiagnostics[0] ||
      null,
    [adapterDiagnostics, state.settings.aiAdapterId]
  );

  const booksNeedingGoogleSyncCount = useMemo(() => {
    if (activeSection !== 'catalog') return 0;
    return state.books.filter((b) => {
      const hasGoogle = b.sources.some(
        (s) => String(s?.provider || '').toLowerCase() === 'google-books'
      );
      return !hasGoogle || !b.coverUrl || !b.pageCount || !b.publishedYear || !getBookSynopsis(b);
    }).length;
  }, [activeSection, state.books]);

  // Appearance handlers
  const handleSelectThemePreset = async (presetId: ThemePresetId) => {
    const preset = THEME_PRESETS[presetId];
    if (!preset) return;
    await store.updateSettings({
      theme: preset.mode,
      themePreset: preset.id,
    });
  };

  const handleToggleSystemAuto = async () => {
    if (state.settings.theme === 'system') {
      const effective = resolveEffectiveThemeConfig(
        'system',
        state.settings.themePreset,
        typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches
      );
      await store.updateSettings({
        theme: effective.mode,
        themePreset: effective.id,
      });
    } else {
      await store.updateSettings({ theme: 'system' });
    }
  };

  const handleBookDetailStyleChange = async (bookDetailStyle: BookDetailStyle) => {
    await store.updateSettings({ bookDetailStyle });
  };

  const handleBookDetailCoverModeChange = async (bookDetailCoverMode: 'standard' | 'large') => {
    await store.updateSettings({ bookDetailCoverMode });
  };

  const handleBookDetailSectionStyleChange = async (bookDetailSectionStyle: 'cards' | 'flat') => {
    await store.updateSettings({ bookDetailSectionStyle });
  };

  const handleBookViewModeChange = async (bookViewMode: BookViewMode) => {
    await store.updateSettings({ bookViewMode });
  };

  const updateScopedBookCardConfig = async (patch: Partial<BookCardDisplayConfig>) => {
    if (cardConfigScope === 'global') {
      const updates: Record<string, unknown> = {};
      if (patch.size !== undefined) updates.bookCardSize = patch.size;
      if (patch.customWidth !== undefined) {
        updates.bookCardCustomWidth = normalizeBookCardCustomWidth(patch.customWidth);
      }
      if (patch.aspectRatio !== undefined) updates.coverAspectRatio = patch.aspectRatio;
      if (patch.coverCorners !== undefined) updates.coverCorners = patch.coverCorners;
      if (patch.infoPlacement !== undefined) updates.bookCardInfoPlacement = patch.infoPlacement;
      if (patch.cardFrame !== undefined) updates.bookCardFrame = patch.cardFrame;
      if (patch.showCoverOverlays !== undefined) {
        updates.showBookCoverOverlays = patch.showCoverOverlays;
      }
      if (patch.fields !== undefined) updates.bookCardFields = patch.fields;
      if (patch.ageFormat !== undefined) updates.bookCardAgeFormat = patch.ageFormat;
      if (patch.textAlign !== undefined) updates.bookCardTextAlign = patch.textAlign;
      if (patch.suggestionHint !== undefined) updates.bookCardSuggestionHint = patch.suggestionHint;
      await store.updateSettings(updates as any);
      return;
    }

    const existingOverrides = state.settings.bookCardSectionOverrides || {};
    const currentSection = existingOverrides[cardConfigScope] || {};
    await store.updateSettings({
      bookCardSectionOverrides: {
        ...existingOverrides,
        [cardConfigScope]: {
          ...currentSection,
          ...patch,
          ...(patch.customWidth !== undefined
            ? { customWidth: normalizeBookCardCustomWidth(patch.customWidth) }
            : {}),
        },
      },
    });
  };

  const resetScopedBookCardConfig = async () => {
    if (cardConfigScope === 'global') {
      await store.updateSettings({
        bookCardSize: 'compact',
        bookCardCustomWidth: NUMERIC_BOUNDS.bookCardCustomWidthDefault,
        coverAspectRatio: 'portrait',
        coverCorners: 'sharp',
        bookCardInfoPlacement: 'below',
        bookCardFrame: 'borderless',
        showBookCoverOverlays: true,
        bookCardFields: ['title', 'author', 'age', 'format', 'usage'],
        bookCardAgeFormat: 'full',
        bookCardTextAlign: 'left',
        bookCardSuggestionHint: [],
      });
      return;
    }
    const nextOverrides = { ...(state.settings.bookCardSectionOverrides || {}) };
    delete nextOverrides[cardConfigScope];
    await store.updateSettings({ bookCardSectionOverrides: nextOverrides });
  };

  const handleSidebarArtworkChange = async (sidebarArtworkMode: SidebarArtworkMode) => {
    await store.updateSettings({ sidebarArtworkMode });
  };

  const handleSidebarArtworkStyleChange = async (sidebarArtworkStyle: SidebarArtworkStyle) => {
    await store.updateSettings({ sidebarArtworkStyle });
  };

  const handleSidebarDividerStyleChange = async (sidebarDividerStyle: SidebarDividerStyle) => {
    await store.updateSettings({ sidebarDividerStyle });
  };

  const handleLanguageChange = async (language: string) => {
    await store.updateSettings({ language: language as any });
  };

  const handleToggleShowBookDescription = async () => {
    await store.updateSettings({
      showBookDescription: state.settings.showBookDescription === false,
    });
  };

  const handleToggleDynamicTint = async () => {
    await store.updateSettings({ dynamicCoverTint: state.settings.dynamicCoverTint === false });
  };

  const handleToggleDynamicTintAccent = async () => {
    await store.updateSettings({
      dynamicCoverTintAccent: !state.settings.dynamicCoverTintAccent,
    });
  };

  const handleDynamicTintStyleChange = async (dynamicCoverTintStyle: 'circular' | 'linear') => {
    await store.updateSettings({ dynamicCoverTintStyle });
  };

  const handleDynamicTintBehaviorChange = async (
    dynamicCoverTintBehavior: 'fixed' | 'scroll' | 'header'
  ) => {
    await store.updateSettings({ dynamicCoverTintBehavior });
  };

  const handleDynamicTintModeChange = async (dynamicCoverTintMode: DynamicCoverTintMode) => {
    await store.updateSettings({ dynamicCoverTintMode });
  };

  const handleDynamicTintCircularFadeChange = async (dynamicCoverTintCircularFade: number) => {
    await store.updateSettings({ dynamicCoverTintCircularFade });
  };

  const handleDynamicTintLinearFadeChange = async (dynamicCoverTintLinearFade: number) => {
    await store.updateSettings({ dynamicCoverTintLinearFade });
  };

  const handleToggleTranslucentTopBar = async () => {
    const current =
      state.settings.translucentTopBar ?? (state.settings.nativeAppStyle !== false);
    await store.updateSettings({ translucentTopBar: !current });
  };

  const handleToggleTranslucentBottomBar = async () => {
    const current =
      state.settings.translucentBottomBar ?? (state.settings.nativeAppStyle !== false);
    await store.updateSettings({ translucentBottomBar: !current });
  };

  const handleTopNavStyleChange = async (topNavStyle: TopNavStyle) => {
    await store.updateSettings({ topNavStyle });
  };

  const handleBottomNavStyleChange = async (bottomNavStyle: BottomNavStyle) => {
    await store.updateSettings({ bottomNavStyle });
  };

  const handleBookCardShadowChange = async (bookCardShadow: BookCardShadowMode) => {
    await store.updateSettings({ bookCardShadow });
  };

  const handleHomeActiveRotationStyleChange = async (
    homeActiveRotationStyle: HomeActiveRotationStyle
  ) => {
    await store.updateSettings({ homeActiveRotationStyle });
  };

  const handleHomeActiveRotationProgressStyleChange = async (
    homeActiveRotationProgressStyle: HomeActiveRotationProgressStyle
  ) => {
    await store.updateSettings({ homeActiveRotationProgressStyle });
  };

  const [presetPromptDraft, setPresetPromptDraft] = useState(
    state.settings.presetIllustrationPromptTemplate || DEFAULT_PRESET_ILLUSTRATION_PROMPT
  );
  useEffect(() => {
    setPresetPromptDraft(
      state.settings.presetIllustrationPromptTemplate || DEFAULT_PRESET_ILLUSTRATION_PROMPT
    );
  }, [state.settings.presetIllustrationPromptTemplate]);

  const handleTogglePresetDecorations = async () => {
    await store.updateSettings({
      showPresetDecorations: state.settings.showPresetDecorations === false,
    });
  };

  const handlePresetCornerArtSizeChange = async (presetCornerArtSize: PresetCornerArtSize) => {
    await store.updateSettings({ presetCornerArtSize });
  };

  const handleSavePresetPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetPromptDraft.trim() || DEFAULT_PRESET_ILLUSTRATION_PROMPT;
    await store.updateSettings({ presetIllustrationPromptTemplate: trimmed });
    store.notify('Saved preset illustration prompt template.', 'success');
  };

  const handleResetPresetPrompt = async () => {
    setPresetPromptDraft(DEFAULT_PRESET_ILLUSTRATION_PROMPT);
    await store.updateSettings({
      presetIllustrationPromptTemplate: DEFAULT_PRESET_ILLUSTRATION_PROMPT,
    });
    store.notify('Restored default preset illustration prompt.', 'info');
  };

  // Presets & freshness handlers
  const handlePresetDaysBeforeChange = async (val: number) => {
    const clamped = Math.max(0, Math.min(30, val));
    await store.updateSettings({ presetAlertDaysBefore: clamped });
  };

  const handlePresetDaysAfterChange = async (val: number) => {
    const clamped = Math.max(0, Math.min(30, val));
    await store.updateSettings({ presetAlertDaysAfter: clamped });
  };

  const handleToggleRotationHistoryInsights = async () => {
    await store.updateSettings({
      enableRotationHistoryInsights: state.settings.enableRotationHistoryInsights === false,
    });
  };

  const handleToggleCoverUsageAdornos = async () => {
    await store.updateSettings({
      showCoverUsageAdornos: state.settings.showCoverUsageAdornos === false,
    });
  };

  const handleToggleStaleBookSpotlight = async () => {
    await store.updateSettings({
      enableStaleBookSpotlight: state.settings.enableStaleBookSpotlight === false,
    });
  };

  const handleStaleBookDaysChange = async (val: number) => {
    const clamped = Math.max(3, Math.min(60, val));
    await store.updateSettings({ staleBookDays: clamped });
  };

  // Metadata provider handlers
  const handleToggleMetadataProvider = async (providerId: string) => {
    const current = state.settings.enabledMetadataProviders || [];
    const updated = current.includes(providerId)
      ? current.filter((id) => id !== providerId)
      : [...current, providerId];
    await store.updateSettings({ enabledMetadataProviders: updated });
  };

  const handleToggleRetainRaw = async () => {
    await store.updateSettings({
      retainRawProviderPayloads: !state.settings.retainRawProviderPayloads,
    });
  };

  const handleToggleSearchWhileTyping = async () => {
    await store.updateSettings({
      searchWhileTyping: !state.settings.searchWhileTyping,
    });
  };

  // Gift & Bookstore links handlers
  const handleToggleGiftStore = async (storeId: 'bookshop' | 'amazon') => {
    const current = Array.isArray(state.settings.enabledGiftStores)
      ? state.settings.enabledGiftStores
      : ['bookshop', 'amazon'];
    const updated = current.includes(storeId)
      ? current.filter((id) => id !== storeId)
      : [...current, storeId];
    await store.updateSettings({ enabledGiftStores: updated });
  };

  const handleAmazonDomainChange = async (amazonDomain: string) => {
    await store.updateSettings({ amazonDomain: amazonDomain as any });
  };

  const handleSaveCustomGiftStore = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = customStoreUrlDraft.trim();
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      store.notify('Custom bookstore URL must start with https:// or http://', 'error');
      return;
    }
    await store.updateSettings({
      customGiftStoreName: customStoreNameDraft.trim().slice(0, 60),
      customGiftStoreUrl: cleanUrl.slice(0, 300),
    });
    store.notify('Saved bookstore preferences.', 'success');
  };

  // Google Books verification
  const handleVerifyGoogleBooks = async (isProxySave = false) => {
    setCheckingGoogle(true);
    setGoogleReport('');
    setGoogleTone('idle');

    try {
      const diag = await catalogService.checkProviderHealth('google-books');
      if (proxyUrl) {
        setGoogleKeyStatus('device-proxy');
      } else if (diag.keyConfigured === true) {
        setGoogleKeyStatus('configured');
      } else if (diag.keyConfigured === false) {
        setGoogleKeyStatus('shared-quota');
      }

      const keyModeSuffix = proxyUrl
        ? ' · Auth: Personal device Books proxy'
        : diag.keyConfigured === true
          ? ' · Auth: Dedicated server key (GOOGLE_BOOKS_API_KEY)'
          : diag.keyConfigured === false
            ? ' · Auth: Shared anonymous quota (set GOOGLE_BOOKS_API_KEY on server or connect a personal proxy URL)'
            : '';

      if (diag.ok) {
        setGoogleTone('success');
        const prefixLabel = isProxySave
          ? `Personal proxy saved & verified (${diag.latencyMs} ms)`
          : `Google Books API working (${diag.latencyMs} ms)`;
        setGoogleReport(
          `${prefixLabel} · Retrieved "${diag.matchedTitle}"${
            diag.externalId ? ` [id: ${diag.externalId}]` : ''
          } · Cover image: ${diag.hasCover ? 'Yes' : 'None on this edition'}${keyModeSuffix}.`
        );
        store.notify(
          isProxySave
            ? `Personal Books proxy verified (${diag.latencyMs} ms).`
            : `Google Books API connected (${diag.latencyMs} ms).`,
          'success'
        );
      } else {
        setGoogleTone('error');
        setGoogleReport(`Google Books check issue: ${diag.error || 'Unreachable'}${keyModeSuffix}`);
        store.notify('Google Books API check failed.', 'error');
      }
    } catch (err) {
      setGoogleTone('error');
      setGoogleReport(err instanceof Error ? err.message : 'Google Books API check failed.');
      store.notify('Google Books API check failed.', 'error');
    } finally {
      setCheckingGoogle(false);
    }
  };

  const handleSaveProxyUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = proxyUrl.trim();
    if (trimmed && !/^https?:\/\//i.test(trimmed)) {
      setProxyError('Please enter a valid URL starting with https://');
      return;
    }
    setProxyError('');
    setDeviceBooksProxyUrl(trimmed);
    store.notify('Saved personal Books proxy URL.', 'success');
    handleVerifyGoogleBooks(true);
  };

  const handleClearProxyUrl = () => {
    setProxyUrl('');
    setProxyError('');
    setDeviceBooksProxyUrl('');
    setGoogleKeyStatus('unknown');
    store.notify('Cleared personal device Books proxy.', 'info');
  };

  const handleSyncLibraryMetadata = async (forceAll = false) => {
    setSyncingCatalog(true);
    setCatalogSyncProgress('Updating Library…');
    setCatalogSyncReport('');
    setCatalogSyncTone('idle');

    try {
      const summary = await store.syncExistingCatalogMetadata(catalogService, {
        forceAll,
        onProgress: ({ current, total }: { current: number; total: number }) => {
          setCatalogSyncProgress(`Updating ${current}/${total}…`);
        },
      });

      if (summary.updatedCount === 0 && summary.errorsCount > 0) {
        setCatalogSyncTone('error');
        setCatalogSyncReport(
          `Could not reach catalog providers for ${summary.errorsCount} book(s). Verify your Google Books connection above and try again.`
        );
      } else {
        setCatalogSyncTone('success');
        const parts = [
          `Checked ${summary.checkedCount} book(s)`,
          `${summary.updatedCount} updated`,
          summary.addedGoogleSourceCount > 0
            ? `${summary.addedGoogleSourceCount} linked to Google Books`
            : '',
          summary.addedCoversCount > 0 ? `${summary.addedCoversCount} new cover(s) added` : '',
          summary.addedDescriptionsCount > 0
            ? `${summary.addedDescriptionsCount} description(s) added`
            : '',
          summary.skippedCount > 0 ? `${summary.skippedCount} already complete` : '',
        ].filter(Boolean);
        setCatalogSyncReport(`${parts.join(' · ')}.`);
      }
    } catch (err) {
      setCatalogSyncTone('error');
      setCatalogSyncReport(err instanceof Error ? err.message : 'Library metadata update failed.');
    } finally {
      setSyncingCatalog(false);
      setCatalogSyncProgress('');
    }
  };

  // LLM handlers
  const handleSaveLlmSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await store.updateSettings({
      llmProvider: selectedLlmProvider,
      llmCloudflareUrl: llmCloudflareUrl.trim(),
      llmBaseUrl: llmBaseUrl.trim(),
      llmModel: llmModel.trim(),
      llmApiKey: llmApiKey.trim(),
      llmCustomPromptHint: llmCustomPromptHint.trim(),
    });
    store.notify('Saved AI Assistant connection preferences.', 'success');
  };

  const handleSaveLlmPrompts = async () => {
    await store.updateSettings({
      llmPrompts: llmPromptsDraft,
    });
    store.notify('Saved AI prompt instructions.', 'success');
  };

  const handleResetSingleLlmPrompt = async (promptId: string) => {
    const fallback = (DEFAULT_LLM_PROMPTS as Record<string, string>)[promptId] || '';
    const next = { ...llmPromptsDraft, [promptId]: fallback };
    setLlmPromptsDraft(next);
    await store.updateSettings({ llmPrompts: next });
    store.notify('Restored default prompt.', 'info');
  };

  const handleTestLlm = async () => {
    setTestingLlm(true);
    setLlmReport('');
    setLlmTone('idle');

    try {
      const draftSettings = {
        ...state.settings,
        llmProvider: selectedLlmProvider,
        llmCloudflareUrl: llmCloudflareUrl.trim(),
        llmBaseUrl: llmBaseUrl.trim(),
        llmModel: llmModel.trim(),
        llmApiKey: llmApiKey.trim(),
      };
      const report = (await testLlmConnection(draftSettings)) as any;
      setLlmTone(report.ok ? 'success' : 'error');
      setLlmReport(
        `${report.message} (Provider: ${report.provider || 'gemini'}${
          report.model ? `, Model: ${report.model}` : ''
        }${report.latencyMs ? `, ${report.latencyMs}ms` : ''})`
      );
      store.notify(
        report.ok ? 'LLM connection verified!' : 'LLM connection check failed.',
        report.ok ? 'success' : 'error'
      );
    } catch (err) {
      setLlmTone('error');
      setLlmReport(err instanceof Error ? err.message : String(err));
      store.notify('LLM connection test failed.', 'error');
    } finally {
      setTestingLlm(false);
    }
  };

  // Tagging & AI Enrichment handlers
  const handleToggleAutoLocalTagging = async () => {
    await store.updateSettings({
      autoLocalTagging: state.settings.autoLocalTagging === false,
    });
  };

  const handleToggleAutoInferAgeRange = async () => {
    await store.updateSettings({
      autoInferAgeRange: !state.settings.autoInferAgeRange,
    });
  };

  const handleToggleAiOptIn = async () => {
    await store.updateSettings({
      aiEnrichmentOptIn: !state.settings.aiEnrichmentOptIn,
    });
  };

  const handleSelectAiAdapter = async (adapterId: string) => {
    setLastAdapterTestReport('');
    await store.updateSettings({ aiAdapterId: adapterId });
  };

  const handleSaveCustomEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customEndpointUrl.trim();
    if (trimmed && !/^https?:\/\//i.test(trimmed)) {
      setCustomEndpointError('Please enter a valid URL starting with https:// or http://localhost');
      return;
    }
    setCustomEndpointError('');
    await store.updateSettings({
      aiEndpointUrl: trimmed,
      aiTimeoutMs: Number(customEndpointTimeout),
    });
    store.notify('Saved custom AI endpoint configuration.', 'success');
  };

  const handleEnrichAllBooks = async () => {
    setEnrichingCatalog(true);
    try {
      await store.enrichAllCatalogBooks();
    } catch (err) {
      store.notify(err instanceof Error ? err.message : 'Catalog enrichment failed.', 'error');
    } finally {
      setEnrichingCatalog(false);
    }
  };

  const handleTestAiAdapter = async () => {
    setTestingAdapter(true);
    setLastAdapterTestReport('');
    try {
      const probe = await store.getTaggingService().testAdapterConnection(state.settings);
      const engineDesc = probe.usedAi
        ? `AI Adapter (${probe.adapterId})`
        : `Local Rules (${probe.fallbackReason || 'offline'})`;
      setLastAdapterTestReport(
        `Sample probe ("The Snowy Day") -> Topics: ${(
          probe.tagSlugs || getBookTagSlugs({ tags: probe.tags })
        ).join(', ')} · ${probe.readingLevelHint} · Engine: ${engineDesc}`
      );
    } catch (err) {
      setLastAdapterTestReport(err instanceof Error ? err.message : 'Pipeline test failed.');
    } finally {
      setTestingAdapter(false);
    }
  };

  const handleResetProviderDefaults = async () => {
    setLastAdapterTestReport('');
    await store.resetProviderSettingsToSafeDefaults();
    setCustomEndpointUrl('');
    setCustomEndpointTimeout(6000);
  };

  // Smart Discovery & Home Feed Settings
  const [clearingVectorCache, setClearingVectorCache] = useState(false);
  const discoverySettings = useMemo(
    () => normalizeDiscoverySettings(state.settings?.discoverySettings),
    [state.settings?.discoverySettings]
  );
  const configurableHomeShelves = useMemo(
    () => getConfigurableHomeShelves(clientConfig),
    [clientConfig]
  );

  const updateDiscoverySettings = async (
    patch: Partial<ReturnType<typeof normalizeDiscoverySettings>>
  ) => {
    await store.updateSettings({
      discoverySettings: {
        ...discoverySettings,
        ...patch,
      },
    });
  };

  const toggleDiscoveryShelfPin = async (shelfKey: string) => {
    const pinned = new Set(discoverySettings.pinnedShelfKeys);
    const disabled = new Set(discoverySettings.disabledShelfKeys);
    if (pinned.has(shelfKey)) {
      pinned.delete(shelfKey);
    } else {
      pinned.add(shelfKey);
      disabled.delete(shelfKey);
    }
    await updateDiscoverySettings({
      pinnedShelfKeys: Array.from(pinned),
      disabledShelfKeys: Array.from(disabled),
    });
  };

  const toggleDiscoveryShelfDisabled = async (shelfKey: string) => {
    const pinned = new Set(discoverySettings.pinnedShelfKeys);
    const disabled = new Set(discoverySettings.disabledShelfKeys);
    if (disabled.has(shelfKey)) {
      disabled.delete(shelfKey);
    } else {
      disabled.add(shelfKey);
      pinned.delete(shelfKey);
    }
    await updateDiscoverySettings({
      pinnedShelfKeys: Array.from(pinned),
      disabledShelfKeys: Array.from(disabled),
    });
  };

  const [clearingEngine, setClearingEngine] = useState<string | null>(null);

  const handleClearVectorCache = async () => {
    setClearingVectorCache(true);
    try {
      await clearVectorCache();
      setStorageRefreshTick((v) => v + 1);
      store.notify('Cleared local semantic vector cache. Vectors will rebuild automatically.', 'info');
    } catch {
      store.notify('Could not clear local vector cache.', 'error');
    } finally {
      setClearingVectorCache(false);
    }
  };

  const handleClearVectorEngine = async (engine: string) => {
    setClearingEngine(engine);
    try {
      const removedCount = await clearVectorCacheByEngine(engine);
      setStorageRefreshTick((v) => v + 1);
      store.notify(
        removedCount > 0
          ? `Cleared ${removedCount} cached ${engine} ${removedCount === 1 ? 'vector' : 'vectors'}.`
          : `No cached ${engine} vectors found.`,
        'info'
      );
    } catch {
      store.notify(`Could not clear cached ${engine} vectors.`, 'error');
    } finally {
      setClearingEngine(null);
    }
  };

  // Backups & Seed handlers
  const handleExportBackup = () => {
    const payload = JSON.stringify(state, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `library-rotation-backup-${dateStamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    store.notify('Downloaded family library JSON backup.', 'success');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await store.importBackupJson(text);
    } catch (err) {
      store.notify(err instanceof Error ? err.message : 'Failed to import backup.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmResetSeed = async () => {
    setConfirmResetOpen(false);
    await store.clearAllTestData();
  };

  const handleSaveSyncEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateSyncEndpointUrl(syncEndpointDraft);
    if (!validation.valid) {
      setSyncEndpointError(validation.error || 'Invalid endpoint URL.');
      return;
    }
    setSyncEndpointError('');
    setSyncReport('');
    await store.updateSettings({ syncEndpointUrl: validation.url });
    await store.getRepositories?.().syncMeta.update({ targetUrl: validation.url });
    const snap = await store.getSyncService?.().getStatus();
    if (snap) setSyncStatus(snap);
    store.notify(
      validation.url
        ? 'Saved push & reconciliation endpoint URL.'
        : 'Cleared push endpoint URL (local-only mode).',
      'success'
    );
  };

  const handleToggleSyncAutoPush = async () => {
    await store.updateSettings({ syncAutoPush: state.settings.syncAutoPush === false });
  };

  const handleToggleSync24hCatchUp = async () => {
    await store.updateSettings({ sync24hCatchUp: state.settings.sync24hCatchUp === false });
  };

  const handlePushQueueNow = async () => {
    setSyncReport('');
    setSyncReportTone('idle');
    const res = await store.flushSyncQueue({ force: true });
    if (res?.ok) {
      if (res.empty) {
        const msg = 'No pending books, edits, or events to push.';
        setSyncReport(msg);
        setSyncReportTone('success');
        store.notify(msg, 'info');
      } else {
        const msg = `Pushed ${res.pushedCount} queued item${res.pushedCount === 1 ? '' : 's'} for catalog reconciliation.`;
        setSyncReport(msg);
        setSyncReportTone('success');
        store.notify(msg, 'success');
      }
    } else {
      const msg = String(res?.error || res?.reason || 'Unable to push queued items.');
      setSyncReport(msg);
      setSyncReportTone('error');
      store.notify(msg, 'error');
    }
  };

  const handleClearCoverCache = async () => {
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        await window.caches.delete('book-cover-thumbnails');
      }
      setStorageRefreshTick((v) => v + 1);
      store.notify(
        'Cleared cached offline cover thumbnails. Your library & profiles are untouched.',
        'info'
      );
    } catch (_) {
      store.notify('Could not clear browser cover cache.', 'error');
    }
  };

  const handleForceRefresh = async () => {
    setRefreshingApp(true);
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const cacheKeys = await window.caches.keys();
        await Promise.all(cacheKeys.map((key) => window.caches.delete(key)));
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          registrations.map(async (reg) => {
            try {
              await reg.update();
            } catch {
              // ignore update check errors offline
            }
            try {
              await reg.unregister();
            } catch {
              // ignore unregister errors
            }
          })
        );
      }
      await store.init();
      store.notify('Cleared cached app assets. Reloading fresh view…', 'success');
      if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
        window.location.reload();
      }
    } catch (err) {
      setRefreshingApp(false);
      store.notify(err instanceof Error ? err.message : 'Could not force refresh app.', 'error');
    }
  };

  const copyToClipboard = (text: string, type: 'llm' | 'books') => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        if (type === 'llm') {
          setCopiedLlmScript(true);
          setTimeout(() => setCopiedLlmScript(false), 2000);
        } else {
          setCopiedBooksScript(true);
          setTimeout(() => setCopiedBooksScript(false), 2000);
        }
        store.notify('Script copied to clipboard!', 'success');
      });
    }
  };

  // Summary helpers for Root Menu rows
  const effectiveThemeConfig = resolveEffectiveThemeConfig(
    state.settings.theme,
    state.settings.themePreset,
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const themeLabel =
    state.settings.theme === 'system'
      ? `${t('settings.themeSystem')} (${effectiveThemeConfig.label})`
      : effectiveThemeConfig.label;
  const detailStyleLabel =
    state.settings.bookDetailStyle === 'editorial'
      ? t('settings.bookDetailEditorial')
      : t('settings.bookDetailCompact');
  const ratioLabel = (state.settings.coverAspectRatio || 'portrait') === 'square' ? '1:1' : '3:4';
  const enabledProviderCount = state.settings.enabledMetadataProviders?.length ?? 2;
  const llmSummary =
    selectedLlmProvider === 'cloudflare-worker'
      ? 'Cloudflare'
      : selectedLlmProvider === 'byok-openai'
        ? 'OpenAI-Compat'
        : selectedLlmProvider === 'byok-gemini'
          ? 'BYOK Gemini'
          : 'Gemini';

  // ---------------------------------------------------------------------------
  // SUB-VIEW RENDERER
  // ---------------------------------------------------------------------------
  if (activeSection !== null) {
    const backLabel = activeReturnTarget?.label
      ? `Back to ${activeReturnTarget.label}`
      : activeReturnTarget
        ? 'Back'
        : t('nav.settings');

    const renderSubViewBody = () => {
      switch (activeSection) {
        case 'profiles':
          return (
            <>
              <SettingsSubViewHeader
                title={t('profiles.heading')}
                backLabel={backLabel}
                onBack={goBackToRoot}
                desktopOnlyRightSlot
                rightSlot={
                  <ProfilesViewToggle
                    viewMode={profilesViewMode}
                    onChange={handleProfilesViewModeChange}
                    variant="inline"
                  />
                }
              />
              <ReaderProfilesSection
                compactHeader
                hideViewToggle
                defaultViewMode="grid"
                viewMode={profilesViewMode}
                onViewModeChange={handleProfilesViewModeChange}
              />
            </>
          );

        case 'appearance': {
          const activeScope = cardConfigScope === 'global' ? undefined : cardConfigScope;
          const scopedConfig = resolveBookCardDisplayConfig(state.settings, activeScope);
          const allFieldLabels: Record<BookCardMetaField, string> = {
            title: 'Title',
            author: 'Author',
            year: 'Year',
            pages: 'Pages',
            age: 'Ages',
            format: 'Binding',
            usage: 'Rotation Status',
          };
          const placementOptions: Array<{
            id: string;
            placement: BookCardInfoPlacement;
            frame?: BookCardFrame;
            label: string;
            hint: string;
          }> = [
            {
              id: 'below-framed',
              placement: 'below',
              frame: 'framed',
              label: 'Below Cover',
              hint: 'Card frame with margin & details below',
            },
            {
              id: 'below-full-bleed',
              placement: 'below',
              frame: 'full-bleed',
              label: 'Full-Bleed Top',
              hint: 'Cover fills top edge-to-edge',
            },
            {
              id: 'below-borderless',
              placement: 'below',
              frame: 'borderless',
              label: 'Below (No Card)',
              hint: 'Details below cover, no card margin',
            },
            {
              id: 'overlay',
              placement: 'overlay',
              label: 'Overlay',
              hint: 'Subtle bottom scrim over cover',
            },
            {
              id: 'cover-only',
              placement: 'cover-only',
              label: 'Cover Only',
              hint: 'Pure covers with zero text',
            },
          ];
          const scopeTabs: Array<{ id: 'global' | BookCardSectionKey; label: string }> = [
            { id: 'global', label: 'All Views (Default)' },
            { id: 'library', label: 'Library' },
            { id: 'homeShelf', label: 'Home Shelf' },
            { id: 'homeSuggested', label: 'Suggested' },
            { id: 'rotations', label: 'Rotations' },
          ];

          const toggleScopedField = (fieldId: BookCardMetaField) => {
            const exists = scopedConfig.fields.includes(fieldId);
            const nextFields = exists
              ? scopedConfig.fields.filter((f) => f !== fieldId)
              : ALL_BOOK_CARD_FIELDS.filter(
                  (f) => f === fieldId || scopedConfig.fields.includes(f)
                );
            void updateScopedBookCardConfig({ fields: nextFields });
          };
          const scopedSuggestionHints: BookCardSuggestionHintField[] = Array.isArray(
            scopedConfig.suggestionHint
          )
            ? scopedConfig.suggestionHint
            : [];
          const toggleScopedSuggestionHint = (fieldId: BookCardSuggestionHintField) => {
            const ordered: BookCardSuggestionHintField[] = ['ownership', 'reason'];
            const exists = scopedSuggestionHints.includes(fieldId);
            const nextHints = exists
              ? scopedSuggestionHints.filter((f) => f !== fieldId)
              : ordered.filter((f) => f === fieldId || scopedSuggestionHints.includes(f));
            void updateScopedBookCardConfig({ suggestionHint: nextHints });
          };

          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.appearanceHeading')}
                subtitle={t('settings.appearanceDesc')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />

              {/* Clean Sliding Underline Tab Switcher (fits neatly in one row on mobile, zero clunky pills) */}
              {(() => {
                const appearanceTabs = [
                  { id: 'themes' as const, label: 'Themes', shortLabel: 'Themes', icon: 'sun' },
                  { id: 'cards' as const, label: 'Book Cards', shortLabel: 'Cards', icon: 'grid' },
                  { id: 'details' as const, label: 'Book Details', shortLabel: 'Details', icon: 'bookOpen' },
                  { id: 'chrome' as const, label: 'Chrome & Art', shortLabel: 'Art', icon: 'sparkles' },
                ];
                const activeTabIdx = Math.max(
                  0,
                  appearanceTabs.findIndex((tab) => tab.id === appearanceTab)
                );
                return (
                  <div
                    role="tablist"
                    aria-label="Appearance subsections"
                    className="relative -mx-4 px-2 sm:mx-0 sm:px-0 border-b border-edge-subtle grid grid-cols-4 gap-0"
                  >
                    {appearanceTabs.map((tab) => {
                      const selected = appearanceTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          onClick={() => handleSelectAppearanceTab(tab.id)}
                          className={`relative min-h-[52px] sm:min-h-[44px] px-1 sm:px-3 py-2 text-[11px] sm:text-sm font-semibold inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-primary ${
                            selected
                              ? 'text-primary'
                              : 'text-ink-secondary hover:text-ink'
                          }`}
                        >
                          <Icon name={tab.icon} className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                          <span className="sm:hidden leading-none">{tab.shortLabel}</span>
                          <span className="hidden sm:inline leading-none">{tab.label}</span>
                        </button>
                      );
                    })}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0 left-2 right-2 sm:left-0 sm:right-0 h-[2px]"
                    >
                      <div
                        className="w-1/4 h-full flex justify-center transition-transform duration-200 ease-[cubic-bezier(0.2,0,0,1)]"
                        style={{ transform: `translateX(${activeTabIdx * 100}%)` }}
                      >
                        <span className="block w-[calc(100%-16px)] sm:w-[calc(100%-24px)] h-full rounded-full bg-primary" />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* SUBSECTION 1: THEMES */}
              {appearanceTab === 'themes' && (
                <section
                  key="appearance-themes"
                  className={`rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-5 ${
                    appearanceTabDir === 'forward'
                      ? 'animate-slide-in-right'
                      : appearanceTabDir === 'back'
                        ? 'animate-slide-in-left'
                        : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {t('settings.themeLabel')}
                      </p>
                      <p className="text-xs text-ink-secondary mt-0.5">
                        Choose from {LIGHT_THEME_PRESET_IDS.length} Light and {DARK_THEME_PRESET_IDS.length} matte Dark palettes with matching typography and tokens.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleSystemAuto}
                      aria-pressed={state.settings.theme === 'system'}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        state.settings.theme === 'system'
                          ? 'bg-primary text-primary-fg border-primary shadow-xs'
                          : 'bg-surface-subtle text-ink-secondary hover:text-ink border-edge'
                      }`}
                    >
                      <Icon name="sliders" className="w-3.5 h-3.5" />
                      <span>{t('settings.themeAutoSystem')}</span>
                    </button>
                  </div>

                  <div className="space-y-4">
                    {[
                      { label: t('settings.themeLightGroup'), ids: LIGHT_THEME_PRESET_IDS },
                      { label: t('settings.themeDarkGroup'), ids: DARK_THEME_PRESET_IDS },
                    ].map((group) => (
                      <div key={group.label} className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-secondary">
                          {group.label}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {group.ids.map((presetId) => {
                            const preset = THEME_PRESETS[presetId];
                            const active = effectiveThemeConfig.id === preset.id;
                            const isDefaultLight = preset.id === DEFAULT_LIGHT_THEME_PRESET;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => handleSelectThemePreset(preset.id)}
                                aria-pressed={active}
                                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                                  active
                                    ? 'bg-surface-elevated border-primary ring-1 ring-primary/35 shadow-xs'
                                    : 'bg-surface-subtle border-edge hover:border-primary/50'
                                }`}
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex items-center gap-1.5">
                                    <p className="text-xs sm:text-sm font-semibold text-ink truncate">
                                      {preset.label}
                                    </p>
                                    {isDefaultLight && (
                                      <span className="px-1.5 py-0.5 rounded bg-primary/12 text-primary text-[9px] font-bold uppercase tracking-wider shrink-0">
                                        Default
                                      </span>
                                    )}
                                    {active && (
                                      <Icon name="check" className="w-3.5 h-3.5 text-primary shrink-0" />
                                    )}
                                  </div>
                                  <p className="text-[11px] text-ink-secondary truncate">
                                    {preset.shortDescription}
                                  </p>
                                  <p className="text-[10px] font-mono text-ink-muted truncate">
                                    {preset.fontDescription}
                                  </p>
                                </div>
                                <div className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
                                  {preset.swatches.map((hex, idx) => (
                                    <span
                                      key={idx}
                                      className="w-4 h-4 rounded-full border border-edge shadow-2xs"
                                      style={{ backgroundColor: hex }}
                                    />
                                  ))}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* SUBSECTION 2: BOOK CARDS & COVER DISPLAY */}
              {appearanceTab === 'cards' && (() => {
                const fallbackSample: Book = {
                  id: 'preview-sample-1',
                  isbn13: '9780000000001',
                  title: 'The Snowy Day',
                  authors: ['Ezra Jack Keats'],
                  publishedYear: 1962,
                  pageCount: 40,
                  format: 'hardcover',
                  ageMin: 2,
                  ageMax: 6,
                  readingStage: 'picture-book',
                  tags: normalizeBookTags(['winter', 'bedtime']),
                  subjects: ['Winter', 'Bedtime'],
                  collectionStatus: 'owned',
                  condition: 'good',
                  loved: true,
                  owners: [activeProfile?.id || state.profiles[0]?.id || 'shared'],
                  spineColor: 'amber',
                  sources: [],
                  addedAt: '',
                };
                const baseBook =
                  state.books.length > 0
                    ? state.books
                        .map((book, originalIndex) => {
                          const hasCover = Boolean(book.coverUrl);
                          const status = String(book.collectionStatus || 'owned');
                          const isRotatable =
                            !book.excludeFromRotations &&
                            (status === 'owned' || status === 'library') &&
                            book.condition !== 'broken';
                          const hasAge =
                            typeof book.ageMin === 'number' ||
                            typeof book.targetAgeRange?.min === 'number';
                          const score =
                            (hasCover ? 10 : 0) +
                            (isRotatable ? 6 : 0) +
                            (hasAge ? 3 : 0) +
                            (book.format ? 2 : 0) +
                            (book.publishedYear ? 1 : 0);
                          return { book, score, originalIndex };
                        })
                        .sort((a, b) => b.score - a.score || a.originalIndex - b.originalIndex)[0]?.book ||
                      state.books[0]
                    : null;
                const hasBaseAge =
                  baseBook &&
                  (typeof baseBook.ageMin === 'number' ||
                    typeof baseBook.targetAgeRange?.min === 'number');
                const nonSharedBaseOwners = Array.isArray(baseBook?.owners)
                  ? baseBook.owners.filter((o) => o !== 'shared')
                  : [];
                const previewOwnerId = activeProfile?.id || state.profiles[0]?.id;
                const resolvedOwners =
                  nonSharedBaseOwners.length > 0
                    ? baseBook!.owners
                    : state.settings.showCoverOwners && previewOwnerId
                      ? [previewOwnerId]
                      : ['shared'];
                const previewBook: Book = {
                  ...(baseBook || fallbackSample),
                  coverUrl:
                    cardsPreviewSurface === 'bright'
                      ? BRIGHT_SAMPLE_COVER_URL
                      : baseBook?.coverUrl || undefined,
                  publishedYear: baseBook?.publishedYear ?? fallbackSample.publishedYear,
                  pageCount:
                    typeof baseBook?.pageCount === 'number' && baseBook.pageCount > 0
                      ? baseBook.pageCount
                      : fallbackSample.pageCount,
                  format: baseBook?.format || fallbackSample.format,
                  ageMin: hasBaseAge ? baseBook!.ageMin : fallbackSample.ageMin,
                  ageMax: hasBaseAge ? baseBook!.ageMax : fallbackSample.ageMax,
                  collectionStatus: 'owned',
                  condition: 'good',
                  loved: true,
                  excludeFromRotations: false,
                  owners: resolvedOwners,
                };
                const tokens = getBookCardWidthTokens(
                  scopedConfig.size,
                  scopedConfig.customWidth,
                  scopedConfig.infoPlacement
                );
                const widthBadge =
                  tokens.sm === tokens.lg
                    ? `${tokens.lg}px`
                    : `${tokens.sm}–${tokens.lg}px`;
                const desktopCoverWidth = Math.min(204, Math.max(124, tokens.lg));
                const hasOwnershipHint = scopedSuggestionHints.includes('ownership');
                const hasReasonHint = scopedSuggestionHints.includes('reason');
                const previewCustomMeta =
                  hasOwnershipHint && hasReasonHint
                    ? 'Owned · Similar to Bear Snores On'
                    : hasOwnershipHint
                      ? 'Owned'
                      : hasReasonHint
                        ? 'Similar to Bear Snores On'
                        : null;

                const activePlacementOption = placementOptions.find((opt) =>
                  opt.placement === 'below'
                    ? scopedConfig.infoPlacement === 'below' &&
                      scopedConfig.cardFrame === opt.frame
                    : scopedConfig.infoPlacement === opt.placement
                );

                return (
                  <section
                    key="appearance-cards"
                    className={`flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_252px] lg:gap-6 lg:items-start gap-3 ${
                      appearanceTabDir === 'forward'
                        ? 'animate-slide-in-right'
                        : appearanceTabDir === 'back'
                          ? 'animate-slide-in-left'
                          : ''
                    }`}
                  >
                    {/* Single Flat Exclusive Accordion Panel — Zero Nested Card-in-Card Boxes */}
                    <div className="min-w-0 order-2 lg:order-1 rounded-2xl border border-edge bg-surface divide-y divide-edge-subtle overflow-x-clip">
                      {/* 01. Layout & Info Fields */}
                      <FlatCardsSection
                        id="cardsLayout"
                        index="01"
                        title="Layout & fields"
                        summary={`${(state.settings.bookViewMode || 'grid') === 'list' ? 'List' : 'Grid'} · ${
                          scopedConfig.infoPlacement === 'overlay'
                            ? 'Overlay'
                            : scopedConfig.infoPlacement === 'cover-only'
                              ? 'Cover only'
                              : 'Below'
                        } · ${
                          scopedConfig.cardFrame === 'full-bleed'
                            ? 'Full-bleed'
                            : scopedConfig.cardFrame === 'framed'
                              ? 'Framed'
                              : 'Borderless'
                        }`}
                        isOpen={appearanceOpenPanels.cardsLayout}
                        onToggle={toggleAppearancePanel}
                      >
                        <div className="divide-y divide-edge-subtle">
                          {/* Scoped Target Header — every option below applies to this scope */}
                          <div className="pb-5 space-y-2.5 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-ink">Apply changes to</p>
                                <p className="text-[11px] text-ink-muted leading-relaxed mt-0.5">
                                  {cardConfigScope === 'global'
                                    ? 'All controls in this section below set the default look across every view unless overridden.'
                                    : scopedConfig.hasCustomOverride
                                      ? `Editing custom overrides for ${scopeTabs.find((tab) => tab.id === cardConfigScope)?.label || cardConfigScope}. Controls below affect only this view.`
                                      : `Currently inheriting All Views. Changing any control below saves a custom override for ${scopeTabs.find((tab) => tab.id === cardConfigScope)?.label || cardConfigScope}.`}
                                </p>
                              </div>
                              {cardConfigScope !== 'global' && scopedConfig.hasCustomOverride && (
                                <button
                                  type="button"
                                  onClick={resetScopedBookCardConfig}
                                  className="text-[11px] font-semibold text-primary hover:underline cursor-pointer whitespace-nowrap"
                                >
                                  Reset override
                                </button>
                              )}
                            </div>
                            <div
                              role="tablist"
                              aria-label="Configure book card scope"
                              className="flex flex-wrap items-center gap-1.5"
                            >
                              {scopeTabs.map((tab) => {
                                const selected = cardConfigScope === tab.id;
                                const hasOverride =
                                  tab.id !== 'global' &&
                                  Boolean(
                                    state.settings.bookCardSectionOverrides?.[tab.id] &&
                                      Object.keys(state.settings.bookCardSectionOverrides[tab.id] || {}).length > 0
                                  );
                                return (
                                  <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={selected}
                                    onClick={() => setCardConfigScope(tab.id)}
                                    className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                                      selected
                                        ? 'bg-primary text-primary-fg border-primary shadow-2xs'
                                        : 'bg-surface-subtle text-ink-secondary hover:text-ink border-edge'
                                    }`}
                                  >
                                    <span>{tab.label}</span>
                                    {hasOverride && (
                                      <span
                                        aria-label="Customized"
                                        className={`w-1.5 h-1.5 rounded-full ${
                                          selected ? 'bg-primary-fg' : 'bg-primary'
                                        }`}
                                      />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Row 2: Card Size & Cover Geometry */}
                          <div className="py-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 items-start">
                            <div className="space-y-1.5 min-w-0">
                              <p className="text-xs font-semibold text-ink">
                                {t('settings.bookCardSizeLabel')}
                              </p>
                              <SlidingSegmented
                                activeKey={scopedConfig.size}
                                thumbRadiusClass="rounded-[6px]"
                                thumbClassName="bg-primary shadow-2xs"
                                className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                              >
                                {[
                                  { id: 'compact' as const, label: t('settings.bookCardCompact') },
                                  { id: 'regular' as const, label: t('settings.bookCardRegular') },
                                  { id: 'large' as const, label: t('settings.bookCardLarge') },
                                  { id: 'custom' as const, label: t('settings.bookCardCustom') },
                                ].map((item) => {
                                  const active = scopedConfig.size === item.id;
                                  return (
                                    <button
                                      key={item.id}
                                      type="button"
                                      data-card-size-option={item.id}
                                      onClick={() => void updateScopedBookCardConfig({ size: item.id })}
                                      aria-pressed={active}
                                      className={`relative z-10 h-8 px-1.5 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                        active
                                          ? 'text-primary-fg'
                                          : 'text-ink-secondary hover:text-ink'
                                      }`}
                                    >
                                      {item.label}
                                    </button>
                                  );
                                })}
                              </SlidingSegmented>
                              {scopedConfig.size === 'custom' ? (
                                <div className="pt-2 space-y-1 max-w-sm">
                                  <div className="flex items-center justify-between gap-2">
                                    <label
                                      htmlFor="book-card-custom-width-slider"
                                      className="text-[11px] font-medium text-ink-secondary"
                                    >
                                      {t('settings.bookCardCustomWidthLabel')}
                                    </label>
                                    <span className="text-xs font-mono-tabular font-semibold text-primary">
                                      {scopedConfig.customWidth}px
                                    </span>
                                  </div>
                                  <input
                                    id="book-card-custom-width-slider"
                                    type="range"
                                    min={NUMERIC_BOUNDS.bookCardCustomWidthMin}
                                    max={NUMERIC_BOUNDS.bookCardCustomWidthMax}
                                    step={4}
                                    value={scopedConfig.customWidth}
                                    onChange={(e) =>
                                      void updateScopedBookCardConfig({
                                        customWidth: Number(e.target.value),
                                      })
                                    }
                                    className="w-full accent-primary cursor-pointer"
                                  />
                                </div>
                              ) : (
                                <p className="text-[11px] text-ink-muted leading-relaxed">
                                  Controls how many covers fit per row ({widthBadge} wide).
                                </p>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-3 max-w-sm min-w-0">
                              <div className="space-y-1.5">
                                <p className="text-xs font-semibold text-ink">
                                  {t('settings.coverAspectLabel')}
                                </p>
                                <SlidingSegmented
                                  activeKey={scopedConfig.aspectRatio}
                                  thumbRadiusClass="rounded-[6px]"
                                  thumbClassName="bg-primary shadow-2xs"
                                  className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge"
                                >
                                  {[
                                    { id: 'square' as const, label: t('settings.coverAspectSquare') },
                                    { id: 'portrait' as const, label: t('settings.coverAspectPortrait') },
                                  ].map((item) => {
                                    const active = scopedConfig.aspectRatio === item.id;
                                    return (
                                      <button
                                        key={item.id}
                                        type="button"
                                        data-cover-aspect-option={item.id}
                                        onClick={() =>
                                          void updateScopedBookCardConfig({ aspectRatio: item.id })
                                        }
                                        aria-pressed={active}
                                        className={`relative z-10 h-8 px-1.5 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                          active
                                            ? 'text-primary-fg'
                                            : 'text-ink-secondary hover:text-ink'
                                        }`}
                                      >
                                        {item.label}
                                      </button>
                                    );
                                  })}
                                </SlidingSegmented>
                                <p className="text-[11px] text-ink-muted leading-relaxed">
                                  {scopedConfig.aspectRatio === 'square'
                                    ? 'Equal height and width.'
                                    : 'Classic 3:4 upright book shape.'}
                                </p>
                              </div>

                              <div className="space-y-1.5">
                                <p className="text-xs font-semibold text-ink">Corners</p>
                                <SlidingSegmented
                                  activeKey={scopedConfig.coverCorners}
                                  thumbRadiusClass="rounded-[6px]"
                                  thumbClassName="bg-primary shadow-2xs"
                                  className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge"
                                >
                                  {[
                                    { id: 'sharp' as const, label: 'Sharp' },
                                    { id: 'rounded' as const, label: 'Rounded' },
                                  ].map((item) => {
                                    const active = scopedConfig.coverCorners === item.id;
                                    return (
                                      <button
                                        key={item.id}
                                        type="button"
                                        data-cover-corners-option={item.id}
                                        onClick={() =>
                                          void updateScopedBookCardConfig({ coverCorners: item.id })
                                        }
                                        aria-pressed={active}
                                        className={`relative z-10 h-8 px-1.5 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                          active
                                            ? 'text-primary-fg'
                                            : 'text-ink-secondary hover:text-ink'
                                        }`}
                                      >
                                        {item.label}
                                      </button>
                                    );
                                  })}
                                </SlidingSegmented>
                                <p className="text-[11px] text-ink-muted leading-relaxed">
                                  {scopedConfig.coverCorners === 'sharp'
                                    ? 'Crisp printed-book edges.'
                                    : 'Softly curved jacket corners.'}
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* Row 3: Info Placement & Card Frame */}
                          <div className="py-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 items-start">
                            <div className="space-y-1.5 min-w-0">
                              <p className="text-xs font-semibold text-ink">Info placement</p>
                              <div className="flex flex-wrap gap-1.5">
                                {placementOptions.map((opt) => {
                                  const active =
                                    opt.placement === 'below'
                                      ? scopedConfig.infoPlacement === 'below' &&
                                        scopedConfig.cardFrame === opt.frame
                                      : scopedConfig.infoPlacement === opt.placement;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      data-info-placement-option={opt.id}
                                      onClick={() =>
                                        void updateScopedBookCardConfig(
                                          opt.frame !== undefined
                                            ? { infoPlacement: opt.placement, cardFrame: opt.frame }
                                            : { infoPlacement: opt.placement }
                                        )
                                      }
                                      aria-pressed={active}
                                      className={`h-8 px-3 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                        active
                                          ? 'bg-primary text-primary-fg border-primary shadow-2xs'
                                          : 'bg-surface-subtle text-ink-secondary border-edge hover:text-ink'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <p className="text-[11px] text-ink-muted leading-relaxed">
                                {activePlacementOption?.hint ||
                                  'Decides whether title and details appear beneath, over, or hidden from covers.'}
                              </p>
                            </div>

                            <div className="space-y-1.5 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-ink">
                                  {t('settings.bookCardFrameLabel')}
                                </p>
                                {scopedConfig.infoPlacement === 'cover-only' && (
                                  <span className="text-[11px] text-ink-muted whitespace-nowrap">
                                    Borderless in grid
                                  </span>
                                )}
                              </div>
                              <SlidingSegmented
                                activeKey={scopedConfig.cardFrame}
                                thumbRadiusClass="rounded-[6px]"
                                thumbClassName="bg-primary shadow-2xs"
                                className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                              >
                                {(
                                  [
                                    { id: 'framed' as BookCardFrame, label: t('settings.bookCardFrameFramed') },
                                    { id: 'full-bleed' as BookCardFrame, label: t('settings.bookCardFrameFullBleed') },
                                    { id: 'borderless' as BookCardFrame, label: t('settings.bookCardFrameBorderless') },
                                  ] as const
                                ).map((opt) => {
                                  const active = scopedConfig.cardFrame === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      data-card-frame-option={opt.id}
                                      aria-pressed={active}
                                      onClick={() =>
                                        void updateScopedBookCardConfig({ cardFrame: opt.id })
                                      }
                                      className={`relative z-10 h-8 px-2 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                        active
                                          ? 'text-primary-fg'
                                          : 'text-ink-secondary hover:text-ink'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </SlidingSegmented>
                              <p className="text-[11px] text-ink-muted leading-relaxed">
                                {scopedConfig.infoPlacement === 'cover-only'
                                  ? 'Cover Only grids always hide card borders and margins.'
                                  : scopedConfig.cardFrame === 'framed'
                                    ? 'Adds a subtle card border with even padding around the cover.'
                                    : scopedConfig.cardFrame === 'full-bleed'
                                      ? 'Lets cover artwork run edge-to-edge across the top of the card.'
                                      : 'Removes the outer card frame so covers sit directly on the page.'}
                              </p>
                            </div>
                          </div>

                          {/* Row 4: Visible Fields & Corner Badges Master Switch */}
                          <div className="py-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 items-start">
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-ink">Visible fields</p>
                                {scopedConfig.infoPlacement === 'cover-only' && (
                                  <span className="text-[11px] text-ink-muted whitespace-nowrap">
                                    List rows only
                                  </span>
                                )}
                              </div>
                              <div
                                className={`flex flex-wrap gap-1.5 ${
                                  scopedConfig.infoPlacement === 'cover-only' ? 'opacity-60' : ''
                                }`}
                              >
                                {ALL_BOOK_CARD_FIELDS.map((fieldId) => {
                                  const selected = scopedConfig.fields.includes(fieldId);
                                  return (
                                    <button
                                      key={fieldId}
                                      type="button"
                                      aria-pressed={selected}
                                      onClick={() => toggleScopedField(fieldId)}
                                      className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors whitespace-nowrap cursor-pointer ${
                                        selected
                                          ? 'bg-primary/12 border-primary text-primary'
                                          : 'bg-surface-subtle border-edge text-ink-secondary hover:text-ink'
                                      }`}
                                    >
                                      {selected && <Icon name="check" className="w-3 h-3" />}
                                      <span>{allFieldLabels[fieldId]}</span>
                                    </button>
                                  );
                                })}
                              </div>
                              <p className="text-[11px] text-ink-muted leading-relaxed">
                                Toggle which details display beneath or over each book cover.
                              </p>
                            </div>

                            <div className="flex items-start justify-between gap-4 min-w-0 md:pt-1">
                              <div className="min-w-0 space-y-1">
                                <p id="label-book-cover-overlays" className="text-xs font-semibold text-ink">
                                  Show corner badges on cover
                                </p>
                                <p className="text-[11px] text-ink-muted leading-relaxed">
                                  Turns loved hearts, wishlist and loan tags, owner initials, and shelf status marks on or off across every cover. Customize their style in section 02.
                                </p>
                              </div>
                              <ToggleSwitch
                                checked={scopedConfig.showCoverOverlays}
                                onChange={() =>
                                  void updateScopedBookCardConfig({
                                    showCoverOverlays: !scopedConfig.showCoverOverlays,
                                  })
                                }
                                ariaLabelledBy="label-book-cover-overlays"
                                onLabel={t('common.on')}
                                offLabel={t('common.off')}
                              />
                            </div>
                          </div>

                          {/* Row 5: Age Format & Text Align */}
                          <div className="py-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 items-start">
                            <div className={`space-y-1.5 min-w-0 ${!scopedConfig.fields.includes('age') ? 'opacity-55' : ''}`}>
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-ink">Age format</p>
                                {!scopedConfig.fields.includes('age') && (
                                  <span className="text-[11px] text-ink-muted whitespace-nowrap">Hidden</span>
                                )}
                              </div>
                              <SlidingSegmented
                                activeKey={scopedConfig.ageFormat}
                                thumbRadiusClass="rounded-[6px]"
                                thumbClassName="bg-primary shadow-2xs"
                                role="group"
                                aria-label="Age format"
                                className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                              >
                                {(
                                  [
                                    { id: 'full' as BookCardAgeFormat, label: 'Ages 2–5' },
                                    { id: 'short' as BookCardAgeFormat, label: '2–5' },
                                    { id: 'pill' as BookCardAgeFormat, label: 'Pill' },
                                  ] as const
                                ).map((opt) => {
                                  const active = scopedConfig.ageFormat === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      data-age-format-option={opt.id}
                                      aria-pressed={active}
                                      onClick={() =>
                                        void updateScopedBookCardConfig({ ageFormat: opt.id })
                                      }
                                      className={`relative z-10 h-8 px-1.5 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                        active
                                          ? 'text-primary-fg'
                                          : 'text-ink-secondary hover:text-ink'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </SlidingSegmented>
                              <p className="text-[11px] text-ink-muted leading-relaxed">
                                {scopedConfig.ageFormat === 'full'
                                  ? 'Writes out “Ages 2–5” inline with other metadata.'
                                  : scopedConfig.ageFormat === 'short'
                                    ? 'Shows compact numbers like “2–5” without the word Ages.'
                                    : 'Frames the age range inside a small rounded badge.'}
                              </p>
                            </div>

                            <div className={`space-y-1.5 min-w-0 ${scopedConfig.infoPlacement === 'cover-only' ? 'opacity-55' : ''}`}>
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-ink">Text align</p>
                                {scopedConfig.infoPlacement === 'cover-only' && (
                                  <span className="text-[11px] text-ink-muted whitespace-nowrap">Hidden</span>
                                )}
                              </div>
                              <SlidingSegmented
                                activeKey={scopedConfig.textAlign}
                                thumbRadiusClass="rounded-[6px]"
                                thumbClassName="bg-primary shadow-2xs"
                                role="group"
                                aria-label="Info alignment"
                                className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                              >
                                {(
                                  [
                                    { id: 'left' as BookCardTextAlign, label: 'Left' },
                                    { id: 'center' as BookCardTextAlign, label: 'Center' },
                                  ] as const
                                ).map((opt) => {
                                  const active = scopedConfig.textAlign === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      data-text-align-option={opt.id}
                                      aria-pressed={active}
                                      onClick={() =>
                                        void updateScopedBookCardConfig({ textAlign: opt.id })
                                      }
                                      className={`relative z-10 h-8 px-3 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                        active
                                          ? 'text-primary-fg'
                                          : 'text-ink-secondary hover:text-ink'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </SlidingSegmented>
                              <p className="text-[11px] text-ink-muted leading-relaxed">
                                Aligns titles, authors, age badges, and notes on each card.
                              </p>
                            </div>
                          </div>

                          {/* Row 6: Suggestion Hint (Multi-select, scoped) */}
                          <div className="py-5 space-y-1.5 min-w-0">
                            <div className="flex items-center justify-between gap-2 max-w-sm">
                              <p className="text-xs font-semibold text-ink">Suggestion hint</p>
                              <span className="text-[11px] text-ink-muted whitespace-nowrap">
                                Home suggestion rows
                              </span>
                            </div>
                            <div
                              role="group"
                              aria-label="Suggestion hint fields"
                              className="flex flex-wrap gap-1.5"
                            >
                              {(
                                [
                                  { id: 'ownership' as BookCardSuggestionHintField, label: 'Owned' },
                                  { id: 'reason' as BookCardSuggestionHintField, label: 'Reason' },
                                ] as const
                              ).map((opt) => {
                                const selected = scopedSuggestionHints.includes(opt.id);
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    data-suggestion-hint-option={opt.id}
                                    aria-pressed={selected}
                                    onClick={() => toggleScopedSuggestionHint(opt.id)}
                                    className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors whitespace-nowrap cursor-pointer ${
                                      selected
                                        ? 'bg-primary/12 border-primary text-primary'
                                        : 'bg-surface-subtle border-edge text-ink-secondary hover:text-ink'
                                    }`}
                                  >
                                    {selected && <Icon name="check" className="w-3 h-3" />}
                                    <span>{opt.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                            <p className="text-[11px] text-ink-muted leading-relaxed">
                              {hasOwnershipHint && hasReasonHint
                                ? 'Shows both ownership status and why the book was suggested.'
                                : hasOwnershipHint
                                  ? 'Shows only Owned, Wishlist, or Loan status on suggestions.'
                                  : hasReasonHint
                                    ? 'Shows only why the book was suggested.'
                                    : 'No extra suggestion line shown. Toggle Owned, Reason, or both.'}
                            </p>
                          </div>

                          {/* App-wide Defaults (independent of selected scope above) */}
                          <div className="pt-5 space-y-3">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                                App-wide defaults
                              </span>
                              <span className="text-[11px] text-ink-muted">
                                Applies to all views regardless of scope above
                              </span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 items-start">
                              <div className="space-y-1.5 min-w-0">
                                <p className="text-xs font-semibold text-ink">
                                  {t('settings.bookViewModeLabel')}
                                </p>
                                <SlidingSegmented
                                  activeKey={state.settings.bookViewMode || 'grid'}
                                  thumbRadiusClass="rounded-[6px]"
                                  thumbClassName="bg-primary shadow-2xs"
                                  role="group"
                                  aria-label={t('settings.bookViewModeLabel')}
                                  className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                                >
                                  {[
                                    { id: 'grid' as const, label: t('settings.bookViewGrid'), icon: 'grid' },
                                    { id: 'list' as const, label: t('settings.bookViewList'), icon: 'list' },
                                  ].map((item) => {
                                    const active = (state.settings.bookViewMode || 'grid') === item.id;
                                    return (
                                      <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => handleBookViewModeChange(item.id)}
                                        aria-pressed={active}
                                        className={`relative z-10 h-8 px-3 rounded-[6px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                                          active
                                            ? 'text-primary-fg'
                                            : 'text-ink-secondary hover:text-ink'
                                        }`}
                                      >
                                        <Icon name={item.icon} className="w-3.5 h-3.5" />
                                        <span>{item.label}</span>
                                      </button>
                                    );
                                  })}
                                </SlidingSegmented>
                                <p className="text-[11px] text-ink-muted leading-relaxed">
                                  Choose between a cover grid or compact horizontal list rows across your shelves.
                                </p>
                              </div>

                              <div className="space-y-1.5 min-w-0">
                                <p className="text-xs font-semibold text-ink">
                                  {t('settings.bookCardShadowLabel')}
                                </p>
                                <SlidingSegmented
                                  activeKey={state.settings.bookCardShadow || 'subtle'}
                                  thumbRadiusClass="rounded-[6px]"
                                  thumbClassName="bg-primary shadow-2xs"
                                  className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                                >
                                  {[
                                    { id: 'none' as const, label: t('settings.bookCardShadowNone') },
                                    { id: 'subtle' as const, label: t('settings.bookCardShadowSubtle') },
                                    { id: 'elevated' as const, label: t('settings.bookCardShadowElevated') },
                                  ].map((opt) => {
                                    const active = (state.settings.bookCardShadow || 'subtle') === opt.id;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        data-card-shadow-option={opt.id}
                                        onClick={() => handleBookCardShadowChange(opt.id)}
                                        aria-pressed={active}
                                        className={`relative z-10 h-8 px-2 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                          active
                                            ? 'text-primary-fg'
                                            : 'text-ink-secondary hover:text-ink'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    );
                                  })}
                                </SlidingSegmented>
                                <p className="text-[11px] text-ink-muted leading-relaxed">
                                  {t('settings.bookCardShadowHint')}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      </FlatCardsSection>

                      {/* 02. Cover Badge Icons & Backdrop */}
                      <FlatCardsSection
                        id="cardsBadges"
                        index="02"
                        title="Badges & backdrop"
                        summary={`${
                          state.settings.showCoverBadgePill === false ? 'No pill' : 'Pill'
                        } · ${
                          state.settings.coverBadgeStyle === 'overlay'
                            ? 'Glass'
                            : state.settings.coverBadgeStyle === 'solid'
                              ? 'Solid'
                              : state.settings.coverBadgeStyle === 'tinted'
                                ? 'Tinted'
                                : 'White'
                        } · ${
                          state.settings.coverBadgeTopScrim === 'top'
                            ? 'Full top backdrop'
                            : state.settings.coverBadgeTopScrim === 'corners'
                              ? 'Corner backdrop'
                              : 'No backdrop'
                        }`}
                        isOpen={appearanceOpenPanels.cardsBadges}
                        onToggle={toggleAppearancePanel}
                      >
                        <CoverBadgeSettingsSection
                          onChangeStyle={(coverBadgeStyle) =>
                            store.updateSettings({ coverBadgeStyle })
                          }
                          onChangeTopScrim={(coverBadgeTopScrim) =>
                            store.updateSettings({ coverBadgeTopScrim })
                          }
                          onChangePlacement={(coverBadgePlacement) =>
                            store.updateSettings({ coverBadgePlacement })
                          }
                          onChangeFlushShape={(coverBadgeFlushShape) =>
                            store.updateSettings({ coverBadgeFlushShape })
                          }
                          onChangeShowPill={(showCoverBadgePill) =>
                            store.updateSettings({ showCoverBadgePill })
                          }
                          onChangeShowBorder={(showCoverBadgeBorder) =>
                            store.updateSettings({ showCoverBadgeBorder })
                          }
                          onChangeKeepIconColor={(coverBadgeKeepColor) =>
                            store.updateSettings({ coverBadgeKeepColor })
                          }
                          onChangeShowOwners={(showCoverOwners) =>
                            store.updateSettings({ showCoverOwners })
                          }
                          onChangeConfig={(coverBadgeConfig) =>
                            store.updateSettings({ coverBadgeConfig })
                          }
                        />
                      </FlatCardsSection>

                      {/* 03. Badge Reference Gallery */}
                      <FlatCardsSection
                        id="cardsGallery"
                        index="03"
                        title="Badge reference"
                        summary="See every status icon, rank corner, and owner monogram"
                        isOpen={appearanceOpenPanels.cardsGallery}
                        onToggle={toggleAppearancePanel}
                      >
                        <CoverOverlayGallery
                          sampleBook={state.books[0] || null}
                          profiles={state.profiles}
                          aspectRatio={scopedConfig.aspectRatio}
                          cornerStyle={scopedConfig.coverCorners}
                        />
                      </FlatCardsSection>

                      {/* 04. Home Active Rotation Card Framing */}
                      <FlatCardsSection
                        id="cardsHomeRotation"
                        index="04"
                        title="Home rotation card"
                        summary={`${
                          (state.settings.homeActiveRotationStyle || 'card') === 'seamless'
                            ? 'Seamless'
                            : 'Card'
                        } · ${
                          (state.settings.homeActiveRotationProgressStyle || 'line') === 'corner'
                            ? 'Corner badge'
                            : 'Progress line'
                        }`}
                        isOpen={appearanceOpenPanels.cardsHomeRotation}
                        onToggle={toggleAppearancePanel}
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 items-start">
                          <div className="space-y-1.5 min-w-0">
                            <p className="text-xs font-semibold text-ink">
                              {t('settings.homeActiveRotationLabel')}
                            </p>
                            <SlidingSegmented
                              activeKey={state.settings.homeActiveRotationStyle || 'card'}
                              thumbRadiusClass="rounded-[6px]"
                              thumbClassName="bg-primary shadow-2xs"
                              className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                            >
                              {[
                                { id: 'card' as const, label: t('settings.homeActiveRotationCard') },
                                { id: 'seamless' as const, label: t('settings.homeActiveRotationSeamless') },
                              ].map((opt) => {
                                const active = (state.settings.homeActiveRotationStyle || 'card') === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    data-home-rotation-style-option={opt.id}
                                    onClick={() => handleHomeActiveRotationStyleChange(opt.id)}
                                    aria-pressed={active}
                                    className={`relative z-10 h-8 px-3 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                      active
                                        ? 'text-primary-fg'
                                        : 'text-ink-secondary hover:text-ink'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </SlidingSegmented>
                            <p className="text-[11px] text-ink-muted leading-relaxed">
                              {t('settings.homeActiveRotationHint')}
                            </p>
                          </div>

                          <div className="space-y-1.5 min-w-0">
                            <p className="text-xs font-semibold text-ink">
                              {t('settings.homeActiveRotationProgressLabel')}
                            </p>
                            <SlidingSegmented
                              activeKey={state.settings.homeActiveRotationProgressStyle || 'line'}
                              thumbRadiusClass="rounded-[6px]"
                              thumbClassName="bg-primary shadow-2xs"
                              className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                            >
                              {[
                                {
                                  id: 'line' as const,
                                  label: t('settings.homeActiveRotationProgressLine'),
                                },
                                {
                                  id: 'corner' as const,
                                  label: t('settings.homeActiveRotationProgressCorner'),
                                },
                              ].map((opt) => {
                                const active =
                                  (state.settings.homeActiveRotationProgressStyle || 'line') === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    data-home-rotation-progress-style-option={opt.id}
                                    onClick={() => handleHomeActiveRotationProgressStyleChange(opt.id)}
                                    aria-pressed={active}
                                    className={`relative z-10 h-8 px-3 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                      active
                                        ? 'text-primary-fg'
                                        : 'text-ink-secondary hover:text-ink'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </SlidingSegmented>
                            <p className="text-[11px] text-ink-muted leading-relaxed">
                              {t('settings.homeActiveRotationProgressHint')}
                            </p>
                          </div>
                        </div>
                      </FlatCardsSection>
                    </div>

                    {/* Single Sticky Floating Sample Cover (Mobile below top bar, Desktop right rail) */}
                    <aside
                      data-book-card-preview="true"
                      className="order-first lg:order-last sticky top-[calc(max(0.75rem,env(safe-area-inset-top,0px))+3.875rem)] z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2.5 bg-canvas/95 backdrop-blur-md border-b border-edge-subtle lg:top-6 lg:self-start lg:mx-0 lg:p-4 lg:rounded-2xl lg:border lg:border-edge-subtle lg:bg-surface-subtle/50 lg:backdrop-blur-none"
                    >
                      <div
                        className={`flex ${
                          cardPreviewLayout === 'list'
                            ? 'flex-col gap-2'
                            : 'flex-row items-center gap-3.5'
                        } lg:flex-col lg:items-center lg:gap-3.5`}
                      >
                        <div
                          className={
                            cardPreviewLayout === 'list'
                              ? 'w-full'
                              : 'shrink-0 w-[112px] lg:w-[var(--lr-preview-w)] transition-[width] duration-150'
                          }
                          style={
                            cardPreviewLayout === 'grid'
                              ? ({ '--lr-preview-w': `${desktopCoverWidth}px` } as React.CSSProperties)
                              : undefined
                          }
                        >
                          <BookCoverCard
                            dataBookCard="preview-single"
                            book={previewBook}
                            activeProfile={activeProfile}
                            profiles={state.profiles}
                            layout={cardPreviewLayout}
                            size={scopedConfig.size}
                            customWidth={scopedConfig.customWidth}
                            aspectRatio={scopedConfig.aspectRatio}
                            cornerStyle={scopedConfig.coverCorners}
                            infoPlacement={scopedConfig.infoPlacement}
                            cardFrame={scopedConfig.cardFrame}
                            showCoverOverlays={scopedConfig.showCoverOverlays}
                            fields={scopedConfig.fields}
                            ageFormat={scopedConfig.ageFormat}
                            textAlign={scopedConfig.textAlign}
                            isOnShelf
                            customMetaLine={previewCustomMeta}
                            usage={{
                              compactRecencyLabel: 'On active shelf',
                              isCurrentlyOnActiveShelf: true,
                            }}
                            onInspect={() => {}}
                          />
                        </div>

                        <div
                          className={`min-w-0 flex-1 lg:flex-none lg:w-full flex ${
                            cardPreviewLayout === 'list'
                              ? 'flex-row items-center justify-between gap-2'
                              : 'flex-col gap-2'
                          } lg:flex-col lg:items-stretch`}
                        >
                          <div className="flex items-center justify-between gap-2 lg:border-t lg:border-edge-subtle lg:pt-3">
                            <span className="text-xs font-semibold text-ink">Live preview</span>
                            <span className="text-[11px] font-mono-tabular text-ink-muted whitespace-nowrap">
                              {widthBadge}
                            </span>
                          </div>

                          <div
                            className={`flex items-center gap-1.5 ${
                              cardPreviewLayout === 'list' ? '' : 'flex-wrap'
                            } lg:grid lg:grid-cols-2 lg:gap-1.5`}
                          >
                            <div
                              role="group"
                              aria-label="Preview cover brightness"
                              className="inline-grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-surface border border-edge flex-1 min-w-[100px]"
                            >
                              {(
                                [
                                  { id: 'book' as const, label: 'Book' },
                                  { id: 'bright' as const, label: 'Bright' },
                                ] as const
                              ).map((opt) => {
                                const selected = cardsPreviewSurface === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => setCardsPreviewSurface(opt.id)}
                                    className={`h-7 px-2 rounded-[6px] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                      selected
                                        ? 'bg-primary text-primary-fg shadow-2xs'
                                        : 'text-ink-secondary hover:text-ink'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>

                            <div
                              role="group"
                              aria-label="Preview layout mode"
                              className="inline-grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-surface border border-edge flex-1 min-w-[88px]"
                            >
                              {(
                                [
                                  { id: 'grid' as const, label: 'Grid' },
                                  { id: 'list' as const, label: 'List' },
                                ] as const
                              ).map((opt) => {
                                const selected = cardPreviewLayout === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => setCardPreviewLayout(opt.id)}
                                    className={`h-7 px-2 rounded-[6px] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                      selected
                                        ? 'bg-primary text-primary-fg shadow-2xs'
                                        : 'text-ink-secondary hover:text-ink'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <p className="hidden lg:block text-[11px] text-ink-muted leading-relaxed">
                            Try <span className="font-medium text-ink-secondary">Bright</span> to check icon contrast on light covers.
                          </p>
                        </div>
                      </div>
                    </aside>
                  </section>
                );
              })()}

              {/* SUBSECTION 3: BOOK DETAILS & DYNAMIC COVER TINT */}
              {appearanceTab === 'details' && (
                <section
                  key="appearance-details"
                  className={`space-y-3 ${
                    appearanceTabDir === 'forward'
                      ? 'animate-slide-in-right'
                      : appearanceTabDir === 'back'
                        ? 'animate-slide-in-left'
                        : ''
                  }`}
                >
                  <AppearanceAccordion
                    id="detailsLayout"
                    title="Page Layout & Cover"
                    summary={`${
                      (state.settings.bookDetailStyle || 'editorial') === 'compact'
                        ? 'Compact'
                        : 'Editorial'
                    } · ${
                      (state.settings.bookDetailCoverMode || 'large') === 'standard'
                        ? 'Standard cover'
                        : 'Large cover'
                    } · ${
                      (state.settings.bookDetailSectionStyle || 'flat') === 'cards'
                        ? 'Cards'
                        : 'Flat'
                    }`}
                    icon="bookOpen"
                    isOpen={appearanceOpenPanels.detailsLayout}
                    onToggle={toggleAppearancePanel}
                  >
                  {/* Book Detail Layout: Compact vs. Editorial */}
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {t('settings.bookDetailStyleLabel')}
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      Compare the information-dense Compact inspector with the ambient, bento-grid Editorial book view.
                    </p>
                    <SlidingSegmented
                      activeKey={state.settings.bookDetailStyle || 'editorial'}
                      thumbRadiusClass="rounded-md"
                      thumbClassName="bg-primary shadow-xs"
                      className="mt-2.5 flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                    >
                      {[
                        { id: 'compact' as const, label: t('settings.bookDetailCompact') },
                        { id: 'editorial' as const, label: t('settings.bookDetailEditorial') },
                      ].map((item) => {
                        const active = (state.settings.bookDetailStyle || 'editorial') === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleBookDetailStyleChange(item.id)}
                            aria-pressed={active}
                            className={`relative z-10 flex-1 min-h-[40px] px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                              active
                                ? 'text-primary-fg'
                                : 'text-ink-secondary hover:text-ink'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </SlidingSegmented>
                  </div>

                  {/* Detail Cover Size: Standard vs Large · Scroll-Shrink */}
                  <div className="pt-4 border-t border-edge-subtle">
                    <p className="text-sm font-semibold text-ink">
                      {t('settings.bookDetailCoverSizeLabel')}
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      {t('settings.bookDetailCoverSizeHint')}
                    </p>
                    <SlidingSegmented
                      activeKey={state.settings.bookDetailCoverMode || 'large'}
                      thumbRadiusClass="rounded-md"
                      thumbClassName="bg-primary shadow-xs"
                      className="mt-2.5 flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                    >
                      {[
                        { id: 'standard' as const, label: t('settings.bookDetailCoverStandard') },
                        { id: 'large' as const, label: t('settings.bookDetailCoverLarge') },
                      ].map((item) => {
                        const active = (state.settings.bookDetailCoverMode || 'large') === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-book-detail-cover-mode={item.id}
                            onClick={() => handleBookDetailCoverModeChange(item.id)}
                            aria-pressed={active}
                            className={`relative z-10 flex-1 min-h-[40px] px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                              active
                                ? 'text-primary-fg'
                                : 'text-ink-secondary hover:text-ink'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </SlidingSegmented>
                  </div>

                  {/* Book Detail Sections: Cards vs Flat */}
                  <div className="pt-4 border-t border-edge-subtle">
                    <p className="text-sm font-semibold text-ink">
                      Book Detail Sections
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      Choose between boxed cards for each section or a flatter layout with thin dividers directly on the sheet.
                    </p>
                    <SlidingSegmented
                      activeKey={state.settings.bookDetailSectionStyle === 'cards' ? 'cards' : 'flat'}
                      thumbRadiusClass="rounded-md"
                      thumbClassName="bg-primary shadow-xs"
                      className="mt-2.5 flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                    >
                      {[
                        { id: 'flat' as const, label: 'Flat (Dividers)' },
                        { id: 'cards' as const, label: 'Cards' },
                      ].map((item) => {
                        const active =
                          (state.settings.bookDetailSectionStyle === 'cards' ? 'cards' : 'flat') ===
                          item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-book-detail-section-style={item.id}
                            onClick={() => handleBookDetailSectionStyleChange(item.id)}
                            aria-pressed={active}
                            className={`relative z-10 flex-1 min-h-[40px] px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                              active
                                ? 'text-primary-fg'
                                : 'text-ink-secondary hover:text-ink'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </SlidingSegmented>
                  </div>

                  {/* Show Book Description Toggle */}
                  <div className="pt-4 border-t border-edge-subtle flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p
                        id="label-show-book-description"
                        className="text-sm font-semibold text-ink"
                      >
                        {t('settings.showBookDescriptionLabel')}
                      </p>
                      <p className="text-xs text-ink-secondary mt-0.5">
                        {t('settings.showBookDescriptionHint')}
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={state.settings.showBookDescription !== false}
                      onChange={handleToggleShowBookDescription}
                      ariaLabelledBy="label-show-book-description"
                      onLabel={t('common.on')}
                      offLabel={t('common.off')}
                    />
                  </div>
                  </AppearanceAccordion>

                  {/* Dynamic Cover Tint Switch & Options */}
                  <AppearanceAccordion
                    id="detailsTint"
                    title="Dynamic Cover Tint"
                    summary={
                      state.settings.dynamicCoverTint === false
                        ? 'Off'
                        : `On · ${
                            state.settings.dynamicCoverTintStyle === 'linear'
                              ? 'Linear'
                              : 'Circular'
                          } · ${
                            state.settings.dynamicCoverTintMode === 'dominant'
                              ? 'Dominant'
                              : state.settings.dynamicCoverTintMode === 'soft'
                                ? 'Soft'
                                : 'Prominent'
                          }`
                    }
                    icon="palette"
                    isOpen={appearanceOpenPanels.detailsTint}
                    onToggle={toggleAppearancePanel}
                  >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p
                          id="label-dynamic-tint"
                          className="text-sm font-semibold text-ink"
                        >
                          {t('settings.dynamicTintLabel')}
                        </p>
                        <p className="text-xs text-ink-secondary mt-0.5">
                          {t('settings.dynamicTintHint')}
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={state.settings.dynamicCoverTint !== false}
                        onChange={handleToggleDynamicTint}
                        ariaLabelledBy="label-dynamic-tint"
                        onLabel={t('common.on')}
                        offLabel={t('common.off')}
                      />
                    </div>

                    {state.settings.dynamicCoverTint !== false && (
                      <div className="space-y-4 pt-1">
                        <div className="flex items-center justify-between gap-4 pb-3 border-b border-edge-subtle">
                          <div className="min-w-0">
                            <p
                              id="label-dynamic-tint-accent"
                              className="text-xs sm:text-sm font-semibold text-ink"
                            >
                              {t('settings.dynamicTintAccentLabel')}
                            </p>
                            <p className="text-xs text-ink-secondary mt-0.5">
                              {t('settings.dynamicTintAccentHint')}
                            </p>
                          </div>
                          <ToggleSwitch
                            checked={Boolean(state.settings.dynamicCoverTintAccent)}
                            onChange={handleToggleDynamicTintAccent}
                            ariaLabelledBy="label-dynamic-tint-accent"
                            onLabel={t('common.on')}
                            offLabel={t('common.off')}
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <p className="text-xs font-semibold text-ink">
                              {t('settings.dynamicTintStyleLabel')}
                            </p>
                            <SlidingSegmented
                              activeKey={state.settings.dynamicCoverTintStyle || 'circular'}
                              thumbRadiusClass="rounded-md"
                              thumbClassName="bg-primary shadow-xs"
                              className="mt-2 flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge"
                            >
                              {[
                                {
                                  id: 'circular' as const,
                                  label: t('settings.dynamicTintStyleCircular'),
                                },
                                {
                                  id: 'linear' as const,
                                  label: t('settings.dynamicTintStyleLinear'),
                                },
                              ].map((item) => {
                                const active =
                                  (state.settings.dynamicCoverTintStyle || 'circular') === item.id;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleDynamicTintStyleChange(item.id)}
                                    aria-pressed={active}
                                    className={`relative z-10 flex-1 min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                                      active
                                        ? 'text-primary-fg'
                                        : 'text-ink-secondary hover:text-ink'
                                    }`}
                                  >
                                    {item.label}
                                  </button>
                                );
                              })}
                            </SlidingSegmented>
                          </div>

                          <div className="sm:col-span-2">
                            <p className="text-xs font-semibold text-ink">
                              {t('settings.dynamicTintBehaviorLabel')}
                            </p>
                            <SlidingSegmented
                              activeKey={state.settings.dynamicCoverTintBehavior || 'header'}
                              thumbRadiusClass="rounded-md"
                              thumbClassName="bg-primary shadow-xs"
                              className="mt-2 flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge"
                            >
                              {[
                                {
                                  id: 'header' as const,
                                  label: t('settings.dynamicTintBehaviorHeader'),
                                },
                                {
                                  id: 'scroll' as const,
                                  label: t('settings.dynamicTintBehaviorScroll'),
                                },
                                {
                                  id: 'fixed' as const,
                                  label: t('settings.dynamicTintBehaviorFixed'),
                                },
                              ].map((item) => {
                                const active =
                                  (state.settings.dynamicCoverTintBehavior || 'header') === item.id;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleDynamicTintBehaviorChange(item.id)}
                                    aria-pressed={active}
                                    className={`relative z-10 flex-1 min-h-[38px] px-2 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                                      active
                                        ? 'text-primary-fg'
                                        : 'text-ink-secondary hover:text-ink'
                                    }`}
                                  >
                                    {item.label}
                                  </button>
                                );
                              })}
                            </SlidingSegmented>
                          </div>
                        </div>

                        {/* Cover Color Extraction Mode */}
                        <div>
                          <p className="text-xs font-semibold text-ink">
                            {t('settings.dynamicTintModeLabel')}
                          </p>
                          <p className="text-[11px] text-ink-secondary mt-0.5">
                            Prominent highlights vivid artwork hues; Dominant uses the largest cover field; Soft Tone keeps the wash muted. You can also pick from any cover’s palette in Book Details.
                          </p>
                          <SlidingSegmented
                            activeKey={state.settings.dynamicCoverTintMode || 'prominent'}
                            thumbRadiusClass="rounded-md"
                            thumbClassName="bg-primary shadow-xs"
                            className="mt-2 flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-md"
                          >
                            {[
                              {
                                id: 'prominent' as const,
                                label: t('settings.dynamicTintModeProminent'),
                              },
                              {
                                id: 'dominant' as const,
                                label: t('settings.dynamicTintModeDominant'),
                              },
                              {
                                id: 'soft' as const,
                                label: t('settings.dynamicTintModeSoft'),
                              },
                            ].map((item) => {
                              const active =
                                (state.settings.dynamicCoverTintMode || 'prominent') === item.id;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  data-tint-mode-option={item.id}
                                  onClick={() => handleDynamicTintModeChange(item.id)}
                                  aria-pressed={active}
                                  className={`relative z-10 flex-1 min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                                    active
                                      ? 'text-primary-fg'
                                      : 'text-ink-secondary hover:text-ink'
                                  }`}
                                >
                                  {item.label}
                                </button>
                              );
                            })}
                          </SlidingSegmented>
                          <CoverTintModePreview
                            books={state.books}
                            activeMode={state.settings.dynamicCoverTintMode || 'prominent'}
                            tintStyle={
                              state.settings.dynamicCoverTintStyle === 'linear'
                                ? 'linear'
                                : 'circular'
                            }
                            useCoverAccent={Boolean(state.settings.dynamicCoverTintAccent)}
                            isDarkTheme={
                              state.settings.theme === 'dark' ||
                              DARK_THEME_PRESET_IDS.includes(
                                state.settings.themePreset || 'bunko'
                              )
                            }
                            onSelectMode={handleDynamicTintModeChange}
                            onRefreshAllCovers={(onProgress) =>
                              store.reextractAllCoverTints({
                                mode: state.settings.dynamicCoverTintMode || 'prominent',
                                onProgress,
                              })
                            }
                            labels={{
                              prominent: t('settings.dynamicTintModeProminent'),
                              dominant: t('settings.dynamicTintModeDominant'),
                              soft: t('settings.dynamicTintModeSoft'),
                            }}
                          />
                        </div>

                        {/* Independent Fade Distance Controls for Circular vs Linear */}
                        {(state.settings.dynamicCoverTintStyle || 'circular') === 'circular' ? (
                          <div className="rounded-xl bg-surface-subtle/75 border border-edge p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="tint-circular-fade-slider"
                                className="text-xs font-semibold text-ink"
                              >
                                {t('settings.dynamicTintCircularFadeLabel')}
                              </label>
                              <span className="text-xs font-mono-tabular font-semibold text-primary">
                                {state.settings.dynamicCoverTintCircularFade ?? 310}px
                              </span>
                            </div>
                            <input
                              id="tint-circular-fade-slider"
                              type="range"
                              min={180}
                              max={520}
                              step={10}
                              value={state.settings.dynamicCoverTintCircularFade ?? 310}
                              onChange={(e) =>
                                handleDynamicTintCircularFadeChange(Number(e.target.value))
                              }
                              className="w-full accent-primary cursor-pointer"
                            />
                            <div className="flex items-center justify-between gap-1.5">
                              {[
                                { val: 210, label: t('settings.dynamicTintFadeCompact') },
                                { val: 310, label: t('settings.dynamicTintFadeBalanced') },
                                { val: 440, label: t('settings.dynamicTintFadeExtended') },
                              ].map((preset) => (
                                <button
                                  key={preset.val}
                                  type="button"
                                  onClick={() => handleDynamicTintCircularFadeChange(preset.val)}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                                    (state.settings.dynamicCoverTintCircularFade ?? 310) === preset.val
                                      ? 'bg-primary/15 border-primary text-primary'
                                      : 'bg-surface border-edge text-ink-secondary hover:text-ink'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-xl bg-surface-subtle/75 border border-edge p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="tint-linear-fade-slider"
                                className="text-xs font-semibold text-ink"
                              >
                                {t('settings.dynamicTintLinearFadeLabel')}
                              </label>
                              <span className="text-xs font-mono-tabular font-semibold text-primary">
                                {state.settings.dynamicCoverTintLinearFade ?? 92}%
                              </span>
                            </div>
                            <input
                              id="tint-linear-fade-slider"
                              type="range"
                              min={35}
                              max={100}
                              step={1}
                              value={state.settings.dynamicCoverTintLinearFade ?? 92}
                              onChange={(e) =>
                                handleDynamicTintLinearFadeChange(Number(e.target.value))
                              }
                              className="w-full accent-primary cursor-pointer"
                            />
                            <div className="flex items-center justify-between gap-1.5">
                              {[
                                { val: 52, label: t('settings.dynamicTintFadeCompact') },
                                { val: 76, label: t('settings.dynamicTintFadeBalanced') },
                                { val: 96, label: t('settings.dynamicTintFadeExtended') },
                              ].map((preset) => (
                                <button
                                  key={preset.val}
                                  type="button"
                                  onClick={() => handleDynamicTintLinearFadeChange(preset.val)}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                                    (state.settings.dynamicCoverTintLinearFade ?? 92) === preset.val
                                      ? 'bg-primary/15 border-primary text-primary'
                                      : 'bg-surface border-edge text-ink-secondary hover:text-ink'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  </AppearanceAccordion>
                </section>
              )}

              {/* SUBSECTION 4: CHROME, SIDEBAR ART & PRESET ILLUSTRATIONS */}
              {appearanceTab === 'chrome' && (
                <section
                  key="appearance-chrome"
                  className={`space-y-3 ${
                    appearanceTabDir === 'forward'
                      ? 'animate-slide-in-right'
                      : appearanceTabDir === 'back'
                        ? 'animate-slide-in-left'
                        : ''
                  }`}
                >
                  {/* Granular Navigation Chrome Controls */}
                  <AppearanceAccordion
                    id="chromeNav"
                    title="Navigation Bars"
                    summary={`${
                      (state.settings.topNavStyle || 'minimal') === 'classic'
                        ? 'Classic top'
                        : 'Minimal top'
                    } · ${
                      (state.settings.bottomNavStyle || 'floating') === 'full'
                        ? 'Full-width bottom'
                        : 'Floating bottom'
                    }`}
                    icon="sliders"
                    isOpen={appearanceOpenPanels.chromeNav}
                    onToggle={toggleAppearancePanel}
                  >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p
                          id="label-translucent-top-bar"
                          className="text-sm font-semibold text-ink"
                        >
                          {t('settings.translucentTopBarLabel')}
                        </p>
                        <p className="text-xs text-ink-secondary mt-0.5">
                          {t('settings.translucentTopBarHint')}
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={
                          state.settings.translucentTopBar ??
                          (state.settings.nativeAppStyle !== false)
                        }
                        onChange={handleToggleTranslucentTopBar}
                        ariaLabelledBy="label-translucent-top-bar"
                        dataAction="toggle-translucent-top-bar"
                        onLabel={t('common.on')}
                        offLabel={t('common.off')}
                      />
                    </div>

                    <div className="pt-3 border-t border-edge-subtle space-y-2.5">
                      <div>
                        <p className="text-sm font-semibold text-ink">
                          {t('settings.topNavStyleLabel')}
                        </p>
                        <p className="text-xs text-ink-secondary mt-0.5">
                          {t('settings.topNavStyleHint')}
                        </p>
                      </div>
                      <SlidingSegmented
                        activeKey={state.settings.topNavStyle || 'minimal'}
                        thumbRadiusClass="rounded-md"
                        thumbClassName="bg-primary shadow-xs"
                        className="flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                      >
                        {(
                          [
                            { id: 'minimal' as const, label: t('settings.topNavStyleMinimal') },
                            { id: 'classic' as const, label: t('settings.topNavStyleClassic') },
                          ]
                        ).map((opt) => {
                          const active = (state.settings.topNavStyle || 'minimal') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-top-nav-option={opt.id}
                              onClick={() => handleTopNavStyleChange(opt.id)}
                              aria-pressed={active}
                              className={`relative z-10 flex-1 min-h-[40px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                                active
                                  ? 'text-primary-fg'
                                  : 'text-ink-secondary hover:text-ink'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </SlidingSegmented>
                    </div>

                    <div className="flex items-center justify-between gap-4 pt-3 border-t border-edge-subtle">
                      <div className="min-w-0">
                        <p
                          id="label-translucent-bottom-bar"
                          className="text-sm font-semibold text-ink"
                        >
                          {t('settings.translucentBottomBarLabel')}
                        </p>
                        <p className="text-xs text-ink-secondary mt-0.5">
                          {t('settings.translucentBottomBarHint')}
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={
                          state.settings.translucentBottomBar ??
                          (state.settings.nativeAppStyle !== false)
                        }
                        onChange={handleToggleTranslucentBottomBar}
                        ariaLabelledBy="label-translucent-bottom-bar"
                        dataAction="toggle-translucent-bottom-bar"
                        onLabel={t('common.on')}
                        offLabel={t('common.off')}
                      />
                    </div>

                    <div className="pt-3 border-t border-edge-subtle space-y-2.5">
                      <div>
                        <p className="text-sm font-semibold text-ink">
                          {t('settings.bottomNavStyleLabel')}
                        </p>
                        <p className="text-xs text-ink-secondary mt-0.5">
                          {t('settings.bottomNavStyleHint')}
                        </p>
                      </div>
                      <SlidingSegmented
                        activeKey={state.settings.bottomNavStyle || 'floating'}
                        thumbRadiusClass="rounded-md"
                        thumbClassName="bg-primary shadow-xs"
                        className="flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm"
                      >
                        {(
                          [
                            { id: 'floating' as const, label: t('settings.bottomNavStyleFloating') },
                            { id: 'full' as const, label: t('settings.bottomNavStyleFull') },
                          ]
                        ).map((opt) => {
                          const active = (state.settings.bottomNavStyle || 'floating') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-bottom-nav-option={opt.id}
                              onClick={() => handleBottomNavStyleChange(opt.id)}
                              aria-pressed={active}
                              className={`relative z-10 flex-1 min-h-[40px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                                active
                                  ? 'text-primary-fg'
                                  : 'text-ink-secondary hover:text-ink'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </SlidingSegmented>
                    </div>
                  </div>
                  </AppearanceAccordion>

                  {/* Sidebar Artwork Mode, Visual Integration & Divider Style */}
                  <AppearanceAccordion
                    id="chromeSidebar"
                    title="Sidebar Artwork & Divider"
                    summary={`${
                      (state.settings.sidebarArtworkMode || 'theme') === 'none'
                        ? 'Artwork hidden'
                        : (state.settings.sidebarArtworkMode || 'theme') === 'engraving'
                          ? 'Engraving'
                          : (state.settings.sidebarArtworkMode || 'theme') === 'illustration'
                            ? 'Illustration'
                            : 'Theme default'
                    } · ${state.settings.sidebarDividerStyle || 'laurel'}`}
                    icon="image"
                    isOpen={appearanceOpenPanels.chromeSidebar}
                    onToggle={toggleAppearancePanel}
                  >
                  {(() => {
                    const selectedSidebarArtwork = resolveSidebarArtworkInfo(
                      state.settings,
                      sidebarArtworkImg
                    );
                    const isDailyRandomArtwork =
                      String(state.settings.sidebarArtworkId || '').trim().toLowerCase() ===
                      DAILY_RANDOM_ARTWORK_ID;
                    const activeMode = state.settings.sidebarArtworkMode || 'theme';
                    const activeArtworkStyle: SidebarArtworkStyle =
                      state.settings.sidebarArtworkStyle === 'natural' ||
                      state.settings.sidebarArtworkStyle === 'muted'
                        ? state.settings.sidebarArtworkStyle
                        : 'integrated';
                    const activeDividerStyle: SidebarDividerStyle = (() => {
                      const raw = String(state.settings.sidebarDividerStyle || '').trim().toLowerCase();
                      if (
                        raw === 'line' ||
                        raw === 'laurel' ||
                        raw === 'folio' ||
                        raw === 'japanese' ||
                        raw === 'minimal' ||
                        raw === 'random'
                      ) {
                        return raw;
                      }
                      return 'laurel';
                    })();
                    const resolvedDividerMotif = resolveActiveDividerVariant(activeDividerStyle);
                    const themeUsesIllustration =
                      effectiveThemeConfig.sidebarArtworkDefault === 'illustration';
                    const illustrationActiveInSidebar =
                      activeMode === 'illustration' ||
                      (activeMode === 'theme' && themeUsesIllustration);

                    return (
                      <div className="space-y-4">
                        <div>
                          <p className="text-sm font-semibold text-ink">
                            {t('settings.sidebarArtworkLabel')}
                          </p>
                          <p className="text-xs text-ink-secondary mt-0.5">
                            Choose the theme default, botanical line engraving, any frameless illustration, or hide sidebar artwork.
                          </p>
                        </div>

                        <SlidingSegmented
                          activeKey={activeMode}
                          thumbRadiusClass="rounded-md"
                          thumbClassName="bg-primary shadow-xs"
                          className="flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-lg"
                        >
                          {[
                            { id: 'theme' as const, label: t('settings.sidebarArtworkTheme') },
                            { id: 'engraving' as const, label: t('settings.sidebarArtworkEngraving') },
                            { id: 'illustration' as const, label: t('settings.sidebarArtworkIllustration') },
                            { id: 'none' as const, label: t('settings.sidebarArtworkNone') },
                          ].map((item) => {
                            const active = activeMode === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                data-sidebar-artwork-option={item.id}
                                onClick={() => handleSidebarArtworkChange(item.id)}
                                aria-pressed={active}
                                className={`relative z-10 flex-1 min-h-[40px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                                  active
                                    ? 'text-primary-fg'
                                    : 'text-ink-secondary hover:text-ink'
                                }`}
                              >
                                {item.label}
                              </button>
                            );
                          })}
                        </SlidingSegmented>

                        {activeMode !== 'none' && (
                          <>
                            <div>
                              <p className="text-xs font-semibold text-ink">
                                {t('settings.sidebarArtworkStyleLabel')}
                              </p>
                              <SlidingSegmented
                                activeKey={activeArtworkStyle}
                                thumbRadiusClass="rounded-md"
                                thumbClassName="bg-primary shadow-xs"
                                className="mt-2 flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-md"
                              >
                                {[
                                  {
                                    id: 'integrated' as const,
                                    label: t('settings.sidebarArtworkStyleIntegrated'),
                                  },
                                  {
                                    id: 'natural' as const,
                                    label: t('settings.sidebarArtworkStyleNatural'),
                                  },
                                  {
                                    id: 'muted' as const,
                                    label: t('settings.sidebarArtworkStyleMuted'),
                                  },
                                ].map((item) => {
                                  const active = activeArtworkStyle === item.id;
                                  return (
                                    <button
                                      key={item.id}
                                      type="button"
                                      onClick={() => handleSidebarArtworkStyleChange(item.id)}
                                      aria-pressed={active}
                                      className={`relative z-10 flex-1 min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                                        active
                                          ? 'text-primary-fg'
                                          : 'text-ink-secondary hover:text-ink'
                                      }`}
                                    >
                                      {item.label}
                                    </button>
                                  );
                                })}
                              </SlidingSegmented>
                            </div>

                            <div className="rounded-xl bg-surface-subtle/75 border border-edge p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="relative w-20 aspect-[4/3] rounded-lg overflow-hidden flex items-center justify-center p-1.5 shrink-0 bg-sidebar">
                                  {activeArtworkStyle !== 'natural' && (
                                    <div
                                      className="lr-sidebar-artwork-halo pointer-events-none absolute inset-1 rounded-full"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <img
                                    src={selectedSidebarArtwork.src}
                                    alt={selectedSidebarArtwork.label}
                                    className={`relative z-10 w-full h-full ${
                                      selectedSidebarArtwork.isTransparent
                                        ? 'object-contain'
                                        : 'object-cover lr-sidebar-artwork-mask'
                                    } ${
                                      activeArtworkStyle === 'integrated'
                                        ? 'lr-sidebar-artwork-integrated'
                                        : activeArtworkStyle === 'muted'
                                          ? 'lr-sidebar-artwork-muted'
                                          : ''
                                    }`}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="text-xs font-semibold text-ink truncate">
                                      {selectedSidebarArtwork.label}
                                    </p>
                                    <span
                                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                        illustrationActiveInSidebar
                                          ? 'bg-primary/15 text-primary'
                                          : 'bg-surface border border-edge text-ink-muted'
                                      }`}
                                    >
                                      {isDailyRandomArtwork && illustrationActiveInSidebar
                                        ? t('settings.sidebarArtworkRandom')
                                        : illustrationActiveInSidebar
                                          ? 'Shown in Sidebar'
                                          : 'Engraving Active'}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-ink-secondary line-clamp-1 mt-0.5">
                                    {selectedSidebarArtwork.subject}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  data-action="toggle-sidebar-artwork-daily-random"
                                  onClick={() =>
                                    store.updateSettings({
                                      sidebarArtworkMode: 'illustration',
                                      sidebarArtworkId: isDailyRandomArtwork
                                        ? DEFAULT_SIDEBAR_ARTWORK_ID
                                        : DAILY_RANDOM_ARTWORK_ID,
                                    })
                                  }
                                  aria-pressed={isDailyRandomArtwork}
                                  className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                                    isDailyRandomArtwork
                                      ? 'bg-primary text-primary-fg border-primary shadow-xs'
                                      : 'bg-surface hover:bg-surface-elevated border-edge text-ink'
                                  }`}
                                >
                                  <Icon name="shuffle" className="w-3.5 h-3.5" />
                                  <span>{t('settings.sidebarArtworkRandom')}</span>
                                </button>
                                <button
                                  type="button"
                                  data-action="open-sidebar-artwork-picker"
                                  onClick={() => setIsSidebarArtworkPickerOpen(true)}
                                  className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                                >
                                  <Icon name="image" className="w-3.5 h-3.5 text-primary" />
                                  <span>Browse Illustrations</span>
                                </button>
                              </div>
                            </div>
                          </>
                        )}

                        {/* Reader Card Separator Style */}
                        <div className="pt-2 border-t border-edge-subtle/70">
                          <p className="text-xs font-semibold text-ink">
                            {t('settings.sidebarDividerLabel')}
                          </p>
                          <p className="text-[11px] text-ink-secondary mt-0.5">
                            Choose a botanical branch, Japanese sakura crest, open folio, hairline rule, or daily random ornament (also clickable directly in the sidebar).
                          </p>
                          <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {[
                              {
                                id: 'laurel' as const,
                                label: t('settings.sidebarDividerLaurel'),
                                motif: 'laurel' as const,
                              },
                              {
                                id: 'japanese' as const,
                                label: t('settings.sidebarDividerJapanese'),
                                motif: 'japanese' as const,
                              },
                              {
                                id: 'folio' as const,
                                label: t('settings.sidebarDividerFolio'),
                                motif: 'folio' as const,
                              },
                              {
                                id: 'minimal' as const,
                                label: t('settings.sidebarDividerMinimal'),
                                motif: 'minimal' as const,
                              },
                              {
                                id: 'line' as const,
                                label: t('settings.sidebarDividerLine'),
                                motif: null,
                              },
                              {
                                id: 'random' as const,
                                label: t('settings.sidebarDividerRandom'),
                                motif: 'random' as const,
                              },
                            ].map((item) => {
                              const active = activeDividerStyle === item.id;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  data-sidebar-divider-option={item.id}
                                  onClick={() => handleSidebarDividerStyleChange(item.id)}
                                  aria-pressed={active}
                                  className={`min-h-[58px] px-2.5 py-2 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-primary/10 border-primary text-ink ring-1 ring-primary/35'
                                      : 'bg-surface-subtle/75 hover:bg-surface-elevated border-edge text-ink-secondary hover:text-ink'
                                  }`}
                                >
                                  {item.motif === 'random' ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                                      <Icon name="shuffle" className="w-3.5 h-3.5" />
                                      <span>
                                        {resolvedDividerMotif === 'line'
                                          ? 'Daily'
                                          : `Today: ${resolvedDividerMotif}`}
                                      </span>
                                    </span>
                                  ) : item.motif === null ? (
                                    <span className="block w-20 h-px bg-edge my-1.5" aria-hidden="true" />
                                  ) : (
                                    <BotanicalIllustration
                                      variant="sidebar-divider"
                                      dividerStyle={item.motif}
                                      className="w-28 h-4"
                                    />
                                  )}
                                  <span className="text-[11px] font-semibold leading-tight">
                                    {item.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                  </AppearanceAccordion>

                  {/* Corner Decorations Switch & Prompt Template */}
                  <AppearanceAccordion
                    id="chromePresets"
                    title="Preset Corner Illustrations"
                    summary={state.settings.showPresetDecorations !== false ? 'Shown' : 'Hidden'}
                    icon="sparkles"
                    isOpen={appearanceOpenPanels.chromePresets}
                    onToggle={toggleAppearancePanel}
                  >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p
                          id="label-corner-decorations"
                          className="text-sm font-semibold text-ink"
                        >
                          Preset Corner Illustrations
                        </p>
                        <p className="text-xs text-ink-secondary mt-0.5">
                          Show soft watercolor corner artwork on rotation preset cards, or fall back to
                          clean vector icons when off.
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={state.settings.showPresetDecorations !== false}
                        onChange={handleTogglePresetDecorations}
                        ariaLabelledBy="label-corner-decorations"
                        onLabel={t('common.on')}
                        offLabel={t('common.off')}
                      />
                    </div>

                    {state.settings.showPresetDecorations !== false && (
                      <div>
                        <p className="text-xs font-semibold text-ink">
                          {t('settings.presetArtSizeLabel')}
                        </p>
                        <p className="text-[11px] text-ink-secondary mt-0.5">
                          Adjust the size of top-right corner illustrations on Collections cards.
                        </p>
                        <SlidingSegmented
                          activeKey={state.settings.presetCornerArtSize || 'sm'}
                          thumbRadiusClass="rounded-md"
                          thumbClassName="bg-primary shadow-xs"
                          className="mt-2 flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-xs"
                        >
                          {[
                            { id: 'sm' as const, label: t('settings.presetArtSmall') },
                            { id: 'md' as const, label: t('settings.presetArtMedium') },
                            { id: 'lg' as const, label: t('settings.presetArtLarge') },
                          ].map((item) => {
                            const active = (state.settings.presetCornerArtSize || 'sm') === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => handlePresetCornerArtSizeChange(item.id)}
                                aria-pressed={active}
                                className={`relative z-10 flex-1 min-h-[38px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                                  active
                                    ? 'text-primary-fg'
                                    : 'text-ink-secondary hover:text-ink'
                                }`}
                              >
                                {item.label}
                              </button>
                            );
                          })}
                        </SlidingSegmented>
                      </div>
                    )}

                    <form
                      onSubmit={handleSavePresetPrompt}
                      className="rounded-lg bg-surface-subtle border border-edge p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="setting-preset-prompt-template"
                          className="text-xs font-semibold uppercase tracking-wider text-ink"
                        >
                          Preset Illustration AI Prompt Template
                        </label>
                        <span className="text-[10px] font-mono-tabular text-ink-muted">
                          Reusable style guide
                        </span>
                      </div>
                      <textarea
                        id="setting-preset-prompt-template"
                        rows={3}
                        value={presetPromptDraft}
                        onChange={(e) => setPresetPromptDraft(e.target.value)}
                        placeholder={DEFAULT_PRESET_ILLUSTRATION_PROMPT}
                        className="w-full px-3 py-2 rounded-lg bg-canvas border border-edge text-xs text-ink placeholder:text-ink-muted leading-relaxed focus:outline-2 focus:outline-primary"
                      />
                      <p className="text-[11px] text-ink-secondary leading-relaxed">
                        Prefilled automatically when creating or customizing preset corner art, or passed to
                        Gemini when generating illustrations.
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={handleResetPresetPrompt}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-edge hover:bg-surface-elevated text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                        >
                          Reset Default Prompt
                        </button>
                        <button
                          type="submit"
                          className="min-h-[38px] px-4 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Save Prompt Template
                        </button>
                      </div>
                    </form>
                  </div>
                  </AppearanceAccordion>
                </section>
              )}
            </>
          );
        }

        case 'language':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.languageLabel')}
                subtitle={t('settings.languageHint')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />

              {/* Clean stacked vertical list of languages without flag icons */}
              <section
                role="radiogroup"
                aria-label={t('settings.languageLabel')}
                className="rounded-xl bg-surface border border-edge divide-y divide-edge-subtle overflow-hidden shadow-xs"
              >
                {SUPPORTED_LANGUAGES.map((opt) => {
                  const isSelected = opt.code === lang;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => handleLanguageChange(opt.code)}
                      className={`w-full min-h-[64px] px-4 py-3.5 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-surface-elevated/70'
                          : 'hover:bg-surface-subtle'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className="text-xs font-bold font-mono-tabular uppercase tracking-wider text-primary leading-none select-none w-7 text-center shrink-0"
                        >
                          {opt.code}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm sm:text-base font-semibold text-ink">
                            {opt.nativeLabel}
                          </p>
                          <p className="text-xs text-ink-secondary">
                            {opt.label}
                          </p>
                        </div>
                      </div>

                      <span
                        aria-hidden="true"
                        className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                          isSelected
                            ? 'bg-primary text-primary-fg'
                            : 'border-2 border-edge'
                        }`}
                      >
                        {isSelected && <Icon name="check" className="w-3.5 h-3.5" strokeWidth={2.5} />}
                      </span>
                    </button>
                  );
                })}
              </section>
            </>
          );

        case 'shelf-rules':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.rowShelfRulesTitle')}
                subtitle={t('settings.rowShelfRulesSubtitle')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />

              {/* Preset Tradition Reminders */}
              <section
                aria-labelledby="preset-reminders-heading"
                className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2
                      id="preset-reminders-heading"
                      className="font-display text-lg font-semibold text-ink"
                    >
                      {t('settings.presetRemindersHeading')}
                    </h2>
                    <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                      {t('settings.presetRemindersDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('presets')}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    {t('settings.openPresets')}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Days Before */}
                  <div className="rounded-lg bg-surface-subtle border border-edge p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <label
                            htmlFor="setting-preset-days-before"
                            className="text-xs font-semibold text-ink"
                          >
                            {t('settings.presetDaysBeforeLabel')}
                          </label>
                          <button
                            type="button"
                            onClick={() => toggleHelp('presetDaysBefore')}
                            aria-label="Info on reminder advance days"
                            className="w-5 h-5 rounded-full bg-surface-elevated text-[11px] font-bold text-ink-secondary flex items-center justify-center hover:text-ink cursor-pointer"
                          >
                            i
                          </button>
                        </div>
                        <span className="block text-[11px] text-ink-secondary mt-0.5">
                          {t('settings.presetDaysBeforeSub')}
                        </span>
                      </div>
                      <input
                        id="setting-preset-days-before"
                        type="number"
                        min={0}
                        max={30}
                        value={state.settings.presetAlertDaysBefore ?? 2}
                        onChange={(e) => handlePresetDaysBeforeChange(Number(e.target.value))}
                        className="w-20 h-11 px-2.5 rounded-lg bg-canvas border border-edge text-sm font-mono-tabular text-center font-semibold text-ink focus:outline-2 focus:outline-primary shrink-0"
                      />
                    </div>
                    {openHelpKeys['presetDaysBefore'] && (
                      <div className="p-2.5 rounded-lg bg-surface-elevated text-xs text-ink-secondary border border-edge">
                        <p className="font-semibold text-ink mb-0.5">
                          {FIELD_HELP_COPY.presetDaysBefore.title}
                        </p>
                        <p>{FIELD_HELP_COPY.presetDaysBefore.body}</p>
                      </div>
                    )}
                  </div>

                  {/* Days After */}
                  <div className="rounded-lg bg-surface-subtle border border-edge p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <label
                            htmlFor="setting-preset-days-after"
                            className="text-xs font-semibold text-ink"
                          >
                            {t('settings.presetDaysAfterLabel')}
                          </label>
                          <button
                            type="button"
                            onClick={() => toggleHelp('presetDaysAfter')}
                            aria-label="Info on unactioned reminder duration"
                            className="w-5 h-5 rounded-full bg-surface-elevated text-[11px] font-bold text-ink-secondary flex items-center justify-center hover:text-ink cursor-pointer"
                          >
                            i
                          </button>
                        </div>
                        <span className="block text-[11px] text-ink-secondary mt-0.5">
                          {t('settings.presetDaysAfterSub')}
                        </span>
                      </div>
                      <input
                        id="setting-preset-days-after"
                        type="number"
                        min={0}
                        max={30}
                        value={state.settings.presetAlertDaysAfter ?? 5}
                        onChange={(e) => handlePresetDaysAfterChange(Number(e.target.value))}
                        className="w-20 h-11 px-2.5 rounded-lg bg-canvas border border-edge text-sm font-mono-tabular text-center font-semibold text-ink focus:outline-2 focus:outline-primary shrink-0"
                      />
                    </div>
                    {openHelpKeys['presetDaysAfter'] && (
                      <div className="p-2.5 rounded-lg bg-surface-elevated text-xs text-ink-secondary border border-edge">
                        <p className="font-semibold text-ink mb-0.5">
                          {FIELD_HELP_COPY.presetDaysAfter.title}
                        </p>
                        <p>{FIELD_HELP_COPY.presetDaysAfter.body}</p>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Shelf Freshness, Cooldown Log & Stale Book Spotlight */}
              <section
                aria-labelledby="freshness-spotlight-heading"
                className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3.5"
              >
                <div>
                  <h2
                    id="freshness-spotlight-heading"
                    className="font-display text-lg font-semibold text-ink"
                  >
                    {t('settings.freshnessHeading')}
                  </h2>
                  <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                    {t('settings.freshnessDesc')}
                  </p>
                </div>

                <div className="divide-y divide-edge-subtle">
                  {/* Rotation History Insights */}
                  <div className="py-3 first:pt-1 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p
                        id="label-rotation-history"
                        className="text-sm font-semibold text-ink"
                      >
                        {t('settings.rotationHistoryHeading')}
                      </p>
                      <p className="text-xs text-ink-secondary mt-0.5">
                        {t('settings.rotationHistoryDesc')}
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={state.settings.enableRotationHistoryInsights !== false}
                      onChange={handleToggleRotationHistoryInsights}
                      ariaLabelledBy="label-rotation-history"
                      onLabel={t('common.on')}
                      offLabel={t('common.off')}
                    />
                  </div>

                  {/* Cover Usage Adornos */}
                  <div className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p
                            id="label-cover-adornos"
                            className="text-sm font-semibold text-ink"
                          >
                            {t('settings.coverAdornosHeading')}
                          </p>
                          <button
                            type="button"
                            onClick={() => toggleHelp('coverUsageAdornos')}
                            aria-label="Info on cover badges"
                            className="w-5 h-5 rounded-full bg-surface-elevated text-[11px] font-bold text-ink-secondary flex items-center justify-center hover:text-ink cursor-pointer"
                          >
                            i
                          </button>
                        </div>
                        <p className="text-xs text-ink-secondary mt-0.5">
                          {t('settings.coverAdornosDesc')}
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={state.settings.showCoverUsageAdornos !== false}
                        onChange={handleToggleCoverUsageAdornos}
                        ariaLabelledBy="label-cover-adornos"
                        onLabel={t('common.on')}
                        offLabel={t('common.off')}
                      />
                    </div>
                    {openHelpKeys['coverUsageAdornos'] && (
                      <div className="p-2.5 rounded-lg bg-surface-elevated text-xs text-ink-secondary border border-edge">
                        <p className="font-semibold text-ink mb-0.5">
                          {FIELD_HELP_COPY.coverUsageAdornos.title}
                        </p>
                        <p>{FIELD_HELP_COPY.coverUsageAdornos.body}</p>
                      </div>
                    )}
                  </div>

                  {/* Stale Spotlight Toggle */}
                  <div className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p
                        id="label-stale-spotlight"
                        className="text-sm font-semibold text-ink"
                      >
                        {t('settings.staleSpotlightHeading')}
                      </p>
                      <p className="text-xs text-ink-secondary mt-0.5">
                        {t('settings.staleSpotlightDesc')}
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={state.settings.enableStaleBookSpotlight !== false}
                      onChange={handleToggleStaleBookSpotlight}
                      ariaLabelledBy="label-stale-spotlight"
                      onLabel={t('common.on')}
                      offLabel={t('common.off')}
                    />
                  </div>

                  {/* Stale Book Days Input */}
                  <div className="pt-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <label
                            htmlFor="setting-stale-book-days"
                            className="text-xs sm:text-sm font-semibold text-ink"
                          >
                            {t('settings.staleDaysLabel')}
                          </label>
                          <button
                            type="button"
                            onClick={() => toggleHelp('staleBookDays')}
                            aria-label="Info on stale book days"
                            className="w-5 h-5 rounded-full bg-surface-elevated text-[11px] font-bold text-ink-secondary flex items-center justify-center hover:text-ink cursor-pointer"
                          >
                            i
                          </button>
                        </div>
                        <span className="block text-[11px] text-ink-secondary mt-0.5">
                          {t('settings.staleDaysSub')}
                        </span>
                      </div>
                      <input
                        id="setting-stale-book-days"
                        type="number"
                        min={3}
                        max={60}
                        disabled={state.settings.enableStaleBookSpotlight === false}
                        value={state.settings.staleBookDays ?? 10}
                        onChange={(e) => handleStaleBookDaysChange(Number(e.target.value))}
                        className="w-20 h-11 px-2.5 rounded-lg bg-canvas border border-edge disabled:opacity-50 text-sm font-mono-tabular text-center font-semibold text-ink focus:outline-2 focus:outline-primary shrink-0"
                      />
                    </div>
                    {openHelpKeys['staleBookDays'] && (
                      <div className="p-2.5 rounded-lg bg-surface-elevated text-xs text-ink-secondary border border-edge">
                        <p className="font-semibold text-ink mb-0.5">
                          {FIELD_HELP_COPY.staleBookDays.title}
                        </p>
                        <p>{FIELD_HELP_COPY.staleBookDays.body}</p>
                      </div>
                    )}
                  </div>

                  {/* Guided Creation Mini-Wizards Toggle */}
                  <div className="pt-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p
                        id="label-mini-wizards"
                        className="text-sm font-semibold text-ink"
                      >
                        Guided Creation Mini-Wizards
                      </p>
                      <p className="text-xs text-ink-secondary mt-0.5">
                        Show optional step-by-step guidance when adding new children or building new shelf rotations.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={state.settings.showMiniWizards !== false}
                      onChange={() =>
                        store.updateSettings({
                          showMiniWizards: state.settings.showMiniWizards === false,
                        })
                      }
                      ariaLabelledBy="label-mini-wizards"
                      onLabel={t('common.on')}
                      offLabel={t('common.off')}
                    />
                  </div>
                </div>
              </section>
            </>
          );

        case 'catalog':
          return (
            <CatalogSettingsSection
              subPage={activeCatalogSub}
              onOpenSubPage={(sub) => openSubPage('catalog', sub)}
              onBack={activeCatalogSub ? () => goBackToHub('catalog') : goBackToRoot}
              backLabel={activeCatalogSub ? t('settings.rowCatalogTitle') : backLabel}
              onOpenQueryUsage={() => openSection('query-usage')}
              onOpenWelcomeModal={() => setIsWelcomeModalOpen(true)}
              t={t}
              lang={lang}
              enabledMetadataProviders={
                state.settings.enabledMetadataProviders ?? ['google-books', 'open-library']
              }
              searchLanguages={resolveEffectiveBookSearchLanguages(
                state.settings.searchLanguages,
                state.settings.language
              )}
              retainRawProviderPayloads={Boolean(state.settings.retainRawProviderPayloads)}
              searchWhileTyping={Boolean(state.settings.searchWhileTyping)}
              enabledGiftStores={state.settings.enabledGiftStores ?? ['bookshop', 'amazon']}
              amazonDomain={state.settings.amazonDomain || 'amazon.com'}
              totalBooks={state.books.length}
              booksNeedingGoogleSyncCount={booksNeedingGoogleSyncCount}
              proxyUrl={proxyUrl}
              proxyError={proxyError}
              checkingGoogle={checkingGoogle}
              googleReport={googleReport}
              googleTone={googleTone}
              googleKeyStatus={googleKeyStatus}
              googleDailyCount={queryLogger.getDailyCount('google-books')}
              googleDailyLimit={queryLogger.getServiceQuota('google-books').limit}
              copiedBooksScript={copiedBooksScript}
              googleBooksWorkerScript={GOOGLE_BOOKS_WORKER_SAMPLE_SCRIPT}
              syncingCatalog={syncingCatalog}
              catalogSyncProgress={catalogSyncProgress}
              catalogSyncReport={catalogSyncReport}
              catalogSyncTone={catalogSyncTone}
              customStoreNameDraft={customStoreNameDraft}
              customStoreUrlDraft={customStoreUrlDraft}
              onCustomStoreNameChange={setCustomStoreNameDraft}
              onCustomStoreUrlChange={setCustomStoreUrlDraft}
              onToggleMetadataProvider={(providerId) => {
                void handleToggleMetadataProvider(providerId);
              }}
              onToggleSearchLanguage={(code) => {
                const current = resolveEffectiveBookSearchLanguages(
                  state.settings.searchLanguages,
                  state.settings.language
                );
                const exists = current.includes(code);
                if (exists && current.length <= 1) return;
                const next = exists ? current.filter((c) => c !== code) : [...current, code];
                void store.updateSettings({ searchLanguages: next });
              }}
              onToggleRetainRaw={() => {
                void handleToggleRetainRaw();
              }}
              onToggleSearchWhileTyping={() => {
                void handleToggleSearchWhileTyping();
              }}
              onProxyUrlChange={setProxyUrl}
              onVerifyGoogleBooks={(isProxySave) => {
                void handleVerifyGoogleBooks(isProxySave);
              }}
              onSaveProxyUrl={(e) => {
                void handleSaveProxyUrl(e);
              }}
              onClearProxyUrl={handleClearProxyUrl}
              onCopyBooksScript={() => copyToClipboard(GOOGLE_BOOKS_WORKER_SAMPLE_SCRIPT, 'books')}
              onSyncLibraryMetadata={(forceAll) => {
                void handleSyncLibraryMetadata(forceAll);
              }}
              onToggleGiftStore={(storeId) => {
                void handleToggleGiftStore(storeId);
              }}
              onAmazonDomainChange={(domain) => {
                void handleAmazonDomainChange(domain);
              }}
              onSaveCustomGiftStore={(e) => {
                void handleSaveCustomGiftStore(e);
              }}
            />
          );

        case 'ai':
          return (
            <AiSettingsSection
              subPage={activeAiSub}
              onOpenSubPage={(sub) => openSubPage('ai', sub)}
              onBack={activeAiSub ? () => goBackToHub('ai') : goBackToRoot}
              backLabel={activeAiSub ? t('settings.rowAiTitle') : backLabel}
              t={t}
              activeProfileName={activeProfile?.name}
              totalBooks={state.books.length}
              selectedLlmProvider={selectedLlmProvider}
              llmSummary={llmSummary}
              llmCloudflareUrl={llmCloudflareUrl}
              llmBaseUrl={llmBaseUrl}
              llmModel={llmModel}
              llmApiKey={llmApiKey}
              showLlmApiKey={showLlmApiKey}
              llmCustomPromptHint={llmCustomPromptHint}
              testingLlm={testingLlm}
              llmReport={llmReport}
              llmTone={llmTone}
              copiedLlmScript={copiedLlmScript}
              cloudflareWorkerScript={CLOUDFLARE_WORKER_SAMPLE_SCRIPT}
              onSelectedLlmProviderChange={setSelectedLlmProvider}
              onLlmCloudflareUrlChange={setLlmCloudflareUrl}
              onLlmBaseUrlChange={setLlmBaseUrl}
              onLlmModelChange={setLlmModel}
              onLlmApiKeyChange={setLlmApiKey}
              onToggleShowLlmApiKey={() => setShowLlmApiKey((prev) => !prev)}
              onLlmCustomPromptHintChange={setLlmCustomPromptHint}
              onSaveLlmSettings={(e) => {
                void handleSaveLlmSettings(e);
              }}
              onTestLlm={() => {
                void handleTestLlm();
              }}
              onCopyLlmScript={() => copyToClipboard(CLOUDFLARE_WORKER_SAMPLE_SCRIPT, 'llm')}
              llmPromptsDraft={llmPromptsDraft}
              onLlmPromptDraftChange={(promptId, val) => {
                setLlmPromptsDraft((prev) => ({ ...prev, [promptId]: val }));
              }}
              onSaveLlmPrompts={() => {
                void handleSaveLlmPrompts();
              }}
              onResetSingleLlmPrompt={(promptId) => {
                void handleResetSingleLlmPrompt(promptId);
              }}
              autoLocalTagging={state.settings.autoLocalTagging !== false}
              autoInferAgeRange={Boolean(state.settings.autoInferAgeRange)}
              aiEnrichmentOptIn={Boolean(state.settings.aiEnrichmentOptIn)}
              aiAdapterId={state.settings.aiAdapterId || 'local-rules'}
              adapterDiagnostics={adapterDiagnostics}
              selectedAdapter={selectedAdapter}
              customEndpointUrl={customEndpointUrl}
              customEndpointTimeout={Number(customEndpointTimeout)}
              customEndpointError={customEndpointError}
              lastAdapterTestReport={lastAdapterTestReport}
              enrichingCatalog={enrichingCatalog}
              testingAdapter={testingAdapter}
              onToggleAutoLocalTagging={() => {
                void handleToggleAutoLocalTagging();
              }}
              onToggleAutoInferAgeRange={() => {
                void handleToggleAutoInferAgeRange();
              }}
              onToggleAiOptIn={() => {
                void handleToggleAiOptIn();
              }}
              onSelectAiAdapter={(adapterId) => {
                void handleSelectAiAdapter(adapterId);
              }}
              onCustomEndpointUrlChange={setCustomEndpointUrl}
              onCustomEndpointTimeoutChange={setCustomEndpointTimeout}
              onSaveCustomEndpoint={(e) => {
                void handleSaveCustomEndpoint(e);
              }}
              onEnrichAllBooks={() => {
                void handleEnrichAllBooks();
              }}
              onTestAiAdapter={() => {
                void handleTestAiAdapter();
              }}
              onResetProviderDefaults={() => {
                void handleResetProviderDefaults();
              }}
              discoverySettings={discoverySettings}
              configurableHomeShelves={configurableHomeShelves}
              clearingVectorCache={clearingVectorCache}
              onUpdateDiscoverySettings={(patch) => {
                void updateDiscoverySettings(patch);
              }}
              onToggleDiscoveryShelfPin={(shelfKey) => {
                void toggleDiscoveryShelfPin(shelfKey);
              }}
              onToggleDiscoveryShelfDisabled={(shelfKey) => {
                void toggleDiscoveryShelfDisabled(shelfKey);
              }}
              onClearVectorCache={() => {
                void handleClearVectorCache();
              }}
            />
          );

        case 'offline-storage':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.rowOfflineStorageTitle')}
                subtitle={t('settings.rowOfflineStorageSubtitle')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />

              {/* Installable Phone App (PWA) */}
              <section
                aria-labelledby="pwa-heading"
                className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2
                      id="pwa-heading"
                      className="font-display text-lg font-semibold text-ink"
                    >
                      {t('settings.pwaHeading')}
                    </h2>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      {t('settings.pwaNetwork')}:{' '}
                      <strong className="text-ink">
                        {pwaStatus.isOnline ? t('settings.pwaOnline') : t('settings.pwaOffline')}
                      </strong>{' '}
                      · {t('settings.pwaShell')}:{' '}
                      <strong className="text-ink">
                        {pwaStatus.swReady ? t('settings.pwaReady') : t('settings.pwaRegistering')}
                      </strong>{' '}
                      · {t('settings.pwaStorage')}:{' '}
                      <strong className="text-ink">indexeddb</strong>
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 shrink-0 min-w-0">
                    {pwaStatus.isInstalled ? (
                      <div className="min-h-[44px] min-w-0 max-w-full px-3.5 py-2 rounded-lg bg-secondary/15 border border-secondary/35 text-xs font-semibold text-primary inline-flex items-center justify-center gap-1.5 text-center leading-snug">
                        <Icon name="check" className="w-3.5 h-3.5 shrink-0" />
                        <span className="min-w-0 break-words">{t('settings.pwaInstalledMode')}</span>
                      </div>
                    ) : pwaStatus.isInstallable ? (
                      <button
                        type="button"
                        onClick={() => pwaManager.triggerInstall()}
                        className="min-h-[44px] min-w-0 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-2 text-center leading-snug shadow-xs cursor-pointer"
                      >
                        <Icon name="download" className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('settings.pwaSaveHomeScreen')}</span>
                      </button>
                    ) : pwaStatus.isIOS ? (
                      <div className="min-h-[44px] min-w-0 max-w-full px-3.5 py-2 rounded-lg bg-surface-subtle border border-edge text-xs text-ink-secondary inline-flex items-center justify-center text-center leading-snug">
                        <span>
                          Tap <strong>Share</strong> &rarr; <strong>Add to Home</strong>
                        </span>
                      </div>
                    ) : (
                      <div className="min-h-[44px] min-w-0 max-w-full px-4 py-2 rounded-lg bg-surface-subtle border border-edge text-xs font-semibold text-ink-secondary inline-flex items-center justify-center gap-1.5 text-center leading-snug">
                        <Icon name="check" className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>PWA Ready</span>
                      </div>
                    )}

                    <button
                      type="button"
                      data-action="force-refresh-app"
                      onClick={handleForceRefresh}
                      disabled={refreshingApp}
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated disabled:opacity-60 border border-edge text-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Icon
                        name="refresh"
                        className={refreshingApp ? 'w-3.5 h-3.5 animate-spin shrink-0' : 'w-3.5 h-3.5 shrink-0'}
                      />
                      <span>
                        {refreshingApp
                          ? t('settings.forceRefreshProgress')
                          : t('settings.forceRefreshBtn')}
                      </span>
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-ink-secondary leading-relaxed">
                  {t('settings.forceRefreshHint')}
                </p>
              </section>

              {/* Storage & Browser Cache Breakdown */}
              <section
                aria-labelledby="storage-heading"
                className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-2.5 border-b border-edge-subtle">
                  <div>
                    <h2
                      id="storage-heading"
                      className="font-display text-lg font-semibold text-ink"
                    >
                      {t('settings.storageHeading')}
                    </h2>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      {t('settings.storageDesc')}
                    </p>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <span className="text-xs font-mono-tabular text-ink-secondary whitespace-nowrap">
                      {t('settings.versionLabel')}{' '}
                      <strong className="font-semibold text-ink">
                        {APP_VERSION}
                      </strong>
                      <span aria-hidden="true" className="mx-1">
                        ·
                      </span>
                      {t('settings.memoryLabel')}{' '}
                      <strong className="font-semibold text-ink">
                        {formatStorageBytes(
                          detailedStorage ? detailedStorage.totalAppBytes : storageUsage.totalBytes
                        )}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Detailed Storage Categories Table */}
                {(() => {
                  const ds = detailedStorage;
                  const totalAppBytes = ds ? ds.totalAppBytes : storageUsage.totalBytes;
                  const inlinePhotoFallbackBytes =
                    storageUsage.coverDataUrlBytes + storageUsage.notePhotoDataUrlBytes;
                  const rows: Array<{
                    id: string;
                    icon: string;
                    label: string;
                    detail: string;
                    bytes: number;
                    actionMode?: Exclude<StorageMediaMode, null>;
                  }> = [
                    {
                      id: 'photos',
                      icon: 'photo',
                      label: 'Photos',
                      detail: ds
                        ? `${ds.photoCount} saved ${ds.photoCount === 1 ? 'photo' : 'photos'}${
                            ds.coverPhotoCount > 0 && ds.notePhotoCount > 0
                              ? ` (${ds.coverPhotoCount} covers · ${ds.notePhotoCount} notes)`
                              : ds.notePhotoCount > 0
                                ? ' (book notes)'
                                : ''
                          } · Tap to view & manage`
                        : 'Inline cover & note photos · Tap to view & manage',
                      bytes: ds ? ds.photoBytes : inlinePhotoFallbackBytes,
                      actionMode: 'photos',
                    },
                    {
                      id: 'audio',
                      icon: 'mic',
                      label: 'Voice Notes & Read-Alouds',
                      detail: ds
                        ? `${ds.audioClipCount} audio ${ds.audioClipCount === 1 ? 'clip' : 'clips'} (IndexedDB) · Tap to play & manage`
                        : 'Private IndexedDB recordings · Tap to play & manage',
                      bytes: ds ? ds.audioBytes : 0,
                      actionMode: 'audio',
                    },
                    {
                      id: 'embeddings',
                      icon: 'sparkles',
                      label: 'Semantic Embeddings',
                      detail: ds
                        ? `${ds.embeddingCount} cached ${ds.embeddingCount === 1 ? 'vector' : 'vectors'} (${ds.embeddingByEngine.length} ${ds.embeddingByEngine.length === 1 ? 'engine' : 'engines'})`
                        : 'Local similarity & taste vectors (IndexedDB)',
                      bytes: ds ? ds.embeddingBytes : 0,
                    },
                    {
                      id: 'catalog',
                      icon: 'library',
                      label: 'Catalog, Profiles & Shelves',
                      detail: `${state.books.length} books · ${state.profiles.length} readers · ${state.rotations.length} shelves`,
                      bytes: ds
                        ? ds.catalogMetadataBytes
                        : Math.max(0, storageUsage.stateBytes - inlinePhotoFallbackBytes),
                    },
                    {
                      id: 'book-payloads',
                      icon: 'fileText',
                      label: 'Archived Provider & AI Payloads',
                      detail: ds
                        ? `${ds.bookPayloadsCount} ${ds.bookPayloadsCount === 1 ? 'book archive' : 'book archives'} stored in IndexedDB (book_payloads)`
                        : 'Raw Google Books, Open Library, Wikimedia & Gemini archives',
                      bytes: ds ? ds.bookPayloadsBytes : 0,
                    },
                    {
                      id: 'artwork',
                      icon: 'palette',
                      label: 'Custom Preset Artwork',
                      detail: 'User-generated or uploaded collection covers',
                      bytes: ds ? ds.customPresetArtBytes : 0,
                    },
                    {
                      id: 'prefs',
                      icon: 'sliders',
                      label: 'Device Preferences & Keys',
                      detail: 'Proxy URL, UI toggles & navigation memory',
                      bytes: ds ? ds.auxLocalStorageBytes : storageUsage.auxBytes,
                    },
                  ];

                  return (
                    <div className="rounded-lg border border-edge-subtle bg-surface-subtle/60 overflow-hidden">
                      <div className="divide-y divide-edge-subtle">
                        {rows.map((row) =>
                          row.actionMode ? (
                            <button
                              key={row.id}
                              type="button"
                              data-action={`open-storage-${row.id}`}
                              onClick={() => setStorageMediaMode(row.actionMode!)}
                              className="w-full px-3.5 py-2.5 min-h-[52px] flex items-center justify-between gap-3 text-xs text-left hover:bg-surface-elevated/70 active:bg-surface-elevated transition-colors cursor-pointer group"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Icon
                                  name={row.icon}
                                  className="w-4 h-4 text-primary shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-ink group-hover:text-primary transition-colors truncate">
                                    {row.label}
                                  </p>
                                  <p className="text-[11px] text-ink-muted truncate">{row.detail}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="font-mono-tabular font-semibold text-ink">
                                  {formatStorageBytes(row.bytes)}
                                </span>
                                <Icon
                                  name="chevronRight"
                                  className="w-3.5 h-3.5 text-ink-muted group-hover:text-ink transition-colors shrink-0"
                                />
                              </div>
                            </button>
                          ) : (
                            <div
                              key={row.id}
                              className="px-3.5 py-2.5 min-h-[48px] flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Icon name={row.icon} className="w-4 h-4 text-ink-secondary shrink-0" />
                                <div className="min-w-0">
                                  <p className="font-semibold text-ink truncate">{row.label}</p>
                                  <p className="text-[11px] text-ink-muted truncate">{row.detail}</p>
                                </div>
                              </div>
                              <span className="font-mono-tabular font-semibold text-ink shrink-0">
                                {formatStorageBytes(row.bytes)}
                              </span>
                            </div>
                          )
                        )}
                      </div>

                      <div className="px-3.5 py-2.5 bg-surface-elevated/70 border-t border-edge-subtle flex items-center justify-between gap-3 text-xs">
                        <span className="font-semibold text-ink">Total Library Footprint</span>
                        <span className="font-mono-tabular font-bold text-primary">
                          {formatStorageBytes(totalAppBytes)}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* Browser Quota & Service Worker Caches (if exposed by browser) */}
                {detailedStorage &&
                  (detailedStorage.browserUsageBytes !== null ||
                    detailedStorage.cacheNames.length > 0) && (
                    <div className="rounded-lg border border-edge-subtle bg-surface-subtle/40 px-3.5 py-3 space-y-2 text-xs">
                      {detailedStorage.browserUsageBytes !== null &&
                        detailedStorage.browserQuotaBytes !== null &&
                        detailedStorage.browserQuotaBytes > 0 && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-ink-secondary">
                                Browser Origin Storage (includes app cache)
                              </span>
                              <span className="font-mono-tabular text-ink">
                                {formatStorageBytes(detailedStorage.browserUsageBytes)} /{' '}
                                {formatStorageBytes(detailedStorage.browserQuotaBytes)}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-surface-elevated overflow-hidden">
                              <div
                                className="h-full rounded-full bg-primary transition-all"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.max(
                                      1,
                                      Math.round(
                                        (detailedStorage.browserUsageBytes /
                                          detailedStorage.browserQuotaBytes) *
                                          100
                                      )
                                    )
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}

                      {detailedStorage.cacheNames.length > 0 && (
                        <p className="text-[11px] text-ink-muted">
                          <span className="font-semibold text-ink-secondary">
                            Offline asset caches ({detailedStorage.cacheNames.length}):
                          </span>{' '}
                          <span className="font-mono">{detailedStorage.cacheNames.join(', ')}</span>
                        </p>
                      )}
                    </div>
                  )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-ink-secondary">
                    Clearing cover cache removes uploaded inline cover images without touching books.
                  </span>

                  <button
                    type="button"
                    onClick={handleClearCoverCache}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink transition-colors cursor-pointer"
                  >
                    {t('settings.clearCoverCache')}
                  </button>
                </div>
              </section>

              {/* Semantic Embeddings Storage Section */}
              <section
                aria-labelledby="embeddings-storage-heading"
                className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-2.5 border-b border-edge-subtle">
                  <div>
                    <h2
                      id="embeddings-storage-heading"
                      className="font-display text-lg font-semibold text-ink"
                    >
                      Semantic Embeddings
                    </h2>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      Cached book vectors powering similarity shelves and taste matching on this device.
                    </p>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <span className="text-xs font-mono-tabular text-ink-secondary whitespace-nowrap">
                      {detailedStorage ? detailedStorage.embeddingCount : 0}{' '}
                      {(detailedStorage?.embeddingCount ?? 0) === 1 ? 'vector' : 'vectors'}
                      <span aria-hidden="true" className="mx-1">
                        ·
                      </span>
                      <strong className="font-semibold text-ink">
                        {formatStorageBytes(detailedStorage ? detailedStorage.embeddingBytes : 0)}
                      </strong>
                    </span>
                  </div>
                </div>

                {(() => {
                  const engineLabel = (id: string) => {
                    if (id === 'gemini-embedding-2') return 'Gemini Embedding';
                    if (id === 'transformers-browser') return 'Browser Transformers (ONNX)';
                    if (id === 'local-tfidf') return 'Local TF-IDF';
                    return id;
                  };
                  const activeEngineLabel = engineLabel(discoverySettings.embeddingEngine);
                  const byEngine = detailedStorage?.embeddingByEngine || [];
                  const modelCacheNames = (detailedStorage?.cacheNames || []).filter((name) =>
                    /transformers|huggingface|onnx|models/i.test(name)
                  );

                  return (
                    <>
                      <p className="text-xs text-ink-secondary">
                        Active engine:{' '}
                        <strong className="font-semibold text-ink">{activeEngineLabel}</strong>
                      </p>

                      {byEngine.length > 0 ? (
                        <div className="rounded-lg border border-edge-subtle bg-surface-subtle/60 divide-y divide-edge-subtle overflow-hidden">
                          {byEngine.map((entry) => {
                            const isBusy = clearingEngine === entry.engine || clearingVectorCache;
                            return (
                              <div
                                key={entry.engine}
                                data-embedding-engine-row={entry.engine}
                                className="px-3.5 py-2.5 min-h-[50px] flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-ink truncate">
                                    {engineLabel(entry.engine)}
                                  </p>
                                  <p className="text-[11px] font-mono-tabular text-ink-muted truncate">
                                    {entry.count} {entry.count === 1 ? 'vector' : 'vectors'} ·{' '}
                                    {entry.dimensions > 0 ? `${entry.dimensions}-D · ` : ''}
                                    {formatStorageBytes(entry.bytes)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  data-action={`clear-embedding-engine-${entry.engine}`}
                                  onClick={() => handleClearVectorEngine(entry.engine)}
                                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-edge bg-surface hover:bg-surface-elevated disabled:opacity-50 text-xs font-semibold text-ink-secondary hover:text-ink transition-colors shrink-0 cursor-pointer"
                                >
                                  {clearingEngine === entry.engine ? 'Clearing…' : 'Clear'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-edge-subtle bg-surface-subtle/40 px-3.5 py-3 text-xs text-ink-secondary">
                          No cached semantic vectors yet. Vectors are created automatically as you browse discovery shelves or tag books.
                        </div>
                      )}

                      {modelCacheNames.length > 0 && (
                        <p className="text-[11px] text-ink-muted">
                          <span className="font-semibold text-ink-secondary">
                            Browser model cache detected:
                          </span>{' '}
                          <span className="font-mono">{modelCacheNames.join(', ')}</span> (included in Browser Origin Storage above).
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <span className="text-xs text-ink-secondary">
                          Clearing embeddings keeps your books and ratings safe; vectors rebuild on demand.
                        </span>

                        <button
                          type="button"
                          disabled={clearingVectorCache || (detailedStorage?.embeddingCount ?? 0) === 0}
                          data-action="clear-all-embeddings"
                          onClick={handleClearVectorCache}
                          className="min-h-[44px] px-4 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated disabled:opacity-50 border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Icon name="database" className="w-3.5 h-3.5 text-ink-secondary" />
                          <span>
                            {clearingVectorCache ? 'Clearing…' : 'Clear All Embeddings'}
                          </span>
                        </button>
                      </div>
                    </>
                  );
                })()}
              </section>
            </>
          );

        case 'backup':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.backupHeading')}
                subtitle={t('settings.backupDesc')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />

              <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs cursor-pointer"
                  >
                    <Icon name="download" className="w-3.5 h-3.5" />
                    <span>{t('settings.exportBtn')}</span>
                  </button>

                  <label className="min-h-[44px] px-4 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap">
                    <Icon name="upload" className="w-3.5 h-3.5" />
                    <span>{t('settings.importBtn')}</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleImportBackup}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="pt-4 border-t border-edge-subtle space-y-3">
                  {!confirmResetOpen ? (
                    <button
                      type="button"
                      onClick={() => setConfirmResetOpen(true)}
                      className="min-h-[44px] px-4 py-2 rounded-lg border border-danger/40 hover:bg-danger/10 text-danger text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {t('settings.resetSeedBtn')}
                    </button>
                  ) : (
                    <div
                      role="alertdialog"
                      aria-labelledby="confirm-reset-title"
                      className="rounded-lg bg-danger/10 border border-danger/35 p-4 space-y-3"
                    >
                      <div>
                        <p
                          id="confirm-reset-title"
                          className="text-xs sm:text-sm font-semibold text-ink"
                        >
                          {t('settings.resetSeedConfirmTitle')}
                        </p>
                        <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                          {t('settings.resetSeedConfirmBody')}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleConfirmResetSeed}
                          className="min-h-[42px] px-4 py-1.5 rounded-lg bg-danger-solid hover:bg-danger-solid-hover text-danger-solid-fg text-xs font-semibold transition-colors cursor-pointer"
                        >
                          {t('settings.resetSeedConfirmAction')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetOpen(false)}
                          className="min-h-[42px] px-4 py-1.5 rounded-lg bg-surface border border-edge text-xs font-semibold text-ink transition-colors cursor-pointer"
                        >
                          {t('common.cancel')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>
              {/* Catalog Reconciliation & Push Sync Outbox */}
              <section
                aria-labelledby="sync-reconciliation-heading"
                className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-edge-subtle">
                  <div>
                    <h2
                      id="sync-reconciliation-heading"
                      className="font-display text-lg font-semibold text-ink"
                    >
                      Server Push &amp; Reconciliation
                    </h2>
                    <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                      Queue new books, metadata field overrides, and reading signals locally, then push batches to your verification webhook or Cloudflare Worker.
                    </p>
                  </div>
                  {syncStatus?.deviceId && (
                    <span className="px-2.5 py-1 rounded-full bg-surface-subtle border border-edge text-[11px] font-mono-tabular text-ink-muted shrink-0">
                      Device {syncStatus.deviceId.slice(0, 12)}
                    </span>
                  )}
                </div>

                <form onSubmit={handleSaveSyncEndpoint} className="space-y-2.5">
                  <label
                    htmlFor="sync-endpoint-url"
                    className="block text-xs font-semibold text-ink"
                  >
                    Reconciliation Endpoint URL
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="sync-endpoint-url"
                      type="url"
                      inputMode="url"
                      placeholder="https://your-worker.workers.dev/push"
                      value={syncEndpointDraft}
                      onChange={(e) => {
                        setSyncEndpointDraft(e.target.value);
                        if (syncEndpointError) setSyncEndpointError('');
                      }}
                      className="flex-1 min-h-[44px] px-3 py-2 rounded-lg bg-surface-subtle border border-edge text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <button
                      type="submit"
                      data-action="save-sync-endpoint"
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Save Endpoint
                    </button>
                  </div>
                  {syncEndpointError && (
                    <p role="alert" className="text-xs font-medium text-danger">
                      {syncEndpointError}
                    </p>
                  )}
                </form>

                <div className="divide-y divide-edge-subtle rounded-lg border border-edge-subtle bg-surface-subtle/50 px-3.5">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-ink">
                        Push explicit changes automatically
                      </p>
                      <p className="text-[11px] text-ink-secondary mt-0.5 leading-relaxed">
                        Batches new books, metadata edits, hearts, and ratings after a brief pause.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={state.settings.syncAutoPush !== false}
                      onChange={handleToggleSyncAutoPush}
                      ariaLabel="Push explicit changes automatically"
                    />
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-ink">
                        24-hour bulk catch-up sync
                      </p>
                      <p className="text-[11px] text-ink-secondary mt-0.5 leading-relaxed">
                        Automatically flushes any queued events or offline edits if over 24 hours have passed.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={state.settings.sync24hCatchUp !== false}
                      onChange={handleToggleSync24hCatchUp}
                      ariaLabel="24-hour bulk catch-up sync"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="rounded-lg bg-surface-subtle border border-edge-subtle p-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      Pending Queue
                    </span>
                    <span className="mt-1 block font-mono-tabular text-base font-bold text-ink">
                      {syncStatus ? syncStatus.pendingCount : 0}
                    </span>
                  </div>
                  <div className="rounded-lg bg-surface-subtle border border-edge-subtle p-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      Field Overrides
                    </span>
                    <span className="mt-1 block font-mono-tabular text-base font-bold text-ink">
                      {syncStatus ? syncStatus.pendingOverridesCount : 0}
                    </span>
                  </div>
                  <div className="rounded-lg bg-surface-subtle border border-edge-subtle p-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      Recorded Events
                    </span>
                    <span className="mt-1 block font-mono-tabular text-base font-bold text-ink">
                      {syncStatus ? syncStatus.eventsCount : 0}
                    </span>
                  </div>
                  <div className="rounded-lg bg-surface-subtle border border-edge-subtle p-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      Last Pushed
                    </span>
                    <span className="mt-1 block font-mono-tabular text-xs font-semibold text-ink truncate">
                      {syncStatus?.lastPushedAt
                        ? new Date(syncStatus.lastPushedAt).toLocaleDateString()
                        : 'Never'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                  <button
                    type="button"
                    data-action="push-sync-queue-now"
                    onClick={handlePushQueueNow}
                    disabled={Boolean(syncStatus?.isSyncing)}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs cursor-pointer"
                  >
                    <Icon
                      name={syncStatus?.isSyncing ? 'refresh' : 'upload'}
                      className={syncStatus?.isSyncing ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'}
                    />
                    <span>{syncStatus?.isSyncing ? 'Pushing Queue…' : 'Push Queue Now'}</span>
                  </button>

                  {syncStatus?.lastError && (
                    <span className="text-[11px] font-medium text-danger">
                      Last error: {syncStatus.lastError}
                    </span>
                  )}
                </div>

                {syncReport && (
                  <div
                    role={syncReportTone === 'error' ? 'alert' : 'status'}
                    className={`rounded-lg px-3.5 py-2.5 text-xs font-medium leading-relaxed ${
                      syncReportTone === 'error'
                        ? 'bg-danger/10 border border-danger/35 text-danger'
                        : 'bg-secondary/12 border border-secondary/35 text-ink'
                    }`}
                  >
                    {syncReport}
                  </div>
                )}
              </section>
            </>
          );

        case 'dev-tools':
          return (
            <>
              <SettingsSubViewHeader
                title={t('devTools.heading')}
                subtitle={t('devTools.subtitle')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />

              {/* Onboarding Controls */}
              <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3.5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">
                    Onboarding Flow &amp; Preview
                  </h2>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Current onboarding status:{' '}
                    <strong className="font-mono-tabular text-ink">
                      {state.settings.onboarding?.status || 'pending'}
                    </strong>{' '}
                    · Step {state.settings.onboarding?.currentStep ?? 0} of 5
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    data-action="dev-preview-onboarding"
                    onClick={() => store.previewOnboarding()}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold text-left inline-flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('devTools.previewOnboardingBtn')}</span>
                    <Icon name="chevronRight" className="w-4 h-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    data-action="dev-restart-onboarding"
                    onClick={() => store.restartOnboarding()}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink text-left inline-flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>{t('devTools.restartOnboardingBtn')}</span>
                    <Icon name="refresh" className="w-4 h-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    data-action="dev-reset-onboarding-flag"
                    onClick={() => store.resetOnboardingCompletionFlag()}
                    className="min-h-[44px] px-4 py-2 rounded-lg border border-edge hover:bg-surface-subtle text-xs font-semibold text-ink text-left sm:col-span-2 cursor-pointer"
                  >
                    {t('devTools.resetFlagBtn')}
                  </button>
                </div>
              </section>

              {/* QA User State Switching */}
              <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3.5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">
                    User State Switching
                  </h2>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Test brand-new clean-slate onboarding or swap back to your backed-up household snapshot.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    data-action="dev-switch-new-user"
                    onClick={() => store.switchToNewUserCleanSlate()}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-accent/15 hover:bg-accent/25 border border-accent/40 text-ink text-xs font-semibold cursor-pointer"
                  >
                    {t('devTools.switchNewUserBtn')}
                  </button>

                  <button
                    type="button"
                    data-action="dev-restore-snapshot"
                    disabled={!hasQaSnapshot}
                    onClick={() => store.restoreExistingUserSnapshot()}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold text-ink cursor-pointer"
                  >
                    {t('devTools.restoreSnapshotBtn')}
                  </button>
                </div>

                {/* Clear All Test Data with inline confirmation */}
                <div className="pt-3 border-t border-edge-subtle">
                  {!confirmClearAllOpen ? (
                    <button
                      type="button"
                      data-action="dev-clear-all-test-data"
                      onClick={() => setConfirmClearAllOpen(true)}
                      className="min-h-[44px] px-4 py-2 rounded-lg border border-danger/40 hover:bg-danger/10 text-danger text-xs font-semibold cursor-pointer"
                    >
                      {t('devTools.clearAllBtn')}
                    </button>
                  ) : (
                    <div
                      role="alertdialog"
                      className="rounded-lg bg-danger/10 border border-danger/35 p-4 space-y-2.5"
                    >
                      <p className="text-xs font-semibold text-ink">
                        Erase all local books, profiles, rotations, and saved QA snapshots?
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            setConfirmClearAllOpen(false);
                            await store.clearAllTestData();
                          }}
                          className="min-h-[40px] px-4 py-1.5 rounded-lg bg-danger-solid hover:bg-danger-solid-hover text-danger-solid-fg text-xs font-semibold cursor-pointer"
                        >
                          Confirm Clear All
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearAllOpen(false)}
                          className="min-h-[40px] px-4 py-1.5 rounded-lg bg-surface border border-edge text-xs font-semibold text-ink cursor-pointer"
                        >
                          {t('common.cancel')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </>
          );

        case 'whats-new':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.rowWhatsNewTitle')}
                subtitle={`${t('settings.versionLabel')} ${APP_VERSION} · ${t('settings.rowWhatsNewSubtitle')}`}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />
              <WhatsNewSubView />
            </>
          );

        case 'guides':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.rowGuidesTitle')}
                subtitle={t('settings.aboutDesc')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />

              <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4">
                <button
                  type="button"
                  onClick={() => openSection('icon-legend')}
                  className="w-full rounded-xl p-3.5 bg-surface-subtle hover:bg-surface-elevated border border-primary/35 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-lg bg-primary/12 text-primary flex items-center justify-center shrink-0">
                      <Icon name="info" className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-ink">
                        Icon &amp; Symbol Legend
                      </p>
                      <p className="text-[11px] text-ink-secondary mt-0.5 truncate">
                        Visual guide to hearts, checklists, pencils, grids &amp; cover badges
                      </p>
                    </div>
                  </div>
                  <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
                </button>

                <p className="text-xs text-ink-secondary leading-relaxed">
                  {t('settings.aboutStorageText', {
                    profiles: state.profiles.length,
                    rotations: state.rotations.length,
                    books: state.books.length,
                    backend: 'indexeddb',
                  })}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    {
                      href: APP_DOCS_LINKS.overview,
                      title: t('settings.userGuideTitle'),
                      desc: t('settings.userGuideDesc'),
                    },
                    {
                      href: APP_DOCS_LINKS.coverBadges,
                      title: t('settings.coverBadgesTitle'),
                      desc: t('settings.coverBadgesDesc'),
                    },
                    {
                      href: APP_DOCS_LINKS.configuration,
                      title: t('settings.configGuideTitle'),
                      desc: t('settings.configGuideDesc'),
                    },
                    {
                      href: APP_DOCS_LINKS.architectureAndProviders,
                      title: t('settings.devGuideTitle'),
                      desc: t('settings.devGuideDesc'),
                    },
                    {
                      href: APP_DOCS_LINKS.taggingAndAi,
                      title: t('settings.taggingGuideTitle'),
                      desc: t('settings.taggingGuideDesc'),
                    },
                  ].map((doc) => (
                    <a
                      key={doc.href}
                      href={doc.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg p-3.5 bg-surface-subtle hover:bg-surface-elevated border border-edge flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-ink">
                          {doc.title}
                        </p>
                        <p className="text-[11px] text-ink-secondary mt-0.5 truncate">
                          {doc.desc}
                        </p>
                      </div>
                      <span className="text-primary shrink-0">
                        <Icon name="externalLink" className="w-4 h-4" />
                      </span>
                    </a>
                  ))}
                </div>
              </section>
            </>
          );

        case 'icon-legend':
          return (
            <>
              <SettingsSubViewHeader
                title="Icon & Symbol Legend"
                subtitle="What every button, badge, heart, checklist & pencil icon reflects"
                backLabel={backLabel}
                onBack={goBackToRoot}
              />
              <IconLegendSubView />
            </>
          );

        case 'privacy':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.rowPrivacyTitle')}
                subtitle={t('settings.rowPrivacySubtitle')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />
              <LegalSubView docType="privacy" />
            </>
          );

        case 'terms':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.rowTermsTitle')}
                subtitle={t('settings.rowTermsSubtitle')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />
              <LegalSubView docType="terms" />
            </>
          );

        case 'impressum':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.rowImpressumTitle')}
                subtitle={t('settings.rowImpressumSubtitle')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />
              <LegalSubView docType="impressum" />
            </>
          );

        case 'rate':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.rowRateAppTitle')}
                subtitle={t('settings.rowRateAppSubtitle')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />
              <OtherSubView kind="rate" onNotify={(msg, tone) => store.notify(msg, tone)} />
            </>
          );

        case 'feedback':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.rowSendFeedbackTitle')}
                subtitle={t('settings.rowSendFeedbackSubtitle')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />
              <OtherSubView kind="feedback" onNotify={(msg, tone) => store.notify(msg, tone)} />
            </>
          );

        case 'donate':
          return (
            <>
              <SettingsSubViewHeader
                title={t('settings.rowDonateTitle')}
                subtitle={t('settings.rowDonateSubtitle')}
                backLabel={backLabel}
                onBack={goBackToRoot}
              />
              <OtherSubView kind="donate" onNotify={(msg, tone) => store.notify(msg, tone)} />
            </>
          );

        case 'query-usage':
          return (
            <QueryUsageSubView
              onBack={goBackToRoot}
              backLabel={backLabel}
            />
          );

        case 'matching-rules':
          return (
            <MatchingRulesSubView
              onBack={goBackToRoot}
              backLabel={backLabel}
            />
          );

        default:
          return null;
      }
    };

    const currentSidebarArtworkId =
      state.settings.sidebarArtworkId || DEFAULT_SIDEBAR_ARTWORK_ID;

    return (
      <div className="relative flex-1 min-h-0 flex flex-col w-full overflow-hidden overscroll-none">
        {renderMobileTopBar(activeSection)}
        <div
          ref={scrollContainerRef}
          onScroll={handleScrollContainer}
          data-shell-scroll="true"
          className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-clip overscroll-y-contain px-safe"
        >
          <div
            key={`subview-${activeSection}-${activeSubPage || 'hub'}`}
            className={`w-full space-y-5 text-left px-4 sm:px-6 lg:px-8 pt-[calc(max(0.75rem,env(safe-area-inset-top,0px))+3.5rem+1.375rem)] lg:pt-8 pb-[calc(3rem+env(safe-area-inset-bottom,0px))] lg:pb-12 ${
              navDirection === 'back' ? 'animate-slide-in-left' : 'animate-slide-in-right'
            }`}
          >
            {renderSubViewBody()}
          </div>
        </div>

        <ArtworkPickerModal
          isOpen={isSidebarArtworkPickerOpen}
          selectedArtworkId={currentSidebarArtworkId}
          suggestedArtworkId={DEFAULT_SIDEBAR_ARTWORK_ID}
          modalTitle="Browse Sidebar Illustrations"
          modalSubtitle="15 library & reading-corner illustrations + 42 collection pieces"
          defaultCategory="all"
          onSelect={async (artwork) => {
            await store.updateSettings({
              sidebarArtworkMode: 'illustration',
              sidebarArtworkId: artwork.id,
            });
            store.notify(`Sidebar artwork updated to "${artwork.label}".`, 'success');
          }}
          onClose={() => setIsSidebarArtworkPickerOpen(false)}
        />

        <StorageMediaSheet
          mode={storageMediaMode}
          onClose={() => setStorageMediaMode(null)}
          books={state.books}
          profiles={state.profiles}
          audioSizesById={detailedStorage?.audioSizesById || {}}
          onRemoveCoverPhoto={async (bookId) => {
            await store.updateBook(bookId, { coverUrl: '' });
            setStorageRefreshTick((v) => v + 1);
            store.notify('Removed cover photo.', 'info');
          }}
          onRemoveNotePhoto={async (bookId, noteId, hasText) => {
            if (hasText) {
              await store.updateBookNote(bookId, noteId, { imageDataUrl: '' });
            } else {
              await store.deleteBookNote(bookId, noteId);
            }
            setStorageRefreshTick((v) => v + 1);
            store.notify('Removed note photo.', 'info');
          }}
          onRemoveAudio={async (bookId, recordingId) => {
            await store.deleteBookRecording(bookId, recordingId);
            setStorageRefreshTick((v) => v + 1);
          }}
          onRemoveOrphanAudio={async (recordingId) => {
            await deleteBookAudioBlob(recordingId);
            setStorageRefreshTick((v) => v + 1);
            store.notify('Removed unlinked audio clip.', 'info');
          }}
          onOpenBook={(bookId) => setInspectedBookId(bookId)}
        />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // SETTINGS ROOT MENU (Uppercase Group Titles + Clickable List Sections)
  // ---------------------------------------------------------------------------
  const rootAnimClass = navDirection === 'back' ? 'animate-slide-in-left' : '';

  return (
    <div className="relative flex-1 min-h-0 flex flex-col w-full overflow-hidden overscroll-none">
      {renderMobileTopBar(null)}
      <div
        ref={scrollContainerRef}
        onScroll={handleScrollContainer}
        data-shell-scroll="true"
        className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-clip overscroll-y-contain px-safe"
      >
      <div
        key="settings-root"
        className={`w-full space-y-5 lg:space-y-6 text-left px-4 sm:px-6 lg:px-8 pt-[calc(max(0.75rem,env(safe-area-inset-top,0px))+3.5rem+0.375rem)] lg:pt-8 pb-[calc(3rem+env(safe-area-inset-bottom,0px))] lg:pb-12 ${rootAnimClass}`}
      >

      {/* Desktop Header & Eyebrow */}
      <div className="hidden lg:flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold text-primary uppercase tracking-[0.12em]">
            {t('settings.eyebrow')}
          </p>
          <h1 className="font-display text-2xl sm:text-[32px] font-semibold tracking-tight text-ink leading-tight mt-0.5">
            {t('settings.heading')}
          </h1>
        </div>
        <button
          type="button"
          onClick={handleVersionTap}
          title={
            isDevToolsVisible
              ? 'Developer & Testing Tools unlocked'
              : 'Tap 5 times to unlock Development & Testing Tools'
          }
          className="min-h-[44px] inline-flex items-center px-2.5 py-1.5 -mx-2.5 sm:mx-0 rounded-lg text-xs font-mono-tabular text-ink-secondary hover:text-ink hover:bg-surface-subtle text-left sm:text-right cursor-pointer transition-colors"
        >
          <span>
            v{APP_VERSION} · {storageUsage.formatted}
            {!isDevToolsVisible && versionTapCount > 0
              ? ` · Tap ${5 - versionTapCount} more`
              : ''}
          </span>
        </button>
      </div>

      {/* Proactive Quota Warning Banner in Settings Root */}
      {(() => {
        const alert = queryLogger.getGlobalQuotaAlert();
        if (!alert.hasAlert) return null;
        return (
          <div
            role="alert"
            onClick={() => openSection('query-usage')}
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-xs leading-relaxed cursor-pointer transition-colors ${
              alert.level === 'error'
                ? 'bg-danger/10 border-danger/35 text-danger'
                : 'bg-accent/12 border-accent/35 text-ink'
            } shadow-xs`}
          >
            <div className="flex items-center gap-2.5">
              <Icon name="info" className="w-4 h-4 shrink-0" />
              <p className="font-semibold">{alert.message}</p>
            </div>
            <span className="font-semibold underline shrink-0 whitespace-nowrap">View Usage &rarr;</span>
          </div>
        );
      })()}

      {/* Grouped Settings Lists — 1 column on mobile, balanced 2 columns on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="space-y-6">
          {/* GROUP 1: HOUSEHOLD & DISPLAY */}
          <SettingsGroup id="group-household" title={t('settings.groupHousehold')}>
            <SettingsMenuRow
              testId="profiles"
              icon="profiles"
              iconTone="teal"
              title={t('profiles.heading')}
              subtitle={t('settings.rowProfilesSubtitle', {
                count: state.profiles.length,
                name: activeProfile?.name || '—',
              })}
              value={`${state.profiles.length}`}
              onClick={() => openSection('profiles')}
            />
            <SettingsMenuRow
              testId="appearance"
              icon="sun"
              iconTone="amber"
              title={t('settings.appearanceHeading')}
              subtitle={t('settings.rowAppearanceSubtitle')}
              value={`${themeLabel} · ${detailStyleLabel} · ${ratioLabel}`}
              onClick={() => openSection('appearance')}
            />
            <SettingsMenuRow
              testId="language"
              icon="globe"
              iconTone="indigo"
              title={t('settings.rowLanguageTitle')}
              subtitle={t('settings.rowLanguageSubtitle')}
              value={currentLanguageOption.nativeLabel}
              onClick={() => openSection('language')}
            />
          </SettingsGroup>

          {/* GROUP 2: LIBRARY & AI */}
          <SettingsGroup id="group-library-ai" title={t('settings.groupLibraryAi')}>
            <SettingsMenuRow
              testId="shelf-rules"
              icon="sliders"
              iconTone="teal"
              title={t('settings.rowShelfRulesTitle')}
              subtitle={t('settings.rowShelfRulesSubtitle')}
              onClick={() => openSection('shelf-rules')}
            />
            <SettingsMenuRow
              testId="matching-rules"
              icon="scale"
              iconTone="indigo"
              title={t('settings.rowMatchingRulesTitle')}
              subtitle={t('settings.rowMatchingRulesSubtitle')}
              onClick={() => openSection('matching-rules')}
            />
            <SettingsMenuRow
              testId="catalog"
              icon="database"
              iconTone="indigo"
              title={t('settings.rowCatalogTitle')}
              subtitle="Local search & sync · Online providers & bookstores"
              value={`${enabledProviderCount}/2`}
              onClick={() => openSection('catalog')}
            />
            <SettingsMenuRow
              testId="ai"
              icon="sparkles"
              iconTone="teal"
              title={t('settings.rowAiTitle')}
              subtitle="Local rules & discovery · Optional AI & prompts"
              value={llmSummary}
              onClick={() => openSection('ai')}
            />
            <SettingsMenuRow
              testId="query-usage"
              icon="activity"
              iconTone="amber"
              title="API & Query Usage Monitor"
              subtitle="Daily request counts, limits & call logs"
              value={`Google: ${queryLogger.getDailyCount('google-books')}/${queryLogger.getServiceQuota('google-books').limit}`}
              onClick={() => openSection('query-usage')}
            />
          </SettingsGroup>

          {/* GROUP 3: APP & DATA */}
          <SettingsGroup id="group-data-device" title={t('settings.groupDataDevice')}>
            <SettingsMenuRow
              testId="offline-storage"
              icon="smartphone"
              iconTone="slate"
              title={t('settings.rowOfflineStorageTitle')}
              subtitle={t('settings.rowOfflineStorageSubtitle')}
              value={storageUsage.formatted}
              onClick={() => openSection('offline-storage')}
            />
            <SettingsMenuRow
              testId="backup"
              icon="download"
              iconTone="slate"
              title={t('settings.rowBackupTitle')}
              subtitle={t('settings.rowBackupSubtitle')}
              value={syncStatus && syncStatus.pendingCount > 0 ? `${syncStatus.pendingCount} queued` : undefined}
              onClick={() => openSection('backup')}
            />
            {isDevToolsVisible && (
              <SettingsMenuRow
                testId="dev-tools"
                icon="sliders"
                iconTone="amber"
                title={t('devTools.heading')}
                subtitle={t('devTools.rowSubtitle')}
                onClick={() => openSection('dev-tools')}
              />
            )}
          </SettingsGroup>
        </div>

        <div className="space-y-6">
          {/* GROUP 4: UPDATES & GUIDES */}
          <SettingsGroup id="group-updates-guides" title={t('settings.groupUpdatesGuides')}>
            <SettingsMenuRow
              testId="whats-new"
              icon="sparkles"
              iconTone="amber"
              title={t('settings.rowWhatsNewTitle')}
              subtitle={t('settings.rowWhatsNewSubtitle')}
              value={`v${APP_VERSION}`}
              onClick={() => openSection('whats-new')}
            />
            <SettingsMenuRow
              testId="guides"
              icon="book"
              iconTone="teal"
              title={t('settings.rowGuidesTitle')}
              subtitle={t('settings.rowGuidesSubtitle')}
              onClick={() => openSection('guides')}
            />
            <SettingsMenuRow
              testId="icon-legend"
              icon="info"
              iconTone="indigo"
              title="Icon & Symbol Legend"
              subtitle="Hearts, checklists, pencils, grids & cover badges"
              onClick={() => openSection('icon-legend')}
            />
          </SettingsGroup>

          {/* GROUP 5: LEGAL */}
          <SettingsGroup id="group-legal" title={t('settings.groupLegal')}>
            <SettingsMenuRow
              testId="privacy"
              icon="shield"
              iconTone="slate"
              title={t('settings.rowPrivacyTitle')}
              subtitle={t('settings.rowPrivacySubtitle')}
              onClick={() => openSection('privacy')}
            />
            <SettingsMenuRow
              testId="terms"
              icon="fileText"
              iconTone="slate"
              title={t('settings.rowTermsTitle')}
              subtitle={t('settings.rowTermsSubtitle')}
              onClick={() => openSection('terms')}
            />
            <SettingsMenuRow
              testId="impressum"
              icon="scale"
              iconTone="slate"
              title={t('settings.rowImpressumTitle')}
              subtitle={t('settings.rowImpressumSubtitle')}
              onClick={() => openSection('impressum')}
            />
          </SettingsGroup>

          {/* GROUP 6: OTHER */}
          <SettingsGroup id="group-other" title={t('settings.groupOther')}>
            <SettingsMenuRow
              testId="rate"
              icon="star"
              iconTone="amber"
              title={t('settings.rowRateAppTitle')}
              subtitle={t('settings.rowRateAppSubtitle')}
              onClick={() => openSection('rate')}
            />
            <SettingsMenuRow
              testId="feedback"
              icon="mail"
              iconTone="indigo"
              title={t('settings.rowSendFeedbackTitle')}
              subtitle={t('settings.rowSendFeedbackSubtitle')}
              onClick={() => openSection('feedback')}
            />
            <SettingsMenuRow
              testId="donate"
              icon="coffee"
              iconTone="rose"
              title={t('settings.rowDonateTitle')}
              subtitle={t('settings.rowDonateSubtitle')}
              onClick={() => openSection('donate')}
            />
          </SettingsGroup>
        </div>
      </div>

      {/* Mobile Version & Storage Footer (tap 5x to unlock Dev Tools) */}
      <div className="lg:hidden pt-1 flex justify-center">
        <button
          type="button"
          onClick={handleVersionTap}
          title={
            isDevToolsVisible
              ? 'Developer & Testing Tools unlocked'
              : 'Tap 5 times to unlock Development & Testing Tools'
          }
          className="min-h-[44px] inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-mono-tabular text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer transition-colors"
        >
          <span>
            v{APP_VERSION} · {storageUsage.formatted}
            {!isDevToolsVisible && versionTapCount > 0
              ? ` · Tap ${5 - versionTapCount} more`
              : ''}
          </span>
        </button>
      </div>
    </div>
    </div>
    </div>
  );
};
