import React, { createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLibraryData, useNavigation } from '../../context/AppContext.js';
import { Sidebar } from './Sidebar.js';
import { Header } from './Header.js';
import { BottomNav } from './BottomNav.js';
import { Toast } from '../common/Toast.js';
import { ProfileSwitcherSheet } from './ProfileSwitcherSheet.js';
import { NotificationCenterModal } from './NotificationCenterModal.js';
import { SearchModal } from '../modals/SearchModal.js';
import { Icon } from '../common/Icon.js';

const FabPortalContext = createContext<HTMLDivElement | null>(null);

export const FloatingActionPortal: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const container = useContext(FabPortalContext);
  if (!container) return null;
  return createPortal(children, container);
};

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const { state, pwaStatus } = useLibraryData();
  const { sidebarCollapsed, currentRoute } = useNavigation();
  const [fabPortalEl, setFabPortalEl] = useState<HTMLDivElement | null>(null);
  const isLockedScrollRoute =
    currentRoute === 'library' ||
    currentRoute === 'librarian' ||
    currentRoute === 'settings' ||
    currentRoute === 'profiles';
  const isMinimalTopBar = state.settings?.topNavStyle !== 'classic';

  return (
    <FabPortalContext.Provider value={fabPortalEl}>
      <div
        className={`${
          isLockedScrollRoute
            ? 'fixed inset-0 overflow-hidden overscroll-none'
            : 'min-h-screen min-h-[100dvh] overflow-x-clip'
        } flex flex-col lr-canvas-atmosphere text-ink transition-colors selection:bg-primary selection:text-primary-fg`}
      >
        {/* Skip to Main Content Link */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-fg focus:rounded-lg focus:shadow-lg focus:outline-none"
        >
          Skip to main content
        </a>

        {/* Desktop Left Navigation Sidebar */}
        <Sidebar />

        {/* Main Column Container offset by Sidebar width on lg+ */}
        <div
          className={`flex-1 min-h-0 flex flex-col min-w-0 ${
            sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-64'
          } transition-[padding] duration-200 ease-out`}
        >
          {/* Top Utility Header */}
          <Header />

          {/* Spacer matching fixed top header + env(safe-area-inset-top) */}
          <div
            aria-hidden="true"
            data-header-spacer="true"
            className={`${
              currentRoute === 'librarian' ||
              currentRoute === 'settings' ||
              currentRoute === 'profiles'
                ? 'hidden lg:block '
                : ''
            }w-full shrink-0 pt-safe`}
          >
            <div className={isMinimalTopBar ? 'h-14 lg:h-16' : 'h-14 sm:h-16'} />
          </div>

          {/* Offline Status Banner */}
          {!pwaStatus.isOnline && (
            <div
              role="status"
              aria-live="polite"
              className="shrink-0 bg-surface-elevated border-b border-accent/40 text-ink text-xs font-medium px-4 py-1.5 text-center flex items-center justify-center gap-2 z-20"
            >
              <Icon name="info" className="w-4 h-4 shrink-0 text-accent" />
              <span>You are currently offline. Local family library &amp; scanner work 100% offline.</span>
            </div>
          )}

          {/* Main Landmark */}
          <div
            className={`flex-1 min-h-0 w-full min-w-0 flex flex-col ${
              currentRoute === 'librarian' || currentRoute === 'settings' ? '' : 'px-safe '
            }${
              isLockedScrollRoute ? 'overflow-hidden overscroll-none' : ''
            }`}
          >
            <main
              id="main-content"
              tabIndex={-1}
              className={
                currentRoute === 'librarian' ||
                currentRoute === 'settings' ||
                currentRoute === 'profiles'
                  ? 'flex-1 min-h-0 flex flex-col w-full min-w-0 overflow-hidden overscroll-none focus:outline-none'
                  : isLockedScrollRoute
                    ? 'flex-1 min-h-0 flex flex-col w-full min-w-0 px-4 sm:px-6 lg:px-8 overflow-hidden overscroll-none focus:outline-none'
                    : 'flex-1 w-full min-w-0 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 lg:py-8 mb-safe-nav focus:outline-none'
              }
            >
              {children}
            </main>
          </div>
        </div>

        {/* In-shell portal root for floating action buttons & mini-bars so they escape route transforms without escaping AppShell's modal stacking context */}
        <div ref={setFabPortalEl} className="contents" />

        {/* Mobile Bottom Navigation Bar */}
        <BottomNav />

        {/* Global Toast */}
        <Toast />

        {/* Profile Switcher Sheet */}
        <ProfileSwitcherSheet />

        {/* Notification Center & History Modal */}
        <NotificationCenterModal />

        {/* Global Search & Scan Entry Window */}
        <SearchModal />
      </div>
    </FabPortalContext.Provider>
  );
};
