'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  normalizeNotificationsList,
  notificationsApi,
} from '@/lib/endpoints/notifications.api';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    if (!user) {
      setUnreadCount(0);
      return;
    }

    try {
      const res = await notificationsApi.list(true);
      const unreadItems = normalizeNotificationsList(res);
      setUnreadCount(unreadItems.length);
    } catch {
      // Silently ignore background polling errors
    }
  }, [user]);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!user) return;
      try {
        const res = await notificationsApi.list(true);
        if (!active) return;
        setUnreadCount(normalizeNotificationsList(res).length);
      } catch {
        // Ignore transient network errors
      }
    }

    void load();

    const intervalId = window.setInterval(() => {
      void load();
    }, 30000);

    const handleCustomRefresh = () => {
      void refreshUnreadCount();
    };
    window.addEventListener('smartdesk:notifications-updated', handleCustomRefresh);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener(
        'smartdesk:notifications-updated',
        handleCustomRefresh,
      );
    };
  }, [user, pathname, refreshUnreadCount]);

  async function handleSignOut() {
    await logout();
    router.replace('/login');
  }

  const navLinkClass = (href: string) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return `inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
      active
        ? 'bg-slate-800 text-white'
        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
    }`;
  };

  return (
    <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
        <div className="flex items-center gap-6">
          <Link
            href="/dashboard/tickets"
            className="text-base font-bold tracking-tight text-white"
          >
            SmartDesk
          </Link>

          <nav className="flex items-center gap-2">
            <Link
              href="/dashboard/tickets"
              className={navLinkClass('/dashboard/tickets')}
            >
              Tickets
            </Link>

            <Link
              href="/dashboard/notifications"
              className={navLinkClass('/dashboard/notifications')}
            >
              <span>Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-sky-500 px-2 py-0.5 text-[11px] font-semibold text-slate-950">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>

            {user?.role === 'ADMIN' && (
              <Link
                href="/dashboard/admin"
                className={navLinkClass('/dashboard/admin')}
              >
                Admin
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {user && (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-medium text-slate-200">
                {user.name || user.email}
              </span>
              <span className="rounded bg-sky-500/15 px-2 py-0.5 font-medium text-sky-300">
                {user.role}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}