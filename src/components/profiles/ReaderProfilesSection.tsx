import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import { SlidingSegmented } from '../common/SlidingSegmented.js';
import { AVATAR_TONES } from '../../config/index.js';
import { formatProfileAgeLabel, formatReadingStage } from '../../types/models.js';

export const PROFILES_VIEW_MODE_STORAGE_KEY = 'lr_profiles_view_mode';

export function readSavedProfilesViewMode(fallback: 'grid' | 'list' = 'grid'): 'grid' | 'list' {
  try {
    const saved =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(PROFILES_VIEW_MODE_STORAGE_KEY)
        : null;
    if (saved === 'grid' || saved === 'list') return saved;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function saveProfilesViewMode(mode: 'grid' | 'list'): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PROFILES_VIEW_MODE_STORAGE_KEY, mode);
    }
  } catch {
    // ignore storage errors
  }
}

interface ProfilesViewToggleProps {
  viewMode: 'grid' | 'list';
  onChange: (mode: 'grid' | 'list') => void;
  variant?: 'header' | 'inline';
}

export const ProfilesViewToggle: React.FC<ProfilesViewToggleProps> = ({
  viewMode,
  onChange,
  variant = 'inline',
}) => {
  const isHeader = variant === 'header';

  return (
    <SlidingSegmented
      role="group"
      aria-label="Reader profiles layout"
      activeKey={viewMode}
      thumbRadiusClass="rounded-full"
      thumbClassName="bg-primary shadow-2xs"
      className={
        isHeader
          ? 'inline-flex items-center h-11 p-1 rounded-full bg-surface border border-edge shadow-xs shrink-0 lr-top-pill-btn'
          : 'inline-flex items-center p-0.5 rounded-full bg-surface-subtle border border-edge shrink-0'
      }
    >
      <button
        type="button"
        data-action="set-profiles-view-mode"
        data-view-mode="grid"
        aria-pressed={viewMode === 'grid'}
        aria-label="Grid cards view"
        title="Grid cards view"
        onClick={() => onChange('grid')}
        className={`relative z-10 ${
          isHeader ? 'h-[34px] w-[36px]' : 'min-h-[32px] min-w-[34px] px-2'
        } rounded-full inline-flex items-center justify-center transition-[color,transform] duration-150 active:scale-95 [touch-action:manipulation] [-webkit-tap-highlight-color:transparent] cursor-pointer ${
          viewMode === 'grid'
            ? 'text-primary-fg'
            : 'text-ink-secondary hover:text-ink'
        }`}
      >
        <Icon name="grid" className={isHeader ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
      </button>
      <button
        type="button"
        data-action="set-profiles-view-mode"
        data-view-mode="list"
        aria-pressed={viewMode === 'list'}
        aria-label="Compact list view"
        title="Compact list view"
        onClick={() => onChange('list')}
        className={`relative z-10 ${
          isHeader ? 'h-[34px] w-[36px]' : 'min-h-[32px] min-w-[34px] px-2'
        } rounded-full inline-flex items-center justify-center transition-[color,transform] duration-150 active:scale-95 [touch-action:manipulation] [-webkit-tap-highlight-color:transparent] cursor-pointer ${
          viewMode === 'list'
            ? 'text-primary-fg'
            : 'text-ink-secondary hover:text-ink'
        }`}
      >
        <Icon name="list" className={isHeader ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
      </button>
    </SlidingSegmented>
  );
};

interface ReaderProfilesSectionProps {
  /** Compact embeds smoothly inside Settings sub-view without duplicating the Settings header */
  compactHeader?: boolean;
  /** Default layout when user hasn't picked Grid vs List yet */
  defaultViewMode?: 'grid' | 'list';
  /** Optional controlled view mode when the toggle lives in a parent header */
  viewMode?: 'grid' | 'list';
  /** Callback for controlled view mode changes */
  onViewModeChange?: (mode: 'grid' | 'list') => void;
  /** Hides the inline view toggle when rendered in a parent top header */
  hideViewToggle?: boolean;
}

export const ReaderProfilesSection: React.FC<ReaderProfilesSectionProps> = ({
  compactHeader = false,
  defaultViewMode = 'grid',
  viewMode: controlledViewMode,
  onViewModeChange,
  hideViewToggle = false,
}) => {
  const {
    state,
    store,
    setIsProfileFormOpen,
    setEditingProfileId,
    openTasteCalibration,
    navigate,
    t,
  } = useApp();

  const [householdDraft, setHouseholdDraft] = useState(state.settings.householdName || '');
  const [isEditingHousehold, setIsEditingHousehold] = useState(false);
  const householdInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmDeleteProfileId, setConfirmDeleteProfileId] = useState<string | null>(null);
  const [internalViewMode, setInternalViewMode] = useState<'grid' | 'list'>(() =>
    readSavedProfilesViewMode(defaultViewMode)
  );
  const viewMode = controlledViewMode ?? internalViewMode;

  useEffect(() => {
    setHouseholdDraft(state.settings.householdName || '');
  }, [state.settings.householdName]);

  useEffect(() => {
    if (isEditingHousehold) {
      householdInputRef.current?.focus();
      householdInputRef.current?.select();
    }
  }, [isEditingHousehold]);

  const handleSetViewMode = (mode: 'grid' | 'list') => {
    if (onViewModeChange) {
      onViewModeChange(mode);
      return;
    }
    setInternalViewMode(mode);
    saveProfilesViewMode(mode);
  };

  const handleEditProfile = (id: string) => {
    setEditingProfileId(id);
    setIsProfileFormOpen(true);
  };

  const handleAddProfile = () => {
    setEditingProfileId(null);
    setIsProfileFormOpen(true);
  };

  const handleSaveHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    await store.setHouseholdName(householdDraft.trim());
    setIsEditingHousehold(false);
    store.notify('Updated household name.', 'success');
  };

  const handleRequestDeleteProfile = (id: string) => {
    if (state.profiles.length <= 1) {
      store.notify('At least one reader profile is required.', 'error');
      return;
    }
    setConfirmDeleteProfileId((prev) => (prev === id ? null : id));
  };

  const handleConfirmDeleteProfile = async (id: string) => {
    await store.deleteProfile(id);
    setConfirmDeleteProfileId(null);
  };

  const handleSwitchProfile = (id: string) => {
    store.setActiveProfile(id);
  };

  const viewToggleButtons = (
    <ProfilesViewToggle viewMode={viewMode} onChange={handleSetViewMode} variant="inline" />
  );

  return (
    <div className="w-full space-y-5 text-left pb-20">
      {/* Header or Compact Toolbar */}
      {!compactHeader ? (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold text-accent uppercase tracking-[0.12em]">
              {state.settings.householdName
                ? `${state.settings.householdName} · Family Readers`
                : 'Family Readers'}
            </p>
            <h1
              id="profiles-heading"
              className="font-display text-3xl sm:text-[34px] font-semibold tracking-tight text-ink leading-tight mt-0.5"
            >
              {t('profiles.heading')}
            </h1>
          </div>

          {!hideViewToggle && (
            <div className="flex items-center gap-2.5 shrink-0">
              {viewToggleButtons}
            </div>
          )}
        </div>
      ) : !hideViewToggle ? (
        <div className="flex items-center justify-end gap-3">
          {viewToggleButtons}
        </div>
      ) : null}

      {/* Household Banner with inline edit icon on top-right */}
      <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-2xs">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <Icon name="home" className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
                Household or Family Name
              </p>
              {isEditingHousehold ? (
                <form
                  onSubmit={handleSaveHousehold}
                  className="flex items-center gap-1.5 mt-1"
                >
                  <input
                    ref={householdInputRef}
                    type="text"
                    value={householdDraft}
                    onChange={(e) => setHouseholdDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setHouseholdDraft(state.settings.householdName || '');
                        setIsEditingHousehold(false);
                      }
                    }}
                    placeholder={t('onboarding.householdNamePlaceholder')}
                    aria-label="Household or family name"
                    className="flex-1 min-w-0 px-0 py-0.5 bg-transparent border-0 border-b border-primary font-display text-lg font-semibold text-ink focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Save household name"
                    title="Save"
                    className="min-h-[36px] min-w-[36px] rounded-full text-primary hover:bg-primary/10 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <Icon name="check" className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Cancel editing household name"
                    title="Cancel"
                    onClick={() => {
                      setHouseholdDraft(state.settings.householdName || '');
                      setIsEditingHousehold(false);
                    }}
                    className="min-h-[36px] min-w-[36px] rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <Icon name="close" className="w-4 h-4" />
                  </button>
                </form>
              ) : state.settings.householdName?.trim() ? (
                <p className="font-display text-lg font-semibold text-ink truncate mt-0.5">
                  {state.settings.householdName.trim()}
                </p>
              ) : (
                <p className="font-sans text-sm sm:text-[15px] font-normal text-ink-muted truncate mt-1">
                  Not set yet
                </p>
              )}
            </div>
          </div>

          {!isEditingHousehold && (
            <button
              type="button"
              onClick={() => setIsEditingHousehold(true)}
              aria-label={state.settings.householdName ? 'Edit household name' : 'Set household name'}
              title={state.settings.householdName ? 'Edit household name' : 'Set household name'}
              className="min-h-[36px] min-w-[36px] -mt-1 -mr-1 rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <Icon name="edit" className="w-4 h-4" />
            </button>
          )}
        </div>
      </section>

      {/* Profiles Grid or Compact List */}
      {state.profiles.length === 0 ? (
        <section className="rounded-xl bg-surface border border-edge p-5 text-xs text-ink-secondary shadow-xs">
          No child reader profiles yet. Tap “+” to add your first reader.
        </section>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {state.profiles.map((profile) => {
            const isActive = profile.id === state.activeProfileId;
            const isConfirmingDelete = confirmDeleteProfileId === profile.id;
            const toneClass = AVATAR_TONES[profile.avatarTone || 'teal'] || AVATAR_TONES.teal;
            const initial = (profile.name || '?').slice(0, 1).toUpperCase();
            const ageLabel = formatProfileAgeLabel(profile);

            return (
              <article
                key={profile.id}
                className={`rounded-xl bg-surface border ${
                  isActive
                    ? 'border-primary/50 ring-1 ring-primary/20'
                    : 'border-edge'
                } p-5 flex flex-col justify-between gap-4 shadow-2xs transition-colors`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`inline-flex items-center justify-center font-display font-semibold shrink-0 select-none w-12 h-12 rounded-xl text-xl shadow-xs ${toneClass}`}
                        aria-hidden="true"
                      >
                        {initial}
                      </span>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <h2 className="font-display text-xl font-semibold text-ink truncate">
                            {profile.name}
                          </h2>
                          {isActive && (
                            <span className="text-[11px] font-semibold text-accent">
                              · {t('settings.activeReader')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink-secondary mt-0.5">
                          <span className="font-semibold text-ink">{ageLabel}</span>
                          {profile.birthDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular">DOB {profile.birthDate}</span>
                            </>
                          )}
                        </div>
                        <p className="text-xs font-medium text-ink-secondary mt-0.5">
                          {formatReadingStage(profile.readingStage)}
                        </p>
                      </div>
                    </div>

                    {/* Edit & Delete Action Buttons */}
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        data-action="open-edit-profile-sheet"
                        data-profile-id={profile.id}
                        onClick={() => handleEditProfile(profile.id)}
                        aria-label={`Edit profile ${profile.name}`}
                        title="Edit profile"
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
                      >
                        <Icon name="edit" className="w-4 h-4" />
                      </button>

                      {state.profiles.length > 1 && (
                        <button
                          type="button"
                          data-action="delete-profile"
                          data-profile-id={profile.id}
                          onClick={() => handleRequestDeleteProfile(profile.id)}
                          aria-label={`Delete profile ${profile.name}`}
                          title="Delete profile"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-secondary hover:text-danger hover:bg-surface-elevated transition-colors cursor-pointer"
                        >
                          <Icon name="trash" className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Metadata summary */}
                  <div className="space-y-1.5 text-xs">
                    <p className="text-ink-secondary leading-relaxed">
                      <span className="font-semibold text-ink">Topics:</span>{' '}
                      {profile.favoriteTopics && profile.favoriteTopics.length > 0
                        ? profile.favoriteTopics.join(' · ')
                        : 'All topics'}
                    </p>
                  </div>

                  {isConfirmingDelete && (
                    <div className="p-3 rounded-lg bg-danger/10 border border-danger/35 space-y-2">
                      <p className="text-xs font-semibold text-danger">
                        Remove {profile.name} and their saved rotations?
                      </p>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProfileId(null)}
                          className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-ink-secondary hover:bg-surface cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirmDeleteProfile(profile.id)}
                          className="px-3 py-1.5 rounded-md bg-danger-solid hover:bg-danger-solid-hover text-danger-solid-fg text-xs font-semibold cursor-pointer"
                        >
                          Confirm Remove
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Row */}
                <div className="pt-3 border-t border-edge-subtle flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-action="open-taste-arena"
                    data-profile-id={profile.id}
                    onClick={() => openTasteCalibration(profile.id)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-primary inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                    title={`Vote on books to tune ${profile.name}’s recommendations`}
                  >
                    <Icon name="heart" className="w-3.5 h-3.5" />
                    <span>Taste Arena</span>
                  </button>

                  {isActive ? (
                    <button
                      type="button"
                      onClick={() => navigate('home')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center justify-center transition-colors whitespace-nowrap cursor-pointer"
                    >
                      View {profile.name}’s Shelf
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-action="switch-profile"
                      data-profile-id={profile.id}
                      onClick={() => handleSwitchProfile(profile.id)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Switch to {profile.name}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <section className="rounded-xl bg-surface border border-edge p-4 sm:p-5 shadow-xs">
          <div className="divide-y divide-edge-subtle">
            {state.profiles.map((profile) => {
              const isActive = profile.id === state.activeProfileId;
              const isConfirmingDelete = confirmDeleteProfileId === profile.id;
              const ageLabel = formatProfileAgeLabel(profile);
              const toneClass = AVATAR_TONES[profile.avatarTone] || AVATAR_TONES.teal;
              const initial = (profile.name || '?').slice(0, 1).toUpperCase();

              return (
                <div key={profile.id} className="py-3 first:pt-1 last:pb-1 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`inline-flex items-center justify-center font-display font-bold shrink-0 select-none w-10 h-10 rounded-full text-sm ${toneClass}`}
                      >
                        {initial}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink truncate">
                          {profile.name}
                          {isActive && (
                            <span className="text-xs font-semibold text-primary ml-1.5">
                              · {t('settings.activeReader')}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-ink-secondary truncate">
                          {ageLabel}
                          {profile.birthDate ? ` (DOB ${profile.birthDate})` : ''} ·{' '}
                          {formatReadingStage(profile.readingStage)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          data-action="switch-profile"
                          data-profile-id={profile.id}
                          onClick={() => handleSwitchProfile(profile.id)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink transition-colors cursor-pointer"
                        >
                          {t('settings.selectProfile')}
                        </button>
                      )}
                      <button
                        type="button"
                        data-action="open-taste-arena"
                        data-profile-id={profile.id}
                        onClick={() => openTasteCalibration(profile.id)}
                        aria-label={`Tune taste for ${profile.name}`}
                        title="Open Taste Arena"
                        className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-edge bg-surface-subtle hover:bg-surface-elevated text-xs font-semibold text-primary inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Icon name="heart" className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Taste Arena</span>
                      </button>
                      <button
                        type="button"
                        data-action="open-edit-profile-sheet"
                        data-profile-id={profile.id}
                        onClick={() => handleEditProfile(profile.id)}
                        aria-label={`Edit ${profile.name}`}
                        title="Edit profile"
                        className="min-h-[40px] min-w-[40px] rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Icon name="edit" className="w-4 h-4" />
                      </button>
                      {state.profiles.length > 1 && (
                        <button
                          type="button"
                          data-action="delete-profile"
                          data-profile-id={profile.id}
                          onClick={() => handleRequestDeleteProfile(profile.id)}
                          aria-label={`Delete ${profile.name}`}
                          title="Delete profile"
                          className="min-h-[40px] min-w-[40px] rounded-lg text-ink-secondary hover:text-danger hover:bg-surface-subtle flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Icon name="trash" className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isConfirmingDelete && (
                    <div className="p-3 rounded-lg bg-danger/10 border border-danger/35 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-danger">
                        Remove {profile.name} and their saved rotations?
                      </p>
                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProfileId(null)}
                          className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-ink-secondary hover:bg-surface cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirmDeleteProfile(profile.id)}
                          className="px-3 py-1.5 rounded-md bg-danger-solid hover:bg-danger-solid-hover text-danger-solid-fg text-xs font-semibold cursor-pointer"
                        >
                          Confirm Remove
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Floating + New Reader Button (portaled so route/sub-view transition transforms never shift it) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <button
            type="button"
            data-action="open-add-profile-sheet"
            onClick={handleAddProfile}
            aria-label={t('profiles.newReader')}
            title={t('profiles.newReader')}
            className={`fixed ${
              compactHeader
                ? 'bottom-[max(1.25rem,env(safe-area-inset-bottom,0px))] md:bottom-6'
                : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-6'
            } right-4 md:right-6 z-30 w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-primary hover:bg-primary-hover text-primary-fg shadow-xl active:scale-95 flex items-center justify-center border border-primary-fg/20 transition-transform cursor-pointer`}
          >
            <Icon name="plus" className="w-6 h-6" strokeWidth={2.2} />
          </button>,
          document.body
        )}
    </div>
  );
};
