'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useRealtimeEvents } from '@/hooks/useRealtimeEvents';
import {
  aiApi,
  extractSuggestedReplyText,
  type TicketAnalysisResult,
} from '@/lib/endpoints/ai.api';
import {
  ALLOWED_ATTACHMENT_EXTENSIONS,
  ALLOWED_ATTACHMENT_MIME_TYPES,
  attachmentsApi,
  formatFileSize,
  getAttachmentMimeType,
  getAttachmentName,
  getAttachmentSize,
  MAX_ATTACHMENT_SIZE_BYTES,
  normalizeAttachmentsList,
  type TicketAttachment,
} from '@/lib/endpoints/attachments.api';
import {
  ticketsApi,
  type Ticket,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from '@/lib/endpoints/tickets.api';
import {
  commentsApi,
  type TicketComment,
} from '@/lib/endpoints/comments.api';

const STATUS_OPTIONS: TicketStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
];

const VALID_CATEGORIES: TicketCategory[] = [
  'BILLING',
  'TECHNICAL',
  'ACCOUNT',
  'FEATURE_REQUEST',
  'OTHER',
];

const VALID_PRIORITIES: TicketPriority[] = [
  'LOW',
  'MEDIUM',
  'HIGH',
  'URGENT',
];

const STATUS_STYLES: Record<TicketStatus, string> = {
  OPEN: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  IN_PROGRESS: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  RESOLVED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  CLOSED: 'bg-slate-700/50 text-slate-300 border-slate-600',
};

export default function TicketDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const ticketId = params.id;

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<TicketComment[]>([]);
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Comment form
  const [body, setBody] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [isPostingComment, setIsPostingComment] = useState(false);

  // Attachments state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [busyAttachmentIds, setBusyAttachmentIds] = useState<
    Record<string, boolean>
  >({});

  // Ticket action states
  const [isUpdatingTicket, setIsUpdatingTicket] = useState(false);

  // AI Triage & Draft Reply states
  const [analysis, setAnalysis] = useState<TicketAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [suggestedReply, setSuggestedReply] = useState<string | null>(null);
  const [isSuggestingReply, setIsSuggestingReply] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  const isStaff = user?.role === 'AGENT' || user?.role === 'ADMIN';

  const refreshTicketAndComments = useCallback(async () => {
    if (!ticketId) return;
    try {
      const [ticketRes, commentsRes] = await Promise.all([
        ticketsApi.getById(ticketId),
        commentsApi.list(ticketId),
      ]);
      setTicket(ticketRes);
      if (Array.isArray(commentsRes)) {
        setComments(commentsRes);
      } else {
        setComments(commentsRes.items ?? commentsRes.data ?? []);
      }
    } catch {
      // Ignore transient background refresh errors
    }
  }, [ticketId]);

  const refreshAttachments = useCallback(async () => {
    if (!ticketId) return;
    try {
      const attachmentsRes = await attachmentsApi.list(ticketId);
      setAttachments(normalizeAttachmentsList(attachmentsRes));
    } catch {
      // Ignore transient background refresh errors
    }
  }, [ticketId]);

  useRealtimeEvents(
    {
      onTicketUpdated: () => {
        void refreshTicketAndComments();
      },
      onCommentAdded: () => {
        void refreshTicketAndComments();
      },
      onAttachmentAdded: () => {
        void refreshAttachments();
      },
    },
    { ticketId },
  );

  useEffect(() => {
    if (!ticketId) return;
    let cancelled = false;

    async function fetchDetail() {
      try {
        const [ticketRes, commentsRes, attachmentsRes] = await Promise.all([
          ticketsApi.getById(ticketId),
          commentsApi.list(ticketId),
          attachmentsApi.list(ticketId),
        ]);

        if (cancelled) return;
        setError(null);
        setTicket(ticketRes);
        if (Array.isArray(commentsRes)) {
          setComments(commentsRes);
        } else {
          setComments(commentsRes.items ?? commentsRes.data ?? []);
        }
        setAttachments(normalizeAttachmentsList(attachmentsRes));
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : 'Failed to load ticket details.',
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void fetchDetail();

    return () => {
      cancelled = true;
    };
  }, [ticketId]);

  function handleFileSelection(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      setError('File size exceeds the 5 MB limit.');
      setSelectedFile(null);
      setFileInputKey((k) => k + 1);
      return;
    }

    if (
      file.type &&
      !ALLOWED_ATTACHMENT_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number],
      )
    ) {
      setError(`Unsupported file type: ${file.type}`);
      setSelectedFile(null);
      setFileInputKey((k) => k + 1);
      return;
    }

    setError(null);
    setSelectedFile(file);
  }

  async function handleUploadAttachment(e: React.FormEvent) {
    e.preventDefault();
    if (!ticketId || !selectedFile) return;

    setIsUploadingFile(true);
    setError(null);
    try {
      const created = await attachmentsApi.upload(ticketId, selectedFile);
      setAttachments((prev) =>
        prev.some((item) => item.id === created.id) ? prev : [...prev, created],
      );
      setSelectedFile(null);
      setFileInputKey((k) => k + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to upload attachment.',
      );
    } finally {
      setIsUploadingFile(false);
    }
  }

  async function handleDownloadAttachment(item: TicketAttachment) {
    if (!ticketId) return;
    const fileName = getAttachmentName(item);
    setBusyAttachmentIds((prev) => ({ ...prev, [item.id]: true }));
    setError(null);
    try {
      await attachmentsApi.download(ticketId, item.id, fileName);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to download attachment.',
      );
    } finally {
      setBusyAttachmentIds((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  }

  async function handleDeleteAttachment(attachmentId: string) {
    if (!ticketId) return;
    setBusyAttachmentIds((prev) => ({ ...prev, [attachmentId]: true }));
    setError(null);
    try {
      await attachmentsApi.remove(ticketId, attachmentId);
      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to delete attachment.',
      );
    } finally {
      setBusyAttachmentIds((prev) => {
        const next = { ...prev };
        delete next[attachmentId];
        return next;
      });
    }
  }

  async function handleStatusChange(nextStatus: TicketStatus) {
    if (!ticket || nextStatus === ticket.status) return;
    setIsUpdatingTicket(true);
    setError(null);
    try {
      const updated = await ticketsApi.changeStatus(ticket.id, nextStatus);
      setTicket(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update ticket status.',
      );
    } finally {
      setIsUpdatingTicket(false);
    }
  }

  async function handleClaimTicket() {
    if (!ticket) return;
    setIsUpdatingTicket(true);
    setError(null);
    try {
      const updated = await ticketsApi.assign(ticket.id);
      setTicket(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to claim ticket.');
    } finally {
      setIsUpdatingTicket(false);
    }
  }

  async function handleDeleteTicket() {
    if (!ticket) return;
    setIsUpdatingTicket(true);
    setError(null);
    try {
      await ticketsApi.remove(ticket.id);
      router.replace('/dashboard/tickets');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete ticket.');
      setIsUpdatingTicket(false);
    }
  }

  async function handleAnalyzeTicket() {
    if (!ticketId) return;
    setIsAnalyzing(true);
    setAiNotice(null);
    setError(null);
    try {
      const result = await aiApi.analyzeTicket(ticketId);
      setAnalysis(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze ticket.');
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleApplyAnalysis() {
    if (!ticket || !analysis) return;

    const nextCategory =
      typeof analysis.category === 'string' &&
      VALID_CATEGORIES.includes(analysis.category as TicketCategory)
        ? (analysis.category as TicketCategory)
        : undefined;

    const nextPriority =
      typeof analysis.priority === 'string' &&
      VALID_PRIORITIES.includes(analysis.priority as TicketPriority)
        ? (analysis.priority as TicketPriority)
        : undefined;

    if (!nextCategory && !nextPriority) {
      setAiNotice('No matching category or priority fields to apply.');
      return;
    }

    setIsUpdatingTicket(true);
    setAiNotice(null);
    setError(null);
    try {
      const updated = await ticketsApi.update(ticket.id, {
        ...(nextCategory ? { category: nextCategory } : {}),
        ...(nextPriority ? { priority: nextPriority } : {}),
      });
      setTicket(updated);
      setAiNotice('Applied suggested category and priority to the ticket.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to apply AI recommendations.',
      );
    } finally {
      setIsUpdatingTicket(false);
    }
  }

  async function handleSuggestReply() {
    if (!ticketId) return;
    setIsSuggestingReply(true);
    setAiNotice(null);
    setError(null);
    try {
      const result = await aiApi.suggestReply(ticketId);
      const draftText = extractSuggestedReplyText(result);
      setSuggestedReply(draftText);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to generate suggested reply.',
      );
    } finally {
      setIsSuggestingReply(false);
    }
  }

  function handleInsertDraftIntoComment() {
    if (!suggestedReply) return;
    setBody((prev) =>
      prev.trim() ? `${prev.trim()}\n\n${suggestedReply}` : suggestedReply,
    );
    setAiNotice('Inserted AI draft into the reply box for review.');
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!ticketId || !body.trim()) return;
    setIsPostingComment(true);
    setError(null);
    setAiNotice(null);
    try {
      const created = await commentsApi.create(ticketId, {
        body: body.trim(),
        ...(isStaff ? { isInternal } : {}),
      });
      setComments((prev) =>
        prev.some((item) => item.id === created.id) ? prev : [...prev, created],
      );
      setBody('');
      setIsInternal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment.');
    } finally {
      setIsPostingComment(false);
    }
  }

  async function handleDeleteComment(commentId: string) {
    if (!ticketId) return;
    setError(null);
    try {
      await commentsApi.remove(ticketId, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to delete comment.',
      );
    }
  }

  if (isLoading) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
        Loading ticket...
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="space-y-4">
        <Link
          href="/dashboard/tickets"
          className="text-sm text-sky-400 hover:underline"
        >
          ← Back to Tickets
        </Link>
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200">
          {error ?? 'Ticket not found.'}
        </div>
      </div>
    );
  }

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/dashboard/tickets"
          className="text-sm text-sky-400 hover:underline"
        >
          ← Back to Tickets
        </Link>

        {user?.role === 'ADMIN' && (
          <button
            type="button"
            disabled={isUpdatingTicket}
            onClick={handleDeleteTicket}
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
          >
            Delete Ticket
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {aiNotice && (
        <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm text-sky-200">
          {aiNotice}
        </div>
      )}

      {/* Ticket Header & Body */}
      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-white">
                {ticket.subject}
              </h1>
              <span
                className={`rounded border px-2 py-0.5 text-xs ${STATUS_STYLES[ticket.status]}`}
              >
                {ticket.status.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Category:{' '}
              <span className="text-slate-200">
                {ticket.category.replace('_', ' ')}
              </span>
              {' · '}
              Priority:{' '}
              <span className="text-slate-200">{ticket.priority}</span>
              {' · '}
              Created: {new Date(ticket.createdAt).toLocaleString()}
            </p>
          </div>

          {isStaff && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isUpdatingTicket || ticket.assigneeId === user?.id}
                onClick={handleClaimTicket}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
              >
                {ticket.assigneeId === user?.id
                  ? 'Assigned to You'
                  : 'Claim Ticket'}
              </button>

              <select
                value={ticket.status}
                disabled={isUpdatingTicket}
                onChange={(e) =>
                  handleStatusChange(e.target.value as TicketStatus)
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none disabled:opacity-50"
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
          {ticket.description}
        </p>
      </div>

      {/* Attachments */}
      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <div>
          <h2 className="text-base font-semibold text-white">
            Attachments ({attachments.length})
          </h2>
          <p className="text-xs text-slate-400">
            PNG, JPEG, WebP, PDF, TXT, CSV, or JSON up to 5 MB.
          </p>
        </div>

        <form
          onSubmit={handleUploadAttachment}
          className="flex flex-wrap items-center gap-3"
        >
          <input
            key={fileInputKey}
            type="file"
            accept={ALLOWED_ATTACHMENT_EXTENSIONS}
            onChange={handleFileSelection}
            className="block max-w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border file:border-slate-700 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-200 hover:file:bg-slate-700"
          />

          <button
            type="submit"
            disabled={!selectedFile || isUploadingFile}
            className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-medium text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isUploadingFile ? 'Uploading...' : 'Upload File'}
          </button>
        </form>

        {attachments.length === 0 ? (
          <p className="text-sm text-slate-400">
            No files attached to this ticket yet.
          </p>
        ) : (
          <div className="space-y-2">
            {attachments.map((item) => {
              const name = getAttachmentName(item);
              const sizeLabel = formatFileSize(getAttachmentSize(item));
              const mime = getAttachmentMimeType(item);
              const isBusy = Boolean(busyAttachmentIds[item.id]);

              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">
                      {name}
                    </p>
                    <p className="text-xs text-slate-400">
                      {[mime, sizeLabel].filter(Boolean).join(' · ') || 'File'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDownloadAttachment(item)}
                      className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
                    >
                      {isBusy ? 'Working...' : 'Download'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDeleteAttachment(item.id)}
                      className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* AI Triage & Reply Assistant */}
      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">AI Triage</h2>
            <p className="text-xs text-slate-400">
              Classify category, priority, sentiment, and summary—or draft a reply for review.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={handleAnalyzeTicket}
              className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-medium text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              {isAnalyzing ? 'Analyzing...' : 'Analyze Ticket'}
            </button>

            {isStaff && (
              <button
                type="button"
                disabled={isSuggestingReply}
                onClick={handleSuggestReply}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
              >
                {isSuggestingReply ? 'Drafting...' : 'Suggest Reply'}
              </button>
            )}
          </div>
        </div>

        {analysis && (
          <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {analysis.category && (
                  <span className="rounded bg-slate-800 px-2.5 py-1 text-slate-200">
                    Suggested Category:{' '}
                    <strong className="text-sky-300">
                      {String(analysis.category)}
                    </strong>
                  </span>
                )}
                {analysis.priority && (
                  <span className="rounded bg-slate-800 px-2.5 py-1 text-slate-200">
                    Suggested Priority:{' '}
                    <strong className="text-amber-300">
                      {String(analysis.priority)}
                    </strong>
                  </span>
                )}
                {analysis.sentiment && (
                  <span className="rounded bg-slate-800 px-2.5 py-1 text-slate-200">
                    Sentiment:{' '}
                    <strong className="text-emerald-300">
                      {String(analysis.sentiment)}
                    </strong>
                  </span>
                )}
              </div>

              {isStaff && (
                <button
                  type="button"
                  disabled={isUpdatingTicket}
                  onClick={handleApplyAnalysis}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
                >
                  Apply to Ticket
                </button>
              )}
            </div>

            {analysis.summary && (
              <p className="text-sm leading-relaxed text-slate-300">
                <span className="font-medium text-white">Summary: </span>
                {String(analysis.summary)}
              </p>
            )}
          </div>
        )}

        {suggestedReply && (
          <div className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-amber-300">
                Draft Reply (Review before sending)
              </span>
              <button
                type="button"
                onClick={handleInsertDraftIntoComment}
                className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-medium text-slate-950 transition hover:bg-amber-300"
              >
                Use in Reply Box
              </button>
            </div>
            <p className="whitespace-pre-wrap text-sm text-slate-200">
              {suggestedReply}
            </p>
          </div>
        )}
      </div>

      {/* Comments Thread */}
      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-base font-semibold text-white">
          Comments ({comments.length})
        </h2>

        {comments.length === 0 ? (
          <p className="text-sm text-slate-400">
            No comments yet. Start the conversation below.
          </p>
        ) : (
          <div className="space-y-3">
            {comments.map((comment) => {
              const canDelete =
                user?.role === 'ADMIN' || comment.authorId === user?.id;

              return (
                <div
                  key={comment.id}
                  className={`rounded-lg border p-4 ${
                    comment.isInternal
                      ? 'border-amber-500/40 bg-amber-500/10'
                      : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-200">
                        {comment.authorName ||
                          comment.authorEmail ||
                          comment.authorId}
                      </span>
                      {comment.authorRole && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                          {comment.authorRole}
                        </span>
                      )}
                      {comment.isInternal && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-medium text-amber-300">
                          Internal Note
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-slate-500">
                        {new Date(comment.createdAt).toLocaleString()}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(comment.id)}
                          className="text-rose-400 hover:underline"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="whitespace-pre-wrap text-sm text-slate-200">
                    {comment.body}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        <form onSubmit={handleAddComment} className="space-y-3 pt-2">
          <textarea
            required
            minLength={1}
            maxLength={2000}
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write a reply..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            {isStaff ? (
              <label className="flex items-center gap-2 text-xs text-amber-300">
                <input
                  type="checkbox"
                  checked={isInternal}
                  onChange={(e) => setIsInternal(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                Internal staff-only note
              </label>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={isPostingComment || !body.trim()}
              className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              {isPostingComment ? 'Posting...' : 'Post Comment'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}