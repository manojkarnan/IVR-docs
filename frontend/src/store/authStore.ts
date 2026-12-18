"use client";
import { create } from "zustand";
import api from "@/lib/api";
import { User } from "@/lib/types";

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isInitialized: boolean;
  isChecking: boolean;
  authError: string | null;
  setAuth: (user: User, access?: string, refresh?: string) => void;
  setUser: (user: User) => void;
  clearAuth: () => void;
  initFromStorage: (force?: boolean) => Promise<void>;
}

const SESSION_TIMEOUT_MS = 8000;
let activeInitPromise: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isInitialized: false,
  isChecking: false,
  authError: null,

  // Security: JWTs are kept exclusively in HttpOnly cookies issued by the server, never Web Storage.
  setAuth: (user) => {
    set({
      user,
      isAuthenticated: true,
      isInitialized: true,
      isChecking: false,
      authError: null,
    });
  },

  setUser: (user) => {
    set({ user });
  },

  clearAuth: () => {
    set({
      user: null,
      isAuthenticated: false,
      isInitialized: true,
      isChecking: false,
      authError: null,
    });
  },

  initFromStorage: async (force = false) => {
    if (typeof window === "undefined") return;
    const state = get();
    if (!force && state.isInitialized && state.isAuthenticated) return;
    if (activeInitPromise && !force) return activeInitPromise;

    set({ isChecking: true, authError: null });
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), SESSION_TIMEOUT_MS);

    activeInitPromise = (async () => {
      try {
        const res = await api.get<User>("/auth/me", {
          signal: controller.signal,
          timeout: SESSION_TIMEOUT_MS,
        });
        set({
          user: res.data,
          isAuthenticated: true,
          isInitialized: true,
          isChecking: false,
          authError: null,
        });
      } catch (err: unknown) {
        const e = err as {
          code?: string;
          name?: string;
          response?: { status?: number };
        };
        const status = e?.response?.status;

        if (status === 401) {
          // Attempt cookie refresh once before declaring logged out
          try {
            await api.post("/auth/refresh", {}, { timeout: SESSION_TIMEOUT_MS });
            const retryMe = await api.get<User>("/auth/me", {
              timeout: SESSION_TIMEOUT_MS,
            });
            set({
              user: retryMe.data,
              isAuthenticated: true,
              isInitialized: true,
              isChecking: false,
              authError: null,
            });
            return;
          } catch {
            set({
              user: null,
              isAuthenticated: false,
              isInitialized: true,
              isChecking: false,
              authError: null,
            });
            return;
          }
        }

        const isTimeout = e?.name === "CanceledError" || e?.name === "AbortError" || e?.code === "ECONNABORTED";
        set({
          user: null,
          isAuthenticated: false,
          isInitialized: true,
          isChecking: false,
          authError: isTimeout
            ? "Session verification timed out after 8 seconds. Please check your connection and try again."
            : "Unable to verify your session right now. Please retry.",
        });
      } finally {
        window.clearTimeout(timer);
        activeInitPromise = null;
      }
    })();

    return activeInitPromise;
  },
}));
