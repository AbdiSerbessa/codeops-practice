import { apiClient } from '@/lib/api-client';
import type { TicketCategory, TicketPriority } from './tickets.api';

export interface TicketAnalysisResult {
  category?: TicketCategory | string;
  priority?: TicketPriority | string;
  sentiment?: string;
  summary?: string;
  confidence?: number;
  [key: string]: unknown;
}

export interface SuggestedReplyResult {
  draftReply?: string;
  reply?: string;
  draft?: string;
  suggestion?: string;
  content?: string;
  [key: string]: unknown;
}

export function extractSuggestedReplyText(
  result: SuggestedReplyResult | string | null | undefined,
): string {
  if (!result) return '';
  if (typeof result === 'string') return result;
  if (typeof result.draftReply === 'string' && result.draftReply.trim()) {
    return result.draftReply;
  }
  if (typeof result.reply === 'string' && result.reply.trim()) return result.reply;
  if (typeof result.draft === 'string' && result.draft.trim()) return result.draft;
  if (typeof result.suggestion === 'string' && result.suggestion.trim()) {
    return result.suggestion;
  }
  if (typeof result.content === 'string' && result.content.trim()) {
    return result.content;
  }
  return JSON.stringify(result, null, 2);
}

export const aiApi = {
  analyzeTicket(ticketId: string) {
    return apiClient.post<TicketAnalysisResult>(`/ai/tickets/${ticketId}/analyze`);
  },

  suggestReply(ticketId: string) {
    return apiClient.post<SuggestedReplyResult>(
      `/ai/tickets/${ticketId}/suggest-reply`,
    );
  },
};