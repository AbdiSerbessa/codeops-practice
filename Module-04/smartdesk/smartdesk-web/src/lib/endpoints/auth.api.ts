import { apiClient } from '@/lib/api-client';
import type { AuthUser } from '@/types/api.types';

export interface LoginDto {
  email: string;
  password: string;
}

export interface RegisterDto {
  email: string;
  password: string;
  name?: string;
}

export interface RefreshTokenDto {
  refreshToken: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken?: string;
  user?: AuthUser;
}

export const authApi = {
  login(credentials: LoginDto): Promise<AuthResponse> {
    return apiClient.post<AuthResponse>('/auth/login', credentials);
  },

  register(payload: RegisterDto): Promise<AuthResponse> {
    return apiClient.post<AuthResponse>('/auth/register', payload);
  },

  refresh(payload: RefreshTokenDto): Promise<AuthResponse> {
    return apiClient.post<AuthResponse>('/auth/refresh', payload);
  },

  logout(payload: RefreshTokenDto, token?: string | null): Promise<void> {
    return apiClient.post<void>('/auth/logout', payload, {
      token: token ?? undefined,
    });
  },

  getProfile(token: string): Promise<AuthUser> {
    return apiClient.get<AuthUser>('/auth/me', { token });
  },
};