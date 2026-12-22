import React from 'react';
import { ReaderProfilesSection } from '../profiles/ReaderProfilesSection.js';

export const ProfilesView: React.FC = () => {
  return (
    <div
      data-shell-scroll="true"
      className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-clip overscroll-y-contain px-4 sm:px-6 lg:px-8 pt-[calc(env(safe-area-inset-top,0px)+3.5rem+1.25rem)] lg:pt-8 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-10"
    >
      <div className="w-full">
        <ReaderProfilesSection defaultViewMode="grid" />
      </div>
    </div>
  );
};
