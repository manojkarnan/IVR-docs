"use client";
import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { AlertCircle, RefreshCw } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { Button } from "@/components/ui/button";

function AuthSkeleton() {
  return (
    <div
      className="flex flex-col lg:flex-row min-h-[100dvh] bg-background"
      aria-busy="true"
      aria-label="Loading workspace"
    >
      <div className="hidden lg:flex w-64 shrink-0 border-r border-border p-4 flex-col gap-4 bg-card/50">
        <div className="h-8 w-36 rounded-md bg-muted animate-pulse" />
        <div className="space-y-2 pt-2">
          <div className="h-9 rounded-lg bg-muted animate-pulse" />
          <div className="h-9 rounded-lg bg-muted animate-pulse" />
          <div className="h-9 rounded-lg bg-muted animate-pulse" />
          <div className="h-9 rounded-lg bg-muted animate-pulse" />
        </div>
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="h-14 border-b border-border px-4 sm:px-6 flex items-center gap-3">
          <div className="h-8 w-8 rounded-md bg-muted animate-pulse" />
          <div className="h-5 w-40 rounded bg-muted animate-pulse" />
        </div>
        <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full space-y-6">
          <div className="h-44 rounded-xl border border-border bg-card/70 animate-pulse" />
          <div className="h-36 rounded-xl border border-border bg-card/70 animate-pulse" />
          <div className="h-52 rounded-xl border border-border bg-card/70 animate-pulse" />
        </div>
      </div>
    </div>
  );
}

export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isInitialized, isChecking, authError, initFromStorage } = useAuthStore();

  useEffect(() => {
    void initFromStorage();
  }, [initFromStorage]);

  useEffect(() => {
    if (isInitialized && !isChecking && !isAuthenticated && !authError) {
      const search = typeof window !== "undefined" ? window.location.search : "";
      const nextTarget = `${pathname || "/"}${search}`;
      router.replace(`/login?next=${encodeURIComponent(nextTarget)}`);
    }
  }, [isInitialized, isChecking, isAuthenticated, authError, router, pathname]);

  if (authError) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-border bg-card p-6 text-center space-y-4 shadow-sm">
          <div className="w-10 h-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">Session Check Interrupted</h2>
            <p className="text-xs text-muted-foreground">{authError}</p>
          </div>
          <div className="flex items-center justify-center gap-2">
            <Button
              type="button"
              onClick={() => void initFromStorage(true)}
              className="bg-[#0f172a] hover:bg-[#111827] text-white"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Retry
            </Button>
            <Link href="/login">
              <Button type="button" variant="outline">
                Sign in
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isInitialized || isChecking || !isAuthenticated) {
    return <AuthSkeleton />;
  }

  return <>{children}</>;
}
