'use client';

import { useCallback } from 'react';
import { useRealtimeEvents } from '@/hooks/useRealtimeEvents';

export function RealtimeBadgeSync() {
  const triggerBadgeRefresh = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smartdesk:notifications-updated'));
    }
  }, []);

  useRealtimeEvents({
    onTicketCreated: triggerBadgeRefresh,
    onTicketUpdated: triggerBadgeRefresh,
    onCommentAdded: triggerBadgeRefresh,
    onAttachmentAdded: triggerBadgeRefresh,
  });

  return null;
}