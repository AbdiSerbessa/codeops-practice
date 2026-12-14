'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ApiError } from '@/lib/api-client';
import {
  authApi,
  type LoginDto,
  type RegisterDto,
} from '@/lib/endpoints/auth.api';
import type { AuthUser, UserRole } from '@/types/api.types';

const ACCESS_TOKEN_KEY = 'smartdesk_access_token';
const REFRESH_TOKEN_KEY = 'smartdesk_refresh_token';
const USER_STORAGE_KEY = 'smartdesk_user';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginDto) => Promise<void>;
  register: (payload: RegisterDto) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function decodeJwtFallback(token: string): AuthUser | null {
  try {
    const payloadSegment = token.split('.')[1];
    if (!payloadSegment) return null;

    const base64 = payloadSegment.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(base64)) as {
      sub?: string;
      id?: string;
      email?: string;
      name?: string;
      role?: UserRole;
    };

    const id = decoded.sub || decoded.id;
    if (!id || !decoded.email || !decoded.role) return null;

    return {
      id,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(() => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const persistSession = useCallback(
    async (accessToken: string, refreshToken?: string, initialUser?: AuthUser) => {
      localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
      if (refreshToken) {
        localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
      }

      let resolvedUser = initialUser ?? null;
      if (!resolvedUser) {
        try {
          resolvedUser = await authApi.getProfile(accessToken);
        } catch {
          resolvedUser = decodeJwtFallback(accessToken);
        }
      }

      if (!resolvedUser) {
        clearSession();
        throw new Error('Unable to resolve authenticated user profile.');
      }

      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(resolvedUser));
      setToken(accessToken);
      setUser(resolvedUser);
    },
    [clearSession],
  );

  useEffect(() => {
    let active = true;

    async function hydrateAuth() {
      const savedAccess = localStorage.getItem(ACCESS_TOKEN_KEY);
      const savedRefresh = localStorage.getItem(REFRESH_TOKEN_KEY);

      if (!savedAccess && !savedRefresh) {
        if (active) setIsLoading(false);
        return;
      }

      try {
        if (savedAccess) {
          const profile = await authApi.getProfile(savedAccess);
          if (!active) return;
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(profile));
          setToken(savedAccess);
          setUser(profile);
          setIsLoading(false);
          return;
        }
      } catch (err) {
        if (!(err instanceof ApiError) || err.statusCode !== 401 || !savedRefresh) {
          if (active) {
            clearSession();
            setIsLoading(false);
          }
          return;
        }
      }

      if (savedRefresh) {
        try {
          const refreshed = await authApi.refresh({ refreshToken: savedRefresh });
          if (!active) return;
          await persistSession(
            refreshed.accessToken,
            refreshed.refreshToken ?? savedRefresh,
            refreshed.user,
          );
        } catch {
          if (active) clearSession();
        }
      }

      if (active) setIsLoading(false);
    }

    void hydrateAuth();

    return () => {
      active = false;
    };
  }, [clearSession, persistSession]);

  const login = useCallback(
    async (credentials: LoginDto) => {
      const response = await authApi.login(credentials);
      await persistSession(
        response.accessToken,
        response.refreshToken,
        response.user,
      );
    },
    [persistSession],
  );

  const register = useCallback(
    async (payload: RegisterDto) => {
      const response = await authApi.register(payload);
      await persistSession(
        response.accessToken,
        response.refreshToken,
        response.user,
      );
    },
    [persistSession],
  );

  const logout = useCallback(async () => {
    const savedRefresh = localStorage.getItem(REFRESH_TOKEN_KEY);
    const currentAccess = token;

    clearSession();

    if (savedRefresh) {
      await authApi
        .logout({ refreshToken: savedRefresh }, currentAccess)
        .catch(() => {});
    }
  }, [clearSession, token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      isLoading,
      login,
      register,
      logout,
    }),
    [user, token, isLoading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}