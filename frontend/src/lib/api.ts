import axios from "axios";

const API_BASE = "/api/v1";

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

let refreshPromise: Promise<void> | null = null;

async function refreshSessionCookies(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const csrf = readCookie("leadflow_csrf_token");
      await axios.post(
        `${API_BASE}/auth/refresh`,
        {},
        {
          timeout: 8000,
          withCredentials: true,
          headers: csrf ? { "X-CSRF-Token": csrf } : undefined,
        }
      );
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

// Attach double-submit CSRF token to state-changing requests authenticated via HttpOnly cookies
api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const method = (config.method || "get").toUpperCase();
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      const csrf = readCookie("leadflow_csrf_token");
      if (csrf) {
        config.headers = config.headers || {};
        config.headers["X-CSRF-Token"] = csrf;
      }
    }
  }
  return config;
});

// On 401 -> try rotating HttpOnly refresh cookie (except auth routes), else redirect to login
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const isAuthRoute =
      original?.url?.includes("/auth/login") ||
      original?.url?.includes("/auth/admin-login") ||
      original?.url?.includes("/auth/register") ||
      original?.url?.includes("/auth/refresh") ||
      original?.url?.includes("/auth/me") ||
      original?.url?.includes("/section-access/verify-pin") ||
      original?.url?.includes("/section-access/change-pin") ||
      original?.url?.includes("/section-access/module-pin") ||
      original?.url?.includes("/section-access/check");

    if (error.response?.status === 401 && original && !original._retry && !isAuthRoute) {
      original._retry = true;
      try {
        await refreshSessionCookies();
        return api(original);
      } catch (refreshErr: unknown) {
        const status = (refreshErr as { response?: { status?: number } })?.response?.status;
        if (status === 401 || status === 403) {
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
