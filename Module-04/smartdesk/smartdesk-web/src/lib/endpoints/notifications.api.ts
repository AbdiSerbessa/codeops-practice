import { apiClient } from '@/lib/api-client';

export interface AppNotification {
  id: string;
  userId?: string;
  ticketId?: string | null;
  type?: string;
  title?: string;
  message?: string;
  body?: string;
  isRead?: boolean;
  read?: boolean;
  readAt?: string | null;
  createdAt: string;
  [key: string]: unknown;
}

export interface PaginatedNotificationsResponse {
  items?: AppNotification[];
  data?: AppNotification[];
  total?: number;
}

export function isNotificationUnread(notification: AppNotification): boolean {
  if (typeof notification.isRead === 'boolean') return !notification.isRead;
  if (typeof notification.read === 'boolean') return !notification.read;
  if (notification.readAt !== undefined) return notification.readAt === null;
  return true;
}

export function normalizeNotificationsList(
  res: AppNotification[] | PaginatedNotificationsResponse,
): AppNotification[] {
  if (Array.isArray(res)) return res;
  return res.items ?? res.data ?? [];
}

export const notificationsApi = {
  list(unreadOnly = false) {
    const query = unreadOnly ? '?unreadOnly=true' : '';
    return apiClient.get<AppNotification[] | PaginatedNotificationsResponse>(
      `/notifications${query}`,
    );
  },

  markAsRead(id: string) {
    return apiClient.patch<AppNotification>(`/notifications/${id}/read`);
  },
};