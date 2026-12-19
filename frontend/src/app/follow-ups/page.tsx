"use client";

import { useState, useEffect, useRef, useMemo, Suspense } from "react";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  CalendarClock,
  Clock,
  CheckCircle2,
  Calendar,
  Building2,
  Users,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Columns2,
  History,
  Phone,
  MessageSquare,
  Tag,
  User,
  Search,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import RequireAuth from "@/components/auth/RequireAuth";
import Sidebar from "@/components/layout/Sidebar";
import { Button } from "@/components/ui/button";
import { LoaderCircleIcon, type LoaderCircleIconHandle } from "@/components/ui/loader-circle-icon";
import api from "@/lib/api";
import type { FollowUp, PaginatedResponse, Activity } from "@/lib/types";
import {
  formatDate,
  formatTime,
  followUpStatusColor,
  formatRelativeTime,
  extractErrorMessage,
} from "@/lib/utils";

const TABS = [
  { id: "", label: "All" },
  { id: "today", label: "Due Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "overdue", label: "Overdue" },
];

const ARCHIVE_BUTTONS = [
  { id: "completed", label: "Completed", icon: CheckCircle2 },
  { id: "cancelled", label: "Cancelled", icon: X },
];

function FollowUpsContent() {
  const searchParams = useSearchParams();
  const filterParam = searchParams.get("filter") || "";
  const [filterType, setFilterType] = useState(filterParam);
  const [sortDir, setSortDir] = useState<"asc" | "desc">(
    filterParam === "completed" || filterParam === "cancelled" ? "desc" : "asc"
  );
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const queryClient = useQueryClient();

  // Top-right toggle state to display both sections: 1. Follow-ups, 2. Activity Timeline
  const [showBothSections, setShowBothSections] = useState(false);
  const [activityFilter] = useState("all");
  const [pendingAction, setPendingAction] = useState<{ id: string; type: "complete" | "cancel" } | null>(null);
  const refreshIconRef = useRef<LoaderCircleIconHandle>(null);

  useEffect(() => {
    if (filterParam) {
      setFilterType(filterParam);
      setPage(1);
    }
  }, [filterParam]);

  // Debounce search input (300ms) to avoid excessive API calls while typing
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) setPage(1);
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch follow-ups (paginated, server-filtered)
  const { data, isLoading, isError, refetch } = useQuery<PaginatedResponse<FollowUp>>({
    queryKey: ["follow-ups", filterType, debouncedSearch, sortDir, page],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: pageSize.toString(),
        sort_dir: sortDir,
      });
      if (filterType) params.set("filter_type", filterType);
      if (debouncedSearch) params.set("search", debouncedSearch);

      const res = await api.get(`/follow-ups/?${params.toString()}`);
      return res.data;
    },
    placeholderData: keepPreviousData,
    staleTime: 20_000,
  });

  // Fetch Activity Timeline
  const {
    data: activities,
    isLoading: isActivitiesLoading,
    isRefetching: isActivitiesRefetching,
    refetch: refetchActivities,
  } = useQuery<Activity[]>({
    queryKey: ["activity-timeline"],
    queryFn: async () => {
      const res = await api.get("/follow-ups/timeline?limit=60");
      return res.data;
    },
    enabled: showBothSections,
    staleTime: 30_000,
  });

  // Mutation: Complete Follow-up (optimistic update for instant UI reflection)
  const completeMutation = useMutation({
    mutationFn: async (id: string) => {
      setPendingAction({ id, type: "complete" });
      const res = await api.post(`/follow-ups/${id}/complete`, {});
      return res.data;
    },
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: ["follow-ups"] });
      const previousLists = queryClient.getQueriesData<PaginatedResponse<FollowUp>>({
        queryKey: ["follow-ups"],
      });
      queryClient.setQueriesData<PaginatedResponse<FollowUp>>(
        { queryKey: ["follow-ups"] },
        (old) =>
          old
            ? {
                ...old,
                items: old.items.map((item) =>
                  item.id === id ? { ...item, status: "completed" as const } : item
                ),
              }
            : old
      );
      return { previousLists };
    },
    onSuccess: () => {
      toast.success("Follow-up marked as completed!");
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-today"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-upcoming"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-overdue"] });
      if (showBothSections) {
        queryClient.invalidateQueries({ queryKey: ["activity-timeline"] });
      }
    },
    onError: (err: unknown, _id, context) => {
      context?.previousLists?.forEach(([key, snapshot]) => {
        queryClient.setQueryData(key, snapshot);
      });
      toast.error(extractErrorMessage(err, "Failed to complete follow-up"));
    },
    onSettled: () => {
      setPendingAction(null);
    },
  });

  // Mutation: Cancel Follow-up (optimistic update for instant UI reflection)
  const cancelMutation = useMutation({
    mutationFn: async (id: string) => {
      setPendingAction({ id, type: "cancel" });
      const res = await api.post(`/follow-ups/${id}/cancel`, {});
      return res.data;
    },
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: ["follow-ups"] });
      const previousLists = queryClient.getQueriesData<PaginatedResponse<FollowUp>>({
        queryKey: ["follow-ups"],
      });
      queryClient.setQueriesData<PaginatedResponse<FollowUp>>(
        { queryKey: ["follow-ups"] },
        (old) =>
          old
            ? {
                ...old,
                items: old.items.map((item) =>
                  item.id === id ? { ...item, status: "cancelled" as const } : item
                ),
              }
            : old
      );
      return { previousLists };
    },
    onSuccess: () => {
      toast.success("Follow-up cancelled");
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      if (showBothSections) {
        queryClient.invalidateQueries({ queryKey: ["activity-timeline"] });
      }
    },
    onError: (err: unknown, _id, context) => {
      context?.previousLists?.forEach(([key, snapshot]) => {
        queryClient.setQueryData(key, snapshot);
      });
      toast.error(extractErrorMessage(err, "Failed to cancel follow-up"));
    },
    onSettled: () => {
      setPendingAction(null);
    },
  });

  // Filter activities (memoized)
  const filteredActivities = useMemo(() => {
    return (activities || []).filter((act) => {
      if (activityFilter === "all") return true;
      if (activityFilter === "follow_up") return act.type.startsWith("follow_up");
      return act.type === activityFilter;
    });
  }, [activities, activityFilter]);

  // Helper for timeline node style & icon
  const getActivityIcon = (type: string) => {
    switch (type) {
      case "call":
        return <Phone className="w-3.5 h-3.5 text-blue-600" />;
      case "note":
        return <MessageSquare className="w-3.5 h-3.5 text-purple-600" />;
      case "status_change":
        return <Tag className="w-3.5 h-3.5 text-amber-600" />;
      case "follow_up_completed":
        return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />;
      case "follow_up_cancelled":
        return <X className="w-3.5 h-3.5 text-rose-600" />;
      case "follow_up_created":
        return <Calendar className="w-3.5 h-3.5 text-[#0f172a]" />;
      case "client_created":
      case "client_updated":
      default:
        return <User className="w-3.5 h-3.5 text-[#374151]" />;
    }
  };

  const getActivityNodeBg = (type: string) => {
    switch (type) {
      case "call":
        return "bg-blue-100 border-blue-200 text-blue-700";
      case "note":
        return "bg-purple-100 border-purple-200 text-purple-700";
      case "status_change":
        return "bg-amber-100 border-amber-200 text-amber-700";
      case "follow_up_completed":
        return "bg-emerald-100 border-emerald-200 text-emerald-700";
      case "follow_up_cancelled":
        return "bg-rose-100 border-rose-200 text-rose-700";
      case "follow_up_created":
        return "bg-indigo-100 border-indigo-200 text-indigo-700";
      default:
        return "bg-slate-100 border-slate-200 text-slate-700";
    }
  };

  return (
    <RequireAuth>
      <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-[#f8fafc]">
        <Sidebar />
        <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {/* Frosted-Glass Top Bar */}
          <div className="sticky top-0 z-10 crm-topbar px-4 sm:px-6 lg:px-8 py-3 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-[#0f172a] tracking-tight flex items-center gap-2 truncate">
                <CalendarClock className="w-5 h-5 text-[#0f172a] shrink-0" />
                <span className="truncate">Follow-ups &amp; Schedule</span>
              </h1>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#f3f4f6] text-[#374151] border border-[#e5e7eb] tabular-nums shrink-0">
                {data?.total ?? 0} Total
              </span>
            </div>

            {/* Top-Right Corner Actions */}
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant={showBothSections ? "default" : "outline"}
                size="sm"
                onClick={() => setShowBothSections((prev) => !prev)}
                className="gap-1.5 rounded-lg h-9 px-3 text-xs sm:text-sm"
                title="Toggle showing both Follow-ups and Activity Timeline sections"
              >
                <Columns2 className="w-4 h-4 shrink-0" />
                <span>Activity Timeline</span>
              </Button>

              <Link href="/clients">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 rounded-lg h-9 px-3 text-xs sm:text-sm"
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Clients</span>
                  <span className="hidden sm:inline">Client Directory</span>
                </Button>
              </Link>
            </div>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8">
            <div
              className={`grid grid-cols-1 ${
                showBothSections ? "xl:grid-cols-12 gap-6" : "gap-6"
              }`}
            >
              {/* SECTION 1: FOLLOW-UPS */}
              <div
                className={`space-y-4 ${
                  showBothSections ? "xl:col-span-7 2xl:col-span-8" : "w-full"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {/* Filter Tabs + Separate Completed & Cancelled Buttons */}
                  <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-[12px] border border-slate-200 shadow-inner max-w-full overflow-x-auto scrollbar-thin">
                      {TABS.map((tab) => (
                        <button
                          key={tab.id}
                          onClick={() => {
                            setFilterType(tab.id);
                            setSortDir("asc");
                            setPage(1);
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                            filterType === tab.id
                              ? "bg-[#0f172a] text-white shadow-xs"
                              : "text-[#374151] hover:text-[#0f172a]"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      {ARCHIVE_BUTTONS.map(({ id, label, icon: Icon }) => {
                        const isActive = filterType === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              setFilterType(id);
                              setSortDir("desc");
                              setPage(1);
                            }}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all whitespace-nowrap ${
                              isActive
                                ? "bg-[#0f172a] text-white border-[#0f172a] shadow-xs"
                                : "bg-white text-[#374151] border-[#e5e7eb] hover:bg-[#f9fafb] hover:text-[#0f172a]"
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Search Input */}
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search follow-up or client..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        className="w-full h-9 rounded-xl border border-slate-200 bg-white pl-8 pr-8 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0f172a]/20 focus:border-[#0f172a] transition-all"
                      />
                      {searchInput && (
                        <button
                          type="button"
                          onClick={() => setSearchInput("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          title="Clear search"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {showBothSections && (
                      <span className="hidden 2xl:inline text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                        Section 1 of 2
                      </span>
                    )}
                  </div>
                </div>

                {/* Follow-up Mobile Cards (< md) */}
                <div className="md:hidden space-y-3">
                  {isLoading ? (
                    [...Array(4)].map((_, i) => (
                      <div key={i} className="bg-white rounded-xl border border-[#e5e7eb] p-4 space-y-3 animate-pulse">
                        <div className="flex items-center justify-between">
                          <div className="h-4 bg-muted rounded w-32" />
                          <div className="h-5 bg-muted rounded-full w-20" />
                        </div>
                        <div className="h-4 bg-muted rounded w-48" />
                        <div className="h-8 bg-muted rounded w-full" />
                      </div>
                    ))
                  ) : isError ? (
                    <div className="bg-white rounded-xl border border-[#e5e7eb] p-6 text-center text-destructive text-sm">
                      Failed to load follow-ups. Please try refreshing.
                    </div>
                  ) : !data?.items?.length ? (
                    <div className="bg-white rounded-xl border border-[#e5e7eb] p-8 text-center text-muted-foreground">
                      <CalendarClock className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      <p className="text-sm font-semibold">No follow-ups found</p>
                      <p className="text-xs mt-1">
                        {debouncedSearch
                          ? "Try clearing your search filter."
                          : filterType === "today"
                            ? "You're all caught up for today!"
                            : filterType === "completed"
                              ? "No completed follow-ups yet."
                              : filterType === "cancelled"
                                ? "No cancelled follow-ups yet."
                                : "Schedule follow-ups from any client profile."}
                      </p>
                    </div>
                  ) : (
                    data.items.map((fu, index) => (
                      <div
                        key={fu.id}
                        className="bg-white rounded-xl border border-[#e5e7eb] p-4 space-y-3 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                                #{(page - 1) * pageSize + index + 1}
                              </span>
                              <Link
                                href={`/clients/${fu.client_id}`}
                                className="font-medium text-[#0f172a] hover:text-[#0f172a] text-sm truncate"
                              >
                                {fu.client_name || "View Client"}
                              </Link>
                            </div>
                            {fu.client_company && (
                              <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5 truncate">
                                <Building2 className="w-3 h-3 shrink-0" />
                                <span className="truncate">{fu.client_company}</span>
                              </p>
                            )}
                          </div>
                          <span
                            className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full font-bold uppercase text-[10px] shrink-0 ${followUpStatusColor(
                              fu.status
                            )}`}
                          >
                            {fu.status}
                          </span>
                        </div>

                        <div>
                          <p className="font-medium text-sm text-[#0f172a] break-words">{fu.title}</p>
                          <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1 text-[#374151] font-medium">
                              <Calendar className="w-3.5 h-3.5 text-[#0f172a] shrink-0" />
                              {formatDate(fu.follow_up_date)}
                            </span>
                            {fu.follow_up_time && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                {formatTime(fu.follow_up_time)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                          {fu.status === "pending" || fu.status === "overdue" ? (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                className="flex-1 h-9 text-xs gap-1.5 hover:border-emerald-500 hover:text-emerald-600"
                                onClick={() => completeMutation.mutate(fu.id)}
                                disabled={pendingAction !== null}
                                loading={pendingAction?.id === fu.id && pendingAction?.type === "complete"}
                              >
                                <Check className="w-3.5 h-3.5" />
                                Complete
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-9 px-3 text-xs gap-1 hover:border-rose-500 hover:text-rose-600"
                                onClick={() => cancelMutation.mutate(fu.id)}
                                disabled={pendingAction !== null}
                                loading={pendingAction?.id === fu.id && pendingAction?.type === "cancel"}
                                title="Cancel follow-up"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Cancel</span>
                              </Button>
                              <Link href={`/clients/${fu.client_id}`}>
                                <Button variant="outline" size="sm" className="h-9 px-3 text-xs">
                                  Details
                                </Button>
                              </Link>
                            </>
                          ) : (
                            <Link href={`/clients/${fu.client_id}`} className="w-full">
                              <Button variant="outline" size="sm" className="w-full h-9 text-xs">
                                View Client Details
                              </Button>
                            </Link>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Follow-up Table (Desktop & Tablet) */}
                <div className="bg-white rounded-[10px] border border-[#e5e7eb] overflow-hidden">
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full min-w-[780px] table-fixed text-sm">
                      <thead className="bg-[#f9fafb] border-b border-[#e5e7eb] text-xs text-[#374151] font-semibold uppercase tracking-wider">
                        <tr className="divide-x divide-[#e5e7eb]">
                          <th className="py-4 px-3 w-[7%] text-center">S.No</th>
                          <th className="py-4 px-5 w-[20%] text-center">Client</th>
                          <th className="py-4 px-4 w-[25%] text-center">Follow-up</th>
                          <th className="py-4 px-4 w-[18%] text-center">Date &amp; Time</th>
                          <th className="py-4 px-4 w-[14%] text-center">Status</th>
                          <th className="py-4 px-5 w-[16%] text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e5e7eb]">
                        {isLoading ? (
                          [...Array(6)].map((_, i) => (
                            <tr key={i} className="divide-x divide-[#e5e7eb] animate-pulse">
                              <td className="py-3 px-3">
                                <div className="h-4 bg-muted rounded w-6 mx-auto" />
                              </td>
                              <td className="py-3 px-4">
                                <div className="h-4 bg-muted rounded w-36 mb-1" />
                                <div className="h-3 bg-muted rounded w-24" />
                              </td>
                              <td className="py-3 px-4">
                                <div className="h-4 bg-muted rounded w-28 mb-1" />
                                <div className="h-3 bg-muted rounded w-20" />
                              </td>
                              <td className="py-3 px-4">
                                <div className="h-4 bg-muted rounded w-24" />
                              </td>
                              <td className="py-3 px-4">
                                <div className="h-5 bg-muted rounded-full w-20" />
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="h-7 bg-muted rounded w-16 ml-auto" />
                              </td>
                            </tr>
                          ))
                        ) : isError ? (
                          <tr>
                            <td colSpan={6} className="py-10 text-center">
                              <p className="text-destructive text-sm font-medium mb-3">
                                Failed to load follow-ups. Please try again.
                              </p>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => refetch()}
                                className="gap-1.5 text-xs"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Retry
                              </Button>
                            </td>
                          </tr>
                        ) : !data || data.items.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-12 text-center">
                              <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                                <div className="w-12 h-12 rounded-[12px] bg-primary/10 text-primary flex items-center justify-center mb-3">
                                  <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                                </div>
                                <h3 className="text-base font-semibold text-foreground">
                                  No follow-ups found
                                </h3>
                                <p className="text-xs text-muted-foreground mt-1 mb-4">
                                  {filterType
                                    ? `There are currently no ${filterType} follow-ups.`
                                    : "You have no follow-up tasks scheduled right now."}
                                </p>
                                <Link href="/clients">
                                  <Button size="sm" className="gap-1.5">
                                    <Users className="w-4 h-4" />
                                    Go to Clients to Schedule
                                  </Button>
                                </Link>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          data.items.map((fu, index) => (
                            <tr
                              key={fu.id}
                              className="divide-x divide-[#e5e7eb] hover:bg-[#f9fafb] transition-colors group text-xs"
                            >
                              {/* S.No */}
                              <td className="py-4 px-3 text-sm font-medium text-slate-500 text-center align-middle tabular-nums">
                                {(page - 1) * pageSize + index + 1}
                              </td>

                              {/* Client Info */}
                              <td className="py-4 px-5 text-sm text-center align-middle">
                                <Link
                                  href={`/clients/${fu.client_id}`}
                                  className="font-medium text-foreground hover:text-[#0f172a] transition-colors flex flex-col items-center"
                                >
                                  <span className="truncate max-w-full">{fu.client_name || "View Client"}</span>
                                  {fu.client_company && (
                                    <span className="text-muted-foreground flex items-center justify-center gap-1 font-normal text-xs mt-0.5 truncate max-w-full">
                                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                                      <span className="truncate">{fu.client_company}</span>
                                    </span>
                                  )}
                                </Link>
                              </td>

                              {/* Follow-up Title */}
                              <td className="py-4 px-4 text-center align-middle">
                                <p className="font-medium text-foreground text-sm truncate">{fu.title}</p>
                              </td>

                              {/* Date & Time */}
                              <td className="py-4 px-4 text-sm text-center align-middle">
                                <div className="flex items-center justify-center gap-1.5 text-foreground font-medium whitespace-nowrap">
                                  <Calendar className="w-4 h-4 text-[#0f172a] shrink-0" />
                                  <span>{formatDate(fu.follow_up_date)}</span>
                                </div>
                                {fu.follow_up_time && (
                                  <div className="flex items-center justify-center gap-1.5 text-muted-foreground mt-0.5 text-xs whitespace-nowrap">
                                    <Clock className="w-3.5 h-3.5 shrink-0" />
                                    <span>{formatTime(fu.follow_up_time)}</span>
                                  </div>
                                )}
                              </td>

                              {/* Status */}
                              <td className="py-4 px-4 text-center align-middle">
                                <span
                                  className={`inline-flex items-center justify-center gap-1 px-3 py-1 rounded-full font-bold uppercase text-xs ${followUpStatusColor(
                                    fu.status
                                  )}`}
                                >
                                  {fu.status}
                                </span>
                              </td>

                              {/* Actions */}
                              <td className="py-4 px-5 text-center align-middle">
                                <div className="flex items-center justify-center gap-1.5">
                                  {fu.status === "pending" || fu.status === "overdue" ? (
                                    <>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-8 px-3 text-xs gap-1.5 hover:border-emerald-500 hover:text-emerald-500"
                                        onClick={() => completeMutation.mutate(fu.id)}
                                        disabled={pendingAction !== null}
                                        loading={pendingAction?.id === fu.id && pendingAction?.type === "complete"}
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        Complete
                                      </Button>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-8 px-2.5 text-xs gap-1 hover:border-rose-500 hover:text-rose-500"
                                        onClick={() => cancelMutation.mutate(fu.id)}
                                        disabled={pendingAction !== null}
                                        loading={pendingAction?.id === fu.id && pendingAction?.type === "cancel"}
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </Button>
                                    </>
                                  ) : (
                                    <Link href={`/clients/${fu.client_id}`}>
                                      <Button variant="outline" size="sm" className="h-8 px-3 text-xs">
                                        Details
                                      </Button>
                                    </Link>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  {data && data.total_pages > 1 && (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-4 py-3 border-t border-border bg-card">
                      <p className="text-xs text-muted-foreground">
                        Showing{" "}
                        <span className="font-medium text-foreground">
                          {(page - 1) * pageSize + 1}
                        </span>{" "}
                        to{" "}
                        <span className="font-medium text-foreground">
                          {Math.min(page * pageSize, data.total)}
                        </span>{" "}
                        of{" "}
                        <span className="font-medium text-foreground">{data.total}</span> items
                      </p>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          disabled={page <= 1}
                          className="h-8 w-8 p-0"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </Button>
                        <span className="text-xs px-2 text-muted-foreground">
                          Page {page} of {data.total_pages}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                          disabled={page >= data.total_pages}
                          className="h-8 w-8 p-0"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* SECTION 2: ACTIVITY TIMELINE (Displayed side-by-side or stacked) */}
              {showBothSections && (
                <div className="space-y-4 xl:col-span-5 2xl:col-span-4">
                  {/* Timeline Header & Filters */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-[#111827] flex items-center gap-1.5">
                        <History className="w-4 h-4 text-[#0f172a]" />
                        Activity Timeline
                      </h2>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        refreshIconRef.current?.startAnimation();
                        refetchActivities().finally(() => {
                          setTimeout(() => refreshIconRef.current?.stopAnimation(), 500);
                        });
                      }}
                      disabled={isActivitiesRefetching}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-[#0f172a] hover:bg-slate-100 transition inline-flex items-center justify-center"
                      title="Refresh activity timeline"
                    >
                      <LoaderCircleIcon
                        ref={refreshIconRef}
                        size={15}
                        className={isActivitiesRefetching ? "text-[#0f172a]" : ""}
                      />
                    </button>
                  </div>

                  {/* Timeline Card */}
                  <div className="bg-white rounded-[12px] border border-slate-200/90 shadow-sm p-4 max-h-[750px] overflow-y-auto">
                    {isActivitiesLoading ? (
                      <div className="space-y-4 py-3">
                        {[...Array(5)].map((_, i) => (
                          <div key={i} className="flex items-start gap-3 animate-pulse">
                            <div className="w-7 h-7 rounded-full bg-slate-100 shrink-0" />
                            <div className="flex-1 space-y-1.5">
                              <div className="h-3.5 bg-slate-100 rounded w-3/4" />
                              <div className="h-3 bg-slate-50 rounded w-1/2" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : filteredActivities.length === 0 ? (
                      <div className="py-12 text-center text-slate-400">
                        <History className="w-8 h-8 mx-auto mb-2 opacity-40" />
                        <p className="text-xs font-semibold text-slate-600">No activity logs recorded</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Follow-up actions, client updates, and notes will show here.
                        </p>
                      </div>
                    ) : (
                      <div className="relative pl-6 space-y-5 before:absolute before:left-3 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-100">
                        {filteredActivities.map((act) => {
                          return (
                            <div key={act.id} className="relative group">
                              {/* Node Icon on Timeline */}
                              <div
                                className={`absolute -left-6 top-0 w-6 h-6 rounded-full border flex items-center justify-center shrink-0 -translate-x-1/2 shadow-xs ${getActivityNodeBg(
                                  act.type
                                )}`}
                              >
                                {getActivityIcon(act.type)}
                              </div>

                              {/* Content Bubble */}
                              <div className="bg-slate-50/70 hover:bg-slate-50 p-3 rounded-xl border border-slate-200/70 transition-colors">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <h4 className="text-xs font-bold text-[#111827]">
                                    {act.title}
                                  </h4>
                                  <span className="text-[10px] font-medium text-slate-400 shrink-0">
                                    {formatRelativeTime(act.created_at)}
                                  </span>
                                </div>

                                {act.description && (
                                  <p className="text-xs text-slate-600 leading-relaxed mb-2 whitespace-pre-wrap">
                                    {act.description}
                                  </p>
                                )}

                                <div className="flex items-center justify-between flex-wrap gap-1.5 pt-1.5 border-t border-slate-200/50 text-[10px] text-slate-500">
                                  {act.client_name ? (
                                    <Link
                                      href={`/clients/${act.client_id}`}
                                      className="font-semibold text-[#0f172a] hover:underline flex items-center gap-1"
                                    >
                                      <span>{act.client_name}</span>
                                      {act.branch && (
                                        <span className="uppercase text-[9px] px-1 py-0.2 rounded bg-slate-200/60 font-bold">
                                          {act.branch}
                                        </span>
                                      )}
                                    </Link>
                                  ) : (
                                    <span className="text-slate-400">General Record</span>
                                  )}

                                  {act.user_name && (
                                    <span className="text-slate-400 font-medium">
                                      by {act.user_name}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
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

export default function FollowUpsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <FollowUpsContent />
    </Suspense>
  );
}
