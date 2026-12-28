"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Calendar,
  ChevronDown,
  Eye,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";

import dynamic from "next/dynamic";
import { InlineModuleSecurityWidget } from "@/components/admin/SecuritySettingsSection";
const PrintablePettyCashSheet = dynamic(
  () => import("@/components/petty-cash/PrintablePettyCashSheet").then((m) => m.PrintablePettyCashSheet),
  { ssr: false }
);
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import api from "@/lib/api";
import type {
  PettyCashImportResult,
  PettyCashLedgerResponse,
  PettyCashTransaction,
} from "@/lib/pettyCashTypes";
import { processDocumentFile } from "@/lib/documentUtils";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";

const DEFAULT_REGISTER_TABS: { slug: string; label: string }[] = [
  { slug: "prakash", label: "Prakash" },
  { slug: "dinesh", label: "Dinesh" },
  { slug: "booshanam", label: "Booshanam" },
  { slug: "sunil", label: "Sunil" },
  { slug: "owner_expenses", label: "Owner Expenses" },
];
const SUMMARY_TAB = { slug: "summary", label: "Daily & Monthly Summary" };

type EditableField =
  | "tx_date"
  | "particulars"
  | "category"
  | "cash_received"
  | "amount_spent"
  | "bill_no"
  | "remarks";

interface InlineRowDraft {
  account_slug: string;
  tx_date: string;
  particulars: string;
  category: string;
  cash_received: string;
  amount_spent: string;
  bill_no: string;
  remarks: string;
}

function formatINR(value: number): string {
  const num = Number(value || 0);
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return num < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

function formatDisplayDate(iso: string): string {
  if (!iso) return "—";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

interface TxFormState {
  account_slug: string;
  tx_date: string;
  tx_type: "spent" | "received";
  amount: string;
  particulars: string;
  category: string;
  bill_no: string;
  remarks: string;
}

export default function PettyCashPage() {
  const { user, isAuthenticated, initFromStorage } = useAuthStore();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === "admin";

  useEffect(() => {
    initFromStorage();
  }, [initFromStorage]);

  const [activeTab, setActiveTab] = useState<string>("prakash");
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [showInstructions, setShowInstructions] = useState(false);
  const [showSecuritySettings, setShowSecuritySettings] = useState(false);
  const [menuCollapsed, setMenuCollapsed] = useState(false);
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState<"excel" | "pdf" | null>(null);
  const [pdfLedgerData, setPdfLedgerData] = useState<PettyCashLedgerResponse | null>(null);
  const [pdfScope, setPdfScope] = useState<"current" | "all">("current");
  const [loadingPdfScope, setLoadingPdfScope] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target as Node)
      ) {
        setExportMenuOpen(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExportMenuOpen(null);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [exportMenuOpen]);

  // Single-cell click-to-edit + click-outside auto-save state
  const [activeCell, setActiveCell] = useState<{ txId: string; field: EditableField } | null>(null);
  const [cellValue, setCellValue] = useState<string>("");
  const isCancellingCellRef = useRef(false);

  // New / Delete register tab modal state
  const [addTabOpen, setAddTabOpen] = useState(false);
  const [newTabName, setNewTabName] = useState("");
  const [newTabOpening, setNewTabOpening] = useState("0");
  const [newTabIsMember, setNewTabIsMember] = useState(true);
  const [deleteTabTarget, setDeleteTabTarget] = useState<{
    slug: string;
    label: string;
    transaction_count?: number;
  } | null>(null);

  const [newRow, setNewRow] = useState<InlineRowDraft>({
    account_slug: "prakash",
    tx_date: new Date().toISOString().slice(0, 10),
    particulars: "",
    category: "",
    cash_received: "",
    amount_spent: "",
    bill_no: "",
    remarks: "",
  });

  // Add / Edit transaction modal state
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<PettyCashTransaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PettyCashTransaction | null>(null);

  // Opening balance edit modal (admin only)
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [openingInput, setOpeningInput] = useState("0");

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formState, setFormState] = useState<TxFormState>({
    account_slug: "prakash",
    tx_date: new Date().toISOString().slice(0, 10),
    tx_type: "spent",
    amount: "",
    particulars: "",
    category: "",
    bill_no: "",
    remarks: "",
  });

  useEffect(() => {
    document.title = "IVR ENERGY – PETTY CASH MANAGEMENT";
  }, []);

  const queryParams = useMemo(() => {
    const p = new URLSearchParams();
    p.set("account_slug", activeTab);
    if (dateFilter) p.set("tx_date", dateFilter);
    if (monthFilter) p.set("month", monthFilter);
    if (categoryFilter) p.set("category", categoryFilter);
    if (search.trim()) p.set("search", search.trim());
    return p.toString();
  }, [activeTab, dateFilter, monthFilter, categoryFilter, search]);

  const { data: ledger, isLoading, isFetching, error } = useQuery<PettyCashLedgerResponse>({
    queryKey: ["petty-cash", queryParams],
    queryFn: async () => {
      const { data } = await api.get(`/petty-cash?${queryParams}`);
      return data;
    },
    staleTime: 15_000,
  });

  const saveTxMutation = useMutation({
    mutationFn: async (payload: {
      id?: string;
      body: {
        account_slug: string;
        tx_date: string;
        particulars: string;
        category: string | null;
        cash_received: number;
        amount_spent: number;
        bill_no: string | null;
        remarks: string | null;
      };
    }) => {
      if (payload.id) {
        const { data } = await api.put(`/petty-cash/transactions/${payload.id}`, payload.body);
        return data;
      }
      const { data } = await api.post("/petty-cash/transactions", payload.body);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["petty-cash"] });
      toast.success(editingTx ? "Transaction updated" : "Transaction added");
      setTxModalOpen(false);
      setEditingTx(null);
    },
    onError: (err: unknown) => {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Failed to save transaction");
    },
  });

  const deleteTxMutation = useMutation({
    mutationFn: async (txId: string) => {
      await api.delete(`/petty-cash/transactions/${txId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["petty-cash"] });
      toast.success("Transaction deleted");
      setDeleteTarget(null);
    },
    onError: (err: unknown) => {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Failed to delete transaction");
    },
  });

  const openingMutation = useMutation({
    mutationFn: async ({ slug, val }: { slug: string; val: number }) => {
      const { data } = await api.put(`/petty-cash/accounts/${slug}/opening-balance`, {
        opening_balance: val,
      });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["petty-cash"] });
      toast.success("Opening balance updated");
      setOpeningModalOpen(false);
    },
    onError: (err: unknown) => {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Failed to update opening balance");
    },
  });

  const importMutation = useMutation({
    mutationFn: async (file: File): Promise<PettyCashImportResult> => {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await api.post("/petty-cash/import", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      return data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["petty-cash"] });
      if (res.already_imported) {
        toast.info(res.message);
      } else {
        toast.success(res.message);
      }
    },
    onError: (err: unknown) => {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Excel import failed");
    },
  });

  const createAccountMutation = useMutation({
    mutationFn: async (payload: { name: string; opening_balance: number; is_member_account: boolean }) => {
      const { data } = await api.post("/petty-cash/accounts", payload);
      return data as { slug: string; name: string };
    },
    onSuccess: (acc) => {
      queryClient.invalidateQueries({ queryKey: ["petty-cash"] });
      setAddTabOpen(false);
      setNewTabName("");
      setNewTabOpening("0");
      setNewTabIsMember(true);
      setActiveTab(acc.slug);
      toast.success(`Tab '${acc.name}' created`);
    },
    onError: (err: unknown) => {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Failed to create register tab");
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: async (slug: string) => {
      await api.delete(`/petty-cash/accounts/${slug}`);
      return slug;
    },
    onSuccess: (deletedSlug) => {
      queryClient.invalidateQueries({ queryKey: ["petty-cash"] });
      if (activeTab === deletedSlug) {
        const remaining = registerTabs.filter((t) => t.slug !== deletedSlug);
        setActiveTab(remaining[0]?.slug || "summary");
      }
      setDeleteTabTarget(null);
      toast.success("Register tab deleted");
    },
    onError: (err: unknown) => {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Failed to delete register tab");
    },
  });

  function openAddModal() {
    const defaultSlug = activeTab === "summary" ? (registerTabs[0]?.slug || "") : activeTab;
    setEditingTx(null);
    setFormState({
      account_slug: defaultSlug,
      tx_date: dateFilter || new Date().toISOString().slice(0, 10),
      tx_type: "spent",
      amount: "",
      particulars: "",
      category: "",
      bill_no: "",
      remarks: "",
    });
    setTxModalOpen(true);
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numericAmount = parseFloat(formState.amount);
    if (!numericAmount || numericAmount <= 0) {
      toast.error("Please enter an amount greater than 0");
      return;
    }
    if (!formState.particulars.trim()) {
      toast.error("Please enter transaction particulars / details");
      return;
    }
    saveTxMutation.mutate({
      id: editingTx?.id,
      body: {
        account_slug: formState.account_slug,
        tx_date: formState.tx_date,
        particulars: formState.particulars.trim(),
        category: formState.category.trim() || null,
        cash_received: formState.tx_type === "received" ? numericAmount : 0,
        amount_spent: formState.tx_type === "spent" ? numericAmount : 0,
        bill_no: formState.bill_no.trim() || null,
        remarks: formState.remarks.trim() || null,
      },
    });
  }

  function startCellEdit(tx: PettyCashTransaction, field: EditableField) {
    if (!tx.can_edit) return;
    isCancellingCellRef.current = false;
    let initial = "";
    if (field === "tx_date") initial = tx.tx_date;
    else if (field === "particulars") initial = tx.particulars;
    else if (field === "category") initial = tx.category || "";
    else if (field === "cash_received") initial = tx.cash_received > 0 ? String(tx.cash_received) : "";
    else if (field === "amount_spent") initial = tx.amount_spent > 0 ? String(tx.amount_spent) : "";
    else if (field === "bill_no") initial = tx.bill_no || "";
    else if (field === "remarks") initial = tx.remarks || "";
    setActiveCell({ txId: tx.id, field });
    setCellValue(initial);
  }

  async function commitCellEdit(tx: PettyCashTransaction, field: EditableField) {
    if (isCancellingCellRef.current) {
      isCancellingCellRef.current = false;
      setActiveCell(null);
      return;
    }
    if (!activeCell || activeCell.txId !== tx.id || activeCell.field !== field) return;
    setActiveCell(null);

    const payload: Record<string, unknown> = {};
    if (field === "tx_date") {
      if (!cellValue || cellValue === tx.tx_date) return;
      payload.tx_date = cellValue;
    } else if (field === "particulars") {
      const trimmed = cellValue.trim();
      if (!trimmed) {
        toast.error("Particulars cannot be empty");
        return;
      }
      if (trimmed === tx.particulars) return;
      payload.particulars = trimmed;
    } else if (field === "category") {
      const trimmed = cellValue.trim() || null;
      if (trimmed === (tx.category || null)) return;
      payload.category = trimmed;
    } else if (field === "bill_no") {
      const trimmed = cellValue.trim() || null;
      if (trimmed === (tx.bill_no || null)) return;
      payload.bill_no = trimmed;
    } else if (field === "remarks") {
      const trimmed = cellValue.trim() || null;
      if (trimmed === (tx.remarks || null)) return;
      payload.remarks = trimmed;
    } else if (field === "cash_received") {
      const num = parseFloat(cellValue) || 0;
      if (num < 0) {
        toast.error("Amount cannot be negative");
        return;
      }
      if (num === tx.cash_received) return;
      if (num === 0 && tx.amount_spent === 0) {
        toast.error("Either Cash Received or Amount Spent must be > 0");
        return;
      }
      payload.cash_received = num;
    } else if (field === "amount_spent") {
      const num = parseFloat(cellValue) || 0;
      if (num < 0) {
        toast.error("Amount cannot be negative");
        return;
      }
      if (num === tx.amount_spent) return;
      if (num === 0 && tx.cash_received === 0) {
        toast.error("Either Cash Received or Amount Spent must be > 0");
        return;
      }
      payload.amount_spent = num;
    }

    try {
      await api.put(`/petty-cash/transactions/${tx.id}`, payload);
      await queryClient.invalidateQueries({ queryKey: ["petty-cash"] });
      toast.success("Saved");
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Could not update cell");
    }
  }

  async function handleInlineNewRowSave() {
    const rec = parseFloat(newRow.cash_received) || 0;
    const exp = parseFloat(newRow.amount_spent) || 0;
    if (!newRow.tx_date) {
      toast.error("Please select a date");
      return;
    }
    if (!newRow.particulars.trim()) {
      toast.error("Please type Particulars / Details");
      return;
    }
    if (rec <= 0 && exp <= 0) {
      toast.error("Enter amount in Cash Received or Amount Spent");
      return;
    }
    try {
      await api.post("/petty-cash/transactions", {
        account_slug: activeTab === "summary" ? newRow.account_slug : activeTab,
        tx_date: newRow.tx_date,
        particulars: newRow.particulars.trim(),
        category: newRow.category.trim() || null,
        cash_received: rec,
        amount_spent: exp,
        bill_no: newRow.bill_no.trim() || null,
        remarks: newRow.remarks.trim() || null,
      });
      setNewRow((prev) => ({
        ...prev,
        particulars: "",
        category: "",
        cash_received: "",
        amount_spent: "",
        bill_no: "",
        remarks: "",
      }));
      await queryClient.invalidateQueries({ queryKey: ["petty-cash"] });
      toast.success("Transaction added");
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Could not add row");
    }
  }

  function buildScopedQuery(scope: "current" | "all"): string {
    const targetSlug = scope === "all" ? "all" : activeTab;
    const p = new URLSearchParams();
    p.set("account_slug", targetSlug);
    if (dateFilter) p.set("tx_date", dateFilter);
    if (monthFilter) p.set("month", monthFilter);
    if (categoryFilter) p.set("category", categoryFilter);
    if (search.trim()) p.set("search", search.trim());
    return p.toString();
  }

  async function handleExportExcel(scope: "current" | "all" = "current") {
    setExportMenuOpen(null);
    try {
      const scopedQuery = buildScopedQuery(scope);
      const fileTag = scope === "all" ? "all_members" : activeTab;
      const res = await api.get(`/petty-cash/export?${scopedQuery}`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `IVR_Energy_Petty_Cash_${fileTag}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success(
        scope === "all"
          ? "All Members Excel workbook downloaded"
          : `${activeTabLabel} Excel workbook downloaded`
      );
    } catch {
      toast.error("Could not export Excel workbook");
    }
  }

  async function handleOpenPdf(scope: "current" | "all") {
    setExportMenuOpen(null);
    setPdfScope(scope);
    if (scope === "current") {
      if (!ledger) return;
      setPdfLedgerData(ledger);
      setShowPdfPreview(true);
      return;
    }
    setLoadingPdfScope(true);
    try {
      const scopedQuery = buildScopedQuery("all");
      const { data } = await api.get<PettyCashLedgerResponse>(`/petty-cash?${scopedQuery}`);
      setPdfLedgerData(data);
      setShowPdfPreview(true);
    } catch {
      toast.error("Could not load all members data for PDF");
    } finally {
      setLoadingPdfScope(false);
    }
  }

  const registerTabs = useMemo(() => {
    if (ledger) {
      return ledger.accounts.map((a) => ({
        slug: a.slug,
        label: a.name,
        transaction_count: a.transaction_count,
      }));
    }
    return DEFAULT_REGISTER_TABS.map((t) => ({
      ...t,
      transaction_count: undefined as number | undefined,
    }));
  }, [ledger]);

  const firstRegisterSlug = registerTabs[0]?.slug || "";

  useEffect(() => {
    setActiveCell(null);
    setNewRow((prev) => ({
      ...prev,
      account_slug: activeTab === "summary" ? firstRegisterSlug : activeTab,
      tx_date: dateFilter || prev.tx_date || new Date().toISOString().slice(0, 10),
    }));
  }, [activeTab, dateFilter, firstRegisterSlug]);

  useEffect(() => {
    if (!ledger || activeTab === "summary") return;
    if (!ledger.accounts.some((a) => a.slug === activeTab)) {
      setActiveTab(ledger.accounts[0]?.slug || "summary");
    }
  }, [ledger, activeTab]);

  const activeAccount = ledger?.accounts.find((a) => a.slug === activeTab) || null;
  const activeTabLabel =
    activeTab === "summary"
      ? SUMMARY_TAB.label
      : registerTabs.find((t) => t.slug === activeTab)?.label || "Petty Cash";
  const kpis = ledger?.kpis;
  const transactions = ledger?.transactions ?? [];
  const filteredTotalRec = transactions.reduce((acc, t) => acc + t.cash_received, 0);
  const filteredTotalSpent = transactions.reduce((acc, t) => acc + t.amount_spent, 0);

  return (
      <div className="min-h-screen bg-[#f8fafc] flex">
        {isAuthenticated && (
          <div className="no-print">
          </div>
        )}

        <main className={cn("flex-1 min-w-0 p-4 sm:p-6 lg:p-8 no-print", isAuthenticated && "pt-16 lg:pt-8")}>
          <div className="max-w-[1440px] mx-auto space-y-5">
            {/* Top Bar Header with Back outside card */}
            <div className="relative z-40 flex flex-col sm:flex-row sm:items-center gap-3">
              <Button
                id="btn-petty-cash-back"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (typeof window !== "undefined" && window.history.length > 1) {
                    window.history.back();
                  } else if (typeof window !== "undefined") {
                    window.location.href = "/dashboard";
                  }
                }}
                className="bg-white h-10 px-3.5 shadow-2xs shrink-0 self-start sm:self-auto"
              >
                <ArrowLeft className="w-4 h-4 mr-1.5" />
                Back
              </Button>
              <div
                id="petty-cash-header-card"
                className="relative z-40 flex-1 min-w-0 bg-white border border-[#e5e7eb] rounded-[12px] px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <h1 className="text-xl sm:text-2xl font-bold text-[#0f172a] tracking-tight leading-tight truncate">
                    IVR ENERGY – PETTY CASH MANAGEMENT
                  </h1>
                  {isFetching && !isLoading && (
                    <span className="text-xs font-medium text-slate-400 shrink-0">Syncing…</span>
                  )}
                </div>

                <div ref={exportMenuRef} className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                <button
                  id="btn-menu-add-tab"
                  type="button"
                  onClick={() => setAddTabOpen(true)}
                  title="Add new register tab"
                  aria-label="Add new register tab"
                  className="h-9 w-9 rounded-lg inline-flex items-center justify-center bg-[#0f172a] text-white hover:bg-slate-800 shadow-xs transition-all active:scale-95 shrink-0"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                </button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowInstructions((p) => !p)}
                  className="bg-white h-9 whitespace-nowrap"
                >
                  <BookOpen className="w-4 h-4 mr-1.5" />
                  Instructions
                </Button>
                {isAdmin && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          importMutation.mutate(file);
                        }
                        e.target.value = "";
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={importMutation.isPending}
                      className="bg-white h-9 whitespace-nowrap"
                    >
                      <Upload className="w-4 h-4 mr-1.5" />
                      {importMutation.isPending ? "Importing…" : "Import Excel"}
                    </Button>
                  </>
                )}
                <div className="relative">
                  <Button
                    id="btn-export-excel"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setExportMenuOpen((prev) => (prev === "excel" ? null : "excel"))
                    }
                    className="bg-white h-9 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-4 h-4 mr-1.5 text-emerald-700" />
                    Export Excel
                    <ChevronDown className="w-3.5 h-3.5 ml-1.5 text-slate-400" />
                  </Button>
                  {exportMenuOpen === "excel" && (
                    <div
                      role="menu"
                      aria-label="Export Excel options"
                      className="absolute right-0 top-full mt-1.5 w-48 rounded-xl border border-[#e5e7eb] bg-white shadow-xl p-1.5 z-50"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleExportExcel("current")}
                        className="w-full px-3 py-2 rounded-lg text-left text-sm font-medium text-[#0f172a] hover:bg-slate-100 transition-colors"
                      >
                        {activeTab === "summary"
                          ? "Daily & Monthly Summary"
                          : `${activeTabLabel} Only`}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleExportExcel("all")}
                        className="w-full px-3 py-2 rounded-lg text-left text-sm font-medium text-[#0f172a] hover:bg-slate-100 transition-colors"
                      >
                        All Members
                      </button>
                    </div>
                  )}
                </div>
                <div className="relative">
                  <Button
                    id="btn-download-pdf"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setExportMenuOpen((prev) => (prev === "pdf" ? null : "pdf"))
                    }
                    disabled={!ledger || loadingPdfScope}
                    className="bg-white h-9 whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4 mr-1.5 text-rose-700" />
                    {loadingPdfScope ? "Preparing…" : "Download PDF"}
                    <ChevronDown className="w-3.5 h-3.5 ml-1.5 text-slate-400" />
                  </Button>
                  {exportMenuOpen === "pdf" && (
                    <div
                      role="menu"
                      aria-label="Download PDF options"
                      className="absolute right-0 top-full mt-1.5 w-48 rounded-xl border border-[#e5e7eb] bg-white shadow-xl p-1.5 z-50"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleOpenPdf("current")}
                        className="w-full px-3 py-2 rounded-lg text-left text-sm font-medium text-[#0f172a] hover:bg-slate-100 transition-colors"
                      >
                        {activeTab === "summary"
                          ? "Daily & Monthly Summary"
                          : `${activeTabLabel} Only`}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleOpenPdf("all")}
                        className="w-full px-3 py-2 rounded-lg text-left text-sm font-medium text-[#0f172a] hover:bg-slate-100 transition-colors"
                      >
                        All Members
                      </button>
                    </div>
                  )}
                </div>
              </div>
              </div>
            </div>

            {/* Collapsible Instructions Panel */}
            {showInstructions && ledger?.instructions && (
              <div className="saas-card p-5 bg-slate-50/70 border-slate-200 animate-fade-in">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-bold text-[#0f172a] flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-slate-700" />
                    Daily Usage Instructions (From Workbook)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowInstructions(false)}
                    className="text-slate-400 hover:text-slate-700 p-1"
                    aria-label="Close instructions"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-600 leading-relaxed">
                  {ledger.instructions.map((line, i) => (
                    <li key={i} className="bg-white border border-slate-200/80 rounded-lg px-3 py-2">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Full-Width Workspace Area */}
            <div className="space-y-5">
              {/* Main Workspace Area */}
              <div className="w-full min-w-0 space-y-5">

            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
              <div className="saas-card p-5 border-t-2 border-t-emerald-500 flex flex-col justify-between">
                <div className="flex items-center justify-between text-sm font-medium text-slate-500">
                  <span>Total Cash Received</span>
                  <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="text-2xl sm:text-[26px] font-bold text-emerald-700 mt-2 tabular-nums">
                  {kpis ? formatINR(kpis.total_cash_received) : "—"}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  {activeTab === "summary" ? "4 member registers" : `${activeTabLabel} register`}
                </p>
              </div>

              <div className="saas-card p-5 border-t-2 border-t-rose-500 flex flex-col justify-between">
                <div className="flex items-center justify-between text-sm font-medium text-slate-500">
                  <span>Total Expenses</span>
                  <ArrowUpRight className="w-4 h-4 text-rose-600" />
                </div>
                <div className="text-2xl sm:text-[26px] font-bold text-rose-700 mt-2 tabular-nums">
                  {kpis ? formatINR(kpis.total_expenses) : "—"}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  {activeTab === "summary" && kpis
                    ? `Owner Expenses: ${formatINR(kpis.owner_expenses_total)}`
                    : "Cumulative spent"}
                </p>
              </div>

              <div className="saas-card p-5 border-t-2 border-t-slate-800 flex flex-col justify-between">
                <div className="flex items-center justify-between text-sm font-medium text-slate-500">
                  <span>Closing Balance</span>
                  <Wallet className="w-4 h-4 text-slate-700" />
                </div>
                <div
                  className={cn(
                    "text-2xl sm:text-[26px] font-bold mt-2 tabular-nums",
                    (kpis?.closing_balance ?? 0) < 0 ? "text-rose-700" : "text-[#0f172a]"
                  )}
                >
                  {kpis ? formatINR(kpis.closing_balance) : "—"}
                </div>
                <div className="text-xs text-slate-500 mt-1.5 flex items-center justify-between gap-2">
                  <span>Opening (B2): {kpis ? formatINR(kpis.opening_balance) : "₹0"}</span>
                  {isAdmin && activeAccount && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpeningInput(String(activeAccount.opening_balance));
                        setOpeningModalOpen(true);
                      }}
                      className="text-[#0f172a] font-semibold hover:underline"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>

              <div className="saas-card p-5 border-t-2 border-t-amber-500 flex flex-col justify-between">
                <div className="flex items-center justify-between text-sm font-medium text-slate-500">
                  <span>Daily Expenses</span>
                  <Calendar className="w-4 h-4 text-amber-600" />
                </div>
                <div className="text-2xl sm:text-[26px] font-bold text-[#0f172a] mt-2 tabular-nums">
                  {kpis ? formatINR(kpis.daily_expenses) : "—"}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  {kpis
                    ? `${formatDisplayDate(kpis.reference_date)} · Rec: ${formatINR(kpis.daily_cash_received)}`
                    : "Selected / latest date"}
                </p>
              </div>

              <div className="saas-card p-5 border-t-2 border-t-indigo-500 flex flex-col justify-between">
                <div className="flex items-center justify-between text-sm font-medium text-slate-500">
                  <span>Monthly Expenses</span>
                  <IndianRupee className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="text-2xl sm:text-[26px] font-bold text-[#0f172a] mt-2 tabular-nums">
                  {kpis ? formatINR(kpis.monthly_expenses) : "—"}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  {kpis
                    ? `${kpis.reference_month} · Rec: ${formatINR(kpis.monthly_cash_received)}`
                    : "Selected / latest month"}
                </p>
              </div>
            </div>

            {/* Filters Bar (Clean blank text boxes) */}
            <div className="saas-card p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    Search
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder=""
                      aria-label="Search transactions"
                      className="pl-9 h-9 text-xs bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    Date Filter
                  </label>
                  <Input
                    type="date"
                    value={dateFilter}
                    onChange={(e) => {
                      setDateFilter(e.target.value);
                      if (e.target.value) setMonthFilter("");
                    }}
                    aria-label="Date Filter"
                    className="h-9 text-xs bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    Month Filter
                  </label>
                  <Input
                    type="month"
                    value={monthFilter}
                    onChange={(e) => {
                      setMonthFilter(e.target.value);
                      if (e.target.value) setDateFilter("");
                    }}
                    aria-label="Month Filter"
                    className={cn(
                      "h-9 text-xs bg-white",
                      !monthFilter && "[&::-webkit-datetime-edit]:text-transparent focus:[&::-webkit-datetime-edit]:text-[#0f172a]"
                    )}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    Category
                  </label>
                  <div className="relative">
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      aria-label="Category Filter"
                      className="crm-select w-full h-9 pl-3 pr-8 text-xs text-[#0f172a] appearance-none bg-white"
                    >
                      <option value="" />
                      {(ledger?.categories ?? []).map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 w-full bg-white text-xs"
                    onClick={() => {
                      setSearch("");
                      setDateFilter("");
                      setMonthFilter("");
                      setCategoryFilter("");
                    }}
                    disabled={!search && !dateFilter && !monthFilter && !categoryFilter}
                  >
                    Reset Filters
                  </Button>
                </div>
              </div>
            </div>

            {error && (
              <div className="saas-card p-6 border-rose-200 bg-rose-50 text-rose-800 text-sm">
                Could not load petty cash records. Please verify the backend is running.
              </div>
            )}

            {/* Summary Tab Sections */}
            {activeTab === "summary" && ledger && (
              <div className="space-y-6">
                {/* Employee-wise Summary */}
                <div className="saas-card overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#e5e7eb] flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
                    <div>
                      <h2 className="text-sm font-bold text-[#0f172a]">
                        Employee-Wise Petty Cash Overview
                      </h2>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="divide-x divide-[#e5e7eb] border-b border-[#e5e7eb] bg-slate-50/50 text-slate-500 uppercase tracking-wider text-[11px]">
                          <th className="text-left px-4 py-3 font-semibold">Register</th>
                          <th className="text-right px-4 py-3 font-semibold">Entries</th>
                          <th className="text-right px-4 py-3 font-semibold">Opening (₹)</th>
                          <th className="text-right px-4 py-3 font-semibold">Cash Received (₹)</th>
                          <th className="text-right px-4 py-3 font-semibold">Amount Spent (₹)</th>
                          <th className="text-right px-4 py-3 font-semibold">Closing Balance (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e5e7eb]">
                        {ledger.accounts
                          .filter((a) => a.is_member_account)
                          .map((acc) => (
                            <tr
                              key={acc.slug}
                              onClick={() => setActiveTab(acc.slug)}
                              className="divide-x divide-[#e5e7eb] hover:bg-slate-50 cursor-pointer transition-colors"
                            >
                              <td className="px-4 py-3 font-semibold text-[#0f172a]">
                                {acc.name}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                                {acc.transaction_count}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                                {formatINR(acc.opening_balance)}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums font-medium text-emerald-700">
                                {formatINR(acc.total_received)}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums font-medium text-rose-700">
                                {formatINR(acc.total_spent)}
                              </td>
                              <td
                                className={cn(
                                  "px-4 py-3 text-right tabular-nums font-bold",
                                  acc.closing_balance < 0 ? "text-rose-700" : "text-emerald-700"
                                )}
                              >
                                {formatINR(acc.closing_balance)}
                              </td>
                            </tr>
                          ))}
                        <tr className="divide-x divide-[#e5e7eb] bg-slate-100/80 font-bold">
                          <td className="px-4 py-3 text-[#0f172a]">
                            Combined 4-Member Total
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {ledger.accounts
                              .filter((a) => a.is_member_account)
                              .reduce((s, a) => s + a.transaction_count, 0)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatINR(ledger.kpis.opening_balance)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-emerald-700">
                            {formatINR(ledger.kpis.total_cash_received)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-rose-700">
                            {formatINR(ledger.kpis.total_expenses)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-rose-700">
                            {formatINR(ledger.kpis.closing_balance)}
                          </td>
                        </tr>
                        {ledger.accounts
                          .filter((a) => !a.is_member_account)
                          .map((owner) => (
                            <tr
                              key={owner.slug}
                              onClick={() => setActiveTab("owner_expenses")}
                              className="divide-x divide-[#e5e7eb] bg-amber-50/40 hover:bg-amber-50 cursor-pointer transition-colors"
                            >
                              <td className="px-4 py-3 font-semibold text-amber-900">
                                <div className="flex items-center gap-2">
                                  <span>{owner.name}</span>
                                  <Badge variant="outline" className="text-[10px]">
                                    Separate Ledger
                                  </Badge>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                                {owner.transaction_count}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                                {formatINR(owner.opening_balance)}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-emerald-700">
                                {formatINR(owner.total_received)}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-rose-700 font-medium">
                                {formatINR(owner.total_spent)}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums font-bold text-rose-700">
                                {formatINR(owner.closing_balance)}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Daily & Monthly Summary Grids */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="saas-card overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-[#e5e7eb] bg-slate-50/70">
                      <h3 className="text-sm font-bold text-[#0f172a]">
                        Daily Summary (4 Member Registers)
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="divide-x divide-[#e5e7eb] border-b border-[#e5e7eb] bg-slate-50/50 text-slate-500 uppercase tracking-wider text-[11px]">
                            <th className="text-left px-4 py-2.5 font-semibold">Date</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Received</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Expenses</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Net</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Closing Bal.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e5e7eb]">
                          {ledger.daily_summary.map((row) => (
                            <tr key={row.tx_date} className="divide-x divide-[#e5e7eb] hover:bg-slate-50">
                              <td className="px-4 py-2.5 font-medium whitespace-nowrap">
                                {formatDisplayDate(row.tx_date)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">
                                {formatINR(row.cash_received)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-rose-700">
                                {formatINR(row.expenses)}
                              </td>
                              <td
                                className={cn(
                                  "px-4 py-2.5 text-right tabular-nums font-medium",
                                  row.net < 0 ? "text-rose-700" : "text-emerald-700"
                                )}
                              >
                                {formatINR(row.net)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#0f172a]">
                                {formatINR(row.closing_balance)}
                              </td>
                            </tr>
                          ))}
                          {ledger.daily_summary.length === 0 && (
                            <tr>
                              <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                                No daily summary rows yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="saas-card overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-[#e5e7eb] bg-slate-50/70">
                      <h3 className="text-sm font-bold text-[#0f172a]">
                        Monthly Summary (4 Member Registers)
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="divide-x divide-[#e5e7eb] border-b border-[#e5e7eb] bg-slate-50/50 text-slate-500 uppercase tracking-wider text-[11px]">
                            <th className="text-left px-4 py-2.5 font-semibold">Month</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Received</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Expenses</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Net</th>
                            <th className="text-right px-4 py-2.5 font-semibold">Closing Bal.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e5e7eb]">
                          {ledger.monthly_summary.map((row) => (
                            <tr key={row.month} className="divide-x divide-[#e5e7eb] hover:bg-slate-50">
                              <td className="px-4 py-2.5 font-medium">{row.month_label}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">
                                {formatINR(row.cash_received)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-rose-700">
                                {formatINR(row.expenses)}
                              </td>
                              <td
                                className={cn(
                                  "px-4 py-2.5 text-right tabular-nums font-medium",
                                  row.net < 0 ? "text-rose-700" : "text-emerald-700"
                                )}
                              >
                                {formatINR(row.net)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#0f172a]">
                                {formatINR(row.closing_balance)}
                              </td>
                            </tr>
                          ))}
                          {ledger.monthly_summary.length === 0 && (
                            <tr>
                              <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                                No monthly summary rows yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Add Row + Swipeable Employee Registers + Summary + Security */}
            <div className="bg-white border border-[#e5e7eb] rounded-xl p-2.5 shadow-2xs flex flex-col lg:flex-row lg:items-center gap-2.5">
              {/* 1. Add Row */}
              <div className="shrink-0">
                <Button
                  id="btn-add-row-register"
                  size="lg"
                  onClick={openAddModal}
                  className="h-11 px-6 text-base font-semibold whitespace-nowrap shadow-2xs"
                >
                  <Plus className="w-5 h-5 mr-2" />
                  Add Row
                </Button>
              </div>

              {/* 2. Horizontally Swipeable Employee Registers Strip ONLY (scrollbar hidden, wheel/drag swipe) */}
              <div
                aria-label="Employee Registers"
                onWheel={(e) => {
                  if (e.deltaY !== 0) {
                    e.currentTarget.scrollLeft += e.deltaY;
                    e.preventDefault();
                  }
                }}
                onMouseDown={(e) => {
                  const el = e.currentTarget;
                  const startX = e.pageX - el.offsetLeft;
                  const scrollLeft = el.scrollLeft;
                  const onMove = (ev: MouseEvent) => {
                    const x = ev.pageX - el.offsetLeft;
                    el.scrollLeft = scrollLeft - (x - startX);
                  };
                  const onUp = () => {
                    window.removeEventListener("mousemove", onMove);
                    window.removeEventListener("mouseup", onUp);
                  };
                  window.addEventListener("mousemove", onMove);
                  window.addEventListener("mouseup", onUp);
                }}
                className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto scroll-smooth select-none cursor-grab active:cursor-grabbing [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] lg:border-l lg:border-slate-200 lg:pl-2.5"
              >
                {registerTabs.map((tab) => {
                  const isActive = activeTab === tab.slug;
                  return (
                    <button
                      key={tab.slug}
                      type="button"
                      onClick={() => setActiveTab(tab.slug)}
                      className={cn(
                        "shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium inline-flex items-center transition-colors",
                        isActive
                          ? "bg-[#0f172a] text-white font-semibold shadow-2xs"
                          : "bg-slate-50 text-slate-700 hover:text-[#0f172a] hover:bg-slate-100 border border-slate-200/80"
                      )}
                    >
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* 3. Summary */}
              <div className="shrink-0 flex flex-wrap items-center gap-2 lg:border-l lg:border-slate-200 lg:pl-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab(SUMMARY_TAB.slug)}
                  className={cn(
                    "h-9 px-3 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors",
                    activeTab === SUMMARY_TAB.slug
                      ? "bg-[#0f172a] text-white font-semibold shadow-2xs"
                      : "bg-slate-50 text-slate-700 hover:text-[#0f172a] hover:bg-slate-100 border border-slate-200/80"
                  )}
                >
                  <BarChart3 className="w-4 h-4 shrink-0" />
                  <span>Daily &amp; Monthly Summary</span>
                </button>
              </div>
            </div>

            {showSecuritySettings && (!isAuthenticated || isAdmin) && (
              <InlineModuleSecurityWidget
                section="petty_cash"
                onClose={() => setShowSecuritySettings(false)}
              />
            )}

            {/* Transactions Ledger Table */}
            <datalist id="petty-cash-categories">
              {(ledger?.categories ?? []).map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
            <div id="transaction-register-card" className="saas-card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#e5e7eb] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-base font-bold text-[#0f172a]">
                    {activeTab === "summary"
                      ? "All Member Transactions"
                      : `${activeTabLabel} – Transaction Register`}
                  </h2>
                  <Badge
                    variant="outline"
                    className="text-xs tabular-nums bg-slate-100 text-slate-700 border-slate-200"
                  >
                    {transactions.length} row(s)
                  </Badge>
                </div>

                {activeAccount && (
                  <Button
                    id="btn-delete-tab-register"
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDeleteTabTarget({
                        slug: activeAccount.slug,
                        label: activeAccount.name,
                        transaction_count: activeAccount.transaction_count,
                      })
                    }
                    aria-label={`Delete ${activeAccount.name} tab`}
                    className="h-8 px-3 text-xs text-rose-700 border-rose-200 bg-white hover:bg-rose-50 hover:text-rose-800 whitespace-nowrap self-start sm:self-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                    Delete
                  </Button>
                )}
              </div>

              {isLoading ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Loading petty cash register…
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1040px] table-fixed text-sm border-collapse">
                    <colgroup>
                      {activeTab === "summary" ? (
                        <>
                          <col style={{ width: "3%" }} />
                          <col style={{ width: "8%" }} />
                          <col style={{ width: "8%" }} />
                          <col style={{ width: "14%" }} />
                          <col style={{ width: "9%" }} />
                          <col style={{ width: "9%" }} />
                          <col style={{ width: "9%" }} />
                          <col style={{ width: "8%" }} />
                          <col style={{ width: "10%" }} />
                          <col style={{ width: "9%" }} />
                          <col style={{ width: "7%" }} />
                          <col style={{ width: "6%" }} />
                        </>
                      ) : (
                        <>
                          <col style={{ width: "3%" }} />
                          <col style={{ width: "9%" }} />
                          <col style={{ width: "16%" }} />
                          <col style={{ width: "11%" }} />
                          <col style={{ width: "10%" }} />
                          <col style={{ width: "10%" }} />
                          <col style={{ width: "8%" }} />
                          <col style={{ width: "10%" }} />
                          <col style={{ width: "10%" }} />
                          <col style={{ width: "7%" }} />
                          <col style={{ width: "6%" }} />
                        </>
                      )}
                    </colgroup>
                    <thead>
                      <tr className="divide-x divide-[#e5e7eb] border-b border-[#e5e7eb] bg-slate-50/50 text-slate-500 uppercase tracking-wide text-[11px]">
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">#</th>
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Date</th>
                        {activeTab === "summary" && (
                          <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Member</th>
                        )}
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Particulars / Details</th>
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Category</th>
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Cash Received (₹)</th>
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Amount Spent (₹)</th>
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Balance (₹)</th>
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Bill / Receipt No.</th>
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Remarks</th>
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Bill</th>
                        <th className="text-center px-2 py-3 font-semibold whitespace-nowrap align-middle">Delete</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5e7eb]">
                      {transactions.map((tx, idx) => {
                        const isCell = (f: EditableField) =>
                          activeCell?.txId === tx.id && activeCell?.field === f;
                        const handleCellKey = (
                          e: React.KeyboardEvent<HTMLInputElement>,
                          field: EditableField
                        ) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            e.currentTarget.blur();
                          } else if (e.key === "Escape") {
                            isCancellingCellRef.current = true;
                            setActiveCell(null);
                          }
                        };

                        // Live preview of row balance (Cash Received - Amount Spent)
                        let editRec = tx.cash_received;
                        let editSpent = tx.amount_spent;
                        if (isCell("cash_received")) editRec = parseFloat(cellValue) || 0;
                        if (isCell("amount_spent")) editSpent = parseFloat(cellValue) || 0;
                        const rowBalance = editRec - editSpent;

                        return (
                          <tr key={tx.id} className="divide-x divide-[#e5e7eb] hover:bg-slate-50/80 transition-colors">
                            <td className="px-2 py-3 text-center text-slate-400 tabular-nums whitespace-nowrap align-middle">
                              {idx + 1}
                            </td>
                            <td
                              onClick={() => !isCell("tx_date") && startCellEdit(tx, "tx_date")}
                              title="Click to edit date"
                              className="px-2 py-3 text-center whitespace-nowrap font-medium text-[#0f172a] align-middle cursor-text hover:bg-slate-100/80"
                            >
                              {isCell("tx_date") ? (
                                <input
                                  type="date"
                                  autoFocus
                                  value={cellValue}
                                  onChange={(e) => setCellValue(e.target.value)}
                                  onBlur={() => commitCellEdit(tx, "tx_date")}
                                  onKeyDown={(e) => handleCellKey(e, "tx_date")}
                                  className="h-8 w-full min-w-0 rounded border border-[#0f172a] bg-white px-1 text-xs text-center focus:outline-none"
                                />
                              ) : (
                                formatDisplayDate(tx.tx_date)
                              )}
                            </td>
                            {activeTab === "summary" && (
                              <td className="px-2 py-3 text-center font-medium text-slate-700 break-words align-middle">
                                {tx.account_name}
                              </td>
                            )}
                            <td
                              onClick={() => !isCell("particulars") && startCellEdit(tx, "particulars")}
                              title="Click to edit particulars"
                              className="px-2 py-3 text-center text-[#0f172a] font-medium break-words align-middle cursor-text hover:bg-slate-100/80"
                            >
                              {isCell("particulars") ? (
                                <input
                                  type="text"
                                  autoFocus
                                  value={cellValue}
                                  onChange={(e) => setCellValue(e.target.value)}
                                  onBlur={() => commitCellEdit(tx, "particulars")}
                                  onKeyDown={(e) => handleCellKey(e, "particulars")}
                                  className="h-8 w-full min-w-0 rounded border border-[#0f172a] bg-white px-2 text-sm text-center focus:outline-none"
                                />
                              ) : (
                                tx.particulars
                              )}
                            </td>
                            <td
                              onClick={() => !isCell("category") && startCellEdit(tx, "category")}
                              title="Click to edit category"
                              className="px-2 py-3 text-center break-words align-middle cursor-text hover:bg-slate-100/80"
                            >
                              {isCell("category") ? (
                                <input
                                  type="text"
                                  list="petty-cash-categories"
                                  autoFocus
                                  value={cellValue}
                                  onChange={(e) => setCellValue(e.target.value)}
                                  onBlur={() => commitCellEdit(tx, "category")}
                                  onKeyDown={(e) => handleCellKey(e, "category")}
                                  className="h-8 w-full min-w-0 rounded border border-[#0f172a] bg-white px-1.5 text-sm text-center focus:outline-none"
                                />
                              ) : tx.category ? (
                                <span className="text-slate-700">{tx.category}</span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                            <td
                              onClick={() => !isCell("cash_received") && startCellEdit(tx, "cash_received")}
                              title="Click to edit cash received"
                              className="px-2 py-3 text-center tabular-nums whitespace-nowrap font-medium text-emerald-700 align-middle cursor-text hover:bg-emerald-50/70"
                            >
                              {isCell("cash_received") ? (
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  autoFocus
                                  value={cellValue}
                                  onChange={(e) => setCellValue(e.target.value)}
                                  onBlur={() => commitCellEdit(tx, "cash_received")}
                                  onKeyDown={(e) => handleCellKey(e, "cash_received")}
                                  className="h-8 w-full min-w-0 rounded border border-emerald-600 bg-white px-1.5 text-sm text-center tabular-nums focus:outline-none"
                                />
                              ) : tx.cash_received > 0 ? (
                                formatINR(tx.cash_received)
                              ) : (
                                "—"
                              )}
                            </td>
                            <td
                              onClick={() => !isCell("amount_spent") && startCellEdit(tx, "amount_spent")}
                              title="Click to edit amount spent"
                              className="px-2 py-3 text-center tabular-nums whitespace-nowrap font-medium text-rose-700 align-middle cursor-text hover:bg-rose-50/70"
                            >
                              {isCell("amount_spent") ? (
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  autoFocus
                                  value={cellValue}
                                  onChange={(e) => setCellValue(e.target.value)}
                                  onBlur={() => commitCellEdit(tx, "amount_spent")}
                                  onKeyDown={(e) => handleCellKey(e, "amount_spent")}
                                  className="h-8 w-full min-w-0 rounded border border-rose-600 bg-white px-1.5 text-sm text-center tabular-nums focus:outline-none"
                                />
                              ) : tx.amount_spent > 0 ? (
                                formatINR(tx.amount_spent)
                              ) : (
                                "—"
                              )}
                            </td>
                            <td
                              className={cn(
                                "px-2 py-3 text-center tabular-nums whitespace-nowrap font-semibold align-middle",
                                rowBalance < 0 ? "text-rose-700" : rowBalance > 0 ? "text-emerald-700" : "text-[#0f172a]"
                              )}
                            >
                              {formatINR(rowBalance)}
                            </td>
                            <td
                              onClick={() => !isCell("bill_no") && startCellEdit(tx, "bill_no")}
                              title="Click to type bill / receipt no."
                              className="px-2 py-3 text-center text-slate-600 break-words align-middle cursor-text hover:bg-slate-100/80"
                            >
                              {isCell("bill_no") ? (
                                <input
                                  type="text"
                                  autoFocus
                                  value={cellValue}
                                  onChange={(e) => setCellValue(e.target.value)}
                                  onBlur={() => commitCellEdit(tx, "bill_no")}
                                  onKeyDown={(e) => handleCellKey(e, "bill_no")}
                                  className="h-8 w-full min-w-0 rounded border border-[#0f172a] bg-white px-1.5 text-sm text-center focus:outline-none"
                                />
                              ) : (
                                tx.bill_no || ""
                              )}
                            </td>
                            <td
                              onClick={() => !isCell("remarks") && startCellEdit(tx, "remarks")}
                              title="Click to type remarks"
                              className="px-2 py-3 text-center text-slate-600 break-words align-middle cursor-text hover:bg-slate-100/80"
                            >
                              {isCell("remarks") ? (
                                <input
                                  type="text"
                                  autoFocus
                                  value={cellValue}
                                  onChange={(e) => setCellValue(e.target.value)}
                                  onBlur={() => commitCellEdit(tx, "remarks")}
                                  onKeyDown={(e) => handleCellKey(e, "remarks")}
                                  className="h-8 w-full min-w-0 rounded border border-[#0f172a] bg-white px-2 text-sm text-center focus:outline-none"
                                />
                              ) : (
                                tx.remarks || ""
                              )}
                            </td>
                            <td className="px-2 py-3 text-center align-middle">
                              <div className="inline-flex items-center justify-center gap-1.5">
                                {(tx as { bill_file_data?: string | null }).bill_file_data && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const dataUrl = (tx as { bill_file_data?: string | null }).bill_file_data;
                                      if (!dataUrl) return;
                                      const w = window.open("", "_blank");
                                      if (w) {
                                        if (dataUrl.startsWith("data:application/pdf")) {
                                          w.document.write(
                                            `<iframe src="${dataUrl}" style="width:100%;height:100vh;border:0;"></iframe>`
                                          );
                                        } else {
                                          w.document.write(
                                            `<img src="${dataUrl}" style="max-width:100%;display:block;margin:auto;" />`
                                          );
                                        }
                                        w.document.close();
                                      }
                                    }}
                                    title={`View bill: ${(tx as { bill_file_name?: string | null }).bill_file_name || "Bill"}`}
                                    aria-label="View bill"
                                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition-colors cursor-pointer"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                )}
                                <label
                                  title={(tx as { bill_file_data?: string | null }).bill_file_data ? "Replace bill" : "Upload bill"}
                                  aria-label="Upload bill"
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-600 hover:text-[#0f172a] hover:bg-slate-100 transition-colors cursor-pointer"
                                >
                                  <Upload className="w-4 h-4" />
                                  <input
                                    type="file"
                                    accept="image/*,application/pdf"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      e.target.value = "";
                                      if (!file) return;
                                      try {
                                        const processed = await processDocumentFile(file);
                                        await api.put(`/petty-cash/transactions/${tx.id}`, {
                                          bill_file_name: file.name,
                                          bill_file_data: processed.dataUrl,
                                        });
                                        queryClient.invalidateQueries({ queryKey: ["petty-cash"] });
                                        toast.success(`Bill "${file.name}" uploaded`);
                                      } catch (err: unknown) {
                                        const msg = (err as { message?: string })?.message || "Failed to upload bill";
                                        toast.error(msg);
                                      }
                                    }}
                                  />
                                </label>
                              </div>
                            </td>
                            <td className="px-2 py-3 text-center align-middle">
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(tx)}
                                title="Delete row"
                                aria-label="Delete row"
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {transactions.length === 0 && (
                        <tr>
                          <td
                            colSpan={activeTab === "summary" ? 10 : 9}
                            className="px-4 py-8 text-center text-sm text-slate-400"
                          >
                            No transactions match the current filters — type in the new entry row below to add one.
                          </td>
                        </tr>
                      )}
                      {/* Inline New-Entry Row (Click any cell and type directly) */}
                      {(() => {
                        const newRowNet =
                          (parseFloat(newRow.cash_received) || 0) -
                          (parseFloat(newRow.amount_spent) || 0);
                        return (
                          <tr
                            className="divide-x divide-[#e5e7eb] bg-slate-50/90 border-t-2 border-slate-200"
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleInlineNewRowSave();
                              }
                            }}
                          >
                            <td className="px-2 py-2.5 text-emerald-700 font-bold text-center align-middle">+</td>
                            <td className="px-2 py-2.5 text-center whitespace-nowrap align-middle">
                              <input
                                type="date"
                                value={newRow.tx_date}
                                onChange={(e) =>
                                  setNewRow((r) => ({ ...r, tx_date: e.target.value }))
                                }
                                className="h-9 w-full min-w-0 rounded border border-slate-200 bg-white px-1 text-xs text-center focus:border-[#0f172a] focus:outline-none"
                              />
                            </td>
                            {activeTab === "summary" && (
                              <td className="px-2 py-2.5 text-center whitespace-nowrap align-middle">
                                <select
                                  value={newRow.account_slug}
                                  onChange={(e) =>
                                    setNewRow((r) => ({ ...r, account_slug: e.target.value }))
                                  }
                                  className="h-9 w-full min-w-0 rounded border border-slate-200 bg-white px-1.5 text-sm text-center focus:border-[#0f172a] focus:outline-none"
                                >
                                  {registerTabs.map((t) => (
                                    <option key={t.slug} value={t.slug}>
                                      {t.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            )}
                            <td className="px-2 py-2.5 text-center align-middle">
                              <input
                                type="text"
                                aria-label="New transaction particulars"
                                value={newRow.particulars}
                                onChange={(e) =>
                                  setNewRow((r) => ({ ...r, particulars: e.target.value }))
                                }
                                className="h-9 w-full min-w-0 rounded border border-slate-200 bg-white px-2 text-sm text-center focus:border-[#0f172a] focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-2.5 text-center align-middle">
                              <input
                                type="text"
                                list="petty-cash-categories"
                                aria-label="New transaction category"
                                value={newRow.category}
                                onChange={(e) =>
                                  setNewRow((r) => ({ ...r, category: e.target.value }))
                                }
                                className="h-9 w-full min-w-0 rounded border border-slate-200 bg-white px-2 text-sm text-center focus:border-[#0f172a] focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-2.5 text-center align-middle">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                aria-label="New transaction cash received"
                                value={newRow.cash_received}
                                onChange={(e) =>
                                  setNewRow((r) => ({ ...r, cash_received: e.target.value }))
                                }
                                className="h-9 w-full min-w-0 rounded border border-slate-200 bg-white px-1.5 text-sm text-center tabular-nums focus:border-emerald-600 focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-2.5 text-center align-middle">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                aria-label="New transaction amount spent"
                                value={newRow.amount_spent}
                                onChange={(e) =>
                                  setNewRow((r) => ({ ...r, amount_spent: e.target.value }))
                                }
                                className="h-9 w-full min-w-0 rounded border border-slate-200 bg-white px-1.5 text-sm text-center tabular-nums focus:border-rose-600 focus:outline-none"
                              />
                            </td>
                            <td
                              className={cn(
                                "px-2 py-2.5 text-center tabular-nums whitespace-nowrap font-semibold align-middle",
                                newRowNet < 0 ? "text-rose-700" : newRowNet > 0 ? "text-emerald-700" : "text-slate-600"
                              )}
                            >
                              {formatINR(newRowNet)}
                            </td>
                            <td className="px-2 py-2.5 text-center align-middle">
                              <input
                                type="text"
                                aria-label="New transaction bill number"
                                value={newRow.bill_no}
                                onChange={(e) =>
                                  setNewRow((r) => ({ ...r, bill_no: e.target.value }))
                                }
                                className="h-9 w-full min-w-0 rounded border border-slate-200 bg-white px-2 text-sm text-center focus:border-[#0f172a] focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-2.5 text-center align-middle">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  aria-label="New transaction remarks"
                                  value={newRow.remarks}
                                  onChange={(e) =>
                                    setNewRow((r) => ({ ...r, remarks: e.target.value }))
                                  }
                                  className="h-9 w-full min-w-0 rounded border border-slate-200 bg-white px-2 text-sm text-center focus:border-[#0f172a] focus:outline-none"
                                />
                                {newRow.particulars.trim().length > 0 && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={handleInlineNewRowSave}
                                    className="h-8 px-2 text-xs shrink-0"
                                  >
                                    Save
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })()}
                    </tbody>
                    {transactions.length > 0 && (
                      <tfoot>
                        <tr className="divide-x divide-[#e5e7eb] bg-slate-100/90 border-t border-[#e5e7eb] font-bold text-[#0f172a] text-sm">
                          <td
                            colSpan={activeTab === "summary" ? 5 : 4}
                            className="px-2 py-3 text-right uppercase text-xs tracking-wider align-middle"
                          >
                            Totals
                          </td>
                          <td className="px-2 py-3 text-center tabular-nums whitespace-nowrap text-emerald-700 align-middle">
                            {formatINR(filteredTotalRec)}
                          </td>
                          <td className="px-2 py-3 text-center tabular-nums whitespace-nowrap text-rose-700 align-middle">
                            {formatINR(filteredTotalSpent)}
                          </td>
                          <td className="px-2 py-3 text-center tabular-nums whitespace-nowrap align-middle">
                            {formatINR(filteredTotalRec - filteredTotalSpent)}
                          </td>
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              )}
            </div>
              </div>
            </div>
          </div>
        </main>

        {/* Add / Edit Transaction Modal */}
        {txModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
            <div className="bg-white rounded-xl border border-[#e5e7eb] shadow-xl w-full max-w-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-[#e5e7eb] flex items-center justify-between bg-slate-50/80">
                <h3 className="text-sm font-bold text-[#0f172a]">
                  {editingTx ? "Edit Petty Cash Transaction" : "Add Petty Cash Transaction"}
                </h3>
                <button
                  type="button"
                  onClick={() => setTxModalOpen(false)}
                  className="text-slate-400 hover:text-slate-700 p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Register / Member
                    </label>
                    <select
                      value={formState.account_slug}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, account_slug: e.target.value }))
                      }
                      className="w-full h-9 rounded-md border border-input bg-white px-3 text-xs"
                    >
                      {registerTabs.map((t) => (
                        <option key={t.slug} value={t.slug}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Date
                    </label>
                    <Input
                      type="date"
                      required
                      value={formState.tx_date}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, tx_date: e.target.value }))
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Entry Type
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setFormState((s) => ({ ...s, tx_type: "spent" }))}
                        className={cn(
                          "py-1.5 rounded-md text-xs font-semibold transition-colors",
                          formState.tx_type === "spent"
                            ? "bg-white text-rose-700 shadow-sm"
                            : "text-slate-600"
                        )}
                      >
                        Amount Spent
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormState((s) => ({ ...s, tx_type: "received" }))}
                        className={cn(
                          "py-1.5 rounded-md text-xs font-semibold transition-colors",
                          formState.tx_type === "received"
                            ? "bg-white text-emerald-700 shadow-sm"
                            : "text-slate-600"
                        )}
                      >
                        Cash Received
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Amount (₹)
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      placeholder="e.g. 500"
                      value={formState.amount}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, amount: e.target.value }))
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Particulars / Details
                  </label>
                  <Input
                    type="text"
                    required
                    placeholder="e.g. Civil material, Bus fare, Amount received from owner"
                    value={formState.particulars}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, particulars: e.target.value }))
                    }
                    className="h-9 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Category
                    </label>
                    <Input
                      type="text"
                      list="petty-cash-categories"
                      placeholder="e.g. Material, Food Expenses"
                      value={formState.category}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, category: e.target.value }))
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Bill / Receipt No.
                    </label>
                    <Input
                      type="text"
                      placeholder="Optional"
                      value={formState.bill_no}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, bill_no: e.target.value }))
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Remarks
                  </label>
                  <Input
                    type="text"
                    placeholder="Optional site or payment notes"
                    value={formState.remarks}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, remarks: e.target.value }))
                    }
                    className="h-9 text-xs"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e5e7eb]">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setTxModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={saveTxMutation.isPending}>
                    {saveTxMutation.isPending
                      ? "Saving…"
                      : editingTx
                        ? "Update Transaction"
                        : "Save Transaction"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deleteTarget && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
            <div className="bg-white rounded-xl border border-[#e5e7eb] shadow-xl w-full max-w-md p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#0f172a]">Delete Transaction?</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to delete{" "}
                <span className="font-semibold text-[#0f172a]">{deleteTarget.particulars}</span>{" "}
                ({formatDisplayDate(deleteTarget.tx_date)})? Running balances and summaries will recalculate automatically.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDeleteTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleteTxMutation.isPending}
                  onClick={() => deleteTxMutation.mutate(deleteTarget.id)}
                >
                  {deleteTxMutation.isPending ? "Deleting…" : "Delete"}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Add New Register Tab Modal (+ button beside tabs) */}
        {addTabOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
            <div className="bg-white rounded-xl border border-[#e5e7eb] shadow-xl w-full max-w-sm p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0f172a]">Add Register Tab</h3>
                <button
                  type="button"
                  onClick={() => setAddTabOpen(false)}
                  className="text-slate-400 hover:text-slate-700 p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newTabName.trim()) {
                    toast.error("Please enter a register or member name");
                    return;
                  }
                  createAccountMutation.mutate({
                    name: newTabName.trim(),
                    opening_balance: parseFloat(newTabOpening) || 0,
                    is_member_account: newTabIsMember,
                  });
                }}
                className="space-y-3.5"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Member / Register Name
                  </label>
                  <Input
                    type="text"
                    required
                    autoFocus
                    placeholder="e.g. Rahul, Site Advance"
                    value={newTabName}
                    onChange={(e) => setNewTabName(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Opening Balance (₹)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    value={newTabOpening}
                    onChange={(e) => setNewTabOpening(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newTabIsMember}
                    onChange={(e) => setNewTabIsMember(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Include in Daily &amp; Monthly Summary</span>
                </label>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e5e7eb]">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAddTabOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={createAccountMutation.isPending}>
                    {createAccountMutation.isPending ? "Creating…" : "Create Tab"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Delete Register Tab Confirmation Modal */}
        {deleteTabTarget && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
            <div className="bg-white rounded-xl border border-[#e5e7eb] shadow-xl w-full max-w-md p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#0f172a]">
                Delete &ldquo;{deleteTabTarget.label}&rdquo; Tab?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                This will permanently remove the{" "}
                <span className="font-semibold text-[#0f172a]">{deleteTabTarget.label}</span>{" "}
                register tab
                {deleteTabTarget.transaction_count
                  ? ` and its ${deleteTabTarget.transaction_count} transaction(s)`
                  : ""}
                . Daily &amp; Monthly Summaries will update automatically.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDeleteTabTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleteAccountMutation.isPending}
                  onClick={() => deleteAccountMutation.mutate(deleteTabTarget.slug)}
                >
                  {deleteAccountMutation.isPending ? "Deleting…" : "Delete Tab"}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Opening Balance Modal (Admin Only) */}
        {openingModalOpen && activeAccount && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
            <div className="bg-white rounded-xl border border-[#e5e7eb] shadow-xl w-full max-w-sm p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#0f172a]">
                Edit Opening Balance ({activeAccount.name})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = parseFloat(openingInput);
                  if (Number.isNaN(val)) {
                    toast.error("Enter a valid number");
                    return;
                  }
                  openingMutation.mutate({ slug: activeAccount.slug, val });
                }}
                className="space-y-4"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Opening Cash Balance (₹)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    required
                    value={openingInput}
                    onChange={(e) => setOpeningInput(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setOpeningModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={openingMutation.isPending}>
                    {openingMutation.isPending ? "Saving…" : "Save"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Printable / Save PDF Modal */}
        {showPdfPreview && (pdfLedgerData || ledger) && (
          <PrintablePettyCashSheet
            ledger={(pdfLedgerData || ledger)!}
            activeTabLabel={pdfScope === "all" ? "All Members" : activeTabLabel}
            isSummaryTab={pdfScope === "current" && activeTab === "summary"}
            isAllMembers={pdfScope === "all"}
            formatINR={formatINR}
            onClose={() => {
              setShowPdfPreview(false);
              setPdfLedgerData(null);
            }}
          />
        )}
      </div>
  );
}
