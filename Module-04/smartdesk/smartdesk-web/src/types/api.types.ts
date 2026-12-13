export type UserRole = 'CUSTOMER' | 'AGENT' | 'ADMIN';

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  role: UserRole;
}

export interface LoginResponse {
  accessToken: string;
  user?: AuthUser;
}

export interface Ticket {
  id: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  createdAt: string;
  updatedAt?: string;
}

export interface CreateTicketDto {
  title: string;
  description: string;
  priority?: TicketPriority;
}

export interface TicketComment {
  id: string;
  ticketId: string;
  body: string;
  authorId?: string;
  createdAt: string;
}

export interface AttachmentRecord {
  id: string;
  ticketId: string;
  uploaderId: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  size: number;
  storagePath: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface AdminStats {
  users: {
    total: number;
    byRole: Record<string, number>;
  };
  tickets: {
    total: number;
    byStatus: Record<string, number>;
  };
}

export interface ApiErrorPayload {
  statusCode: number;
  message: string | string[];
  error?: string;
  path?: string;
  timestamp?: string;
  requestId?: string;
}