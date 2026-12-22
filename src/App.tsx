import React, { useEffect, useRef, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext.js';
import { AppShell } from './components/navigation/AppShell.js';
import { HomeView } from './components/views/HomeView.js';
import { LibraryView } from './components/views/LibraryView.js';
import { LibrarianView } from './components/views/LibrarianView.js';
import { ScanView } from './components/views/ScanView.js';
import { RotationsView } from './components/views/RotationsView.js';
import { PlayView } from './components/views/PlayView.js';
import { ProfilesView } from './components/views/ProfilesView.js';
import { SettingsView } from './components/views/SettingsView.js';
import { BookInspectorModal } from './components/modals/BookInspectorModal.js';
import { CoverStudioModal } from './components/modals/CoverStudioModal.js';
import { ProfileFormSheet } from './components/modals/ProfileFormSheet.js';
import { WelcomeSetupModal } from './components/modals/WelcomeSetupModal.js';
import { ManualBookEntryModal } from './components/modals/ManualBookEntryModal.js';
import { AiTaggingModal } from './components/modals/AiTaggingModal.js';
import { AiCuratorModal } from './components/modals/AiCuratorModal.js';
import { AiRecommendationsModal } from './components/modals/AiRecommendationsModal.js';
import { TasteCalibrationModal } from './components/modals/TasteCalibrationModal.js';
import { OnboardingWizard } from './components/onboarding/OnboardingWizard.js';
import { Toast } from './components/common/Toast.js';
import { useGlobalSheetSwipeDismiss } from './hooks/useGlobalSheetSwipeDismiss.js';

const AppContent: React.FC = () => {
  useGlobalSheetSwipeDismiss();

  const {
    currentRoute,
    routeNavigationType,
    needsOnboarding,
    inspectedBookId,
    popInspectedBook,
    closeInspectedBook,
    isProfileFormOpen,
    setIsProfileFormOpen,
    editingProfileId,
    isWelcomeModalOpen,
    setIsWelcomeModalOpen,
    aiTagModal,
    setAiTagModal,
    aiCuratorModal,
    setAiCuratorModal,
    aiRecsModal,
    setAiRecsModal,
    isTasteCalibrationOpen,
    setIsTasteCalibrationOpen,
    tasteCalibrationProfileId,
  } = useApp();

  const [isCoverStudioOpen, setIsCoverStudioOpen] = useState(false);
  const prevRouteRef = useRef<typeof currentRoute | null>(null);
  const animParityRef = useRef<0 | 1>(0);
  const shouldMountHomeRef = useRef(currentRoute === 'home');
  const lastRouteAnimRef = useRef<{ route: string; animClass: string }>({
    route: '',
    animClass: 'animate-page-fade',
  });

  if (currentRoute === 'home') {
    shouldMountHomeRef.current = true;
  }

  useEffect(() => {
    prevRouteRef.current = currentRoute;
  }, [currentRoute]);

  const renderActiveView = () => {
    switch (currentRoute) {
      case 'library':
        return <LibraryView />;
      case 'librarian':
        return <LibrarianView />;
      case 'scan':
        return <ScanView />;
      case 'rotations':
      case 'presets':
        return <RotationsView />;
      case 'play':
        return <PlayView />;
      case 'profiles':
        return <ProfilesView />;
      case 'settings':
        return <SettingsView />;
      case 'home':
      default:
        return null;
    }
  };

  if (needsOnboarding) {
    return (
      <>
        <OnboardingWizard />
        <Toast />
        <BookInspectorModal
          bookId={inspectedBookId}
          onBack={popInspectedBook}
          onClose={closeInspectedBook}
          onOpenCoverStudio={() => setIsCoverStudioOpen(true)}
        />
        <CoverStudioModal
          bookId={inspectedBookId}
          isOpen={isCoverStudioOpen}
          onClose={() => setIsCoverStudioOpen(false)}
        />
        <AiTaggingModal
          bookId={aiTagModal.bookId}
          isOpen={aiTagModal.isOpen}
          onClose={() => setAiTagModal({ isOpen: false, bookId: null })}
        />
      </>
    );
  }

  const isLockedScrollRoute =
    currentRoute === 'library' ||
    currentRoute === 'librarian' ||
    currentRoute === 'settings' ||
    currentRoute === 'profiles';
  const routeTransitionKey = currentRoute;

  const computeRouteTransitionClass = (): string => {
    const prev = prevRouteRef.current;
    if (!prev || prev === currentRoute) {
      return lastRouteAnimRef.current.route === currentRoute
        ? lastRouteAnimRef.current.animClass
        : 'animate-page-fade';
    }

    const useAlt = animParityRef.current === 0;
    animParityRef.current = useAlt ? 1 : 0;
    const nextTabClass = useAlt ? 'animate-tab-next-b' : 'animate-tab-next';
    const prevTabClass = useAlt ? 'animate-tab-prev-b' : 'animate-tab-prev';

    const TAB_ORDER = ['home', 'library', 'librarian', 'rotations', 'play'];
    const PUSHED_ROUTES = new Set(['settings', 'profiles', 'scan']);
    const resolveTabIdx = (r: string) =>
      TAB_ORDER.indexOf(r === 'presets' ? 'rotations' : r);
    const prevTabIdx = resolveTabIdx(prev);
    const currTabIdx = resolveTabIdx(currentRoute);

    // Parent <-> child hierarchical slide on phones; peer sidebar tab transition on desktop
    if (prev === 'rotations' && currentRoute === 'presets') return 'animate-presets-enter';
    if (prev === 'presets' && currentRoute === 'rotations') return 'animate-presets-return';

    if (routeNavigationType === 'replace') return 'animate-page-fade';

    // Librarian opens upward like a full-screen sheet on phones (horizontal tab on desktop)
    if (currentRoute === 'librarian') return 'animate-librarian-enter';
    if (prev === 'librarian') return 'animate-librarian-return';

    // Returning from a pushed standalone page (Settings/Profiles/Scan) back to a primary tab
    if (PUSHED_ROUTES.has(prev) && currTabIdx !== -1) {
      return prevTabClass;
    }

    // Lateral switch between primary tabs (horizontal slide)
    if (prevTabIdx !== -1 && currTabIdx !== -1 && prevTabIdx !== currTabIdx) {
      return currTabIdx > prevTabIdx ? nextTabClass : prevTabClass;
    }

    if (routeNavigationType === 'pop') {
      return prevTabClass;
    }

    return 'animate-page-enter';
  };

  const routeTransitionClass = computeRouteTransitionClass();
  if (lastRouteAnimRef.current.route !== currentRoute) {
    lastRouteAnimRef.current = { route: currentRoute, animClass: routeTransitionClass };
  }

  return (
    <AppShell>
      {shouldMountHomeRef.current && (
        <div
          aria-hidden={currentRoute !== 'home' || undefined}
          className={
            currentRoute === 'home'
              ? `w-full min-w-0 ${routeTransitionClass}`
              : 'hidden'
          }
        >
          <HomeView isActive={currentRoute === 'home'} />
        </div>
      )}

      {currentRoute !== 'home' && (
        <div
          key={routeTransitionKey}
          className={
            isLockedScrollRoute
              ? `flex-1 min-h-0 flex flex-col w-full min-w-0 overflow-hidden overscroll-none ${routeTransitionClass}`
              : `w-full min-w-0 ${routeTransitionClass}`
          }
        >
          {renderActiveView()}
        </div>
      )}

      {/* Global Book Inspector Modal */}
      <BookInspectorModal
        bookId={inspectedBookId}
        onBack={popInspectedBook}
        onClose={closeInspectedBook}
        onOpenCoverStudio={() => setIsCoverStudioOpen(true)}
      />

      {/* Cover Studio Modal */}
      <CoverStudioModal
        bookId={inspectedBookId}
        isOpen={isCoverStudioOpen}
        onClose={() => setIsCoverStudioOpen(false)}
      />

      {/* Profile Form Sheet */}
      <ProfileFormSheet
        isOpen={isProfileFormOpen}
        editingProfileId={editingProfileId}
        onClose={() => setIsProfileFormOpen(false)}
      />

      {/* Welcome Setup Modal */}
      <WelcomeSetupModal
        isOpen={isWelcomeModalOpen}
        onClose={() => setIsWelcomeModalOpen(false)}
      />

      {/* Manual Book Entry Slide-Up Sheet */}
      <ManualBookEntryModal />

      {/* AI Modals */}
      <AiTaggingModal
        bookId={aiTagModal.bookId}
        isOpen={aiTagModal.isOpen}
        onClose={() => setAiTagModal({ isOpen: false, bookId: null })}
      />

      <AiCuratorModal
        isOpen={aiCuratorModal.isOpen}
        onClose={() => setAiCuratorModal({ isOpen: false })}
      />

      <AiRecommendationsModal
        isOpen={aiRecsModal.isOpen}
        onClose={() => setAiRecsModal({ isOpen: false })}
      />

      {/* Taste Calibration Arena Modal */}
      <TasteCalibrationModal
        isOpen={isTasteCalibrationOpen}
        targetProfileId={tasteCalibrationProfileId}
        onClose={() => setIsTasteCalibrationOpen(false)}
      />
    </AppShell>
  );
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
};

export default App;
