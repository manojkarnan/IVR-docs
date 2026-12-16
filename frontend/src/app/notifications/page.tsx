"use client";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Bell,
  CheckCheck,
  Check,
  CalendarClock,
  Phone,
  Eye,
  CheckCircle2,
  Calendar,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import RequireAuth from "@/components/auth/RequireAuth";
import Sidebar from "@/components/layout/Sidebar";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import type { Notification } from "@/lib/types";
import { formatDate, formatRelativeTime } from "@/lib/utils";

function formatTime12h(timeStr?: string | null): string {
  if (!timeStr) return "Not set";
  const parts = timeStr.split(":");
  const h = Number(parts[0]);
  const m = Number(parts[1] ?? 0);
  if (Number.isNaN(h)) return timeStr;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

function getOverdueDurationLabel(n: Notification): string | null {
  if (!n.follow_up_date) return null;
  if (n.follow_up_status === "completed" || n.follow_up_status === "cancelled") return null;
  if (n.follow_up_status !== "overdue" && n.type !== "follow_up_overdue") return null;

  const timePart = n.follow_up_time ? n.follow_up_time.slice(0, 8) : "00:00:00";
  const scheduled = new Date(`${n.follow_up_date}T${timePart}+05:30`);
  if (Number.isNaN(scheduled.getTime())) return null;

  const diffMs = Date.now() - scheduled.getTime();
  if (diffMs <= 0) return null;

  const totalMins = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;

  if (days > 0) return `${days}d ${hours}h overdue`;
  if (hours > 0) return `${hours}h ${mins}m overdue`;
  return `${Math.max(1, mins)}m overdue`;
}

function getNotificationTypeLabel(type: string): string {
  switch (type) {
    case "follow_up_overdue":
      return "Missed Follow-up";
    case "follow_up_due":
      return "Follow-up Reminder";
    case "follow_up_approaching":
      return "Upcoming Follow-up";
    case "status_update":
      return "Status Update";
    default:
      return "System Alert";
  }
}

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [completingFollowUpId, setCompletingFollowUpId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");

  // Fetch notifications
  const { data: notifications, isLoading, isError, refetch } = useQuery<Notification[]>({
    queryKey: ["notifications"],
    queryFn: async () => {
      const res = await api.get("/notifications/");
      return res.data;
    },
    staleTime: 20_000,
    refetchInterval: 45_000,
    refetchIntervalInBackground: false,
  });

  // Mutation: Mark single as read
  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.put(`/notifications/${id}/read`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
    },
  });

  // Mutation: Mark all as read
  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      await api.put("/notifications/read-all");
    },
    onSuccess: () => {
      toast.success("All notifications marked as read");
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
    },
    onError: () => {
      toast.error("Failed to mark notifications as read");
    },
  });

  // Mutation: Complete follow-up directly from notification
  const completeFollowUpMutation = useMutation({
    mutationFn: async (followUpId: string) => {
      setCompletingFollowUpId(followUpId);
      const res = await api.post(`/follow-ups/${followUpId}/complete`, {});
      return res.data;
    },
    onSuccess: () => {
      toast.success("Follow-up marked as completed!");
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
      queryClient.invalidateQueries({ queryKey: ["follow-ups"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-today"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-upcoming"] });
    },
    onError: () => {
      toast.error("Failed to complete follow-up");
    },
    onSettled: () => {
      setCompletingFollowUpId(null);
    },
  });

  const unreadCount = notifications?.filter((n) => !n.is_read).length || 0;
  const visibleNotifications = (notifications || []).filter((n) =>
    filterMode === "unread" ? !n.is_read : true
  );

  // Check if a notification is a follow-up reminder
  const isFollowUpReminder = (n: Notification) =>
    n.type === "follow_up_due" || n.type === "follow_up_overdue" || n.type === "follow_up_approaching";

  return (
    <RequireAuth>
      <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-[#f8fafc]">
        <Sidebar />
        <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {/* Frosted-Glass Top Bar */}
          <div className="sticky top-0 z-10 crm-topbar px-4 sm:px-6 lg:px-8 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-extrabold text-[#111827] tracking-tight flex items-center gap-2">
                <Bell className="w-5 h-5 text-[#0f172a]" />
                Notifications
              </h1>
              {unreadCount > 0 && (
                <span className="bg-[#0f172a] text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                  {unreadCount} unread
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {/* All / Unread filter */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setFilterMode("all")}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                    filterMode === "all"
                      ? "bg-white text-[#111827] shadow-xs"
                      : "text-slate-500 hover:text-[#0f172a]"
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode("unread")}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                    filterMode === "unread"
                      ? "bg-white text-[#111827] shadow-xs"
                      : "text-slate-500 hover:text-[#0f172a]"
                  }`}
                >
                  Unread ({unreadCount})
                </button>
              </div>

              {unreadCount > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs h-9 px-3.5 rounded-xl border-slate-200 text-[#0f172a] hover:bg-slate-100 font-semibold"
                  onClick={() => markAllReadMutation.mutate()}
                  loading={markAllReadMutation.isPending}
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark all read
                </Button>
              )}
            </div>
          </div>

          {/* Body — Clean, airy list */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 w-full space-y-2.5">
            {isLoading ? (
              <div className="space-y-3.5">
                {[...Array(4)].map((_, i) => (
                  <Card key={i} className="animate-pulse rounded-[12px] border-slate-200/80">
                    <CardContent className="p-5 flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-slate-200 flex-shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 bg-slate-200 rounded w-1/4" />
                        <div className="h-3 bg-slate-200 rounded w-1/2" />
                      </div>
                      <div className="hidden lg:flex gap-2">
                        <div className="h-8 w-24 bg-slate-200 rounded-xl" />
                        <div className="h-8 w-24 bg-slate-200 rounded-xl" />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : isError ? (
              <Card className="rounded-[12px] border-slate-200/80">
                <CardContent className="py-10 text-center space-y-3">
                  <p className="text-destructive text-sm font-medium">
                    Failed to load notifications. Please try again.
                  </p>
                  <Button variant="outline" size="sm" onClick={() => refetch()} className="text-xs">
                    Retry
                  </Button>
                </CardContent>
              </Card>
            ) : visibleNotifications.length === 0 ? (
              <Card className="rounded-[12px] border-slate-200/80">
                <CardContent className="py-16 text-center">
                  <div className="w-14 h-14 rounded-[12px] bg-[#0f172a]/10 text-[#0f172a] flex items-center justify-center mx-auto mb-3">
                    <Bell className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-bold text-[#111827]">
                    {filterMode === "unread" ? "No unread notifications" : "No notifications yet"}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                    You are all caught up! New alerts about follow-ups and leads will appear here.
                  </p>
                </CardContent>
              </Card>
            ) : (
              visibleNotifications.map((n) => {
                const isActiveOverdue =
                  (n.type === "follow_up_overdue" || n.follow_up_status === "overdue") &&
                  n.follow_up_status !== "completed" &&
                  n.follow_up_status !== "cancelled";
                const isReminder = isFollowUpReminder(n);
                const overdueLabel = getOverdueDurationLabel(n);
                const targetHref = n.client_id ? `/clients/${n.client_id}` : "/follow-ups";

                return (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (!n.is_read) markReadMutation.mutate(n.id);
                      router.push(targetHref);
                    }}
                    className={`w-full rounded-[12px] border px-6 py-5 transition-all hover:shadow-sm cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      isActiveOverdue
                        ? "border-rose-200/80 border-l-4 border-l-rose-500 bg-rose-50/25 hover:bg-rose-50/40"
                        : !n.is_read
                        ? "border-slate-200 border-l-4 border-l-[#0f172a] bg-white hover:bg-slate-50/60"
                        : "border-slate-200/70 bg-white/60 opacity-80 hover:opacity-100"
                    }`}
                  >
                    {/* Left: Icon + Clean 3-Line Hierarchy */}
                    <div className="flex items-start gap-4 flex-1 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 ${
                          isActiveOverdue
                            ? "bg-rose-100 text-rose-600"
                            : !n.is_read
                            ? "bg-[#0f172a]/10 text-[#0f172a]"
                            : "bg-slate-100 text-slate-400"
                        }`}
                      >
                        {isActiveOverdue ? (
                          <AlertTriangle className="w-5 h-5" />
                        ) : isReminder ? (
                          <CalendarClock className="w-5 h-5" />
                        ) : (
                          <Bell className="w-5 h-5" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        {/* Line 1: Client Name + Follow-up Title + Status Pill + Time */}
                        <div className="flex flex-wrap items-center gap-2">
                          {!n.is_read && (
                            <span className="w-2 h-2 rounded-full bg-[#0f172a] flex-shrink-0" title="Unread" />
                          )}
                          <span className={`text-sm truncate ${!n.is_read ? "font-bold text-[#111827]" : "font-semibold text-slate-800"}`}>
                            {n.client_name || n.title}
                          </span>
                          {isReminder && n.follow_up_title && (
                            <span className="text-sm text-slate-500 truncate">
                              — {n.follow_up_title}
                            </span>
                          )}

                          {overdueLabel ? (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                              {overdueLabel}
                            </span>
                          ) : n.follow_up_status === "completed" ? (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                              Completed
                            </span>
                          ) : isReminder ? (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                              Scheduled
                            </span>
                          ) : null}

                          <span className="text-xs text-slate-400 ml-auto whitespace-nowrap">
                            {formatRelativeTime(n.created_at)}
                          </span>
                        </div>

                        {/* Line 2: Notification Type (e.g. Missed Follow-up) */}
                        <div className="text-xs font-medium text-slate-600">
                          {getNotificationTypeLabel(n.type)}
                        </div>

                        {/* Line 3: Date & Time (or body for system alerts) */}
                        {n.follow_up_date ? (
                          <div className="flex items-center gap-1.5 text-xs text-slate-500">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>
                              {formatDate(n.follow_up_date)}
                              {n.follow_up_time ? `, ${formatTime12h(n.follow_up_time)}` : ""}
                            </span>
                          </div>
                        ) : !isReminder && n.body ? (
                          <div className="text-xs text-slate-500 truncate max-w-2xl">
                            {n.body}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Right: Minimal Uniform Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 pl-12 lg:pl-0 lg:flex-shrink-0">
                      {!n.is_read && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 rounded-lg text-slate-400 hover:text-[#0f172a] hover:bg-slate-100"
                          title="Mark as read"
                          onClick={(e) => {
                            e.stopPropagation();
                            markReadMutation.mutate(n.id);
                          }}
                        >
                          <Check className="w-4 h-4" />
                        </Button>
                      )}

                      {isReminder && n.client_id && (
                        <Link
                          href={`/clients/${n.client_id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex"
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border-slate-200 text-slate-700 hover:border-[#0f172a] hover:text-[#0f172a]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </Button>
                        </Link>
                      )}

                      {isReminder && n.client_phone && (
                        <a
                          href={`tel:${n.client_phone}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex"
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border-slate-200 text-slate-700 hover:border-emerald-500 hover:text-emerald-600"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>Call</span>
                          </Button>
                        </a>
                      )}

                      {isReminder && n.follow_up_id && n.follow_up_status !== "completed" && n.follow_up_status !== "cancelled" && (
                        <Button
                          size="sm"
                          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-[#0f172a] hover:bg-[#111827] text-white"
                          onClick={(e) => {
                            e.stopPropagation();
                            completeFollowUpMutation.mutate(n.follow_up_id!);
                          }}
                          disabled={completingFollowUpId !== null}
                          loading={completingFollowUpId === n.follow_up_id}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Complete</span>
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </main>
      </div>
    </RequireAuth>
  );
}
