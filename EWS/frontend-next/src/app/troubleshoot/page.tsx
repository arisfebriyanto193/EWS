'use client';

import React from 'react';
import { useEWS } from '@/context/EWSContext';
import { TroubleshootView } from '@/components/TroubleshootView';

export default function TroubleshootPage() {
  const { ewsNodes, currentUser, openLoginModal } = useEWS();

  return (
    <TroubleshootView
      ewsNodes={ewsNodes}
      currentUser={currentUser}
      onRequireLogin={openLoginModal}
    />
  );
}
