import React from 'react';
import { useApp } from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import { AVATAR_TONES } from '../../config/index.js';
import { formatProfileAgeLabel, formatReadingStage } from '../../types/models.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../hooks/useSheetExit.js';

export const ProfileSwitcherSheet: React.FC = () => {
  const {
    state,
    store,
    isProfileSwitcherOpen,
    setIsProfileSwitcherOpen,
    setIsProfileFormOpen,
    setEditingProfileId,
    navigate,
  } = useApp();

  useBodyScrollLock(isProfileSwitcherOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isProfileSwitcherOpen);

  if (!shouldRender) return null;

  const handleSelectProfile = (profileId: string) => {
    store.setActiveProfile(profileId);
    setIsProfileSwitcherOpen(false);
  };

  const handleOpenAddForm = () => {
    setEditingProfileId(null);
    setIsProfileSwitcherOpen(false);
    setIsProfileFormOpen(true);
  };

  const handleGoToProfiles = () => {
    setIsProfileSwitcherOpen(false);
    navigate('profiles');
  };

  const handleGoToSettings = () => {
    setIsProfileSwitcherOpen(false);
    navigate('settings');
  };

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-switcher-title"
      className={`sheet-backdrop fixed inset-0 z-50 bg-scrim sm:backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden${
        isClosing ? ' is-closing' : ''
      }`}
      onClick={() => setIsProfileSwitcherOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-md max-h-[90dvh] min-h-[68dvh] sm:min-h-0 flex flex-col bg-surface rounded-t-3xl sm:rounded-2xl border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
      >
        <div
          className="w-10 h-1.5 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="px-5 pt-3.5 pb-3 border-b border-edge-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-surface-elevated border border-edge text-primary flex items-center justify-center shrink-0">
              <Icon name="profiles" className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="profile-switcher-title"
                className="font-display text-lg sm:text-xl font-semibold text-ink leading-tight truncate"
              >
                Reader Profiles
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5 truncate">
                Switch active reading shelf &amp; stage
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsProfileSwitcherOpen(false)}
            aria-label="Close reader switcher"
            className="w-11 h-11 rounded-full bg-surface-subtle border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center shrink-0 lr-top-circle-btn cursor-pointer"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Profiles List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-2.5">
          {state.profiles.length > 0 ? (
            state.profiles.map((profile) => {
              const isActive = profile.id === state.activeProfileId;
              const toneClass = AVATAR_TONES[profile.avatarTone || 'teal'] || AVATAR_TONES.teal;
              const initial = profile.name.charAt(0).toUpperCase();
              const ageLabel = formatProfileAgeLabel(profile);

              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => handleSelectProfile(profile.id)}
                  className={`min-h-[60px] w-full p-3.5 rounded-xl border flex items-center justify-between text-left transition-all active:scale-[0.98] cursor-pointer ${
                    isActive
                      ? 'border-primary bg-surface-elevated ring-1 ring-primary/30'
                      : 'border-edge hover:border-primary/40 bg-surface-subtle'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shadow-xs shrink-0 ${toneClass}`}
                    >
                      {initial}
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-display font-semibold text-base text-ink leading-snug truncate">
                        {profile.name}
                      </h3>
                      <p className="text-xs text-ink-secondary truncate">
                        {ageLabel ? `${ageLabel} · ` : ''}
                        {formatReadingStage(profile.readingStage)}
                      </p>
                    </div>
                  </div>

                  {isActive && (
                    <span className="w-6 h-6 rounded-full bg-primary text-primary-fg flex items-center justify-center shrink-0">
                      <Icon name="check" className="w-3.5 h-3.5" />
                    </span>
                  )}
                </button>
              );
            })
          ) : (
            <div className="rounded-xl bg-surface-subtle border border-edge p-6 text-center">
              <p className="text-xs text-ink-secondary">
                No reader profiles yet. Add a profile to personalize shelves.
              </p>
            </div>
          )}
        </div>

        {/* Pinned Footer Actions */}
        <div className="px-5 pt-3 pb-4 border-t border-edge-subtle bg-surface shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleGoToProfiles}
              className="min-h-[44px] sm:min-h-[38px] px-2 text-xs font-semibold text-ink-secondary hover:text-ink transition-colors cursor-pointer"
            >
              Manage Profiles…
            </button>

            <button
              type="button"
              onClick={handleOpenAddForm}
              className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-[0.98] shadow-xs cursor-pointer"
            >
              <Icon name="plus" className="w-3.5 h-3.5" />
              <span>Add Profile</span>
            </button>
          </div>

          <div className="pt-2.5 border-t border-edge-subtle">
            <button
              type="button"
              data-action="open-settings-from-sheet"
              onClick={handleGoToSettings}
              className="min-h-[54px] w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-elevated active:scale-[0.99] border border-edge flex items-center justify-between gap-3 text-left transition-all cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-8 h-8 text-ink-secondary flex items-center justify-center shrink-0">
                  <Icon name="settings" className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <span className="block text-sm font-semibold text-ink leading-tight">
                    Settings
                  </span>
                  <span className="block text-[11px] text-ink-secondary truncate mt-0.5">
                    Themes, book providers &amp; backups
                  </span>
                </div>
              </div>
              <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
