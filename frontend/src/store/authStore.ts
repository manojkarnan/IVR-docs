"use client";
import { create } from "zustand";
import { User } from "@/lib/types";

interface AuthState {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isInitialized: boolean;
  setAuth: (user: User, access: string, refresh: string) => void;
  setUser: (user: User) => void;
  clearAuth: () => void;
  initFromStorage: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isInitialized: false,

  setAuth: (user, access, refresh) => {
    sessionStorage.setItem("access_token", access);
    sessionStorage.setItem("refresh_token", refresh);
    sessionStorage.setItem("user", JSON.stringify(user));
    set({ user, accessToken: access, isAuthenticated: true, isInitialized: true });
  },

  setUser: (user) => {
    sessionStorage.setItem("user", JSON.stringify(user));
    set({ user });
  },

  clearAuth: () => {
    sessionStorage.removeItem("access_token");
    sessionStorage.removeItem("refresh_token");
    sessionStorage.removeItem("user");
    set({ user: null, accessToken: null, isAuthenticated: false, isInitialized: true });
  },

  initFromStorage: () => {
    if (typeof window === "undefined") return;
    const token = sessionStorage.getItem("access_token");
    const userStr = sessionStorage.getItem("user");
    if (token && userStr) {
      try {
        const user = JSON.parse(userStr) as User;
        set({ user, accessToken: token, isAuthenticated: true, isInitialized: true });
        return;
      } catch {
        sessionStorage.removeItem("access_token");
        sessionStorage.removeItem("refresh_token");
        sessionStorage.removeItem("user");
      }
    }
    set({ isInitialized: true });
  },
}));
