import { ApiError, apiClient } from '@/lib/api-client';

export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
] as const;

export const ALLOWED_ATTACHMENT_EXTENSIONS =
  '.png,.jpg,.jpeg,.webp,.pdf,.txt,.csv,.json';

export interface TicketAttachment {
  id: string;
  ticketId: string;
  originalName?: string;
  filename?: string;
  fileName?: string;
  name?: string;
  mimeType?: string;
  mimetype?: string;
  size?: number;
  fileSize?: number;
  createdAt?: string;
  uploadedAt?: string;
  [key: string]: unknown;
}

export function getAttachmentName(item: TicketAttachment): string {
  return (
    item.originalName ||
    item.fileName ||
    item.filename ||
    item.name ||
    `Attachment ${item.id}`
  );
}

export function getAttachmentSize(item: TicketAttachment): number | null {
  if (typeof item.size === 'number') return item.size;
  if (typeof item.fileSize === 'number') return item.fileSize;
  return null;
}

export function getAttachmentMimeType(item: TicketAttachment): string {
  return item.mimeType || item.mimetype || '';
}

export function formatFileSize(bytes: number | null): string {
  if (bytes === null || Number.isNaN(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function normalizeAttachmentsList(
  res:
    | TicketAttachment[]
    | { items?: TicketAttachment[]; data?: TicketAttachment[]; attachments?: TicketAttachment[] },
): TicketAttachment[] {
  if (Array.isArray(res)) return res;
  return res.items ?? res.data ?? res.attachments ?? [];
}

function getApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '') ||
    'http://localhost:3000'
  );
}

function getAuthToken(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const keys = [
    'smartdesk_access_token',
    'accessToken',
    'smartdesk_token',
    'token',
  ];
  for (const key of keys) {
    const val = window.localStorage.getItem(key);
    if (val && val.trim()) return val.trim();
  }
  return undefined;
}

export const attachmentsApi = {
  list(ticketId: string) {
    return apiClient.get<
      | TicketAttachment[]
      | { items?: TicketAttachment[]; data?: TicketAttachment[]; attachments?: TicketAttachment[] }
    >(`/tickets/${ticketId}/attachments`);
  },

  upload(ticketId: string, file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient.post<TicketAttachment>(
      `/tickets/${ticketId}/attachments`,
      formData,
    );
  },

  async download(
    ticketId: string,
    attachmentId: string,
    fallbackName: string,
  ): Promise<void> {
    const url = `${getApiBaseUrl()}/tickets/${ticketId}/attachments/${attachmentId}/download`;
    const headers = new Headers();
    const token = getAuthToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const response = await fetch(url, { method: 'GET', headers });
    if (!response.ok) {
      let message = `Download failed with status ${response.status}`;
      try {
        const errJson = (await response.json()) as { message?: string };
        if (errJson?.message) message = errJson.message;
      } catch {
        // Ignore non-JSON error body
      }
      throw new ApiError(message, response.status);
    }

    const blob = await response.blob();
    const objectUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(objectUrl);
  },

  remove(ticketId: string, attachmentId: string) {
    return apiClient.delete<{ deleted?: boolean; id?: string }>(
      `/tickets/${ticketId}/attachments/${attachmentId}`,
    );
  },
};