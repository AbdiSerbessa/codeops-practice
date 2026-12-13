import type { ApiErrorPayload } from '@/types/api.types';

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'
).replace(/\/+$/, '');

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly error?: string;
  public readonly payload?: ApiErrorPayload;

  constructor(
    statusCode: number,
    message: string,
    error?: string,
    payload?: ApiErrorPayload,
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.error = error;
    this.payload = payload;
  }
}

export interface RequestOptions extends Omit<RequestInit, 'body' | 'headers'> {
  token?: string | null;
  body?: unknown;
  headers?: Record<string, string>;
}

export async function apiFetch<TResponse>(
  path: string,
  options: RequestOptions = {},
): Promise<TResponse> {
  const { token, body, headers = {}, ...rest } = options;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const isFormData =
    typeof FormData !== 'undefined' && body instanceof FormData;

  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...headers,
  };

  if (!isFormData && body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    ...rest,
    headers: requestHeaders,
    body: isFormData
      ? body
      : body !== undefined
        ? JSON.stringify(body)
        : undefined,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    const payload = (data && typeof data === 'object'
      ? data
      : undefined) as ApiErrorPayload | undefined;

    const rawMessage = payload?.message;
    const message = Array.isArray(rawMessage)
      ? rawMessage.join(', ')
      : typeof rawMessage === 'string'
        ? rawMessage
        : typeof data === 'string' && data.trim()
          ? data
          : response.statusText || `Request failed (${response.status})`;

    throw new ApiError(response.status, message, payload?.error, payload);
  }

  return data as TResponse;
}