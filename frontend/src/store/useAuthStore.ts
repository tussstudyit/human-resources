import { create } from 'zustand';
import axios from 'axios';
import { api } from '@/lib/api';

export type Role = 'HR' | 'EMPLOYEE' | 'MANAGER';

export interface Department {
  id: string;
  name: string;
  description?: string;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  departmentId?: string | null;
  department?: Department | null;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (data: {
    email: string;
    password: string;
    fullName: string;
    role?: Role;
    departmentId?: string;
  }) => Promise<{ pendingApproval: boolean; message: string }>;
  logout: () => void;
  initAuth: () => Promise<void>;
  clearError: () => void;
}

const getInitialUser = (): User | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const getInitialToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('token');
};

export const useAuthStore = create<AuthState>((set) => ({
  user: getInitialUser(),
  token: getInitialToken(),
  isAuthenticated: typeof window !== 'undefined' ? Boolean(getInitialToken()) : false,
  isLoading: false,
  isInitialized: false,
  error: null,

  clearError: () => set({ error: null }),

  initAuth: async () => {
    if (typeof window === 'undefined') return;
    const token = localStorage.getItem('token');
    if (!token) {
      localStorage.removeItem('user');
      set({
        isLoading: false,
        isInitialized: true,
        isAuthenticated: false,
        user: null,
        token: null,
      });
      return;
    }

    set({ isLoading: true });
    try {
      const res = await api.get('/auth/me');
      localStorage.setItem('user', JSON.stringify(res.data));
      set({
        user: res.data,
        token,
        isAuthenticated: true,
        isInitialized: true,
        isLoading: false,
        error: null,
      });
    } catch (err: any) {
      // Chỉ xóa token nếu thực sự lỗi 401 (Token sai/hết hạn)
      if (err?.response?.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isInitialized: true,
          isLoading: false,
        });
      } else {
        set({
          isInitialized: true,
          isLoading: false,
        });
      }
    }
  },

  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const res = await api.post('/auth/login', { email, password });
      const { user, accessToken } = res.data;
      localStorage.setItem('token', accessToken);
      localStorage.setItem('user', JSON.stringify(user));
      set({
        user,
        token: accessToken,
        isAuthenticated: true,
        isInitialized: true,
        isLoading: false,
        error: null,
      });
    } catch (err: unknown) {
      let message = 'Đăng nhập không thành công';
      if (axios.isAxiosError(err)) {
        message = err.response?.data?.message || err.message || message;
      }
      set({
        isLoading: false,
        error: Array.isArray(message) ? message.join(', ') : message,
      });
      throw err;
    }
  },

  register: async (data) => {
    set({ isLoading: true, error: null });
    try {
      const res = await api.post('/auth/register', data);
      const { user, accessToken, pendingApproval, message } = res.data;
      if (pendingApproval || !accessToken) {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
        }
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isInitialized: true,
          isLoading: false,
          error: null,
        });
        return {
          pendingApproval: true,
          message:
            message ||
            'Đăng ký thành công! Tài khoản đang chờ Bộ phận HR phê duyệt.',
        };
      }
      localStorage.setItem('token', accessToken);
      localStorage.setItem('user', JSON.stringify(user));
      set({
        user,
        token: accessToken,
        isAuthenticated: true,
        isInitialized: true,
        isLoading: false,
        error: null,
      });
      return {
        pendingApproval: false,
        message: message || 'Đăng ký tài khoản thành công',
      };
    } catch (err: unknown) {
      let message = 'Đăng ký không thành công';
      if (axios.isAxiosError(err)) {
        message = err.response?.data?.message || err.message || message;
      }
      set({
        isLoading: false,
        error: Array.isArray(message) ? message.join(', ') : message,
      });
      throw err;
    }
  },

  logout: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    }
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      isInitialized: true,
      error: null,
    });
  },
}));
