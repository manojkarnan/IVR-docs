import axios from "axios";

const API_BASE = "/api/v1";

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refresh_token = sessionStorage.getItem("refresh_token");
      if (!refresh_token || refresh_token === "undefined" || refresh_token === "null") {
        throw new Error("No refresh token");
      }
      const { data } = await axios.post(
        `${API_BASE}/auth/refresh`,
        { refresh_token },
        { timeout: 10000 }
      );
      sessionStorage.setItem("access_token", data.access_token);
      if (data.refresh_token) {
        sessionStorage.setItem("refresh_token", data.refresh_token);
      }
      return data.access_token as string;
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

// Attach access token to every request (per-tab via sessionStorage)
api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = sessionStorage.getItem("access_token");
    if (token && token !== "undefined" && token !== "null") {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// On 401 → try refresh (except for login/auth routes), else redirect to login
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const isAuthRoute =
      original?.url?.includes("/auth/login") ||
      original?.url?.includes("/auth/admin-login") ||
      original?.url?.includes("/auth/register") ||
      original?.url?.includes("/auth/refresh") ||
      original?.url?.includes("/section-access/verify-pin") ||
      original?.url?.includes("/section-access/change-pin") ||
      original?.url?.includes("/section-access/module-pin") ||
      original?.url?.includes("/section-access/check");

    if (error.response?.status === 401 && original && !original._retry && !isAuthRoute) {
      original._retry = true;
      try {
        const newAccessToken = await refreshAccessToken();
        original.headers = original.headers || {};
        original.headers.Authorization = `Bearer ${newAccessToken}`;
        return api(original);
      } catch (refreshErr: unknown) {
        const status = (refreshErr as { response?: { status?: number } })?.response?.status;
        const isMissingToken =
          refreshErr instanceof Error && refreshErr.message === "No refresh token";

        // Only clear session and redirect to /login if the refresh token is missing or rejected (401/403).
        // Do NOT log the user out on transient network/timeout/5xx errors.
        if (isMissingToken || status === 401 || status === 403) {
          sessionStorage.removeItem("access_token");
          sessionStorage.removeItem("refresh_token");
          sessionStorage.removeItem("user");
          if (typeof window !== "undefined" && window.location.pathname !== "/login") {
            if (
              window.location.pathname === "/petty-cash" ||
              window.location.pathname.startsWith("/petty-cash/")
            ) {
              window.location.href = "/login?expand=petty_cash";
            } else {
              const nextPath = window.location.pathname + window.location.search;
              window.location.href = `/login?next=${encodeURIComponent(nextPath)}`;
            }
          }
        }
        return Promise.reject(refreshErr);
      }
    }
    return Promise.reject(error);
  }
);

export default api;
