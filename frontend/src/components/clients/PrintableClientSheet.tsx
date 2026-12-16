"use client";

import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Client, FollowUp } from "@/lib/types";
import { formatDate } from "@/lib/utils";

interface PrintableClientSheetProps {
  client: Client;
  followUps: FollowUp[];
  onClose: () => void;
}

export function PrintableClientSheet({
  client,
  followUps,
  onClose,
}: PrintableClientSheetProps) {
  const totalFollowUps = followUps.length;
  const completedCount = followUps.filter((f) => f.status === "completed").length;
  const pendingCount = followUps.filter((f) => f.status === "pending").length;
  const overdueCount = followUps.filter((f) => f.status === "overdue").length;

  const docsSubmitted = [
    { label: "Aadhaar Card", done: Boolean(client.aadhaar_card) },
    { label: "PAN Card", done: Boolean(client.pan_card) },
    { label: "Bank Passbook", done: Boolean(client.bank_passbook) },
    { label: "Passport Photo", done: Boolean(client.passport_photo) },
  ];
  const docsDoneCount = docsSubmitted.filter((d) => d.done).length;

  const refCode = client.application_no || client.reference_no || client.id.slice(0, 8).toUpperCase();

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex flex-col items-center">
      {/* Action Toolbar (hidden when printing) */}
      <div className="no-print w-full max-w-[780px] mb-4 flex items-center justify-between bg-white border border-[#e5e7eb] rounded-[12px] px-4 py-3 shadow-sm">
        <span className="text-xs font-medium text-[#374151]">
          Document Preview · 780px Printable Sheet
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => window.print()}
            className="h-8 px-3.5 rounded-lg"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save PDF</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            className="h-8 w-8 p-0 rounded-lg"
            aria-label="Close preview"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Pure White 780px Printable Document Sheet */}
      <div
        className="printable-sheet w-full max-w-[780px] bg-white rounded-[12px] border border-[#e5e7eb] text-[#0f172a]"
        style={{ padding: "2.75rem 3rem" }}
      >
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#e2e8f0]">
          <div>
            <div className="flex items-center gap-2">
              <svg
                className="w-5 h-5 text-[#0f172a]"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M4 17L10 11L14 15L20 7"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="20" cy="7" r="2" fill="currentColor" />
              </svg>
              <span className="text-lg font-bold tracking-tight text-[#0f172a]">
                LeadFlow<span className="text-slate-400 font-medium">.io</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Solar Rooftop CRM · {client.branch ? `${client.branch.charAt(0).toUpperCase() + client.branch.slice(1)} Branch` : "Operations"}
            </p>
          </div>

          <div className="sm:text-right">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              CLIENT DOSSIER SHEET
            </p>
            <h2 className="text-xl font-bold text-[#0f172a] tracking-tight mt-0.5">
              {client.name}
            </h2>
            <p className="text-xs text-slate-400 tabular-nums mt-0.5">
              REF #{refCode}
            </p>
          </div>
        </div>

        {/* Borderless 2-Column Key-Value Metadata Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-3 py-6 text-xs">
          <div className="flex justify-between gap-4 py-1 border-b border-[#f1f5f9]">
            <span className="text-slate-500">Client Name</span>
            <span className="font-medium text-[#0f172a] text-right">{client.name}</span>
          </div>
          <div className="flex justify-between gap-4 py-1 border-b border-[#f1f5f9]">
            <span className="text-slate-500">Phone Number</span>
            <span className="font-medium text-[#0f172a] tabular-nums text-right">{client.phone}</span>
          </div>
          <div className="flex justify-between gap-4 py-1 border-b border-[#f1f5f9]">
            <span className="text-slate-500">Email Address</span>
            <span className="font-medium text-[#0f172a] text-right">{client.email || "—"}</span>
          </div>
          <div className="flex justify-between gap-4 py-1 border-b border-[#f1f5f9]">
            <span className="text-slate-500">Application No</span>
            <span className="font-medium text-[#0f172a] tabular-nums text-right">{client.application_no || "—"}</span>
          </div>
          <div className="flex justify-between gap-4 py-1 border-b border-[#f1f5f9]">
            <span className="text-slate-500">Reference No</span>
            <span className="font-medium text-[#0f172a] tabular-nums text-right">{client.reference_no || "—"}</span>
          </div>
          <div className="flex justify-between gap-4 py-1 border-b border-[#f1f5f9]">
            <span className="text-slate-500">EB Consumer No</span>
            <span className="font-medium text-[#0f172a] tabular-nums text-right">{client.eb_consumer_number || "—"}</span>
          </div>
          <div className="flex justify-between gap-4 py-1 border-b border-[#f1f5f9]">
            <span className="text-slate-500">Branch</span>
            <span className="font-medium text-[#0f172a] capitalize text-right">{client.branch || "Chennai"}</span>
          </div>
          <div className="flex justify-between gap-4 py-1 border-b border-[#f1f5f9]">
            <span className="text-slate-500">Created Date</span>
            <span className="font-medium text-[#0f172a] tabular-nums text-right">{formatDate(client.created_at)}</span>
          </div>
        </div>

        {/* Two Side-by-Side Borderless Line-Item Columns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-10 py-4">
          {/* Left Column: KYC & Documentation */}
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 pb-2 border-b border-[#e2e8f0]">
              KYC &amp; Documentation
            </h3>
            <div className="divide-y divide-[#f1f5f9] text-xs">
              {docsSubmitted.map((doc) => (
                <div key={doc.label} className="flex justify-between py-2.5">
                  <span className={doc.done ? "text-[#0f172a]" : "text-[#94a3b8]"}>
                    {doc.label}
                  </span>
                  <span className={`font-medium tabular-nums ${doc.done ? "text-[#0f172a]" : "text-[#94a3b8]"}`}>
                    {doc.done ? "Submitted" : "Pending"}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-between pt-2.5 mt-1 border-t border-[#0f172a] text-xs font-bold text-[#0f172a]">
              <span>Verified Documents</span>
              <span className="tabular-nums">{docsDoneCount} / {docsSubmitted.length}</span>
            </div>
          </div>

          {/* Right Column: Follow-up Summary */}
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 pb-2 border-b border-[#e2e8f0]">
              Follow-up Breakdown
            </h3>
            <div className="divide-y divide-[#f1f5f9] text-xs">
              <div className="flex justify-between py-2.5">
                <span className={completedCount > 0 ? "text-[#0f172a]" : "text-[#94a3b8]"}>
                  Completed Follow-ups
                </span>
                <span className={`font-medium tabular-nums ${completedCount > 0 ? "text-[#0f172a]" : "text-[#94a3b8]"}`}>
                  {completedCount}
                </span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className={pendingCount > 0 ? "text-[#0f172a]" : "text-[#94a3b8]"}>
                  Scheduled / Pending
                </span>
                <span className={`font-medium tabular-nums ${pendingCount > 0 ? "text-[#0f172a]" : "text-[#94a3b8]"}`}>
                  {pendingCount}
                </span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className={overdueCount > 0 ? "text-[#0f172a]" : "text-[#94a3b8]"}>
                  Overdue Follow-ups
                </span>
                <span className={`font-medium tabular-nums ${overdueCount > 0 ? "text-[#0f172a]" : "text-[#94a3b8]"}`}>
                  {overdueCount}
                </span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-[#0f172a]">Priority Level</span>
                <span className="font-medium capitalize text-[#0f172a]">{client.priority}</span>
              </div>
            </div>
            <div className="flex justify-between pt-2.5 mt-1 border-t border-[#0f172a] text-xs font-bold text-[#0f172a]">
              <span>Total Interactions</span>
              <span className="tabular-nums">{totalFollowUps}</span>
            </div>
          </div>
        </div>

        {/* Soft #f8fafc Rounded Highlight Summary Bar */}
        <div className="mt-6 rounded-xl bg-[#f8fafc] border border-[#e5e7eb] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Current Execution Stage
            </p>
            <p className="text-sm font-bold text-[#0f172a] mt-0.5">
              {client.current_status?.name || "Unassigned"}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Site Address / PIN
            </p>
            <p className="text-xs font-medium text-[#374151] mt-0.5 max-w-xs truncate">
              {[client.address, client.pin_code].filter(Boolean).join(" · ") || "Not specified"}
            </p>
          </div>
        </div>

        {/* Two Minimal Underline Signature Blocks */}
        <div className="grid grid-cols-2 gap-12 mt-12 pt-4">
          <div>
            <div className="border-b border-[#cbd5e1] h-8" />
            <p className="text-[11px] text-slate-500 mt-2">Client / Authorized Signatory</p>
          </div>
          <div>
            <div className="border-b border-[#cbd5e1] h-8" />
            <p className="text-[11px] text-slate-500 mt-2">Branch Coordinator</p>
          </div>
        </div>

        {/* Centered Muted Footer */}
        <p className="text-center text-[11px] text-slate-400 mt-10 pt-4 border-t border-[#f1f5f9]">
          LeadFlow CRM · Generated {formatDate(new Date().toISOString())} · Confidential Branch Record
        </p>
      </div>
    </div>
  );
}
