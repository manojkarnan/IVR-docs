"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export default function ClientsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    toast.error("Something went wrong while loading this page. Please try again.");
    void error;
  }, [error]);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-xl border border-border bg-card p-6 text-center space-y-4 shadow-sm">
        <div className="w-10 h-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
          <AlertCircle className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">Unable to display client view</h2>
          <p className="text-xs text-muted-foreground">
            An unexpected error occurred. Your data is safe—try refreshing this view or return to Clients.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2">
          <Button
            type="button"
            onClick={() => reset()}
            className="bg-[#0f172a] hover:bg-[#111827] text-white"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Try Again
          </Button>
          <Link href="/clients">
            <Button type="button" variant="outline">
              Back to Clients
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
