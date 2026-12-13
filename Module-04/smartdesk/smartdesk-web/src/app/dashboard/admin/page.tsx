'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import {
  adminApi,
  normalizeQueueJobsList,
  normalizeUsersList,
  type AdminStatsResponse,
  type AdminUserRecord,
  type QueueJobItem,
  type QueueJobStatus,
} from '@/lib/endpoints/admin.api';
import { type UserRole } from '@/lib/endpoints/admin.api';

const ROLE_OPTIONS: UserRole[] = ['CUSTOMER', 'AGENT', 'ADMIN'];

function formatStatEntries(
  stats: AdminStatsResponse | null,
): Array<{ label: string; value: string }> {
  if (!stats) return [];

  const entries: Array<{ label: string; value: string }> = [];

  for (const [key, rawValue] of Object.entries(stats)) {
    if (rawValue === null || rawValue === undefined) continue;

    if (typeof rawValue === 'number' || typeof rawValue === 'string' || typeof rawValue === 'boolean') {
      entries.push({
        label: key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()),
        value: String(rawValue),
      });
    } else if (typeof rawValue === 'object') {
      for (const [subKey, subVal] of Object.entries(rawValue as Record<string, unknown>)) {
        if (
          typeof subVal === 'number' ||
          typeof subVal === 'string' ||
          typeof subVal === 'boolean'
        ) {
          entries.push({
            label: `${key} · ${subKey}`,
            value: String(subVal),
          });
        }
      }
    }
  }

  return entries;
}

function statusBadgeClass(status: QueueJobStatus): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'FAILED':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    case 'PROCESSING':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    default:
      return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
  }
}

export default function AdminDashboardPage() {
  const { user, isLoading: authLoading } = useAuth();

  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, UserRole>>({});
  const [savingUserIds, setSavingUserIds] = useState<Record<string, boolean>>({});
  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [jobs, setJobs] = useState<QueueJobItem[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshingJobs, setIsRefreshingJobs] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const isAdmin = user?.role === 'ADMIN';

  const loadAllAdminData = useCallback(async () => {
    setError(null);
    try {
      const [usersRes, statsRes, jobsRes] = await Promise.all([
        adminApi.listUsers(),
        adminApi.getStats(),
        adminApi.listQueueJobs(50),
      ]);

      const normalizedUsers = normalizeUsersList(usersRes);
      const normalizedJobs = normalizeQueueJobsList(jobsRes);

      setUsers(normalizedUsers);
      setRoleDrafts(() => {
        const next: Record<string, UserRole> = {};
        for (const u of normalizedUsers) {
          next[u.id] = u.role;
        }
        return next;
      });
      setStats(statsRes);
      setJobs(normalizedJobs);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load admin data.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!isAdmin) return;

    let active = true;
    async function init() {
      try {
        const [usersRes, statsRes, jobsRes] = await Promise.all([
          adminApi.listUsers(),
          adminApi.getStats(),
          adminApi.listQueueJobs(50),
        ]);
        if (!active) return;

        const normalizedUsers = normalizeUsersList(usersRes);
        const normalizedJobs = normalizeQueueJobsList(jobsRes);

        setUsers(normalizedUsers);
        setRoleDrafts(() => {
          const next: Record<string, UserRole> = {};
          for (const u of normalizedUsers) {
            next[u.id] = u.role;
          }
          return next;
        });
        setStats(statsRes);
        setJobs(normalizedJobs);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Failed to load admin data.',
        );
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [authLoading, isAdmin]);

  async function handleSaveRole(targetUser: AdminUserRecord) {
    const nextRole = roleDrafts[targetUser.id];
    if (!nextRole || nextRole === targetUser.role) return;

    setSavingUserIds((prev) => ({ ...prev, [targetUser.id]: true }));
    setError(null);
    setBannerMessage(null);

    try {
      const updated = await adminApi.updateUserRole(targetUser.id, nextRole);
      const confirmedRole = updated?.role ?? nextRole;

      setUsers((prev) =>
        prev.map((item) =>
          item.id === targetUser.id ? { ...item, role: confirmedRole } : item,
        ),
      );
      setRoleDrafts((prev) => ({
        ...prev,
        [targetUser.id]: confirmedRole,
      }));
      setBannerMessage(
        `Updated role for ${targetUser.email || targetUser.name || targetUser.id} to ${confirmedRole}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update user role.',
      );
    } finally {
      setSavingUserIds((prev) => {
        const next = { ...prev };
        delete next[targetUser.id];
        return next;
      });
    }
  }

  async function handleRefreshJobs() {
    setIsRefreshingJobs(true);
    setError(null);
    try {
      const jobsRes = await adminApi.listQueueJobs(50);
      setJobs(normalizeQueueJobsList(jobsRes));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to refresh queue jobs.',
      );
    } finally {
      setIsRefreshingJobs(false);
    }
  }

  if (authLoading) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
        Checking permissions...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <section className="space-y-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-6">
        <h1 className="text-xl font-semibold text-white">Admin Access Required</h1>
        <p className="text-sm text-rose-200">
          Your current account role ({user?.role ?? 'UNKNOWN'}) does not have
          permission to view the Admin Dashboard.
        </p>
        <Link
          href="/dashboard/tickets"
          className="inline-block rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-sky-400"
        >
          Back to Tickets
        </Link>
      </section>
    );
  }

  const statItems = formatStatEntries(stats);
  const selectedJob = jobs.find((job) => job.id === selectedJobId) ?? null;

  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Admin Dashboard</h1>
          <p className="text-sm text-slate-400">
            Monitor system statistics, manage user roles, and inspect background queue jobs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsLoading(true);
            void loadAllAdminData();
          }}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
        >
          Refresh All
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {bannerMessage && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {bannerMessage}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
          Loading admin overview...
        </div>
      ) : (
        <>
          {/* System Statistics */}
          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-white">System Statistics</h2>
            {statItems.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-sm text-slate-400">
                No statistics returned.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {statItems.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
                  >
                    <p className="text-xs font-medium text-slate-400">
                      {item.label}
                    </p>
                    <p className="mt-1 text-2xl font-bold text-white">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Users & Role Management */}
          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-white">
              Users & Roles ({users.length})
            </h2>
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 bg-slate-900 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Current Role</th>
                    <th className="px-4 py-3 text-right">Update Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {users.map((u) => {
                    const draftRole = roleDrafts[u.id] ?? u.role;
                    const isDirty = draftRole !== u.role;
                    const isSaving = Boolean(savingUserIds[u.id]);

                    return (
                      <tr key={u.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3 font-medium text-white">
                          {u.name || 'Unnamed User'}
                          <span className="block font-mono text-[11px] text-slate-500">
                            {u.id}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {u.email || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-300">
                            {u.role}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2">
                            <select
                              aria-label={`Role for ${u.email || u.id}`}
                              value={draftRole}
                              onChange={(e) =>
                                setRoleDrafts((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value as UserRole,
                                }))
                              }
                              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                            >
                              {ROLE_OPTIONS.map((roleOption) => (
                                <option key={roleOption} value={roleOption}>
                                  {roleOption}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              disabled={!isDirty || isSaving}
                              onClick={() => void handleSaveRole(u)}
                              className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-medium text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {isSaving ? 'Saving...' : 'Save'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Queue Ops Monitor */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold text-white">
                Queue Jobs ({jobs.length})
              </h2>
              <button
                type="button"
                disabled={isRefreshingJobs}
                onClick={() => void handleRefreshJobs()}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
              >
                {isRefreshingJobs ? 'Refreshing...' : 'Refresh Queue'}
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 bg-slate-900 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Job Type</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Attempts</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Payload</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {jobs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-6 text-center text-sm text-slate-400"
                      >
                        No queue jobs recorded yet.
                      </td>
                    </tr>
                  ) : (
                    jobs.map((job) => (
                      <tr key={job.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3 font-mono text-xs text-white">
                          {job.type}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${statusBadgeClass(
                              job.status,
                            )}`}
                          >
                            {job.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300">
                          {job.attempts} / {job.maxAttempts}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">
                          {new Date(job.createdAt).toLocaleTimeString()}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedJobId((prev) =>
                                prev === job.id ? null : job.id,
                              )
                            }
                            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-sky-300 transition hover:bg-slate-700"
                          >
                            {selectedJobId === job.id ? 'Hide' : 'Inspect'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {selectedJob && (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-sky-300">
                    Job {selectedJob.id} ({selectedJob.type})
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedJobId(null)}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>
                {selectedJob.error && (
                  <p className="mb-2 text-xs text-rose-300">
                    Error: {selectedJob.error}
                  </p>
                )}
                <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-200">
                  {JSON.stringify(selectedJob.payload, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}