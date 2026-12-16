"use client";

import RequireAdmin from "@/components/auth/RequireAdmin";
import Sidebar from "@/components/layout/Sidebar";
import SecuritySettingsSection from "@/components/admin/SecuritySettingsSection";
import { ShieldCheck } from "lucide-react";

export default function SecuritySettingsPage() {
  return (
    <RequireAdmin>
      <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-[#f8fafc]">
        <Sidebar />

        <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
          <div className="sticky top-0 z-10 crm-topbar px-4 sm:px-7 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-[#0f172a] tracking-tight flex items-center gap-2 truncate">
                <ShieldCheck className="w-5 h-5 text-[#0f172a] shrink-0" />
                <span className="truncate">Security Settings</span>
              </h1>
              <span className="hidden sm:inline-flex text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#f3f4f6] text-[#374151] border border-[#e5e7eb] shrink-0">
                Admin Only
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-[#f8fafc]">
            <SecuritySettingsSection />
          </div>
        </main>
      </div>
    </RequireAdmin>
  );
}
