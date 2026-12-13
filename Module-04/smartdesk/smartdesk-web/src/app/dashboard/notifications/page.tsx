'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRealtimeEvents } from '@/hooks/useRealtimeEvents';
import {
  isNotificationUnread,
  normalizeNotificationsList,
  notificationsApi,
  type AppNotification,
} from '@/lib/endpoints/notifications.api';

function notifyBadgeRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('smartdesk:notifications-updated'));
  }
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [markingIds, setMarkingIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const fetchNotificationsList = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setIsLoading(true);
      try {
        const res = await notificationsApi.list(unreadOnly);
        setError(null);
        setNotifications(normalizeNotificationsList(res));
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to load notifications.',
        );
      } finally {
        setIsLoading(false);
      }
    },
    [unreadOnly],
  );

  const handleRealtimeNotification = useCallback(() => {
    void fetchNotificationsList(false);
    notifyBadgeRefresh();
  }, [fetchNotificationsList]);

  useRealtimeEvents({
    onTicketCreated: handleRealtimeNotification,
    onTicketUpdated: handleRealtimeNotification,
    onCommentAdded: handleRealtimeNotification,
    onAttachmentAdded: handleRealtimeNotification,
  });

  useEffect(() => {
    let active = true;

    async function loadNotifications() {
      try {
        const res = await notificationsApi.list(unreadOnly);
        if (!active) return;
        setError(null);
        setNotifications(normalizeNotificationsList(res));
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Failed to load notifications.',
        );
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadNotifications();

    return () => {
      active = false;
    };
  }, [unreadOnly]);

  function handleToggleFilter(nextUnreadOnly: boolean) {
    if (nextUnreadOnly === unreadOnly) return;
    setIsLoading(true);
    setUnreadOnly(nextUnreadOnly);
  }

  async function handleMarkAsRead(id: string) {
    setMarkingIds((prev) => ({ ...prev, [id]: true }));
    setError(null);
    try {
      await notificationsApi.markAsRead(id);
      setNotifications((prev) => {
        if (unreadOnly) {
          return prev.filter((item) => item.id !== id);
        }
        return prev.map((item) =>
          item.id === id
            ? {
                ...item,
                isRead: true,
                read: true,
                readAt: new Date().toISOString(),
              }
            : item,
        );
      });
      notifyBadgeRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to mark notification as read.',
      );
    } finally {
      setMarkingIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  }

  async function handleMarkAllAsRead() {
    const unreadItems = notifications.filter(isNotificationUnread);
    if (unreadItems.length === 0) return;

    setIsMarkingAll(true);
    setError(null);
    try {
      await Promise.all(
        unreadItems.map((item) => notificationsApi.markAsRead(item.id)),
      );
      setNotifications((prev) => {
        if (unreadOnly) return [];
        const now = new Date().toISOString();
        return prev.map((item) => ({
          ...item,
          isRead: true,
          read: true,
          readAt: item.readAt ?? now,
        }));
      });
      notifyBadgeRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to mark all notifications as read.',
      );
    } finally {
      setIsMarkingAll(false);
    }
  }

  const unreadCount = notifications.filter(isNotificationUnread).length;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Notifications</h1>
          <p className="text-sm text-slate-400">
            Stay updated on ticket assignments, status changes, and replies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1 text-xs">
            <button
              type="button"
              onClick={() => handleToggleFilter(false)}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                !unreadOnly
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => handleToggleFilter(true)}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                unreadOnly
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Unread
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              disabled={isMarkingAll}
              onClick={handleMarkAllAsRead}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
            >
              {isMarkingAll
                ? 'Marking all...'
                : `Mark all read (${unreadCount})`}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
          Loading notifications...
        </div>
      ) : notifications.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
          {unreadOnly
            ? 'No unread notifications.'
            : 'No notifications yet.'}
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((item) => {
            const unread = isNotificationUnread(item);
            const title =
              item.title ||
              (item.type ? item.type.replace(/_/g, ' ') : 'Notification');
            const description = item.message || item.body || '';
            const isMarking = Boolean(markingIds[item.id]);

            return (
              <div
                key={item.id}
                className={`flex flex-wrap items-start justify-between gap-4 rounded-xl border p-4 transition ${
                  unread
                    ? 'border-sky-500/40 bg-slate-900'
                    : 'border-slate-800 bg-slate-900/40'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {unread && (
                      <span
                        aria-label="Unread"
                        className="h-2 w-2 rounded-full bg-sky-400"
                      />
                    )}
                    <h2 className="text-sm font-semibold text-white">
                      {title}
                    </h2>
                    <span className="text-xs text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>

                  {description && (
                    <p className="text-sm text-slate-300">{description}</p>
                  )}

                  {item.ticketId && (
                    <div className="pt-1">
                      <Link
                        href={`/dashboard/tickets/${item.ticketId}`}
                        className="text-xs font-medium text-sky-400 hover:underline"
                      >
                        View Ticket →
                      </Link>
                    </div>
                  )}
                </div>

                {unread ? (
                  <button
                    type="button"
                    disabled={isMarking}
                    onClick={() => handleMarkAsRead(item.id)}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
                  >
                    {isMarking ? 'Saving...' : 'Mark as read'}
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">Read</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}