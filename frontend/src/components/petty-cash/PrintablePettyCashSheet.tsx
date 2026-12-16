"use client";

import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PettyCashLedgerResponse } from "@/lib/pettyCashTypes";

interface PrintablePettyCashSheetProps {
  ledger: PettyCashLedgerResponse;
  activeTabLabel: string;
  isSummaryTab: boolean;
  isAllMembers?: boolean;
  formatINR: (val: number) => string;
  onClose: () => void;
}

export function PrintablePettyCashSheet({
  ledger,
  activeTabLabel,
  isSummaryTab,
  isAllMembers = false,
  formatINR,
  onClose,
}: PrintablePettyCashSheetProps) {
  const { kpis, accounts, transactions, daily_summary, monthly_summary } = ledger;
  const showMultiMemberSummary = isSummaryTab || isAllMembers;
  const summaryAccounts = isAllMembers ? accounts : accounts.filter((a) => a.is_member_account);

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex flex-col items-center">
      <div className="no-print w-full max-w-[900px] mb-4 flex items-center justify-between bg-white border border-[#e5e7eb] rounded-[12px] px-4 py-3 shadow-sm">
        <span className="text-xs font-medium text-[#374151]">
          PDF / Print Preview · {activeTabLabel}
        </span>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => window.print()} className="h-8 px-3.5 rounded-lg">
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

      <div className="printable-sheet w-full max-w-[900px] bg-white rounded-[12px] border border-[#e5e7eb] text-[#0f172a] p-6 sm:p-10">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#e2e8f0]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">
              IVR Energy — Financial Record
            </p>
            <h2 className="text-xl font-bold text-[#0f172a] mt-1">
              IVR ENERGY – PETTY CASH MANAGEMENT
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Register: <span className="font-semibold text-[#0f172a]">{activeTabLabel}</span>
            </p>
          </div>
          <div className="text-left sm:text-right text-xs text-slate-500">
            <div>Generated: {new Date().toLocaleDateString("en-IN")}</div>
            <div>Entries: {transactions.length}</div>
          </div>
        </div>

        {/* KPI Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 my-5">
          <div className="border border-[#e2e8f0] rounded-lg p-3">
            <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
              Total Received
            </div>
            <div className="text-sm font-bold text-emerald-700 mt-1 tabular-nums">
              {formatINR(kpis.total_cash_received)}
            </div>
          </div>
          <div className="border border-[#e2e8f0] rounded-lg p-3">
            <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
              Total Expenses
            </div>
            <div className="text-sm font-bold text-rose-700 mt-1 tabular-nums">
              {formatINR(kpis.total_expenses)}
            </div>
          </div>
          <div className="border border-[#e2e8f0] rounded-lg p-3">
            <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
              Closing Balance
            </div>
            <div className="text-sm font-bold text-[#0f172a] mt-1 tabular-nums">
              {formatINR(kpis.closing_balance)}
            </div>
          </div>
          <div className="border border-[#e2e8f0] rounded-lg p-3">
            <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
              Daily ({kpis.reference_date})
            </div>
            <div className="text-sm font-bold text-[#0f172a] mt-1 tabular-nums">
              {formatINR(kpis.daily_expenses)}
            </div>
          </div>
          <div className="border border-[#e2e8f0] rounded-lg p-3">
            <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
              Monthly ({kpis.reference_month})
            </div>
            <div className="text-sm font-bold text-[#0f172a] mt-1 tabular-nums">
              {formatINR(kpis.monthly_expenses)}
            </div>
          </div>
        </div>

        {showMultiMemberSummary && (
          <div className="space-y-5 mb-6">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                {isAllMembers ? "All Registers Summary" : "Employee-Wise Register Summary"}
              </h3>
              <table className="w-full text-xs border-collapse border border-[#e2e8f0]">
                <thead>
                  <tr className="bg-slate-100 text-left">
                    <th className="p-2 border border-[#e2e8f0]">Register</th>
                    <th className="p-2 border border-[#e2e8f0] text-right">Opening (₹)</th>
                    <th className="p-2 border border-[#e2e8f0] text-right">Received (₹)</th>
                    <th className="p-2 border border-[#e2e8f0] text-right">Spent (₹)</th>
                    <th className="p-2 border border-[#e2e8f0] text-right">Closing Balance (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {summaryAccounts.map((acc) => (
                    <tr key={acc.slug}>
                      <td className="p-2 border border-[#e2e8f0] font-medium">{acc.name}</td>
                      <td className="p-2 border border-[#e2e8f0] text-right tabular-nums">{formatINR(acc.opening_balance)}</td>
                      <td className="p-2 border border-[#e2e8f0] text-right tabular-nums">{formatINR(acc.total_received)}</td>
                      <td className="p-2 border border-[#e2e8f0] text-right tabular-nums">{formatINR(acc.total_spent)}</td>
                      <td className="p-2 border border-[#e2e8f0] text-right font-semibold tabular-nums">{formatINR(acc.closing_balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Daily Summary
                </h3>
                <table className="w-full text-xs border-collapse border border-[#e2e8f0]">
                  <thead>
                    <tr className="bg-slate-100 text-left">
                      <th className="p-1.5 border border-[#e2e8f0]">Date</th>
                      <th className="p-1.5 border border-[#e2e8f0] text-right">Rec.</th>
                      <th className="p-1.5 border border-[#e2e8f0] text-right">Exp.</th>
                      <th className="p-1.5 border border-[#e2e8f0] text-right">Closing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {daily_summary.map((d) => (
                      <tr key={d.tx_date}>
                        <td className="p-1.5 border border-[#e2e8f0]">{d.tx_date}</td>
                        <td className="p-1.5 border border-[#e2e8f0] text-right tabular-nums">{formatINR(d.cash_received)}</td>
                        <td className="p-1.5 border border-[#e2e8f0] text-right tabular-nums">{formatINR(d.expenses)}</td>
                        <td className="p-1.5 border border-[#e2e8f0] text-right font-medium tabular-nums">{formatINR(d.closing_balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Monthly Summary
                </h3>
                <table className="w-full text-xs border-collapse border border-[#e2e8f0]">
                  <thead>
                    <tr className="bg-slate-100 text-left">
                      <th className="p-1.5 border border-[#e2e8f0]">Month</th>
                      <th className="p-1.5 border border-[#e2e8f0] text-right">Rec.</th>
                      <th className="p-1.5 border border-[#e2e8f0] text-right">Exp.</th>
                      <th className="p-1.5 border border-[#e2e8f0] text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthly_summary.map((m) => (
                      <tr key={m.month}>
                        <td className="p-1.5 border border-[#e2e8f0]">{m.month_label}</td>
                        <td className="p-1.5 border border-[#e2e8f0] text-right tabular-nums">{formatINR(m.cash_received)}</td>
                        <td className="p-1.5 border border-[#e2e8f0] text-right tabular-nums">{formatINR(m.expenses)}</td>
                        <td className="p-1.5 border border-[#e2e8f0] text-right font-medium tabular-nums">{formatINR(m.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
            Transaction Ledger ({transactions.length})
          </h3>
          <table className="w-full text-[11px] border-collapse border border-[#e2e8f0]">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className="p-1.5 border border-[#e2e8f0]">#</th>
                <th className="p-1.5 border border-[#e2e8f0]">Date</th>
                {showMultiMemberSummary && <th className="p-1.5 border border-[#e2e8f0]">Member</th>}
                <th className="p-1.5 border border-[#e2e8f0]">Particulars / Details</th>
                <th className="p-1.5 border border-[#e2e8f0]">Category</th>
                <th className="p-1.5 border border-[#e2e8f0] text-right">Received</th>
                <th className="p-1.5 border border-[#e2e8f0] text-right">Spent</th>
                <th className="p-1.5 border border-[#e2e8f0] text-right">Balance</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx, idx) => (
                <tr key={tx.id}>
                  <td className="p-1.5 border border-[#e2e8f0]">{idx + 1}</td>
                  <td className="p-1.5 border border-[#e2e8f0] whitespace-nowrap">{tx.tx_date}</td>
                  {showMultiMemberSummary && <td className="p-1.5 border border-[#e2e8f0]">{tx.account_name}</td>}
                  <td className="p-1.5 border border-[#e2e8f0]">{tx.particulars}</td>
                  <td className="p-1.5 border border-[#e2e8f0]">{tx.category || "—"}</td>
                  <td className="p-1.5 border border-[#e2e8f0] text-right tabular-nums">
                    {tx.cash_received > 0 ? formatINR(tx.cash_received) : "—"}
                  </td>
                  <td className="p-1.5 border border-[#e2e8f0] text-right tabular-nums">
                    {tx.amount_spent > 0 ? formatINR(tx.amount_spent) : "—"}
                  </td>
                  <td className="p-1.5 border border-[#e2e8f0] text-right font-medium tabular-nums">
                    {formatINR((tx.cash_received || 0) - (tx.amount_spent || 0))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
