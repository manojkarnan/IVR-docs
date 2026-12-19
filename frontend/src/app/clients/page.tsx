"use client";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import Link from "next/link";
import {
  Users,
  Plus,
  Search,
  ArrowRight,
  Phone,
  Mail,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  RotateCcw,
  Download,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
} from "lucide-react";
import { toast } from "sonner";
import RequireAuth from "@/components/auth/RequireAuth";
import Sidebar from "@/components/layout/Sidebar";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import type { ClientListItem, PaginatedResponse, Status } from "@/lib/types";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import {
  formatDateDDMMYYYY,
  priorityColor,
  priorityLabel,
  extractErrorMessage,
  triggerBlobDownload,
} from "@/lib/utils";

function getStatusSelectStyle(hasStatus: boolean) {
  if (!hasStatus) {
    return {
      select: "bg-[#f3f4f6] text-[#6b7280] border-[#e5e7eb] hover:bg-[#e5e7eb]/70",
      chevron: "text-slate-400",
    };
  }
  return {
    select: "bg-[#0f172a] text-white border-[#0f172a] hover:bg-[#1e293b] shadow-xs",
    chevron: "text-white/80",
  };
}

export default function ClientsPage() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusId, setStatusId] = useState("");
  const [priority, setPriority] = useState("");
  const [sortBy, setSortBy] = useState<"created_at" | "name" | "branch" | "status">("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [activeSortCol, setActiveSortCol] = useState<"sno" | "name" | "branch" | "status" | "date" | null>(null);
  const [snoReversed, setSnoReversed] = useState(false);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const pageSize = 25;

  const handleSort = (col: "sno" | "name" | "branch" | "status" | "date") => {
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
    } else if (col === "name" || col === "branch" || col === "status") {
      setSnoReversed(false);
      if (sortBy === col && sortDir === "asc") {
        setSortDir("desc");
      } else {
        setSortBy(col);
        setSortDir("asc");
      }
    }
    setPage(1);
  };

  // Fetch statuses for filter dropdown (Client execution pipeline)
  const { data: statuses } = useQuery<Status[]>({
    queryKey: ["statuses", "client"],
    queryFn: async () => {
      const { data } = await api.get("/statuses/?category=client");
      return data;
    },
    staleTime: 5 * 60_000,
  });

  // Fetch clients
  const { data, isLoading, isError } = useQuery<PaginatedResponse<ClientListItem>>({
    queryKey: ["clients", page, debouncedSearch, statusId, priority, sortBy, sortDir],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: pageSize.toString(),
        is_lead: "false",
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
    staleTime: 0,
    refetchOnMount: "always",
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
      const params = new URLSearchParams({
        is_lead: "false",
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      if (search.trim()) params.set("search", search.trim());
      if (statusId) params.set("status_id", statusId);
      if (priority) params.set("priority", priority);

      const res = await api.get(`/clients/export?${params.toString()}`, {
        responseType: "blob",
      });
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(
        res.data,
        `clients_export_${dateStr}.xlsx`,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      toast.success("Clients exported to Excel");
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, "Failed to export clients"));
    } finally {
      setExporting(false);
    }
  };

  const queryClient = useQueryClient();

  const prefetchClient = (id: string) => {
    void queryClient.prefetchQuery({
      queryKey: ["client", id],
      queryFn: async () => (await api.get(`/clients/${id}`)).data,
      staleTime: 15_000,
    });
  };

  const statusMutation = useMutation({
    mutationFn: async ({ clientId, statusId }: { clientId: string; statusId: string }) => {
      const res = await api.put(`/clients/${clientId}/status`, { status_id: statusId });
      return res.data;
    },
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: ["clients"] });
      const previousLists = queryClient.getQueriesData<PaginatedResponse<ClientListItem>>({
        queryKey: ["clients"],
      });
      const nextStatus = statuses?.find((s) => s.id === variables.statusId);
      if (nextStatus) {
        queryClient.setQueriesData<PaginatedResponse<ClientListItem>>(
          { queryKey: ["clients"] },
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
    onSuccess: (updatedClient, variables) => {
      queryClient.setQueryData(["client", variables.clientId], updatedClient);
      queryClient.invalidateQueries({ queryKey: ["client-activities", variables.clientId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success("Status updated");
    },
    onError: (err: unknown, _variables, context) => {
      context?.previousLists?.forEach(([key, snapshot]) => {
        queryClient.setQueryData(key, snapshot);
      });
      toast.error(extractErrorMessage(err, "Failed to update status"));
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
                Clients
              </h1>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#f3f4f6] text-[#374151] border border-[#e5e7eb] tabular-nums">
                {data?.total ?? 0} Clients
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
              <Link href="/clients/new">
                <Button size="sm" className="gap-1.5 rounded-lg h-9 px-3.5 text-xs sm:text-sm">
                  <Plus className="w-4 h-4" />
                  <span>Add Client</span>
                </Button>
              </Link>
            </div>
          </div>

          {/* Main content */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-5">
            {/* Filter Toolbar */}
            <div className="saas-card p-3.5 flex flex-col md:flex-row gap-3 items-center justify-between">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7280]" />
                <input
                  type="text"
                  placeholder="Search clients by name, company, phone, email..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="crm-input w-full h-9 pl-9 pr-4 font-medium placeholder:text-[#9ca3af]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                {/* Status Dropdown */}
                <select
                  value={statusId}
                  onChange={(e) => {
                    setStatusId(e.target.value);
                    setPage(1);
                  }}
                  className="crm-select flex-1 sm:flex-none min-w-[140px] h-9 px-3 font-medium cursor-pointer"
                >
                  <option value="">All Pipeline Stages</option>
                  {statuses?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>

                {/* Priority Dropdown */}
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

            {/* Clients Mobile Cards (< md) */}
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
                  Failed to load clients. Please check your connection.
                </div>
              ) : !data?.items?.length ? (
                <div className="bg-white rounded-xl border border-[#e5e7eb] p-8 text-center text-slate-400 text-sm">
                  No clients found
                </div>
              ) : (
                data.items.map((client, index) => {
                  const statusStyle = getStatusSelectStyle(Boolean(client.current_status));
                  return (
                    <div
                      key={client.id}
                      className="bg-white rounded-xl border border-[#e5e7eb] p-4 space-y-3 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                              #{(page - 1) * pageSize + index + 1}
                            </span>
                            <Link
                              href={`/clients/${client.id}`}
                              className="font-semibold text-[#111827] hover:text-[#0f172a] text-sm truncate"
                            >
                              {client.name}
                            </Link>
                          </div>
                          {client.company_name && (
                            <p className="text-xs text-slate-500 truncate mt-0.5">{client.company_name}</p>
                          )}
                        </div>
                        <span
                          className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${priorityColor(
                            client.priority
                          )}`}
                        >
                          {priorityLabel(client.priority)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-1.5 text-xs text-slate-600">
                        {client.phone && (
                          <div className="flex items-center gap-1.5 tabular-nums">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{client.phone}</span>
                          </div>
                        )}
                        {client.email && (
                          <div className="flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{client.email}</span>
                          </div>
                        )}
                        {(client.application_no || client.reference_no || client.branch) && (
                          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[11px] text-slate-500">
                            {client.branch && (
                              <span>
                                Branch:{" "}
                                <strong className="text-[#374151]">
                                  {client.branch === "hosur" ? "Hosur" : client.branch === "both" ? "Both" : "Chennai"}
                                </strong>
                              </span>
                            )}
                            {client.application_no && (
                              <span className="select-all">
                                App: <strong className="text-[#374151]">{client.application_no}</strong>
                              </span>
                            )}
                            {client.reference_no && (
                              <span className="select-all">
                                Ref: <strong className="text-[#374151]">{client.reference_no}</strong>
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                        <div className="relative flex-1 min-w-0">
                          <select
                            value={client.current_status?.id || ""}
                            onChange={(e) => {
                              if (e.target.value && e.target.value !== client.current_status?.id) {
                                statusMutation.mutate({
                                  clientId: client.id,
                                  statusId: e.target.value,
                                });
                              }
                            }}
                            disabled={statusMutation.isPending && (statusMutation.variables as any)?.clientId === client.id}
                            className={`w-full truncate text-xs font-semibold py-2 pl-3 pr-7 rounded-full border cursor-pointer appearance-none focus:outline-none ${statusStyle.select}`}
                          >
                            {!client.current_status && (
                              <option value="" disabled className="text-slate-500 bg-white">
                                Select status
                              </option>
                            )}
                            {statuses?.map((s) => (
                              <option key={s.id} value={s.id} className="text-slate-800 bg-white">
                                {s.name}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className={`w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${statusStyle.chevron}`} />
                        </div>

                        <Link href={`/clients/${client.id}`}>
                          <Button variant="outline" size="sm" className="h-9 px-3 text-xs gap-1 rounded-lg shrink-0">
                            <span>Details</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Clients Table Card (Desktop & Tablet) */}
            <div className="bg-white rounded-[10px] border border-[#e5e7eb] overflow-hidden">
              <div className="hidden md:block overflow-x-auto scrollbar-thin">
                <table className="w-full min-w-[1647px] table-fixed text-center text-[15px]">
                  <colgroup>
                    <col className="w-[72px]" />
                    <col className="w-[220px]" />
                    <col className="w-[165px]" />
                    <col className="w-[225px]" />
                    <col className="w-[185px]" />
                    <col className="w-[185px]" />
                    <col className="w-[120px]" />
                    <col className="w-[215px]" />
                    <col className="w-[130px]" />
                    <col className="w-[130px]" />
                  </colgroup>
                  <thead className="bg-[#f9fafb] border-b border-[#e5e7eb] text-sm text-[#374151] font-semibold uppercase tracking-wider">
                    <tr className="divide-x divide-[#e5e7eb]">
                      <th className="sticky left-0 z-20 bg-[#f9fafb] border-r border-[#e5e7eb] py-3.5 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSort("sno")}
                          className="inline-flex items-center justify-center gap-1 hover:text-[#0f172a] transition-colors uppercase font-semibold"
                          title="Sort by S.No"
                        >
                          <span>S.No</span>
                          {activeSortCol === "sno" ? (
                            snoReversed ? <ArrowDown className="w-3.5 h-3.5 text-[#0f172a]" /> : <ArrowUp className="w-3.5 h-3.5 text-[#0f172a]" />
                          ) : (
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>
                      </th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSort("name")}
                          className="inline-flex items-center justify-center gap-1 hover:text-[#0f172a] transition-colors uppercase font-semibold"
                          title="Sort by Name (A-Z / Z-A)"
                        >
                          <span>Name</span>
                          {sortBy === "name" ? (
                            sortDir === "asc" ? <ArrowUp className="w-3.5 h-3.5 text-[#0f172a]" /> : <ArrowDown className="w-3.5 h-3.5 text-[#0f172a]" />
                          ) : (
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>
                      </th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Contact Phone</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Email ID</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Application No</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Reference No</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSort("branch")}
                          className="inline-flex items-center justify-center gap-1 hover:text-[#0f172a] transition-colors uppercase font-semibold"
                          title="Sort by Branch (Chennai first / Hosur first)"
                        >
                          <span>Branch</span>
                          {sortBy === "branch" ? (
                            sortDir === "asc" ? <ArrowUp className="w-3.5 h-3.5 text-[#0f172a]" /> : <ArrowDown className="w-3.5 h-3.5 text-[#0f172a]" />
                          ) : (
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>
                      </th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">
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
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">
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
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5e7eb]">
                    {isLoading ? (
                      [...Array(6)].map((_, i) => (
                        <tr key={i} className="divide-x divide-[#e5e7eb] animate-pulse">
                          <td className="sticky left-0 z-10 bg-white border-r border-[#e5e7eb] py-3.5 px-3">
                            <div className="h-4 bg-slate-200 rounded w-6 mx-auto" />
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="h-4 bg-slate-200 rounded w-28 mb-1" />
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="h-4 bg-slate-200 rounded w-24 mx-auto" />
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="h-4 bg-slate-200 rounded w-32 mx-auto" />
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="h-4 bg-slate-200 rounded w-20 mx-auto" />
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="h-4 bg-slate-200 rounded w-20 mx-auto" />
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="h-4 bg-slate-200 rounded w-14 mx-auto" />
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="h-6 bg-slate-200 rounded-full w-24 mx-auto" />
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="h-4 bg-slate-200 rounded w-20 mx-auto" />
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="h-8 bg-slate-200 rounded-lg w-16 mx-auto" />
                          </td>
                        </tr>
                      ))
                    ) : isError ? (
                      <tr>
                        <td colSpan={10} className="py-12 text-center text-red-500 text-sm font-semibold">
                          Failed to load clients. Please try refreshing.
                        </td>
                      </tr>
                    ) : !data || data.items.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-16 text-center">
                          <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                            <div className="w-14 h-14 rounded-[12px] bg-[#f3f4f6] border border-[#e5e7eb] text-[#0f172a] flex items-center justify-center mb-3">
                              <Users className="w-7 h-7" />
                            </div>
                            <h3 className="text-base font-bold text-[#111827]">
                              No clients found
                            </h3>
                            <p className="text-xs text-[#6b7280] mt-1 mb-4 leading-relaxed">
                              {search || statusId || priority
                                ? "No clients match your filter criteria. Try clearing filters to view all."
                                : "Start building your sales pipeline by adding your very first client."}
                            </p>
                            <Link href="/clients/new">
                              <Button size="sm" className="gap-2">
                                <Plus className="w-4 h-4" />
                                Add Client
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      data.items.map((client, index) => {
                        const rowNumber = snoReversed
                          ? (data.total ?? 0) - ((page - 1) * pageSize + index)
                          : (page - 1) * pageSize + index + 1;
                        return (
                        <tr
                          key={client.id}
                          className="divide-x divide-[#e5e7eb] hover:bg-[#f9fafb] transition-colors group"
                        >
                          {/* S.No (Sticky Left) */}
                          <td className="sticky left-0 z-10 bg-white group-hover:bg-[#f9fafb] border-r border-[#e5e7eb] py-4 px-3 text-[15px] font-medium text-slate-500 align-middle text-center whitespace-nowrap tabular-nums transition-colors">
                            {rowNumber}
                          </td>

                          {/* Name */}
                          <td className="py-4 px-4 align-middle text-left">
                            <Link
                              href={`/clients/${client.id}`}
                              className="font-semibold text-base text-[#0f172a] hover:underline transition-colors truncate block"
                              title={client.name}
                            >
                              {client.name}
                            </Link>
                          </td>

                          {/* Contact Phone */}
                          <td className="py-4 px-4 text-[15px] align-middle text-center whitespace-nowrap tabular-nums">
                            <div className="flex items-center justify-center font-medium text-[#374151]">
                              <span>{client.phone}</span>
                            </div>
                          </td>

                          {/* Email ID */}
                          <td className="py-4 px-4 text-[15px] align-middle text-center whitespace-nowrap truncate" title={client.email || undefined}>
                            {client.email ? (
                              <span className="text-slate-600 text-[15px]">{client.email}</span>
                            ) : (
                              <span className="text-slate-400 text-[15px]">—</span>
                            )}
                          </td>

                          {/* Application No (Uniform background, select-only) */}
                          <td className="py-3 px-4 text-[15px] align-middle text-center whitespace-nowrap tabular-nums">
                            {client.application_no ? (
                              <span className="font-medium text-[#374151] text-[15px] select-all cursor-text">
                                {client.application_no}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[15px]">—</span>
                            )}
                          </td>

                          {/* Reference No (Uniform background, select-only) */}
                          <td className="py-3 px-4 text-[15px] align-middle text-center whitespace-nowrap tabular-nums">
                            {client.reference_no ? (
                              <span className="font-medium text-[#374151] text-[15px] select-all cursor-text">
                                {client.reference_no}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[15px]">—</span>
                            )}
                          </td>

                          {/* Branch */}
                          <td className="py-4 px-4 text-[15px] font-medium text-[#374151] align-middle text-center whitespace-nowrap">
                            {client.branch ? (
                              <span>
                                {client.branch === "hosur"
                                  ? "Hosur"
                                  : client.branch === "both"
                                    ? "Both"
                                    : "Chennai"}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          {/* Status */}
                          <td className="py-4 px-4 align-middle text-center whitespace-nowrap">
                            {(() => {
                              const statusStyle = getStatusSelectStyle(Boolean(client.current_status));
                              return (
                                <div className="relative inline-flex items-center">
                                  <select
                                    value={client.current_status?.id || ""}
                                    onChange={(e) => {
                                      if (e.target.value && e.target.value !== client.current_status?.id) {
                                        statusMutation.mutate({
                                          clientId: client.id,
                                          statusId: e.target.value,
                                        });
                                      }
                                    }}
                                    disabled={statusMutation.isPending && (statusMutation.variables as any)?.clientId === client.id}
                                    className={`w-[190px] truncate text-sm font-semibold py-1.5 pl-3.5 pr-8 rounded-full border cursor-pointer appearance-none transition-all focus:outline-none focus:ring-2 focus:ring-[#0f172a]/15 disabled:opacity-50 ${statusStyle.select}`}
                                  >
                                    {!client.current_status && (
                                      <option value="" disabled className="text-slate-500 bg-white">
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
                                    className={`w-4 h-4 absolute right-2.5 pointer-events-none ${statusStyle.chevron}`}
                                  />
                                </div>
                              );
                            })()}
                          </td>

                          {/* Date */}
                          <td className="py-4 px-4 text-[15px] text-slate-600 font-medium whitespace-nowrap align-middle text-center tabular-nums">
                            {formatDateDDMMYYYY(client.created_at)}
                          </td>

                          {/* Details */}
                          <td className="py-4 px-4 text-center align-middle whitespace-nowrap">
                            <Link
                              href={`/clients/${client.id}`}
                              className="inline-flex"
                              onMouseEnter={() => prefetchClient(client.id)}
                            >
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-9 px-4 text-sm font-medium gap-1.5 rounded-lg"
                              >
                                <span>Details</span>
                                <ArrowRight className="w-4 h-4" />
                              </Button>
                            </Link>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination bar */}
              {data && data.total_pages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-[#e5e7eb] bg-white">
                  <p className="text-xs text-slate-500 font-medium tabular-nums">
                    Showing{" "}
                    <span className="font-bold text-[#0f172a]">
                      {(page - 1) * pageSize + 1}
                    </span>{" "}
                    to{" "}
                    <span className="font-bold text-[#0f172a]">
                      {Math.min(page * pageSize, data.total)}
                    </span>{" "}
                    of{" "}
                    <span className="font-bold text-[#0f172a]">{data.total}</span> clients
                  </p>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      className="h-8 w-8 p-0 rounded-lg"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </Button>
                    <span className="text-xs px-2 font-semibold text-[#374151] tabular-nums">
                      Page {page} of {data.total_pages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                      disabled={page >= data.total_pages}
                      className="h-8 w-8 p-0 rounded-lg border-slate-200 text-slate-600"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </main >
      </div >
    </RequireAuth >
  );
}
