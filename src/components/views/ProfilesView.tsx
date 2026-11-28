import React from 'react';
import { ReaderProfilesSection } from '../profiles/ReaderProfilesSection.js';

export const ProfilesView: React.FC = () => {
  return (
    <div className="w-full">
      <ReaderProfilesSection defaultViewMode="grid" />
    </div>
  );
};
