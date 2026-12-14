'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ticketsApi,
  type Ticket,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from '@/lib/endpoints/tickets.api';


const STATUS_OPTIONS: TicketStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
];

const PRIORITY_OPTIONS: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

const CATEGORY_OPTIONS: TicketCategory[] = [
  'BILLING',
  'TECHNICAL',
  'ACCOUNT',
  'FEATURE_REQUEST',
  'OTHER',
];

const STATUS_STYLES: Record<TicketStatus, string> = {
  OPEN: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  IN_PROGRESS: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  RESOLVED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  CLOSED: 'bg-slate-700/50 text-slate-300 border-slate-600',
};

const PRIORITY_STYLES: Record<TicketPriority, string> = {
  LOW: 'text-slate-400',
  MEDIUM: 'text-sky-300',
  HIGH: 'text-amber-300',
  URGENT: 'text-rose-400 font-semibold',
};

export default function TicketsPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TicketStatus | ''>('');
  const [priorityFilter, setPriorityFilter] = useState<TicketPriority | ''>('');

  // Create ticket form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('MEDIUM');
  const [category, setCategory] = useState<TicketCategory>('TECHNICAL');
  const [isSubmitting, setIsSubmitting] = useState(false);

 const loadTickets = useCallback(async () => {
  setIsLoading(true);
  setError(null);
  try {
    const response = await ticketsApi.list({
      search: search.trim() || undefined,
      status: statusFilter || undefined,
      priority: priorityFilter || undefined,
    });

    if (Array.isArray(response)) {
      setTickets(response);
    } else {
      setTickets(response.items ?? response.data ?? []);
    }
  } catch (err) {
    setError(err instanceof Error ? err.message : 'Failed to load tickets.');
  } finally {
    setIsLoading(false);
  }
}, [search, statusFilter, priorityFilter]);

useEffect(() => {
  let cancelled = false;

  async function fetchInitial() {
    try {
      const response = await ticketsApi.list({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
      });

      if (cancelled) return;
      setError(null);
      if (Array.isArray(response)) {
        setTickets(response);
      } else {
        setTickets(response.items ?? response.data ?? []);
      }
    } catch (err) {
      if (cancelled) return;
      setError(
        err instanceof Error ? err.message : 'Failed to load tickets.',
      );
    } finally {
      if (!cancelled) {
        setIsLoading(false);
      }
    }
  }

  void fetchInitial();

  return () => {
    cancelled = true;
  };
}, [search, statusFilter, priorityFilter]);

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      await ticketsApi.create({
        subject: subject.trim(),
        description: description.trim(),
        priority,
        category,
      });
      setSubject('');
      setDescription('');
      setPriority('MEDIUM');
      setCategory('TECHNICAL');
      setShowCreateForm(false);
      await loadTickets();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create ticket.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">Support Tickets</h1>
          <p className="mt-1 text-sm text-slate-400">
            Create, filter, and track support requests.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((prev) => !prev)}
          className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-sky-400"
        >
          {showCreateForm ? 'Cancel' : '+ New Ticket'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleCreateTicket}
          className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5"
        >
          <h2 className="text-base font-semibold text-white">
            Create New Ticket
          </h2>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Subject
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={160}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Cannot reset workspace password"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Description
            </label>
            <textarea
              required
              minLength={5}
              maxLength={4000}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the issue in detail..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
              >
                {CATEGORY_OPTIONS.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
              >
                {PRIORITY_OPTIONS.map((prio) => (
                  <option key={prio} value={prio}>
                    {prio}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              {isSubmitting ? 'Submitting...' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tickets..."
          className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
        />

        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as TicketStatus | '')
          }
          className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
        >
          <option value="">All Statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s.replace('_', ' ')}
            </option>
          ))}
        </select>

        <select
          value={priorityFilter}
          onChange={(e) =>
            setPriorityFilter(e.target.value as TicketPriority | '')
          }
          className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
        >
          <option value="">All Priorities</option>
          {PRIORITY_OPTIONS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      {/* Ticket List */}
      {isLoading ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
          Loading tickets...
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
          No tickets found. Click <span className="text-sky-400">+ New Ticket</span> to create one.
        </div>
      ) : (
        <div className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
          {tickets.map((ticket) => (
            <Link
              key={ticket.id}
              href={`/dashboard/tickets/${ticket.id}`}
              className="flex flex-col justify-between gap-3 p-4 transition hover:bg-slate-800/60 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-white">
                    {ticket.subject}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-xs ${STATUS_STYLES[ticket.status]}`}
                  >
                    {ticket.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="line-clamp-1 text-xs text-slate-400">
                  {ticket.description}
                </p>
              </div>

              <div className="flex items-center gap-4 text-xs">
                <span className="rounded bg-slate-800 px-2 py-1 text-slate-300">
                  {ticket.category.replace('_', ' ')}
                </span>
                <span className={PRIORITY_STYLES[ticket.priority]}>
                  {ticket.priority}
                </span>
                <span className="text-slate-500">
                  {new Date(ticket.createdAt).toLocaleDateString()}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}