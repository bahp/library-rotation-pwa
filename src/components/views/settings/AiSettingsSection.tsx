import React from 'react';
import { Icon } from '../../common/Icon.js';
import { ToggleSwitch } from '../../common/ToggleSwitch.js';
import { SlidingSegmented } from '../../common/SlidingSegmented.js';
import { NUMERIC_BOUNDS } from '../../../config/index.js';
import { DEFAULT_LLM_PROMPTS, LLM_PROMPT_CATALOG } from '../../../config/defaults.js';
import type { LlmProvider } from '../../../types/models.js';
import {
  SettingsGroup,
  SettingsMenuRow,
  SettingsScopeLabel,
  SettingsSubViewHeader,
  type AiSubPageId,
} from './SettingsPrimitives.js';

export const AI_SUB_PAGE_TITLES: Record<AiSubPageId, string> = {
  'local-tagging': 'Local Rules & Age Inference',
  discovery: 'Home Discovery & Shelves',
  vectors: 'Semantic Engine & Vector Cache',
  provider: 'AI Model Connection',
  enrichment: 'AI Tag Enrichment & Adapters',
  prompts: 'Prompt Templates & Efficiency',
};

export interface AiAdapterDiagnosticItem {
  id: string;
  label: string;
  privacyNote: string;
  available: boolean;
  reason: string;
}

export interface ConfigurableHomeShelfItem {
  key: string;
  label: string;
  note: string;
}

export interface DiscoverySettingsShape {
  candidatePoolSize: number;
  embeddingEngine: 'gemini-with-fallback' | 'local-tfidf' | 'transformers-browser';
  recencyPreference: 'modern' | 'balanced' | 'include-classics';
  refreshIntervalHours?: number;
  useFlashQueryExpansion: boolean;
  autoSaveQueriedAsSuggestions: boolean;
  filterHomeHubsByAge?: boolean;
  homeHubClickScope?: 'all-books' | 'target-age-only';
  homeHubImageAspect?: Record<
    'author' | 'illustrator' | 'character' | 'series',
    'circle' | 'square' | '4:3' | '3:4' | '2:3'
  >;
  pinnedShelfKeys: string[];
  disabledShelfKeys: string[];
}

export interface AiSettingsSectionProps {
  subPage: AiSubPageId | null;
  onOpenSubPage: (sub: AiSubPageId) => void;
  onBack: () => void;
  backLabel: string;
  t: (key: string, params?: Record<string, string | number>) => string;
  activeProfileName?: string;
  totalBooks: number;

  // LLM Connection state
  selectedLlmProvider: LlmProvider;
  llmSummary: string;
  llmCloudflareUrl: string;
  llmBaseUrl: string;
  llmModel: string;
  llmApiKey: string;
  showLlmApiKey: boolean;
  llmCustomPromptHint: string;
  testingLlm: boolean;
  llmReport: string;
  llmTone: 'idle' | 'success' | 'error';
  copiedLlmScript: boolean;
  cloudflareWorkerScript: string;

  onSelectedLlmProviderChange: (p: LlmProvider) => void;
  onLlmCloudflareUrlChange: (val: string) => void;
  onLlmBaseUrlChange: (val: string) => void;
  onLlmModelChange: (val: string) => void;
  onLlmApiKeyChange: (val: string) => void;
  onToggleShowLlmApiKey: () => void;
  onLlmCustomPromptHintChange: (val: string) => void;
  onSaveLlmSettings: (e: React.FormEvent) => void;
  onTestLlm: () => void;
  onCopyLlmScript: () => void;

  // Prompts state
  llmPromptsDraft: Record<string, string>;
  onLlmPromptDraftChange: (promptId: string, val: string) => void;
  onSaveLlmPrompts: () => void;
  onResetSingleLlmPrompt: (promptId: string) => void;

  // Tagging & Adapters state
  autoLocalTagging: boolean;
  autoInferAgeRange: boolean;
  aiEnrichmentOptIn: boolean;
  aiAdapterId: string;
  adapterDiagnostics: AiAdapterDiagnosticItem[];
  selectedAdapter: AiAdapterDiagnosticItem | null;
  customEndpointUrl: string;
  customEndpointTimeout: number;
  customEndpointError: string;
  lastAdapterTestReport: string;
  enrichingCatalog: boolean;
  testingAdapter: boolean;

  onToggleAutoLocalTagging: () => void;
  onToggleAutoInferAgeRange: () => void;
  onToggleAiOptIn: () => void;
  onSelectAiAdapter: (adapterId: string) => void;
  onCustomEndpointUrlChange: (val: string) => void;
  onCustomEndpointTimeoutChange: (val: number) => void;
  onSaveCustomEndpoint: (e: React.FormEvent) => void;
  onEnrichAllBooks: () => void;
  onTestAiAdapter: () => void;
  onResetProviderDefaults: () => void;

  // Discovery & Vectors state
  discoverySettings: DiscoverySettingsShape;
  configurableHomeShelves: ConfigurableHomeShelfItem[];
  clearingVectorCache: boolean;
  onUpdateDiscoverySettings: (patch: Partial<DiscoverySettingsShape>) => void;
  onToggleDiscoveryShelfPin: (shelfKey: string) => void;
  onToggleDiscoveryShelfDisabled: (shelfKey: string) => void;
  onClearVectorCache: () => void;
}

const REFRESH_OPTIONS = [
  { hours: 24, label: 'Once daily', sub: 'Every 24h' },
  { hours: 12, label: 'Twice daily', sub: 'Every 12h' },
  { hours: 6, label: 'Every 6h', sub: '4× / day' },
  { hours: 0, label: 'Every visit', sub: 'Always fresh' },
  { hours: -1, label: 'Manual only', sub: 'Button tap' },
] as const;

export const AiSettingsSection: React.FC<AiSettingsSectionProps> = ({
  subPage,
  onOpenSubPage,
  onBack,
  backLabel,
  t,
  activeProfileName,
  totalBooks,
  selectedLlmProvider,
  llmSummary,
  llmCloudflareUrl,
  llmBaseUrl,
  llmModel,
  llmApiKey,
  showLlmApiKey,
  llmCustomPromptHint,
  testingLlm,
  llmReport,
  llmTone,
  copiedLlmScript,
  cloudflareWorkerScript,
  onSelectedLlmProviderChange,
  onLlmCloudflareUrlChange,
  onLlmBaseUrlChange,
  onLlmModelChange,
  onLlmApiKeyChange,
  onToggleShowLlmApiKey,
  onLlmCustomPromptHintChange,
  onSaveLlmSettings,
  onTestLlm,
  onCopyLlmScript,
  llmPromptsDraft,
  onLlmPromptDraftChange,
  onSaveLlmPrompts,
  onResetSingleLlmPrompt,
  autoLocalTagging,
  autoInferAgeRange,
  aiEnrichmentOptIn,
  aiAdapterId,
  adapterDiagnostics,
  selectedAdapter,
  customEndpointUrl,
  customEndpointTimeout,
  customEndpointError,
  lastAdapterTestReport,
  enrichingCatalog,
  testingAdapter,
  onToggleAutoLocalTagging,
  onToggleAutoInferAgeRange,
  onToggleAiOptIn,
  onSelectAiAdapter,
  onCustomEndpointUrlChange,
  onCustomEndpointTimeoutChange,
  onSaveCustomEndpoint,
  onEnrichAllBooks,
  onTestAiAdapter,
  onResetProviderDefaults,
  discoverySettings,
  configurableHomeShelves,
  clearingVectorCache,
  onUpdateDiscoverySettings,
  onToggleDiscoveryShelfPin,
  onToggleDiscoveryShelfDisabled,
  onClearVectorCache,
}) => {
  const modifiedPromptCount = LLM_PROMPT_CATALOG.reduce((count, item) => {
    const defaultVal = (DEFAULT_LLM_PROMPTS as Record<string, string>)[item.id] || '';
    const currentVal = llmPromptsDraft[item.id] ?? defaultVal;
    return count + (currentVal.trim() !== defaultVal.trim() ? 1 : 0);
  }, 0);

  const engineShortLabel =
    discoverySettings.embeddingEngine === 'local-tfidf'
      ? 'Local TF-IDF'
      : discoverySettings.embeddingEngine === 'transformers-browser'
        ? 'Browser ML'
        : 'Gemini + Local';

  const refreshShortLabel =
    REFRESH_OPTIONS.find((opt) => opt.hours === (discoverySettings.refreshIntervalHours ?? 24))
      ?.label ?? 'Once daily';

  const activeProviderLabel =
    selectedLlmProvider === 'cloudflare-worker'
      ? 'Cloudflare Proxy'
      : selectedLlmProvider === 'byok-openai'
        ? 'OpenAI-Compatible'
        : selectedLlmProvider === 'byok-gemini'
          ? 'BYOK Gemini'
          : 'Google Gemini (Server)';

  const activeModeLabel = aiEnrichmentOptIn
    ? t('settings.localPlusAdapter', {
        adapter: selectedAdapter ? selectedAdapter.label : aiAdapterId,
      })
    : t('settings.localRulesOnly');

  if (subPage === null) {
    return (
      <>
        <SettingsSubViewHeader
          title={t('settings.rowAiTitle')}
          subtitle="Keep offline rules and Home discovery separate from optional external AI models and prompts."
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-6 max-w-3xl">
          <div className="px-1.5 text-xs text-ink-secondary">
            {t('settings.modeLabel')}:{' '}
            <strong className="font-semibold text-ink">{activeModeLabel}</strong>
          </div>

          <SettingsGroup id="ai-group-local" title="On This Device (Local)">
            <SettingsMenuRow
              testId="ai-local-tagging"
              icon="tag"
              iconTone="teal"
              title={AI_SUB_PAGE_TITLES['local-tagging']}
              subtitle="Rule-based tagging & heuristic age ranges offline"
              value={autoLocalTagging ? 'Rules on' : 'Rules off'}
              onClick={() => onOpenSubPage('local-tagging')}
            />
            <SettingsMenuRow
              testId="ai-discovery"
              icon="home"
              iconTone="teal"
              title={AI_SUB_PAGE_TITLES.discovery}
              subtitle="Pool size, recency, refresh cadence, hubs & shelves"
              value={`${discoverySettings.candidatePoolSize} · ${refreshShortLabel}`}
              onClick={() => onOpenSubPage('discovery')}
            />
            <SettingsMenuRow
              testId="ai-vectors"
              icon="database"
              iconTone="slate"
              title={AI_SUB_PAGE_TITLES.vectors}
              subtitle="Semantic reranking engine, query expansion & cache"
              value={engineShortLabel}
              onClick={() => onOpenSubPage('vectors')}
            />
          </SettingsGroup>

          <SettingsGroup id="ai-group-external" title="Online Services (External)">
            <SettingsMenuRow
              testId="ai-provider"
              icon="sparkles"
              iconTone="indigo"
              title={AI_SUB_PAGE_TITLES.provider}
              subtitle="Gemini server, Cloudflare proxy, personal key, or local/custom LLM"
              value={llmSummary}
              onClick={() => onOpenSubPage('provider')}
            />
            <SettingsMenuRow
              testId="ai-enrichment"
              icon="sliders"
              iconTone="amber"
              title={AI_SUB_PAGE_TITLES.enrichment}
              subtitle="Opt-in cloud enrichment, adapters & batch re-tagging"
              value={aiEnrichmentOptIn ? 'On' : 'Off'}
              onClick={() => onOpenSubPage('enrichment')}
            />
            <SettingsMenuRow
              testId="ai-prompts"
              icon="fileText"
              iconTone="slate"
              title={AI_SUB_PAGE_TITLES.prompts}
              subtitle={`Customize or reset ${LLM_PROMPT_CATALOG.length} compact AI templates`}
              value={
                modifiedPromptCount > 0
                  ? `${modifiedPromptCount} custom`
                  : `${LLM_PROMPT_CATALOG.length} defaults`
              }
              onClick={() => onOpenSubPage('prompts')}
            />
          </SettingsGroup>

          <p className="px-1.5 text-xs text-ink-muted leading-relaxed">
            Smart tagging, age estimation, and local TF-IDF ranking run offline with zero API calls. External AI models are optional and only used when enabled or triggered.
          </p>
        </div>
      </>
    );
  }

  if (subPage === 'local-tagging') {
    return (
      <>
        <SettingsSubViewHeader
          title={AI_SUB_PAGE_TITLES['local-tagging']}
          subtitle="Automatic keyword rules and reading-age estimates that run privately without internet access."
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-4 max-w-3xl">
          <SettingsScopeLabel scope="local" note="Zero API calls or quotas" />

          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs">
            <div className="divide-y divide-edge-subtle">
              <div className="py-3 first:pt-1 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="label-auto-tagging" className="text-sm font-semibold text-ink">
                    {t('settings.autoTaggingTitle')}
                  </p>
                  <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                    {t('settings.autoTaggingDesc')}
                  </p>
                </div>
                <ToggleSwitch
                  checked={autoLocalTagging}
                  onChange={onToggleAutoLocalTagging}
                  ariaLabelledBy="label-auto-tagging"
                  onLabel={t('common.on')}
                  offLabel={t('common.off')}
                />
              </div>

              <div className="py-3 last:pb-1 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="label-auto-infer-age" className="text-sm font-semibold text-ink">
                    {t('settings.autoInferAgeTitle')}
                  </p>
                  <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                    {t('settings.autoInferAgeDesc')}
                  </p>
                </div>
                <ToggleSwitch
                  checked={autoInferAgeRange}
                  onChange={onToggleAutoInferAgeRange}
                  ariaLabelledBy="label-auto-infer-age"
                  onLabel={t('common.on')}
                  offLabel={t('common.off')}
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">Apply Rules to Your Library</p>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Current mode: <strong className="text-ink">{activeModeLabel}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={onEnrichAllBooks}
                disabled={enrichingCatalog}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs cursor-pointer shrink-0"
              >
                <Icon name="sparkles" className="w-3.5 h-3.5" />
                <span>
                  {enrichingCatalog
                    ? t('settings.enrichingProgress')
                    : t('settings.reEnrichBtn', { count: totalBooks })}
                </span>
              </button>
            </div>

            {lastAdapterTestReport && (
              <div
                role="status"
                className="rounded-lg bg-surface-subtle border border-edge px-3.5 py-2.5 text-xs text-ink"
              >
                {lastAdapterTestReport}
              </div>
            )}

            <div className="pt-2.5 border-t border-edge-subtle flex items-center justify-between gap-3">
              <span className="text-xs text-ink-secondary">
                Want optional cloud AI enrichment on top of local rules?
              </span>
              <button
                type="button"
                onClick={() => onOpenSubPage('enrichment')}
                className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
              >
                <span>Open AI Enrichment</span>
                <Icon name="chevronRight" className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>
        </div>
      </>
    );
  }

  if (subPage === 'discovery') {
    return (
      <>
        <SettingsSubViewHeader
          title={AI_SUB_PAGE_TITLES.discovery}
          subtitle="Configure candidate pool size, modern edition filtering, refresh cadence, hubs, and Home shelf visibility."
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-4 max-w-3xl">
          <SettingsScopeLabel
            scope="local"
            note="Saved preferences stay on device; automatic refreshes use enabled online providers"
          />

          {/* Card 1: Retrieval & Editions */}
          <section
            aria-labelledby="discovery-settings-heading"
            className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-5"
          >
            <h2 id="discovery-settings-heading" className="sr-only">
              Smart Discovery &amp; Home Feed
            </h2>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="discovery-pool-size-range"
                  className="text-sm font-semibold text-ink"
                >
                  Candidate Retrieval Pool Size
                </label>
                <span className="font-mono-tabular text-xs font-semibold text-primary">
                  {discoverySettings.candidatePoolSize} books / query
                </span>
              </div>
              <p className="text-xs text-ink-secondary leading-relaxed">
                How many candidates are fetched from Google Books &amp; Open Library before semantic
                reranking and filtering. Larger pools (60–150) improve variety.
              </p>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                <input
                  id="discovery-pool-size-range"
                  type="range"
                  min={NUMERIC_BOUNDS.discoveryPoolSizeMin}
                  max={NUMERIC_BOUNDS.discoveryPoolSizeMax}
                  step={10}
                  value={discoverySettings.candidatePoolSize}
                  onChange={(e) => {
                    onUpdateDiscoverySettings({ candidatePoolSize: Number(e.target.value) });
                  }}
                  className="flex-1 accent-[var(--primary)] cursor-pointer"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  {[30, 60, 100, 150].map((presetSize) => {
                    const active = discoverySettings.candidatePoolSize === presetSize;
                    return (
                      <button
                        key={presetSize}
                        type="button"
                        onClick={() => {
                          onUpdateDiscoverySettings({ candidatePoolSize: presetSize });
                        }}
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-mono-tabular font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary text-primary-fg'
                            : 'bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink-secondary'
                        }`}
                      >
                        {presetSize}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-edge-subtle space-y-2.5">
              <p className="text-sm font-semibold text-ink">Edition Recency Filter</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: 'modern',
                      label: 'Modern Focus',
                      desc: 'Prioritizes modern editions (1985+) and skips obscure old catalogs.',
                    },
                    {
                      id: 'balanced',
                      label: 'Balanced',
                      desc: 'Allows mid-century works that have multiple modern editions.',
                    },
                    {
                      id: 'include-classics',
                      label: 'Include Classics',
                      desc: 'Includes vintage & public-domain editions alongside modern releases.',
                    },
                  ] as const
                ).map((opt) => {
                  const active = discoverySettings.recencyPreference === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onUpdateDiscoverySettings({ recencyPreference: opt.id });
                      }}
                      className={`text-left rounded-lg p-3 border transition-colors cursor-pointer ${
                        active
                          ? 'bg-surface-elevated border-primary'
                          : 'bg-surface-subtle border-edge hover:border-primary/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">{opt.label}</span>
                        {active && <Icon name="check" className="w-3.5 h-3.5 text-primary shrink-0" />}
                      </div>
                      <p className="text-[11px] text-ink-secondary mt-1 leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Card 2: Refresh Cadence & Auto-Save */}
          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">Home Discovery Refresh Cadence</p>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Controls how often each reader&apos;s Home feed queries Google Books &amp; Open
                Library automatically. Between refreshes, Home reranks your saved unreviewed
                Discovery picks locally.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                {REFRESH_OPTIONS.map((opt) => {
                  const active = (discoverySettings.refreshIntervalHours ?? 24) === opt.hours;
                  return (
                    <button
                      key={opt.hours}
                      type="button"
                      data-action="set-discovery-refresh-hours"
                      data-hours={opt.hours}
                      aria-pressed={active}
                      onClick={() => {
                        onUpdateDiscoverySettings({ refreshIntervalHours: opt.hours });
                      }}
                      className={`text-left rounded-lg px-3 py-2.5 border transition-colors cursor-pointer ${
                        active
                          ? 'bg-surface-elevated border-primary'
                          : 'bg-surface-subtle border-edge hover:border-primary/50'
                      }`}
                    >
                      <span className="block text-xs font-semibold text-ink">{opt.label}</span>
                      <span className="block text-[10px] text-ink-muted">{opt.sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-edge-subtle flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p id="label-autosave-suggestions" className="text-sm font-semibold text-ink">
                  Auto-Save Queried Books to Discovery
                </p>
                <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                  Stores discovered &amp; searched books under Library → Discovery while keeping
                  your Owned shelves tidy.
                </p>
              </div>
              <ToggleSwitch
                checked={discoverySettings.autoSaveQueriedAsSuggestions}
                onChange={() => {
                  onUpdateDiscoverySettings({
                    autoSaveQueriedAsSuggestions: !discoverySettings.autoSaveQueriedAsSuggestions,
                  });
                }}
                ariaLabelledBy="label-autosave-suggestions"
                onLabel={t('common.on')}
                offLabel={t('common.off')}
              />
            </div>
          </section>

          {/* Card 3: Author, Illustrator & Character Circles */}
          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3.5">
            <div>
              <p className="text-sm font-semibold text-ink">
                Author, Illustrator &amp; Character Circles
              </p>
              <p className="text-xs text-ink-secondary mt-0.5">
                Control how circular discovery hubs filter against the catalog and open in Library.
              </p>
            </div>

            <div
              data-setting="filter-home-hubs-by-age"
              className="flex items-start justify-between gap-3 pt-3 border-t border-edge-subtle"
            >
              <div className="min-w-0">
                <p id="label-filter-hubs-by-age" className="text-xs font-semibold text-ink">
                  Only show hubs with 2+ books for {activeProfileName || 'reader'}’s age
                </p>
                <p className="text-[11px] text-ink-secondary mt-0.5 leading-relaxed">
                  When off, every character, author, illustrator &amp; series with 2+ catalog or
                  library books appears on Home.
                </p>
              </div>
              <ToggleSwitch
                checked={Boolean(discoverySettings.filterHomeHubsByAge)}
                onChange={() => {
                  onUpdateDiscoverySettings({
                    filterHomeHubsByAge: !discoverySettings.filterHomeHubsByAge,
                  });
                }}
                ariaLabelledBy="label-filter-hubs-by-age"
                onLabel={t('common.on')}
                offLabel={t('common.off')}
              />
            </div>

            <div
              data-setting="home-hub-click-scope"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-edge-subtle"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">When tapping a Home circle</p>
                <p className="text-[11px] text-ink-secondary mt-0.5">
                  Choose whether Library opens all matching books or starts filtered to the active
                  reader’s age.
                </p>
              </div>
              <SlidingSegmented
                activeKey={discoverySettings.homeHubClickScope || 'all-books'}
                thumbRadiusClass="rounded-md"
                thumbClassName="bg-primary shadow-2xs"
                role="group"
                aria-label="Home hub click scope"
                className="inline-flex rounded-lg border border-edge bg-surface-subtle p-0.5 shrink-0"
              >
                <button
                  type="button"
                  data-hub-click-scope="all-books"
                  aria-pressed={(discoverySettings.homeHubClickScope || 'all-books') === 'all-books'}
                  onClick={() => {
                    onUpdateDiscoverySettings({ homeHubClickScope: 'all-books' });
                  }}
                  className={`relative z-10 min-h-[36px] px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors duration-150 cursor-pointer ${
                    (discoverySettings.homeHubClickScope || 'all-books') === 'all-books'
                      ? 'text-primary-fg'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Show all books
                </button>
                <button
                  type="button"
                  data-hub-click-scope="target-age-only"
                  aria-pressed={discoverySettings.homeHubClickScope === 'target-age-only'}
                  onClick={() => {
                    onUpdateDiscoverySettings({ homeHubClickScope: 'target-age-only' });
                  }}
                  className={`relative z-10 min-h-[36px] px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors duration-150 cursor-pointer ${
                    discoverySettings.homeHubClickScope === 'target-age-only'
                      ? 'text-primary-fg'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Target age only
                </button>
              </SlidingSegmented>
            </div>

            <div
              data-setting="home-hub-image-aspect"
              className="pt-3 border-t border-edge-subtle space-y-2.5"
            >
              <div>
                <p className="text-xs font-semibold text-ink">Carousel image shape &amp; ratio</p>
                <p className="text-[11px] text-ink-secondary mt-0.5">
                  Customize how Author, Illustrator, Character, and Series cards display on Home and in directories.
                </p>
              </div>
              <div className="divide-y divide-edge-subtle">
                {(
                  [
                    { kind: 'author', label: 'Authors', fallback: '4:3' },
                    { kind: 'illustrator', label: 'Illustrators', fallback: '2:3' },
                    { kind: 'character', label: 'Characters', fallback: 'circle' },
                    { kind: 'series', label: 'Series', fallback: 'circle' },
                  ] as const
                ).map(({ kind, label, fallback }) => {
                  const currentMap = {
                    author: discoverySettings.homeHubImageAspect?.author || '4:3',
                    illustrator: discoverySettings.homeHubImageAspect?.illustrator || '2:3',
                    character: discoverySettings.homeHubImageAspect?.character || 'circle',
                    series: discoverySettings.homeHubImageAspect?.series || 'circle',
                  } as const;
                  const activeAspect = discoverySettings.homeHubImageAspect?.[kind] || fallback;
                  const options = [
                    { id: 'circle', label: 'Circle' },
                    { id: 'square', label: '1:1' },
                    { id: '4:3', label: '4:3' },
                    { id: '3:4', label: '3:4' },
                    { id: '2:3', label: '2:3' },
                  ] as const;

                  return (
                    <div
                      key={kind}
                      data-hub-aspect-row={kind}
                      className="py-2.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <span className="text-xs font-semibold text-ink shrink-0">{label}</span>
                      <SlidingSegmented
                        activeKey={activeAspect}
                        thumbRadiusClass="rounded-md"
                        thumbClassName="bg-primary shadow-2xs"
                        role="group"
                        aria-label={`${label} image shape`}
                        className="grid grid-cols-5 sm:inline-flex rounded-lg border border-edge bg-surface-subtle p-0.5 shrink-0"
                      >
                        {options.map((opt) => {
                          const isSelected = activeAspect === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-hub-aspect={`${kind}:${opt.id}`}
                              aria-pressed={isSelected}
                              onClick={() => {
                                onUpdateDiscoverySettings({
                                  homeHubImageAspect: {
                                    ...currentMap,
                                    [kind]: opt.id,
                                  },
                                });
                              }}
                              className={`relative z-10 min-h-[34px] px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                                isSelected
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
                  );
                })}
              </div>
            </div>
          </section>

          {/* Card 4: Home Recommendation Shelves */}
          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3">
            <div>
              <p className="text-sm font-semibold text-ink">Home Recommendation Shelves</p>
              <p className="text-xs text-ink-secondary mt-0.5">
                Pin shelves to always show them near the top of Home, or hide rows you prefer not to
                see.
              </p>
            </div>
            <div className="divide-y divide-edge-subtle">
              {configurableHomeShelves.map((shelf) => {
                const isPinned = discoverySettings.pinnedShelfKeys.includes(shelf.key);
                const isHidden = discoverySettings.disabledShelfKeys.includes(shelf.key);
                return (
                  <div
                    key={shelf.key}
                    className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink">{shelf.label}</p>
                      <p className="text-[11px] text-ink-secondary">{shelf.note}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleDiscoveryShelfPin(shelf.key)}
                        aria-pressed={isPinned}
                        className={`min-h-[36px] px-3 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          isPinned
                            ? 'bg-primary text-primary-fg border-primary'
                            : 'bg-surface-subtle hover:bg-surface-elevated border-edge text-ink-secondary hover:text-ink'
                        }`}
                      >
                        {isPinned ? 'Pinned' : 'Pin top'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleDiscoveryShelfDisabled(shelf.key)}
                        aria-pressed={isHidden}
                        className={`min-h-[36px] px-3 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          isHidden
                            ? 'bg-danger/12 text-danger border-danger/35'
                            : 'bg-surface-subtle hover:bg-surface-elevated border-edge text-ink-secondary hover:text-ink'
                        }`}
                      >
                        {isHidden ? 'Hidden' : 'Hide'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </>
    );
  }

  if (subPage === 'vectors') {
    return (
      <>
        <SettingsSubViewHeader
          title={AI_SUB_PAGE_TITLES.vectors}
          subtitle="Choose how semantic matching runs for recommendations and manage cached book vectors on this device."
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-4 max-w-3xl">
          <SettingsScopeLabel
            scope="hybrid"
            note="TF-IDF and Transformers.js run locally; Gemini options call online APIs"
          />

          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3">
            <p className="text-sm font-semibold text-ink">Semantic Reranking Engine</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'gemini-with-fallback',
                    label: 'Gemini + Offline Fallback',
                    scopeText: 'Hybrid · Online + Local',
                    desc: 'Uses Gemini embeddings when available and automatically falls back to local TF-IDF offline.',
                  },
                  {
                    id: 'local-tfidf',
                    label: 'Local TF-IDF Only',
                    scopeText: 'On this device · Offline',
                    desc: 'Instant zero-network vector matching cached directly on your device.',
                  },
                  {
                    id: 'transformers-browser',
                    label: 'Transformers.js (Browser)',
                    scopeText: 'On this device · Offline',
                    desc: 'On-device neural miniLM model cached in browser with TF-IDF fallback.',
                  },
                ] as const
              ).map((opt) => {
                const active = discoverySettings.embeddingEngine === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onUpdateDiscoverySettings({ embeddingEngine: opt.id });
                    }}
                    className={`text-left rounded-lg p-3 border transition-colors cursor-pointer ${
                      active
                        ? 'bg-surface-elevated border-primary'
                        : 'bg-surface-subtle border-edge hover:border-primary/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{opt.label}</span>
                      {active && <Icon name="check" className="w-3.5 h-3.5 text-primary shrink-0" />}
                    </div>
                    <p className="text-[10px] font-medium text-primary mt-1">{opt.scopeText}</p>
                    <p className="text-[11px] text-ink-secondary mt-1 leading-relaxed">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p id="label-flash-query-expansion" className="text-sm font-semibold text-ink">
                Gemini Flash Query Expansion
              </p>
              <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                Expands reader favorites &amp; topics into targeted search queries (falls back
                automatically to deterministic local queries offline).
              </p>
              <p className="text-[11px] text-ink-muted mt-1">
                Online service · Falls back locally when offline
              </p>
            </div>
            <ToggleSwitch
              checked={discoverySettings.useFlashQueryExpansion}
              onChange={() => {
                onUpdateDiscoverySettings({
                  useFlashQueryExpansion: !discoverySettings.useFlashQueryExpansion,
                });
              }}
              ariaLabelledBy="label-flash-query-expansion"
              onLabel={t('common.on')}
              offLabel={t('common.off')}
            />
          </section>

          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">Local Vector Cache</p>
              <p className="text-xs text-ink-secondary mt-0.5">
                Cached semantic vectors speed up Home reranking across reloads.
              </p>
            </div>
            <button
              type="button"
              onClick={onClearVectorCache}
              disabled={clearingVectorCache}
              className="min-h-[44px] px-3.5 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <Icon name="database" className="w-3.5 h-3.5 text-ink-secondary" />
              <span>{clearingVectorCache ? 'Clearing…' : 'Clear Local Vector Cache'}</span>
            </button>
          </section>
        </div>
      </>
    );
  }

  if (subPage === 'provider') {
    return (
      <>
        <SettingsSubViewHeader
          title={AI_SUB_PAGE_TITLES.provider}
          subtitle="Powers categorized book tagging, Smart Shelf Rotations, and Library Gap Recommendations."
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-4 max-w-3xl">
          <SettingsScopeLabel scope="external" note={`Active: ${activeProviderLabel}`} />

          <section
            aria-labelledby="llm-connection-heading"
            className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4"
          >
            <h2 id="llm-connection-heading" className="sr-only">
              AI Assistant &amp; Free LLM
            </h2>

            <form onSubmit={onSaveLlmSettings} className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-ink mb-2">Select LLM Provider</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    {
                      id: 'server-gemini' as const,
                      title: 'Google Gemini (Free Server)',
                      desc: 'Uses built-in Gemini 3.8 Flash via backend. Zero client setup needed when server key is present.',
                      note: 'Server Key Ready',
                    },
                    {
                      id: 'cloudflare-worker' as const,
                      title: 'Cloudflare Worker for Gemini',
                      desc: 'Run through your own free Cloudflare Worker reverse proxy to bypass quota or add your personal Gemini key.',
                      note: 'Recommended for Quotas',
                    },
                    {
                      id: 'byok-gemini' as const,
                      title: 'Personal Gemini API Key',
                      desc: 'Bring your own Google AI Studio API key directly for dedicated personal quota.',
                      note: 'BYOK',
                    },
                    {
                      id: 'byok-openai' as const,
                      title: 'OpenAI-Compatible / Other LLMs',
                      desc: 'Connect to Groq, OpenRouter, Mistral, Local Ollama, or Cloudflare Workers AI.',
                      note: 'Universal / Local Ollama',
                    },
                  ].map((p) => {
                    const isSelected = selectedLlmProvider === p.id;
                    return (
                      <label
                        key={p.id}
                        className={`cursor-pointer rounded-lg p-3 border transition-colors flex flex-col justify-between ${
                          isSelected
                            ? 'bg-surface-elevated border-primary shadow-2xs'
                            : 'bg-surface-subtle border-edge hover:border-primary/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="llmProvider"
                              value={p.id}
                              checked={isSelected}
                              onChange={() => onSelectedLlmProviderChange(p.id)}
                              className="accent-primary h-4 w-4"
                            />
                            <span className="text-xs font-semibold text-ink">{p.title}</span>
                          </div>
                          <span
                            className={`text-[10px] font-semibold shrink-0 ${
                              isSelected ? 'text-primary' : 'text-ink-muted'
                            }`}
                          >
                            {p.note}
                          </span>
                        </div>
                        <p className="text-[11px] text-ink-secondary mt-1.5 leading-relaxed">
                          {p.desc}
                        </p>
                      </label>
                    );
                  })}
                </div>
              </div>

              {selectedLlmProvider === 'cloudflare-worker' && (
                <div className="pt-3 border-t border-edge-subtle space-y-2">
                  <label
                    htmlFor="llm-cloudflare-url-input"
                    className="block text-xs font-semibold text-ink"
                  >
                    Cloudflare Worker Proxy URL
                  </label>
                  <div className="relative min-w-0">
                    <input
                      id="llm-cloudflare-url-input"
                      type="url"
                      value={llmCloudflareUrl}
                      onChange={(e) => onLlmCloudflareUrlChange(e.target.value)}
                      placeholder="https://gemini-proxy.yourname.workers.dev"
                      className="w-full h-11 pl-3.5 pr-9 rounded-lg bg-canvas border border-edge text-base sm:text-xs font-mono-tabular text-ink focus:outline-2 focus:outline-primary"
                    />
                    {llmCloudflareUrl && (
                      <button
                        type="button"
                        onClick={() => onLlmCloudflareUrlChange('')}
                        aria-label="Clear Cloudflare Worker URL"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                      >
                        <Icon name="close" className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-ink-secondary">
                    Your worker receives the prompt and calls the Gemini API server-side using your
                    personal quota.
                  </p>
                </div>
              )}

              {selectedLlmProvider === 'byok-openai' && (
                <div className="pt-3 border-t border-edge-subtle grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="llm-base-url-input"
                      className="block text-xs font-semibold text-ink mb-1"
                    >
                      Endpoint Base URL
                    </label>
                    <input
                      id="llm-base-url-input"
                      type="url"
                      value={llmBaseUrl}
                      onChange={(e) => onLlmBaseUrlChange(e.target.value)}
                      placeholder="https://api.groq.com/openai/v1 or http://localhost:11434/v1"
                      className="w-full h-11 px-3.5 rounded-lg bg-canvas border border-edge text-base sm:text-xs font-mono-tabular text-ink focus:outline-2 focus:outline-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="llm-openai-model-input"
                      className="block text-xs font-semibold text-ink mb-1"
                    >
                      Model Name
                    </label>
                    <input
                      id="llm-openai-model-input"
                      type="text"
                      value={llmModel}
                      onChange={(e) => onLlmModelChange(e.target.value)}
                      placeholder="llama-3.3-70b-versatile or mistral-small-latest"
                      className="w-full h-11 px-3.5 rounded-lg bg-canvas border border-edge text-base sm:text-xs font-mono-tabular text-ink focus:outline-2 focus:outline-primary"
                    />
                  </div>
                </div>
              )}

              {(selectedLlmProvider === 'byok-gemini' ||
                selectedLlmProvider === 'byok-openai' ||
                selectedLlmProvider === 'cloudflare-worker') && (
                <div className="pt-3 border-t border-edge-subtle space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="llm-api-key-input" className="text-xs font-semibold text-ink">
                      {selectedLlmProvider === 'byok-gemini'
                        ? 'Google Gemini API Key'
                        : selectedLlmProvider === 'cloudflare-worker'
                          ? 'Optional Proxy Auth Bearer Token'
                          : 'Provider API Key'}
                    </label>
                    <button
                      type="button"
                      onClick={onToggleShowLlmApiKey}
                      className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                    >
                      {showLlmApiKey ? 'Hide Key' : 'Show Key'}
                    </button>
                  </div>
                  <input
                    id="llm-api-key-input"
                    type={showLlmApiKey ? 'text' : 'password'}
                    value={llmApiKey}
                    onChange={(e) => onLlmApiKeyChange(e.target.value)}
                    placeholder={
                      selectedLlmProvider === 'byok-gemini' ? 'AIzaSy...' : 'sk-... or gsk_...'
                    }
                    className="w-full h-11 px-3.5 rounded-lg bg-canvas border border-edge text-base sm:text-xs font-mono-tabular text-ink focus:outline-2 focus:outline-primary"
                  />
                  <p className="text-[11px] text-ink-secondary">
                    Stored locally in browser storage. Never logged or sent to third-party trackers.
                  </p>
                </div>
              )}

              <div className="pt-3 border-t border-edge-subtle grid grid-cols-1 sm:grid-cols-2 gap-3">
                {selectedLlmProvider !== 'byok-openai' && (
                  <div>
                    <label
                      htmlFor="llm-model-select"
                      className="block text-xs font-semibold text-ink mb-1"
                    >
                      Gemini Model
                    </label>
                    <select
                      id="llm-model-select"
                      value={llmModel}
                      onChange={(e) => onLlmModelChange(e.target.value)}
                      className="w-full h-11 px-3 rounded-lg bg-canvas border border-edge text-xs font-semibold text-ink focus:outline-2 focus:outline-primary"
                    >
                      <option value="gemini-4-hydrogen">
                        gemini-4-hydrogen (Recommended · Fast &amp; Balanced)
                      </option>
                      <option value="gemini-3.1-flash-lite">
                        gemini-3.1-flash-lite (Ultra low latency)
                      </option>
                      <option value="gemini-4-neon">gemini-4-neon (Gemini 4 Reasoning)</option>
                      <option value="gemini-4-argon">gemini-4-argon (Gemini 4 Flagship)</option>
                    </select>
                  </div>
                )}

                <div className={selectedLlmProvider === 'byok-openai' ? 'sm:col-span-2' : ''}>
                  <label
                    htmlFor="llm-custom-hint-input"
                    className="block text-xs font-semibold text-ink mb-1"
                  >
                    Parenting / Library Focus (Optional)
                  </label>
                  <input
                    id="llm-custom-hint-input"
                    type="text"
                    value={llmCustomPromptHint}
                    onChange={(e) => onLlmCustomPromptHintChange(e.target.value)}
                    placeholder="e.g. Montessori, hands-on sensory, Spanish bilingual, STEM"
                    className="w-full h-11 px-3.5 rounded-lg bg-canvas border border-edge text-base sm:text-xs text-ink focus:outline-2 focus:outline-primary"
                  />
                </div>
              </div>

              <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-edge-subtle">
                <button
                  type="button"
                  onClick={onTestLlm}
                  disabled={testingLlm}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge disabled:opacity-50 text-ink text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Icon
                    name="activity"
                    className={testingLlm ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'}
                  />
                  <span>{testingLlm ? 'Testing…' : 'Test Connection'}</span>
                </button>

                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs cursor-pointer"
                >
                  <Icon name="check" className="w-4 h-4" />
                  <span>Save AI Settings</span>
                </button>
              </div>

              {llmReport && (
                <div
                  role="status"
                  className={`rounded-lg px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 ${
                    llmTone === 'error'
                      ? 'bg-danger/10 text-danger border border-danger/35'
                      : 'bg-secondary/12 text-ink border border-secondary/35'
                  }`}
                >
                  <span className="mt-0.5">
                    <Icon name={llmTone === 'error' ? 'close' : 'check'} className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0 break-words leading-relaxed">{llmReport}</span>
                </div>
              )}
            </form>
          </section>

          {/* Cloudflare Worker Setup Guide */}
          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs">
            <details className="group">
              <summary className="cursor-pointer list-none min-h-[36px] flex items-center justify-between gap-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-primary">
                <span>How to set up a free Cloudflare Worker for Gemini API (Copy-Paste Script)</span>
                <span className="text-ink-secondary transition-transform group-open:rotate-180">
                  <Icon name="chevronDown" className="w-4 h-4" />
                </span>
              </summary>

              <div className="pt-3 mt-2.5 border-t border-edge-subtle space-y-2.5 text-xs text-ink-secondary leading-relaxed">
                <p>
                  A Cloudflare Worker acts as your own private gateway to the Google Gemini API with
                  unlimited free monthly requests on Cloudflare’s free tier.
                </p>
                <ol className="list-decimal list-inside space-y-1 font-medium text-ink">
                  <li>
                    Log in to{' '}
                    <a
                      href="https://dash.cloudflare.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline"
                    >
                      Cloudflare Dashboard
                    </a>{' '}
                    &rarr; <strong>Workers &amp; Pages</strong> &rarr; <strong>Create Worker</strong>.
                  </li>
                  <li>
                    Under <strong>Settings &rarr; Variables</strong>, add an Encrypted Secret named{' '}
                    <code>GEMINI_API_KEY</code> with your Gemini key from Google AI Studio.
                  </li>
                  <li>
                    Paste this script into your Worker and click <strong>Deploy</strong>:
                  </li>
                </ol>
                <div className="relative group/llmcode">
                  <pre className="p-3 rounded-lg bg-code text-code-ink border border-code-edge font-mono-tabular text-[11px] overflow-x-auto leading-relaxed">
                    {cloudflareWorkerScript}
                  </pre>
                  <button
                    type="button"
                    onClick={onCopyLlmScript}
                    className="absolute top-2 right-2 px-2.5 py-1 rounded bg-code-surface hover:bg-code-surface-hover text-code-ink text-[10px] font-semibold transition-colors cursor-pointer"
                  >
                    {copiedLlmScript ? 'Copied!' : 'Copy Script'}
                  </button>
                </div>
                <p>
                  4. Copy your Worker URL (e.g.{' '}
                  <code>https://gemini-proxy.yourname.workers.dev</code>) and paste it into the
                  Cloudflare Worker URL field above.
                </p>
              </div>
            </details>
          </section>

          {/* Quota note + link to Prompts */}
          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-start gap-2.5">
              <span className="text-primary mt-0.5 shrink-0">
                <Icon name="shield" className="w-4 h-4" />
              </span>
              <div className="text-xs text-ink-secondary space-y-0.5 leading-relaxed">
                <p className="font-semibold text-ink">Quota-Conscious Design</p>
                <p>
                  All queries use compact, token-minimized prompts and cache recommendations locally.
                  If you encounter a <code>RESOURCE_EXHAUSTED (429)</code> quota error, wait 60
                  seconds for the free tier per-minute window to reset, or deploy the Cloudflare
                  Worker above for dedicated quota.
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-edge-subtle flex items-center justify-between gap-3">
              <span className="text-xs text-ink-secondary">
                {LLM_PROMPT_CATALOG.length} active templates
                {modifiedPromptCount > 0 ? ` · ${modifiedPromptCount} customized` : ''}
              </span>
              <button
                type="button"
                onClick={() => onOpenSubPage('prompts')}
                className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Edit Prompt Templates</span>
                <Icon name="chevronRight" className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>
        </div>
      </>
    );
  }

  if (subPage === 'enrichment') {
    return (
      <>
        <SettingsSubViewHeader
          title={AI_SUB_PAGE_TITLES.enrichment}
          subtitle={t('settings.taggingDesc')}
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-4 max-w-3xl">
          <SettingsScopeLabel
            scope="external"
            note={`${t('settings.modeLabel')}: ${activeModeLabel}`}
          />

          <section
            aria-labelledby="tagging-providers-heading"
            className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4"
          >
            <h2 id="tagging-providers-heading" className="sr-only">
              {t('settings.taggingHeading')}
            </h2>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p id="label-ai-opt-in" className="text-sm font-semibold text-ink">
                  {t('settings.aiOptInTitle')}
                </p>
                <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                  {t('settings.aiOptInDesc')}
                </p>
              </div>
              <ToggleSwitch
                checked={aiEnrichmentOptIn}
                onChange={onToggleAiOptIn}
                ariaLabelledBy="label-ai-opt-in"
                onLabel={t('common.on')}
                offLabel={t('common.off')}
              />
            </div>

            <div className="pt-4 border-t border-edge-subtle space-y-3">
              <p className="text-xs font-semibold text-ink">{t('settings.aiAdapterHeading')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {adapterDiagnostics.map((adapter) => {
                  const isSelected = adapter.id === aiAdapterId;
                  return (
                    <button
                      key={adapter.id}
                      type="button"
                      onClick={() => onSelectAiAdapter(adapter.id)}
                      className={`text-left rounded-lg p-3.5 border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-surface-elevated border-primary'
                          : 'bg-surface-subtle border-edge hover:border-primary/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-semibold text-ink">
                          {adapter.label}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            isSelected ? 'text-primary' : 'text-ink-muted'
                          }`}
                        >
                          {isSelected ? 'Selected' : 'Select'}
                        </span>
                      </div>
                      <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                        {adapter.privacyNote}
                      </p>
                      <p
                        className={`text-[11px] mt-1.5 ${
                          adapter.available ? 'text-primary' : 'text-warning'
                        }`}
                      >
                        {adapter.reason}
                      </p>
                    </button>
                  );
                })}
              </div>

              {aiAdapterId === 'custom-endpoint' && (
                <form
                  onSubmit={onSaveCustomEndpoint}
                  className="pt-4 border-t border-edge-subtle space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-8">
                      <label
                        htmlFor="ai-endpoint-url-input"
                        className="block text-xs font-semibold text-ink mb-1"
                      >
                        Keyless HTTPS Proxy or Localhost Bridge URL
                      </label>
                      <div className="relative min-w-0">
                        <input
                          id="ai-endpoint-url-input"
                          type="url"
                          value={customEndpointUrl}
                          onChange={(e) => onCustomEndpointUrlChange(e.target.value)}
                          placeholder="https://your-proxy.example.com/api/enrich or http://localhost:11434/enrich"
                          className="w-full h-12 pl-3.5 pr-9 rounded-lg bg-canvas border border-edge text-base sm:text-sm font-mono-tabular text-ink focus:outline-2 focus:outline-primary"
                        />
                        {customEndpointUrl && (
                          <button
                            type="button"
                            onClick={() => onCustomEndpointUrlChange('')}
                            aria-label="Clear custom endpoint URL"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <Icon name="close" className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="sm:col-span-4">
                      <label
                        htmlFor="ai-timeout-select"
                        className="block text-xs font-semibold text-ink mb-1"
                      >
                        Request Timeout
                      </label>
                      <select
                        id="ai-timeout-select"
                        value={customEndpointTimeout}
                        onChange={(e) => onCustomEndpointTimeoutChange(Number(e.target.value))}
                        className="w-full h-12 px-3 rounded-lg bg-canvas border border-edge text-base sm:text-sm text-ink focus:outline-2 focus:outline-primary"
                      >
                        <option value={3000}>3 seconds (Fast fallback)</option>
                        <option value={6000}>6 seconds (Balanced)</option>
                        <option value={10000}>10 seconds (Local model)</option>
                      </select>
                    </div>
                  </div>

                  {customEndpointError && (
                    <p role="alert" className="text-xs font-medium text-danger">
                      {customEndpointError}
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-[11px] text-ink-secondary">
                      Never paste API keys in URLs. Upstream secrets must stay inside your proxy or
                      local daemon.
                    </p>
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
                    >
                      Save Proxy Config
                    </button>
                  </div>
                </form>
              )}
            </div>

            {lastAdapterTestReport && (
              <div
                role="status"
                className="rounded-lg bg-surface-subtle border border-edge px-3.5 py-2.5 text-xs text-ink"
              >
                {lastAdapterTestReport}
              </div>
            )}

            <div className="pt-3 border-t border-edge-subtle flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onEnrichAllBooks}
                disabled={enrichingCatalog}
                className="min-h-[44px] px-3.5 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs cursor-pointer"
              >
                <Icon name="sparkles" className="w-3.5 h-3.5" />
                <span>
                  {enrichingCatalog
                    ? t('settings.enrichingProgress')
                    : t('settings.reEnrichBtn', { count: totalBooks })}
                </span>
              </button>

              <button
                type="button"
                onClick={onTestAiAdapter}
                disabled={testingAdapter}
                className="min-h-[44px] px-3.5 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge disabled:opacity-60 text-ink text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>
                  {testingAdapter ? t('settings.testingProgress') : t('settings.testPipelineBtn')}
                </span>
              </button>

              <button
                type="button"
                onClick={onResetProviderDefaults}
                className="min-h-[44px] px-3.5 py-2 rounded-lg border border-edge hover:bg-surface-subtle text-ink-secondary hover:text-ink text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                {t('settings.safeDefaultsBtn')}
              </button>
            </div>
          </section>
        </div>
      </>
    );
  }

  // subPage === 'prompts'
  return (
    <>
      <SettingsSubViewHeader
        title={AI_SUB_PAGE_TITLES.prompts}
        subtitle="Customize or reset the compact templates sent to your selected AI model."
        backLabel={backLabel}
        onBack={onBack}
      />

      <div className="space-y-4 max-w-3xl">
        <SettingsScopeLabel
          scope="external"
          note={`${LLM_PROMPT_CATALOG.length} active templates`}
        />

        <section
          id="ai-prompts-section"
          data-section="ai-prompts"
          className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4"
        >
          <p className="text-xs text-ink-secondary leading-relaxed">
            Tagging, reading-stage estimation, key takeaways, and series detection are consolidated
            into a single request so AI features stay fast and low-quota. Customize any prompt below
            or restore its default.
          </p>

          <div className="divide-y divide-edge-subtle">
            {LLM_PROMPT_CATALOG.map((item) => {
              const defaultVal = (DEFAULT_LLM_PROMPTS as Record<string, string>)[item.id] || '';
              const currentVal = llmPromptsDraft[item.id] ?? defaultVal;
              const isModified = currentVal.trim() !== defaultVal.trim();
              return (
                <div
                  key={item.id}
                  data-prompt-editor={item.id}
                  className="py-4 first:pt-1 last:pb-1 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{item.title}</p>
                      <p className="text-xs text-ink-secondary mt-0.5 leading-snug">
                        {item.purpose}
                      </p>
                      <p className="text-[11px] font-medium text-primary mt-1">
                        Runs: {item.whenItRuns}
                      </p>
                    </div>
                    {isModified && (
                      <button
                        type="button"
                        onClick={() => onResetSingleLlmPrompt(item.id)}
                        className="min-h-[36px] px-3 py-1 rounded-lg border border-edge bg-surface-subtle hover:bg-surface-elevated text-xs font-semibold text-ink-secondary hover:text-ink shrink-0 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={3}
                    value={currentVal}
                    aria-label={`${item.title} prompt template`}
                    onChange={(e) => onLlmPromptDraftChange(item.id, e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-canvas border border-edge text-sm sm:text-xs text-ink font-sans leading-relaxed focus:outline-2 focus:outline-primary"
                  />
                </div>
              );
            })}
          </div>

          <div className="pt-3 border-t border-edge-subtle flex justify-end">
            <button
              type="button"
              onClick={onSaveLlmPrompts}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Icon name="check" className="w-3.5 h-3.5" />
              <span>Save Prompt Templates</span>
            </button>
          </div>
        </section>
      </div>
    </>
  );
};
