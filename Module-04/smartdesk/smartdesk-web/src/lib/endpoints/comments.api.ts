import { apiClient } from '@/lib/api-client';

export interface TicketComment {
  id: string;
  ticketId: string;
  authorId: string;
  authorName?: string;
  authorEmail?: string;
  authorRole?: 'CUSTOMER' | 'AGENT' | 'ADMIN';
  body: string;
  isInternal?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface CreateCommentInput {
  body: string;
  isInternal?: boolean;
}

export const commentsApi = {
  list(ticketId: string) {
    return apiClient.get<TicketComment[] | { items?: TicketComment[]; data?: TicketComment[] }>(
      `/tickets/${ticketId}/comments`,
    );
  },

  create(ticketId: string, payload: CreateCommentInput) {
    return apiClient.post<TicketComment>(
      `/tickets/${ticketId}/comments`,
      payload,
    );
  },

  remove(ticketId: string, commentId: string) {
    return apiClient.delete<void>(
      `/tickets/${ticketId}/comments/${commentId}`,
    );
  },
};