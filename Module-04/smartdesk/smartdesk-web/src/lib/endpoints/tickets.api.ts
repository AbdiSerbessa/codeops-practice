import { apiClient } from '@/lib/api-client';

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type TicketCategory =
  | 'BILLING'
  | 'TECHNICAL'
  | 'ACCOUNT'
  | 'FEATURE_REQUEST'
  | 'OTHER';

export interface Ticket {
  id: string;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: TicketCategory;
  customerId: string;
  assigneeId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTicketInput {
  subject: string;
  description: string;
  priority?: TicketPriority;
  category?: TicketCategory;
}

export interface UpdateTicketInput {
  subject?: string;
  description?: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  category?: TicketCategory;
  assigneeId?: string | null;
}

export interface TicketQueryParams {
  page?: number;
  limit?: number;
  status?: TicketStatus;
  priority?: TicketPriority;
  category?: TicketCategory;
  assigneeId?: string;
  search?: string;
  sortBy?: 'createdAt' | 'priority';
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedTicketsResponse {
  items?: Ticket[];
  data?: Ticket[];
  meta?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  total?: number;
  page?: number;
  limit?: number;
}

function buildQueryString(params?: TicketQueryParams): string {
  if (!params) return '';
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      searchParams.set(key, String(value));
    }
  });
  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}

export const ticketsApi = {
  list(params?: TicketQueryParams) {
    return apiClient.get<PaginatedTicketsResponse | Ticket[]>(
      `/tickets${buildQueryString(params)}`,
    );
  },

  getById(id: string) {
    return apiClient.get<Ticket>(`/tickets/${id}`);
  },

  create(payload: CreateTicketInput) {
    return apiClient.post<Ticket>('/tickets', payload);
  },

  update(id: string, payload: UpdateTicketInput) {
    return apiClient.patch<Ticket>(`/tickets/${id}`, payload);
  },

  assign(id: string, assigneeId?: string) {
    return apiClient.patch<Ticket>(`/tickets/${id}/assign`, { assigneeId });
  },

  changeStatus(id: string, status: TicketStatus) {
    return apiClient.patch<Ticket>(`/tickets/${id}/status`, { status });
  },

  remove(id: string) {
    return apiClient.delete<void>(`/tickets/${id}`);
  },
};