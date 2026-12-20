import React, { useState } from 'react';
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
        return <HomeView />;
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

  const isLockedScrollRoute = currentRoute === 'library' || currentRoute === 'librarian';
  const routeTransitionKey = currentRoute === 'presets' ? 'rotations' : currentRoute;
  const routeTransitionClass =
    routeNavigationType === 'pop' ? 'animate-page-fade' : 'animate-page-enter';

  return (
    <AppShell>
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
