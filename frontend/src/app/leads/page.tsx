"use client";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import Link from "next/link";
import {
  UserPlus,
  Plus,
  Search,
  Filter,
  ArrowRight,
  Phone,
  Mail,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  RotateCcw,
  UserCheck,
  Loader2,
  Download,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
} from "lucide-react";
import { toast } from "sonner";
import RequireAuth from "@/components/auth/RequireAuth";
import Sidebar from "@/components/layout/Sidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import type { ClientListItem, PaginatedResponse, Status } from "@/lib/types";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import {
  priorityColor,
  priorityLabel,
  formatDateDDMMYYYY,
  extractErrorMessage,
  triggerBlobDownload,
} from "@/lib/utils";

export default function LeadsPage() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusId, setStatusId] = useState("");
  const [priority, setPriority] = useState("");
  const [sortBy, setSortBy] = useState<"created_at" | "status">("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [activeSortCol, setActiveSortCol] = useState<"sno" | "status" | "date" | null>(null);
  const [snoReversed, setSnoReversed] = useState(false);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const pageSize = 15;

  const handleSort = (col: "sno" | "status" | "date") => {
    setActiveSortCol(col);
    if (col === "sno") {
      if (sortBy === "created_at" && !snoReversed && sortDir === "asc") {
        setSortDir("desc");
        setSnoReversed(true);
      } else {
        setSortBy("created_at");
        setSortDir("asc");
        setSnoReversed(false);
      }
    } else if (col === "date") {
      setSnoReversed(false);
      if (sortBy === "created_at" && activeSortCol === "date" && sortDir === "asc") {
        setSortDir("desc");
      } else {
        setSortBy("created_at");
        setSortDir("asc");
      }
    } else if (col === "status") {
      setSnoReversed(false);
      if (sortBy === "status" && sortDir === "asc") {
        setSortDir("desc");
      } else {
        setSortBy("status");
        setSortDir("asc");
      }
    }
    setPage(1);
  };

  const queryClient = useQueryClient();

  // Fetch statuses for dropdown (Lead pipeline)
  const { data: statuses } = useQuery<Status[]>({
    queryKey: ["statuses", "lead"],
    queryFn: async () => {
      const { data } = await api.get("/statuses/?category=lead");
      return data;
    },
    staleTime: 5 * 60_000,
  });

  // Fetch leads
  const { data, isLoading, isError } = useQuery<PaginatedResponse<ClientListItem>>({
    queryKey: ["leads", page, debouncedSearch, statusId, priority, sortBy, sortDir],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: pageSize.toString(),
        is_lead: "true",
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
      if (statusId) params.set("status_id", statusId);
      if (priority) params.set("priority", priority);

      const res = await api.get(`/clients/?${params.toString()}`);
      return res.data;
    },
    placeholderData: keepPreviousData,
    staleTime: 20_000,
  });

  const handleResetFilters = () => {
    setSearch("");
    setStatusId("");
    setPriority("");
    setSortBy("created_at");
    setSortDir("desc");
    setActiveSortCol(null);
    setSnoReversed(false);
    setPage(1);
  };

  const handleExportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const params = new URLSearchParams({ is_lead: "true" });
      if (search.trim()) params.set("search", search.trim());
      if (statusId) params.set("status_id", statusId);
      if (priority) params.set("priority", priority);

      const res = await api.get(`/clients/export?${params.toString()}`, {
        responseType: "blob",
      });
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(
        res.data,
        `leads_export_${dateStr}.xlsx`,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      toast.success("Leads exported to Excel");
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, "Failed to export leads"));
    } finally {
      setExporting(false);
    }
  };

  // Mutation: Quick status update (optimistic update for instant UI reflection)
  const statusMutation = useMutation({
    mutationFn: async ({ clientId, statusId }: { clientId: string; statusId: string }) => {
      const res = await api.put(`/clients/${clientId}/status`, { status_id: statusId });
      return res.data;
    },
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: ["leads"] });
      const previousLists = queryClient.getQueriesData<PaginatedResponse<ClientListItem>>({
        queryKey: ["leads"],
      });
      const nextStatus = statuses?.find((s) => s.id === variables.statusId);
      if (nextStatus) {
        queryClient.setQueriesData<PaginatedResponse<ClientListItem>>(
          { queryKey: ["leads"] },
          (old) =>
            old
              ? {
                  ...old,
                  items: old.items.map((item) =>
                    item.id === variables.clientId
                      ? { ...item, current_status: nextStatus }
                      : item
                  ),
                }
              : old
        );
      }
      return { previousLists };
    },
    onSuccess: (updatedLead, variables) => {
      queryClient.setQueryData(["lead", variables.clientId], updatedLead);
      queryClient.invalidateQueries({ queryKey: ["client-activities", variables.clientId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success("Status updated");
    },
    onError: (err: any, _variables, context) => {
      context?.previousLists?.forEach(([key, snapshot]) => {
        queryClient.setQueryData(key, snapshot);
      });
      toast.error(extractErrorMessage(err, "Failed to update status"));
    },
  });

  // Mutation: Convert Lead to Client (optimistic removal from Leads list)
  const convertMutation = useMutation({
    mutationFn: async ({ clientId, name }: { clientId: string; name: string }) => {
      const res = await api.put(`/clients/${clientId}`, { is_lead: false });
      return { data: res.data, name };
    },
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: ["leads"] });
      const previousLists = queryClient.getQueriesData<PaginatedResponse<ClientListItem>>({
        queryKey: ["leads"],
      });
      queryClient.setQueriesData<PaginatedResponse<ClientListItem>>(
        { queryKey: ["leads"] },
        (old) => {
          if (!old) return old;
          const nextItems = old.items.filter((item) => item.id !== variables.clientId);
          return {
            ...old,
            items: nextItems,
            total: Math.max(0, old.total - (old.items.length - nextItems.length)),
          };
        }
      );
      return { previousLists };
    },
    onSuccess: (result, variables) => {
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["client", variables.clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-activities", variables.clientId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success(`"${result.name}" converted to Client!`);
    },
    onError: (err: any, _variables, context) => {
      context?.previousLists?.forEach(([key, snapshot]) => {
        queryClient.setQueryData(key, snapshot);
      });
      toast.error(extractErrorMessage(err, "Failed to convert lead"));
    },
  });

  return (
    <RequireAuth>
      <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-[#f8fafc]">
        <Sidebar />
        <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {/* Payroll-Matched Top Bar */}
          <div className="sticky top-0 z-10 crm-topbar px-4 sm:px-7 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center justify-between sm:justify-start gap-2.5">
              <h1 className="text-lg sm:text-xl font-bold text-[#0f172a] tracking-tight">
                Leads
              </h1>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#f3f4f6] text-[#374151] border border-[#e5e7eb] tabular-nums">
                {data?.total ?? 0} Leads
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportExcel}
                loading={exporting}
                className="gap-1.5 rounded-lg h-9 px-3 text-xs sm:text-sm"
              >
                <Download className="w-4 h-4" />
                <span>Export Excel</span>
              </Button>
              <Link href="/leads/new">
                <Button size="sm" className="gap-1.5 rounded-lg h-9 px-3.5 text-xs sm:text-sm">
                  <Plus className="w-4 h-4" />
                  <span>Add Lead</span>
                </Button>
              </Link>
            </div>
          </div>

          {/* Main Content Area */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-5">
            {/* Search & Filter Bar */}
            <div className="saas-card p-3.5 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              {/* Search input */}
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7280]" />
                <input
                  type="text"
                  placeholder="Search leads by name, phone, email..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="crm-input w-full h-9 pl-9 pr-4 placeholder:text-[#9ca3af]"
                />
              </div>

              {/* Dropdown Filters */}
              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <Filter className="w-3.5 h-3.5 text-[#6b7280] hidden sm:block" />

                {/* Status Filter */}
                <select
                  value={statusId}
                  onChange={(e) => {
                    setStatusId(e.target.value);
                    setPage(1);
                  }}
                  className="crm-select flex-1 sm:flex-none min-w-[130px] h-9 px-3 font-medium cursor-pointer"
                >
                  <option value="">All Statuses</option>
                  {statuses?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>

                {/* Priority Filter */}
                <select
                  value={priority}
                  onChange={(e) => {
                    setPriority(e.target.value);
                    setPage(1);
                  }}
                  className="crm-select flex-1 sm:flex-none min-w-[130px] h-9 px-3 font-medium cursor-pointer"
                >
                  <option value="">All Priorities</option>
                  <option value="urgent">Urgent Priority</option>
                  <option value="high">High Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="low">Low Priority</option>
                </select>

                {(search || statusId || priority) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleResetFilters}
                    className="gap-1.5 h-10 text-xs font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl px-3"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            {/* Leads Mobile Cards (< md) */}
            <div className="md:hidden space-y-3">
              {isLoading ? (
                [...Array(4)].map((_, i) => (
                  <div key={i} className="bg-white rounded-xl border border-[#e5e7eb] p-4 space-y-3 animate-pulse">
                    <div className="h-4 bg-slate-100 rounded w-36" />
                    <div className="h-3 bg-slate-100 rounded w-48" />
                    <div className="h-9 bg-slate-100 rounded w-full" />
                  </div>
                ))
              ) : isError ? (
                <div className="bg-white rounded-xl border border-[#e5e7eb] p-6 text-center text-rose-500 text-sm">
                  Failed to load leads. Please check your connection.
                </div>
              ) : !data?.items?.length ? (
                <div className="bg-white rounded-xl border border-[#e5e7eb] p-8 text-center text-slate-400 text-sm">
                  No leads found
                </div>
              ) : (
                data.items.map((lead, index) => (
                  <div
                    key={lead.id}
                    className="bg-white rounded-xl border border-[#e5e7eb] p-4 space-y-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                            #{(page - 1) * pageSize + index + 1}
                          </span>
                          <Link
                            href={`/leads/${lead.id}`}
                            className="font-semibold text-[#111827] hover:text-[#0f172a] text-sm truncate"
                          >
                            {lead.name}
                          </Link>
                        </div>
                        {lead.company_name && (
                          <p className="text-xs text-slate-500 truncate mt-0.5">{lead.company_name}</p>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${priorityColor(
                          lead.priority
                        )}`}
                      >
                        {priorityLabel(lead.priority)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 text-xs text-slate-600">
                      {lead.phone && (
                        <div className="flex items-center gap-1.5 tabular-nums">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{lead.phone}</span>
                        </div>
                      )}
                      {lead.email && (
                        <div className="flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{lead.email}</span>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[11px] text-slate-500">
                        {lead.branch && (
                          <span>
                            Branch:{" "}
                            <strong className="text-[#374151]">
                              {lead.branch === "hosur" ? "Hosur" : lead.branch === "both" ? "Both" : "Chennai"}
                            </strong>
                          </span>
                        )}
                        {lead.lead_source && (
                          <span>
                            Source: <strong className="text-[#374151]">{lead.lead_source}</strong>
                          </span>
                        )}
                        <span>
                          Date: <strong className="text-[#374151]">{formatDateDDMMYYYY(lead.created_at)}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <div className="relative flex-1 min-w-[140px]">
                        <select
                          value={lead.current_status?.id || ""}
                          onChange={(e) => {
                            if (e.target.value && e.target.value !== lead.current_status?.id) {
                              statusMutation.mutate({
                                clientId: lead.id,
                                statusId: e.target.value,
                              });
                            }
                          }}
                          disabled={statusMutation.isPending && (statusMutation.variables as any)?.clientId === lead.id}
                          className="w-full truncate text-xs font-semibold py-2 pl-3 pr-7 rounded-full border border-[#e5e7eb] bg-white text-[#374151] cursor-pointer appearance-none focus:outline-none"
                        >
                          {!lead.current_status && (
                            <option value="" disabled>
                              Select status
                            </option>
                          )}
                          {statuses?.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400" />
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => convertMutation.mutate({ clientId: lead.id, name: lead.name })}
                        disabled={convertMutation.isPending && (convertMutation.variables as any)?.clientId === lead.id}
                        className="h-9 px-3 text-xs font-semibold gap-1.5 rounded-lg border-emerald-200 text-emerald-700 bg-emerald-50/70"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Convert</span>
                      </Button>

                      <Link href={`/leads/${lead.id}`}>
                        <Button variant="outline" size="sm" className="h-9 px-3 text-xs gap-1 rounded-lg">
                          <span>Details</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Leads Table Card (Desktop & Tablet) */}
            <div className="bg-white rounded-[10px] border border-[#e5e7eb] overflow-hidden">
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-center text-sm">
                  <thead className="bg-[#f9fafb] border-b border-[#e5e7eb] text-xs text-[#374151] font-semibold uppercase tracking-wider">
                    <tr className="divide-x divide-[#e5e7eb]">
                      <th className="py-4 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSort("sno")}
                          className="inline-flex items-center justify-center gap-1 hover:text-[#0f172a] transition-colors uppercase font-semibold"
                          title="Sort by S.No (Ascending / Descending)"
                        >
                          <span>S.No</span>
                          {activeSortCol === "sno" ? (
                            snoReversed ? <ArrowDown className="w-3.5 h-3.5 text-[#0f172a]" /> : <ArrowUp className="w-3.5 h-3.5 text-[#0f172a]" />
                          ) : (
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>
                      </th>
                      <th className="py-4 px-4 text-center whitespace-nowrap">Name</th>
                      <th className="py-4 px-4 text-center whitespace-nowrap">Branch</th>
                      <th className="py-4 px-4 text-center whitespace-nowrap">Contact Details</th>
                      <th className="py-4 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSort("status")}
                          className="inline-flex items-center justify-center gap-1 hover:text-[#0f172a] transition-colors uppercase font-semibold"
                          title="Sort by Status (A-Z / Z-A)"
                        >
                          <span>Status</span>
                          {activeSortCol === "status" ? (
                            sortDir === "asc" ? <ArrowUp className="w-3.5 h-3.5 text-[#0f172a]" /> : <ArrowDown className="w-3.5 h-3.5 text-[#0f172a]" />
                          ) : (
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>
                      </th>
                      <th className="py-4 px-4 text-center whitespace-nowrap">Lead Source</th>
                      <th className="py-4 px-4 text-center whitespace-nowrap">Priority</th>
                      <th className="py-4 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSort("date")}
                          className="inline-flex items-center justify-center gap-1 hover:text-[#0f172a] transition-colors uppercase font-semibold"
                          title="Sort by Date (Ascending / Descending)"
                        >
                          <span>Date</span>
                          {activeSortCol === "date" ? (
                            sortDir === "asc" ? <ArrowUp className="w-3.5 h-3.5 text-[#0f172a]" /> : <ArrowDown className="w-3.5 h-3.5 text-[#0f172a]" />
                          ) : (
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>
                      </th>
                      <th className="py-4 px-4 text-center whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5e7eb]">
                    {isLoading ? (
                      [...Array(6)].map((_, i) => (
                        <tr key={i} className="divide-x divide-[#e5e7eb] animate-pulse">
                          <td className="py-4 px-4 align-middle">
                            <div className="h-4 bg-slate-200 rounded w-6 mx-auto" />
                          </td>
                          <td className="py-4 px-5 align-middle">
                            <div className="h-4 bg-slate-200 rounded w-32" />
                          </td>
                          <td className="py-4 px-5 align-middle">
                            <div className="h-4 bg-slate-200 rounded w-16" />
                          </td>
                          <td className="py-4 px-5 align-middle">
                            <div className="h-4 bg-slate-200 rounded w-28 mb-1" />
                            <div className="h-3 bg-slate-200 rounded w-36" />
                          </td>
                          <td className="py-4 px-5 align-middle">
                            <div className="h-5 bg-slate-200 rounded-full w-20" />
                          </td>
                          <td className="py-4 px-5 align-middle">
                            <div className="h-4 bg-slate-200 rounded w-20" />
                          </td>
                          <td className="py-4 px-5 align-middle">
                            <div className="h-4 bg-slate-200 rounded w-16" />
                          </td>
                          <td className="py-4 px-5 align-middle">
                            <div className="h-4 bg-slate-200 rounded w-20" />
                          </td>
                          <td className="py-4 px-5 align-middle text-right">
                            <div className="h-8 bg-slate-200 rounded w-24 ml-auto" />
                          </td>
                        </tr>
                      ))
                    ) : isError ? (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-slate-500">
                          <p className="text-sm font-semibold text-rose-600 mb-1">
                            Error loading leads
                          </p>
                          <p className="text-xs">
                            Could not retrieve lead records. Please refresh the page.
                          </p>
                        </td>
                      </tr>
                    ) : !data || data.items.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-16 text-center">
                          <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                            <div className="w-14 h-14 rounded-[12px] bg-[#f3f4f6] border border-[#e5e7eb] text-[#0f172a] flex items-center justify-center mb-3">
                              <UserPlus className="w-7 h-7" />
                            </div>
                            <h3 className="text-sm font-bold text-[#111827] mb-1">
                              No Leads Found
                            </h3>
                            <p className="text-xs text-[#6b7280] mb-4 leading-relaxed">
                              {search || statusId || priority
                                ? "No leads matched your search criteria. Try clearing some filters."
                                : "Start tracking new potential customers by adding your first lead entry."}
                            </p>
                            <Link href="/leads/new">
                              <Button size="sm" className="gap-2">
                                <Plus className="w-4 h-4" />
                                <span>Add First Lead</span>
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      data.items.map((lead, index) => (
                        <tr
                          key={lead.id}
                          className="divide-x divide-[#e5e7eb] hover:bg-[#f9fafb] transition-colors group"
                        >
                          {/* S.No */}
                          <td className="py-4 px-4 text-sm font-medium text-slate-500 align-middle text-center whitespace-nowrap tabular-nums">
                            {snoReversed
                              ? (data?.total ?? 0) - ((page - 1) * pageSize + index)
                              : (page - 1) * pageSize + index + 1}
                          </td>

                          {/* Name */}
                          <td className="py-4 px-4 align-middle text-center whitespace-nowrap">
                            <Link
                              href={`/leads/${lead.id}`}
                              className="font-semibold text-sm text-[#111827] hover:text-[#0f172a] transition-colors inline-block"
                            >
                              {lead.name}
                            </Link>
                          </td>

                          {/* Branch */}
                          <td className="py-4 px-4 text-sm font-medium text-slate-700 align-middle text-center whitespace-nowrap">
                            {lead.branch ? (
                              <span>{lead.branch === "hosur" ? "Hosur" : "Chennai"}</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          {/* Contact Info */}
                          <td className="py-4 px-4 text-sm space-y-1 align-middle text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5 font-medium text-slate-700">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              <span>{lead.phone}</span>
                            </div>
                            {lead.email && (
                              <div className="flex items-center justify-center gap-1.5 text-slate-500 text-xs">
                                <Mail className="w-3.5 h-3.5 text-slate-400" />
                                <span className="truncate max-w-[190px]">{lead.email}</span>
                              </div>
                            )}
                          </td>

                          {/* Status */}
                          <td className="py-4 px-4 align-middle text-center whitespace-nowrap">
                            <div className="relative inline-flex items-center">
                              <select
                                value={lead.current_status?.id || ""}
                                onChange={(e) => {
                                  if (e.target.value && e.target.value !== lead.current_status?.id) {
                                    statusMutation.mutate({
                                      clientId: lead.id,
                                      statusId: e.target.value,
                                    });
                                  }
                                }}
                                disabled={statusMutation.isPending && (statusMutation.variables as any)?.clientId === lead.id}
                                className={`text-xs font-semibold py-1.5 pl-3.5 pr-7 rounded-full border cursor-pointer appearance-none transition-all focus:outline-none focus:ring-2 focus:ring-[#0f172a]/15 disabled:opacity-50 ${
                                  lead.current_status
                                    ? "bg-[#0f172a] text-white border-[#0f172a] hover:bg-[#1e293b] shadow-xs"
                                    : "bg-[#f3f4f6] text-[#6b7280] border-[#e5e7eb] hover:bg-[#e5e7eb]/70"
                                }`}
                              >
                                {!lead.current_status && (
                                  <option value="" disabled className="text-slate-400 bg-white">
                                    Select status
                                  </option>
                                )}
                                {statuses?.map((s) => (
                                  <option
                                    key={s.id}
                                    value={s.id}
                                    className="text-slate-800 bg-white font-medium py-1"
                                  >
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown
                                className={`w-3.5 h-3.5 absolute right-2.5 pointer-events-none ${
                                  lead.current_status ? "text-white/80" : "text-slate-400"
                                }`}
                              />
                            </div>
                          </td>

                          {/* Lead Source */}
                          <td className="py-4 px-4 text-sm align-middle text-center whitespace-nowrap">
                            {lead.lead_source ? (
                              <span className="font-medium text-slate-700 text-sm capitalize">
                                {lead.lead_source.replace("_", " ")}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-sm">—</span>
                            )}
                          </td>

                          {/* Priority */}
                          <td className="py-4 px-4 align-middle text-center whitespace-nowrap">
                            <Badge
                              className={`text-xs font-bold py-0.5 px-2.5 rounded-md border ${priorityColor(
                                lead.priority
                              )}`}
                            >
                              {priorityLabel(lead.priority)}
                            </Badge>
                          </td>

                          {/* Date (dd/mm/yyyy) */}
                          <td className="py-4 px-4 text-sm text-slate-600 font-medium whitespace-nowrap align-middle text-center">
                            {formatDateDDMMYYYY(lead.created_at)}
                          </td>

                          {/* Actions */}
                          <td className="py-4 px-4 text-center align-middle whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => convertMutation.mutate({ clientId: lead.id, name: lead.name })}
                                disabled={convertMutation.isPending && (convertMutation.variables as any)?.clientId === lead.id}
                                className="h-9 px-3 text-xs font-semibold gap-1.5 rounded-xl border-emerald-200 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100/90 transition-all"
                                title="Convert Lead to Full Client"
                              >
                                {convertMutation.isPending && (convertMutation.variables as any)?.clientId === lead.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                                )}
                                <span>Convert to Client</span>
                              </Button>

                              <Link href={`/leads/${lead.id}`}>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-8 px-3 text-xs font-semibold gap-1.5"
                                >
                                  <span>Details</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </Button>
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination bar */}
              {data && data.total_pages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-4 sm:px-6 py-4 border-t border-slate-100 bg-white">
                  <p className="text-xs text-slate-500 font-medium">
                    Showing{" "}
                    <span className="font-bold text-slate-800">
                      {(page - 1) * pageSize + 1}
                    </span>{" "}
                    to{" "}
                    <span className="font-bold text-slate-800">
                      {Math.min(page * pageSize, data.total)}
                    </span>{" "}
                    of{" "}
                    <span className="font-bold text-slate-800">{data.total}</span>{" "}
                    leads
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="h-8 text-xs font-semibold rounded-lg border-slate-200"
                    >
                      <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                      Previous
                    </Button>
                    <span className="text-xs font-bold text-slate-700 px-2">
                      Page {page} of {data.total_pages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                      disabled={page === data.total_pages}
                      className="h-8 text-xs font-semibold rounded-lg border-slate-200"
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5 ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </RequireAuth>
  );
}
