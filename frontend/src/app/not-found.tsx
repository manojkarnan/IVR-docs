import Link from "next/link";
import { ArrowLeft, FileQuestion, Home } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-4 sm:p-6">
      <div className="saas-card w-full max-w-md p-8 text-center">
        <div className="w-12 h-12 rounded-[12px] bg-[#f3f4f6] border border-[#e5e7eb] text-[#0f172a] flex items-center justify-center mx-auto mb-5">
          <FileQuestion className="w-6 h-6" />
        </div>

        <p className="text-xs font-bold uppercase tracking-widest text-[#6b7280]">
          Error 404
        </p>
        <h1 className="text-2xl font-bold text-[#111827] tracking-tight mt-1.5">
          Page Not Found
        </h1>
        <p className="text-sm text-[#6b7280] mt-2 leading-relaxed">
          The page you are looking for does not exist or has been moved.
        </p>

        <div className="mt-6 pt-5 border-t border-[#e5e7eb] flex flex-col sm:flex-row items-center justify-center gap-2.5">
          <Link href="/dashboard" className="w-full sm:w-auto">
            <Button size="md" className="w-full sm:w-auto">
              <Home className="w-4 h-4" />
              <span>Go to Dashboard</span>
            </Button>
          </Link>
          <Link href="/login" className="w-full sm:w-auto">
            <Button variant="outline" size="md" className="w-full sm:w-auto">
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Login</span>
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
