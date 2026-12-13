import { apiClient } from '@/lib/api-client';
export type UserRole = 'CUSTOMER' | 'AGENT' | 'ADMIN';

export interface AdminUserRecord {
  id: string;
  email?: string;
  name?: string;
  role: UserRole;
  createdAt?: string;
  [key: string]: unknown;
}

export interface AdminStatsResponse {
  users?: number | Record<string, unknown>;
  tickets?: number | Record<string, unknown>;
  comments?: number | Record<string, unknown>;
  notifications?: number | Record<string, unknown>;
  queue?: Record<string, unknown>;
  [key: string]: unknown;
}

export type QueueJobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface QueueJobItem {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  status: QueueJobStatus;
  attempts: number;
  maxAttempts: number;
  error: string | null;
  createdAt: string;
  processedAt: string | null;
}

export function normalizeUsersList(
  res: AdminUserRecord[] | { items?: AdminUserRecord[]; data?: AdminUserRecord[]; users?: AdminUserRecord[] },
): AdminUserRecord[] {
  if (Array.isArray(res)) return res;
  return res.items ?? res.data ?? res.users ?? [];
}

export function normalizeQueueJobsList(
  res: QueueJobItem[] | { items?: QueueJobItem[]; data?: QueueJobItem[]; jobs?: QueueJobItem[] },
): QueueJobItem[] {
  if (Array.isArray(res)) return res;
  return res.items ?? res.data ?? res.jobs ?? [];
}

export const adminApi = {
  listUsers() {
    return apiClient.get<
      AdminUserRecord[] | { items?: AdminUserRecord[]; data?: AdminUserRecord[]; users?: AdminUserRecord[] }
    >('/users');
  },

  updateUserRole(id: string, role: UserRole) {
    return apiClient.patch<AdminUserRecord>(`/users/${id}/role`, { role });
  },

  getStats() {
    return apiClient.get<AdminStatsResponse>('/stats');
  },

  listQueueJobs(limit = 50) {
    return apiClient.get<
      QueueJobItem[] | { items?: QueueJobItem[]; data?: QueueJobItem[]; jobs?: QueueJobItem[] }
    >(`/ops/queue/jobs?limit=${limit}`);
  },

  getQueueJob(id: string) {
    return apiClient.get<QueueJobItem | { found: boolean; id: string }>(
      `/ops/queue/jobs/${id}`,
    );
  },
};