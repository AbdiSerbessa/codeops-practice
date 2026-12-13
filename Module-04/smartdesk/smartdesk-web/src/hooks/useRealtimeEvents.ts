'use client';

import { useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  disconnectRealtimeSocket,
  getRealtimeSocket,
} from '@/lib/realtime-client';

export interface RealtimeHandlers {
  onConnected?: (data: { userId: string; role: string; rooms: string[] }) => void;
  onTicketCreated?: (payload: Record<string, unknown>) => void;
  onTicketUpdated?: (payload: Record<string, unknown>) => void;
  onCommentAdded?: (payload: Record<string, unknown>) => void;
  onAttachmentAdded?: (payload: Record<string, unknown>) => void;
}

export function useRealtimeEvents(
  handlers: RealtimeHandlers,
  options?: { ticketId?: string },
): void {
  const { token, isAuthenticated } = useAuth();
  const ticketId = options?.ticketId;

  useEffect(() => {
    if (!isAuthenticated || !token) {
      disconnectRealtimeSocket();
      return;
    }

    const socket = getRealtimeSocket(token);

    const handleConnect = () => {
      if (ticketId) {
        socket.emit('ticket.join', { ticketId });
      }
    };

    if (socket.connected && ticketId) {
      socket.emit('ticket.join', { ticketId });
    }

    socket.on('connect', handleConnect);
    if (handlers.onConnected) {
      socket.on('connected', handlers.onConnected);
    }
    if (handlers.onTicketCreated) {
      socket.on('ticket.created', handlers.onTicketCreated);
    }
    if (handlers.onTicketUpdated) {
      socket.on('ticket.updated', handlers.onTicketUpdated);
    }
    if (handlers.onCommentAdded) {
      socket.on('comment.added', handlers.onCommentAdded);
    }
    if (handlers.onAttachmentAdded) {
      socket.on('attachment.added', handlers.onAttachmentAdded);
    }

    return () => {
      if (ticketId && socket.connected) {
        socket.emit('ticket.leave', { ticketId });
      }
      socket.off('connect', handleConnect);
      if (handlers.onConnected) socket.off('connected', handlers.onConnected);
      if (handlers.onTicketCreated) {
        socket.off('ticket.created', handlers.onTicketCreated);
      }
      if (handlers.onTicketUpdated) {
        socket.off('ticket.updated', handlers.onTicketUpdated);
      }
      if (handlers.onCommentAdded) {
        socket.off('comment.added', handlers.onCommentAdded);
      }
      if (handlers.onAttachmentAdded) {
        socket.off('attachment.added', handlers.onAttachmentAdded);
      }
    };
  }, [
    isAuthenticated,
    token,
    ticketId,
    handlers.onConnected,
    handlers.onTicketCreated,
    handlers.onTicketUpdated,
    handlers.onCommentAdded,
    handlers.onAttachmentAdded,
  ]);
}