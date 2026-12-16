"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import api from "@/lib/api";
import { ShieldCheck } from "lucide-react";

/**
 * Guards a page so only admin-role users can access it.
 * Redirects non-admins to /dashboard after auth check.
 */
export default function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isInitialized, initFromStorage, setUser } = useAuthStore();
  const router = useRouter();
  const [checkingRole, setCheckingRole] = useState(false);

  useEffect(() => {
    initFromStorage();
  }, [initFromStorage]);

  useEffect(() => {
    if (!isInitialized) return;
    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }

    if (user?.role === "admin") {
      return;
    }

    // Verify against backend /auth/me in case the user was promoted
    setCheckingRole(true);
    api
      .get("/auth/me")
      .then((res) => {
        if (res.data?.role === "admin") {
          setUser(res.data);
          setCheckingRole(false);
        } else {
          router.replace("/dashboard");
        }
      })
      .catch(() => {
        router.replace("/dashboard");
      });
  }, [isInitialized, isAuthenticated, user, router, setUser]);

  // Loading state
  if (!isInitialized || !isAuthenticated || checkingRole) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Not admin
  if (user?.role !== "admin") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="w-14 h-14 rounded-[12px] bg-destructive/10 text-destructive flex items-center justify-center mx-auto mb-4">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-semibold text-foreground">Access Denied</h2>
          <p className="text-sm text-muted-foreground mt-1">Admin privileges required.</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
