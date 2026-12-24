import React from 'react';
import { Icon } from '../../common/Icon.js';
import { ToggleSwitch } from '../../common/ToggleSwitch.js';
import { APP_DOCS_LINKS } from '../../../version.js';
import { GOOGLE_CLOUD_CONSOLE_CREDENTIALS_URL } from '../../../config/help-copy.js';
import {
  BOOK_SEARCH_LANGUAGE_OPTIONS,
  getDefaultBookSearchLanguages,
} from '../../../config/index.js';
import {
  SettingsGroup,
  SettingsMenuRow,
  SettingsScopeLabel,
  SettingsSubViewHeader,
  type CatalogSubPageId,
} from './SettingsPrimitives.js';

export const CATALOG_SUB_PAGE_TITLES: Record<CatalogSubPageId, string> = {
  'search-data': 'Search & Saved Data',
  'library-sync': 'Library Metadata Sync',
  providers: 'Book Lookup Providers',
  'google-api': 'Google Books API & Proxy',
  bookstores: 'Gift & Bookstore Links',
};

export interface CatalogSettingsSectionProps {
  subPage: CatalogSubPageId | null;
  onOpenSubPage: (sub: CatalogSubPageId) => void;
  onBack: () => void;
  backLabel: string;
  onOpenQueryUsage: () => void;
  onOpenWelcomeModal: () => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  lang: string;

  // Settings values
  enabledMetadataProviders: string[];
  searchLanguages: string[];
  retainRawProviderPayloads: boolean;
  searchWhileTyping: boolean;
  enabledGiftStores: string[];
  amazonDomain: string;
  totalBooks: number;
  booksNeedingGoogleSyncCount: number;

  // Google Books / Proxy state
  proxyUrl: string;
  proxyError: string;
  checkingGoogle: boolean;
  googleReport: string;
  googleTone: 'idle' | 'success' | 'error';
  googleKeyStatus: 'unknown' | 'configured' | 'shared-quota' | 'static-host' | 'device-proxy';
  googleDailyCount: number;
  googleDailyLimit: number;
  copiedBooksScript: boolean;
  googleBooksWorkerScript: string;

  // Library sync state
  syncingCatalog: boolean;
  catalogSyncProgress: string;
  catalogSyncReport: string;
  catalogSyncTone: 'idle' | 'success' | 'error';

  // Custom bookstore draft
  customStoreNameDraft: string;
  customStoreUrlDraft: string;
  onCustomStoreNameChange: (val: string) => void;
  onCustomStoreUrlChange: (val: string) => void;

  // Handlers
  onToggleMetadataProvider: (providerId: string) => void;
  onToggleSearchLanguage: (code: string) => void;
  onToggleRetainRaw: () => void;
  onToggleSearchWhileTyping: () => void;
  onProxyUrlChange: (val: string) => void;
  onVerifyGoogleBooks: (isProxySave?: boolean) => void;
  onSaveProxyUrl: (e: React.FormEvent) => void;
  onClearProxyUrl: () => void;
  onCopyBooksScript: () => void;
  onSyncLibraryMetadata: (forceAll?: boolean) => void;
  onToggleGiftStore: (storeId: 'bookshop' | 'amazon') => void;
  onAmazonDomainChange: (domain: string) => void;
  onSaveCustomGiftStore: (e: React.FormEvent) => void;
}

export const CatalogSettingsSection: React.FC<CatalogSettingsSectionProps> = ({
  subPage,
  onOpenSubPage,
  onBack,
  backLabel,
  onOpenQueryUsage,
  onOpenWelcomeModal,
  t,
  lang,
  enabledMetadataProviders,
  searchLanguages,
  retainRawProviderPayloads,
  searchWhileTyping,
  enabledGiftStores,
  amazonDomain,
  totalBooks,
  booksNeedingGoogleSyncCount,
  proxyUrl,
  proxyError,
  checkingGoogle,
  googleReport,
  googleTone,
  googleKeyStatus,
  googleDailyCount,
  googleDailyLimit,
  copiedBooksScript,
  googleBooksWorkerScript,
  syncingCatalog,
  catalogSyncProgress,
  catalogSyncReport,
  catalogSyncTone,
  customStoreNameDraft,
  customStoreUrlDraft,
  onCustomStoreNameChange,
  onCustomStoreUrlChange,
  onToggleMetadataProvider,
  onToggleSearchLanguage,
  onToggleRetainRaw,
  onToggleSearchWhileTyping,
  onProxyUrlChange,
  onVerifyGoogleBooks,
  onSaveProxyUrl,
  onClearProxyUrl,
  onCopyBooksScript,
  onSyncLibraryMetadata,
  onToggleGiftStore,
  onAmazonDomainChange,
  onSaveCustomGiftStore,
}) => {
  const enabledProviderCount = enabledMetadataProviders.length;
  const activeGiftStoreCount =
    enabledGiftStores.length + (customStoreNameDraft.trim() && customStoreUrlDraft.trim() ? 1 : 0);

  if (subPage === null) {
    return (
      <>
        <SettingsSubViewHeader
          title={t('settings.metadataProvidersHeading')}
          subtitle="Manage local search and library metadata sync separately from online book providers and store links."
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-6 max-w-3xl">
          <SettingsGroup id="catalog-group-local" title="On This Device (Local)">
            <SettingsMenuRow
              testId="catalog-search-data"
              icon="search"
              iconTone="teal"
              title={CATALOG_SUB_PAGE_TITLES['search-data']}
              subtitle="Live typing search & raw metadata storage"
              value={searchWhileTyping ? 'Live on' : 'Manual'}
              onClick={() => onOpenSubPage('search-data')}
            />
            <SettingsMenuRow
              testId="catalog-library-sync"
              icon="rotations"
              iconTone="teal"
              title={CATALOG_SUB_PAGE_TITLES['library-sync']}
              subtitle="Fill missing covers, descriptions & page counts"
              value={
                totalBooks === 0
                  ? 'No books'
                  : booksNeedingGoogleSyncCount === 0
                    ? 'Up to date'
                    : `${booksNeedingGoogleSyncCount} pending`
              }
              onClick={() => onOpenSubPage('library-sync')}
            />
          </SettingsGroup>

          <SettingsGroup id="catalog-group-external" title="Online Services (External)">
            <SettingsMenuRow
              testId="catalog-providers"
              icon="database"
              iconTone="indigo"
              title={CATALOG_SUB_PAGE_TITLES.providers}
              subtitle="Google Books & Open Library lookup sources"
              value={`${enabledProviderCount}/2 on`}
              onClick={() => onOpenSubPage('providers')}
            />
            <SettingsMenuRow
              testId="catalog-google-api"
              icon="activity"
              iconTone="amber"
              title={CATALOG_SUB_PAGE_TITLES['google-api']}
              subtitle="Health check, daily quota, proxy & Worker guide"
              value={`${googleDailyCount}/${googleDailyLimit}`}
              onClick={() => onOpenSubPage('google-api')}
            />
            <SettingsMenuRow
              testId="catalog-bookstores"
              icon="book"
              iconTone="slate"
              title={CATALOG_SUB_PAGE_TITLES.bookstores}
              subtitle="Bookshop.org, Amazon region & local shop link"
              value={`${activeGiftStoreCount} on`}
              onClick={() => onOpenSubPage('bookstores')}
            />
          </SettingsGroup>

          <p className="px-1.5 text-xs text-ink-muted leading-relaxed">
            Your saved catalog and library always work offline. Online services are only contacted when you search online books, run a metadata sync, or open a bookstore link.
          </p>
        </div>
      </>
    );
  }

  if (subPage === 'search-data') {
    return (
      <>
        <SettingsSubViewHeader
          title={CATALOG_SUB_PAGE_TITLES['search-data']}
          subtitle="Control how book search behaves as you type and whether raw lookup payloads are kept on your device."
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-4 max-w-3xl">
          <SettingsScopeLabel scope="local" note="Stored and applied on this device" />

          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs">
            <div className="divide-y divide-edge-subtle">
              <div className="py-3 first:pt-1 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="label-search-while-typing" className="text-sm font-semibold text-ink">
                    {t('settings.searchWhileTypingTitle')}
                  </p>
                  <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                    {t('settings.searchWhileTypingDesc')}
                  </p>
                  <p className="text-[11px] text-ink-muted mt-1">
                    Local catalog · Also queries online providers if enabled
                  </p>
                </div>
                <ToggleSwitch
                  checked={searchWhileTyping}
                  onChange={onToggleSearchWhileTyping}
                  ariaLabelledBy="label-search-while-typing"
                  dataAction="toggle-search-while-typing"
                  onLabel={t('common.on')}
                  offLabel={t('common.off')}
                />
              </div>

              <div className="py-3 last:pb-1 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="label-retain-raw" className="text-sm font-semibold text-ink">
                    {t('settings.retainRawTitle')}
                  </p>
                  <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                    {t('settings.retainRawDesc')}
                  </p>
                  <p className="text-[11px] text-ink-muted mt-1">
                    On this device · Increases local storage slightly
                  </p>
                </div>
                <ToggleSwitch
                  checked={retainRawProviderPayloads}
                  onChange={onToggleRetainRaw}
                  ariaLabelledBy="label-retain-raw"
                  onLabel={t('common.on')}
                  offLabel={t('common.off')}
                />
              </div>
            </div>
          </section>
        </div>
      </>
    );
  }

  if (subPage === 'library-sync') {
    return (
      <>
        <SettingsSubViewHeader
          title={CATALOG_SUB_PAGE_TITLES['library-sync']}
          subtitle="Fetch missing covers, synopses, page counts, and publication years for books saved in your library."
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-4 max-w-3xl">
          <SettingsScopeLabel
            scope="hybrid"
            note="Updates local records using enabled online providers"
          />

          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink">{t('settings.syncLibraryTitle')}</p>
              <p className="text-xs text-ink-secondary leading-relaxed">
                {t('settings.syncLibraryDesc', {
                  needed: booksNeedingGoogleSyncCount,
                  total: totalBooks,
                })}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onSyncLibraryMetadata(false)}
                disabled={syncingCatalog || totalBooks === 0}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
              >
                <Icon
                  name="rotations"
                  className={syncingCatalog ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'}
                />
                <span>
                  {syncingCatalog
                    ? catalogSyncProgress || t('settings.syncingLibraryProgress')
                    : t('settings.syncLibraryBtn', { count: booksNeedingGoogleSyncCount })}
                </span>
              </button>
              {totalBooks > 0 && booksNeedingGoogleSyncCount < totalBooks && (
                <button
                  type="button"
                  onClick={() => onSyncLibraryMetadata(true)}
                  disabled={syncingCatalog}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg bg-surface hover:bg-surface-elevated border border-edge disabled:opacity-60 text-ink text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t('settings.syncLibraryAllBtn', { total: totalBooks })}</span>
                </button>
              )}
            </div>

            {catalogSyncReport && (
              <div
                role={catalogSyncTone === 'error' ? 'alert' : 'status'}
                className={`rounded-lg px-3.5 py-2.5 flex items-start gap-2.5 text-xs font-medium leading-relaxed ${
                  catalogSyncTone === 'error'
                    ? 'bg-danger/10 border border-danger/35 text-danger'
                    : 'bg-secondary/12 border border-secondary/35 text-ink'
                }`}
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 ${
                    catalogSyncTone === 'error'
                      ? 'bg-danger-solid text-danger-solid-fg'
                      : 'bg-primary text-primary-fg'
                  }`}
                >
                  <Icon
                    name={catalogSyncTone === 'error' ? 'close' : 'check'}
                    className="w-3 h-3"
                  />
                </span>
                <span>{catalogSyncReport}</span>
              </div>
            )}
          </section>
        </div>
      </>
    );
  }

  if (subPage === 'providers') {
    return (
      <>
        <SettingsSubViewHeader
          title={CATALOG_SUB_PAGE_TITLES.providers}
          subtitle="Choose which external databases are searched when looking up new books or ISBN barcodes."
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-4 max-w-3xl">
          <SettingsScopeLabel scope="external" />

          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs">
            <div className="divide-y divide-edge-subtle">
              <div className="py-3 first:pt-1 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="label-provider-google" className="text-sm font-semibold text-ink">
                    {t('settings.googleBooksProviderTitle')}
                  </p>
                  <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                    {t('settings.googleBooksProviderDesc')}
                  </p>
                </div>
                <ToggleSwitch
                  checked={enabledMetadataProviders.includes('google-books')}
                  onChange={() => onToggleMetadataProvider('google-books')}
                  ariaLabelledBy="label-provider-google"
                  onLabel={t('common.on')}
                  offLabel={t('common.off')}
                />
              </div>

              <div className="py-3 last:pb-1 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="label-provider-openlibrary" className="text-sm font-semibold text-ink">
                    {t('settings.openLibraryProviderTitle')}
                  </p>
                  <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                    {t('settings.openLibraryProviderDesc')}
                  </p>
                </div>
                <ToggleSwitch
                  checked={enabledMetadataProviders.includes('open-library')}
                  onChange={() => onToggleMetadataProvider('open-library')}
                  ariaLabelledBy="label-provider-openlibrary"
                  onLabel={t('common.on')}
                  offLabel={t('common.off')}
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3">
            <div>
              <p className="text-sm font-semibold text-ink">
                {t('onboarding.bookLanguagesTitle')}
              </p>
              <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                {t('onboarding.bookLanguagesDesc')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {BOOK_SEARCH_LANGUAGE_OPTIONS.map((opt) => {
                const effective =
                  searchLanguages.length > 0
                    ? searchLanguages
                    : getDefaultBookSearchLanguages(lang);
                const selected = effective.includes(opt.code);
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => onToggleSearchLanguage(opt.code)}
                    aria-pressed={selected}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.97] ${
                      selected
                        ? 'bg-primary text-primary-fg border-primary shadow-2xs'
                        : 'bg-surface-subtle text-ink border-edge hover:border-primary/40'
                    }`}
                  >
                    <span aria-hidden="true">{opt.flag}</span>
                    <span>{opt.nativeLabel}</span>
                    {selected && <Icon name="check" className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </>
    );
  }

  if (subPage === 'google-api') {
    return (
      <>
        <SettingsSubViewHeader
          title={CATALOG_SUB_PAGE_TITLES['google-api']}
          subtitle="Check your Google Books connection, track daily calls, and optionally route requests through your own Cloudflare Worker."
          backLabel={backLabel}
          onBack={onBack}
        />

        <div className="space-y-4 max-w-3xl">
          <SettingsScopeLabel scope="external" note="Google Books API" />

          {/* Card 1: Connection & Health Check */}
          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">{t('settings.googleQuotaTitle')}</p>
                <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                  {t('settings.googleQuotaDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onVerifyGoogleBooks(false)}
                disabled={checkingGoogle}
                className={`min-h-[44px] px-3.5 py-2 rounded-lg disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  googleTone === 'success'
                    ? 'bg-secondary/15 hover:bg-secondary/25 text-ink border border-secondary/45'
                    : googleTone === 'error'
                      ? 'bg-danger/10 hover:bg-danger/20 text-danger border border-danger/35'
                      : 'bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink'
                }`}
              >
                {checkingGoogle ? (
                  <Icon name="activity" className="w-3.5 h-3.5 animate-spin" />
                ) : googleTone === 'success' ? (
                  <span className="inline-flex text-primary dark:text-secondary">
                    <Icon name="check" className="w-3.5 h-3.5" />
                  </span>
                ) : googleTone === 'error' ? (
                  <span className="inline-flex text-danger">
                    <Icon name="close" className="w-3.5 h-3.5" />
                  </span>
                ) : (
                  <Icon name="activity" className="w-3.5 h-3.5" />
                )}
                <span>
                  {checkingGoogle ? t('settings.checkingGoogleApi') : t('settings.checkGoogleApiBtn')}
                </span>
              </button>
            </div>

            {googleReport && (
              <div
                role={googleTone === 'error' ? 'alert' : 'status'}
                className={`rounded-lg px-3.5 py-2.5 flex items-start gap-2.5 text-xs font-medium leading-relaxed ${
                  googleTone === 'error'
                    ? 'bg-danger/10 border border-danger/35 text-danger'
                    : 'bg-secondary/12 border border-secondary/35 text-ink'
                }`}
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 ${
                    googleTone === 'error'
                      ? 'bg-danger-solid text-danger-solid-fg'
                      : 'bg-primary text-primary-fg'
                  }`}
                >
                  <Icon name={googleTone === 'error' ? 'close' : 'check'} className="w-3 h-3" />
                </span>
                <span className="min-w-0 break-words">{googleReport}</span>
              </div>
            )}

            {proxyUrl ? (
              <div className="pt-3 border-t border-edge-subtle flex items-start gap-2.5">
                <span className="mt-0.5 text-primary shrink-0">
                  <Icon name="shield" className="w-4 h-4" />
                </span>
                <div className="text-xs leading-relaxed min-w-0">
                  <p className="font-semibold text-primary">
                    {t('settings.deviceProxyActiveTitle')}
                  </p>
                  <p className="text-ink-secondary mt-0.5 break-all">
                    {t('settings.deviceProxyActiveDesc', { url: proxyUrl })}
                  </p>
                </div>
              </div>
            ) : googleKeyStatus === 'configured' ? (
              <div className="pt-3 border-t border-edge-subtle flex items-start gap-2.5">
                <span className="mt-0.5 text-primary shrink-0">
                  <Icon name="shield" className="w-4 h-4" />
                </span>
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-primary">
                    {t('settings.serverKeyConfiguredTitle')}
                  </p>
                  <p className="text-ink-secondary mt-0.5">
                    {t('settings.serverKeyConfiguredDesc')}
                  </p>
                </div>
              </div>
            ) : (
              <div className="pt-3 border-t border-edge-subtle flex items-start gap-2.5">
                <span className="mt-0.5 text-primary shrink-0">
                  <Icon name="shield" className="w-4 h-4" />
                </span>
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-ink">{t('settings.safeQuotaGeneralTitle')}</p>
                  <p className="text-ink-secondary mt-0.5">{t('settings.safeQuotaGeneralDesc')}</p>
                </div>
              </div>
            )}
          </section>

          {/* Card 2: Daily Usage Link */}
          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">Daily Request Count</p>
              <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
                Today&apos;s Google Books calls: <strong className="font-mono-tabular text-ink">{googleDailyCount} / {googleDailyLimit}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenQueryUsage}
              className="min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold text-primary hover:bg-surface-subtle inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
            >
              <span>View Query Monitor</span>
              <Icon name="chevronRight" className="w-4 h-4" />
            </button>
          </section>

          {/* Card 3: Advanced Device Proxy */}
          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs">
            <details className="group" open={Boolean(proxyUrl || proxyError)}>
              <summary className="cursor-pointer list-none min-h-[36px] flex items-center justify-between gap-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-primary">
                <span>{t('settings.advancedProxySummary')}</span>
                <span className="text-ink-secondary transition-transform group-open:rotate-180">
                  <Icon name="chevronDown" className="w-4 h-4" />
                </span>
              </summary>

              <form onSubmit={onSaveProxyUrl} className="pt-3.5 mt-2.5 border-t border-edge-subtle space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="device-books-proxy-url-input"
                      className="block text-xs font-semibold text-ink mb-1"
                    >
                      {t('settings.deviceProxyLabel')}
                    </label>
                    <div className="relative min-w-0">
                      <input
                        id="device-books-proxy-url-input"
                        type="url"
                        value={proxyUrl}
                        onChange={(e) => onProxyUrlChange(e.target.value)}
                        placeholder="https://books-proxy.yourname.workers.dev"
                        className="w-full h-11 pl-3.5 pr-9 rounded-lg bg-canvas border border-edge text-base sm:text-xs font-mono-tabular text-ink focus:outline-2 focus:outline-primary"
                      />
                      {proxyUrl && (
                        <button
                          type="button"
                          onClick={() => onProxyUrlChange('')}
                          aria-label="Clear proxy URL"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                        >
                          <Icon name="close" className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={checkingGoogle}
                      className="h-11 px-4 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-primary-fg text-xs font-semibold transition-colors whitespace-nowrap shadow-xs cursor-pointer"
                    >
                      {checkingGoogle
                        ? t('settings.verifyingBtn')
                        : lang === 'en'
                          ? 'Save & Verify'
                          : t('settings.saveAndVerifyBtn')}
                    </button>
                    {proxyUrl && (
                      <button
                        type="button"
                        onClick={onClearProxyUrl}
                        className="h-11 px-3 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink-secondary hover:text-ink transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {t('common.clear')}
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-ink-secondary leading-relaxed">
                  {t('settings.proxyAutoCheckHint')}
                  <a
                    href={APP_DOCS_LINKS.cloudflareWorkerGuide}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-primary underline underline-offset-2 ml-1 whitespace-nowrap"
                  >
                    {t('settings.cloudflareGuideLinkText')}
                  </a>
                </p>
                {proxyError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-danger/10 border border-danger/35 px-3 py-2 text-xs font-medium text-danger"
                  >
                    {proxyError}
                  </div>
                )}
              </form>
            </details>
          </section>

          {/* Card 4: Google Books Key & Worker Script Guide */}
          <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs">
            <details className="group">
              <summary className="cursor-pointer list-none min-h-[36px] flex items-center justify-between gap-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-primary">
                <span>{t('settings.googleGuideSummary')}</span>
                <span className="text-ink-secondary transition-transform group-open:rotate-180">
                  <Icon name="chevronDown" className="w-4 h-4" />
                </span>
              </summary>
              <div className="pt-3 mt-2.5 border-t border-edge-subtle space-y-2.5 text-xs text-ink-secondary leading-relaxed">
                <p>
                  <strong className="text-ink">{t('settings.googleGuideStep1')}</strong> In{' '}
                  <a
                    href={GOOGLE_CLOUD_CONSOLE_CREDENTIALS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-primary underline underline-offset-2"
                  >
                    Google Cloud Console
                  </a>{' '}
                  &rarr; <strong>APIs &amp; Services &rarr; Library</strong>, enable{' '}
                  <strong>Books API</strong>, create credentials, and restrict them to{' '}
                  <strong>Books API</strong>.
                </p>
                <p>
                  <strong className="text-ink">{t('settings.googleGuideStep2')}</strong> Set{' '}
                  <code>GOOGLE_BOOKS_API_KEY=your_secret_here</code> in server environment variables
                  or local <code>.env</code>.
                </p>
                <p>
                  <strong className="text-ink">{t('settings.googleGuideStep3')}</strong> Or create a
                  free Cloudflare Worker, paste the CORS proxy script below, set encrypted variable{' '}
                  <code>GOOGLE_BOOKS_API_KEY</code>, and paste your Worker URL above:
                </p>
                <div className="relative group/code">
                  <pre className="p-2.5 rounded-lg bg-code text-code-ink border border-code-edge font-mono-tabular text-[11px] overflow-x-auto">
                    {googleBooksWorkerScript}
                  </pre>
                  <button
                    type="button"
                    onClick={onCopyBooksScript}
                    className="absolute top-2 right-2 px-2 py-1 rounded bg-code-surface hover:bg-code-surface-hover text-code-ink text-[10px] font-semibold transition-colors cursor-pointer"
                  >
                    {copiedBooksScript ? 'Copied!' : 'Copy'}
                  </button>
                </div>
                <div className="pt-1 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onOpenWelcomeModal}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink transition-colors cursor-pointer"
                  >
                    {t('settings.openWelcomeModalBtn')}
                  </button>
                  <a
                    href={APP_DOCS_LINKS.cloudflareWorkerGuide}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-primary underline underline-offset-2"
                  >
                    {t('settings.openCloudflareGuideBtn')}
                  </a>
                </div>
              </div>
            </details>
          </section>
        </div>
      </>
    );
  }

  // subPage === 'bookstores'
  return (
    <>
      <SettingsSubViewHeader
        title={CATALOG_SUB_PAGE_TITLES.bookstores}
        subtitle="Choose which bookstores appear in “Gift or Buy a Copy” on each book detail page."
        backLabel={backLabel}
        onBack={onBack}
      />

      <div className="space-y-4 max-w-3xl">
        <SettingsScopeLabel
          scope="external"
          note="Links open externally when you tap Gift or Buy"
        />

        <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs">
          <div className="divide-y divide-edge-subtle">
            <div className="py-3 first:pt-1 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p id="label-gift-bookshop" className="text-sm font-semibold text-ink">
                  Bookshop.org
                </p>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Supports local independent bookstores via title or ISBN search.
                </p>
              </div>
              <ToggleSwitch
                checked={enabledGiftStores.includes('bookshop')}
                onChange={() => onToggleGiftStore('bookshop')}
                ariaLabelledBy="label-gift-bookshop"
                onLabel={t('common.on')}
                offLabel={t('common.off')}
              />
            </div>

            <div className="py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="label-gift-amazon" className="text-sm font-semibold text-ink">
                    Amazon
                  </p>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Quick gift link using your preferred regional Amazon storefront.
                  </p>
                </div>
                <ToggleSwitch
                  checked={enabledGiftStores.includes('amazon')}
                  onChange={() => onToggleGiftStore('amazon')}
                  ariaLabelledBy="label-gift-amazon"
                  onLabel={t('common.on')}
                  offLabel={t('common.off')}
                />
              </div>

              {enabledGiftStores.includes('amazon') && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label
                    htmlFor="setting-amazon-domain"
                    className="text-xs font-semibold text-ink-secondary"
                  >
                    Amazon storefront
                  </label>
                  <select
                    id="setting-amazon-domain"
                    value={amazonDomain || 'amazon.com'}
                    onChange={(e) => onAmazonDomainChange(e.target.value)}
                    className="h-10 px-3 rounded-lg bg-surface-subtle border border-edge text-xs font-medium text-ink focus:outline-2 focus:outline-primary"
                  >
                    <option value="amazon.com">amazon.com (US)</option>
                    <option value="amazon.co.uk">amazon.co.uk (UK)</option>
                    <option value="amazon.es">amazon.es (ES)</option>
                    <option value="amazon.it">amazon.it (IT)</option>
                    <option value="amazon.de">amazon.de (DE)</option>
                    <option value="amazon.fr">amazon.fr (FR)</option>
                    <option value="amazon.ca">amazon.ca (CA)</option>
                  </select>
                </div>
              )}
            </div>

            <form onSubmit={onSaveCustomGiftStore} className="pt-3.5 space-y-3">
              <div>
                <p className="text-sm font-semibold text-ink">
                  Custom or Local Bookstore (Optional)
                </p>
                <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                  Add any shop search URL. Use <code className="font-mono-tabular">{'{query}'}</code>{' '}
                  where the ISBN or title should go, or leave a base search URL.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  aria-label="Custom bookstore name"
                  value={customStoreNameDraft}
                  onChange={(e) => onCustomStoreNameChange(e.target.value)}
                  placeholder="e.g. Powell's Books"
                  className="h-11 px-3 rounded-lg bg-surface-subtle border border-edge text-base sm:text-xs text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-primary"
                />
                <input
                  type="url"
                  aria-label="Custom bookstore search URL"
                  value={customStoreUrlDraft}
                  onChange={(e) => onCustomStoreUrlChange(e.target.value)}
                  placeholder="https://example.com/search?q={query}"
                  className="h-11 px-3 rounded-lg bg-surface-subtle border border-edge text-base sm:text-xs font-mono-tabular text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-primary"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold transition-colors cursor-pointer"
                >
                  Save Storefront
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </>
  );
};
