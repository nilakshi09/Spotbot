"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { setAccessToken, clearTokens } from '@/lib/auth';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  orgId: string;
  plan: string;
  hasGoogleAuth?: boolean;
  avatarUrl?: string;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginWithTokens: (accessToken: string, refreshToken: string) => Promise<void>;
  signup: (email: string, password: string, name: string) => Promise<void>;
  logout: () => Promise<void>;
}

const GOOGLE_SUCCESS_PATH = '/auth/google/success';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    async function initAuth() {
      // This page signs in with the tokens in its URL. Restoring the old session
      // at the same time could finish later and bring the previous user back.
      if (window.location.pathname === GOOGLE_SUCCESS_PATH) {
        setIsLoading(false);
        return;
      }
      try {
        const { accessToken } = await apiClient.post<{ accessToken: string }>('/api/auth/refresh');
        setAccessToken(accessToken);
        
        // Decode user from JWT (naive decoding for frontend context)
        const payloadStr = accessToken.split('.')[1];
        const decoded = JSON.parse(atob(payloadStr));
        // Fetch full user profile
        const userProfile = await apiClient.get<User>('/api/users/me');
        setUser({
          id: decoded.sub,
          email: decoded.email,
          name: decoded.name || userProfile.name || 'User',
          role: decoded.role,
          orgId: decoded.orgId,
          plan: decoded.plan,
          hasGoogleAuth: userProfile.hasGoogleAuth,
          avatarUrl: userProfile.avatarUrl,
        });
      } catch {
        clearTokens();
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    }
    
    initAuth();
  }, []);

  const login = async (email: string, password: string) => {
    const data = await apiClient.post<{ accessToken: string, user: User }>('/api/auth/login', { email, password });
    setAccessToken(data.accessToken);
    queryClient.clear(); // drop data loaded for a previous user
    setUser(data.user);
    router.push('/dashboard');
  };

  const loginWithTokens = async (googleAccessToken: string, refreshToken: string) => {
    // Google sign-in hands us the refresh token in the URL. Exchange it once so
    // the backend stores it as a first-party cookie (keeps the user signed in
    // across reloads) and returns a fresh access token.
    let accessToken = googleAccessToken;
    try {
      const data = await apiClient.post<{ accessToken: string }>('/api/auth/refresh', { refreshToken });
      accessToken = data.accessToken;
    } catch {
      // Still signed in for this tab; only reload persistence is lost
    }
    setAccessToken(accessToken);
    queryClient.clear(); // drop data loaded for a previous user

    const userProfile = await apiClient.get<User>('/api/users/me');
    const payloadStr = accessToken.split('.')[1];
    const decoded = JSON.parse(atob(payloadStr));
    
    setUser({
      id: decoded.sub,
      email: decoded.email,
      name: decoded.name || userProfile.name || 'User',
      role: decoded.role,
      orgId: decoded.orgId,
      plan: decoded.plan,
      hasGoogleAuth: userProfile.hasGoogleAuth,
      avatarUrl: userProfile.avatarUrl,
    });
  };

  const signup = async (email: string, password: string, name: string) => {
    const data = await apiClient.post<{ accessToken: string, user: User }>('/api/auth/signup', { email, password, name });
    setAccessToken(data.accessToken);
    queryClient.clear(); // drop data loaded for a previous user
    setUser(data.user);
    router.push('/dashboard');
  };

  const logout = async () => {
    try {
      await apiClient.post('/api/auth/logout');
    } catch {
      // ignore
    }
    clearTokens();
    queryClient.clear(); // the next user must not see this one's data
    setUser(null);
    router.push('/login');
  };

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, isLoading, login, loginWithTokens, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
