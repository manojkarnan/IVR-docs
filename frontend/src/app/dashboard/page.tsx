"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  CalendarClock,
  AlertCircle,
  CheckCircle2,
  Clock,
  Plus,
  ArrowRight,
  ChevronRight,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import RequireAuth from "@/components/auth/RequireAuth";
import Sidebar from "@/components/layout/Sidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import type { DashboardStats, FollowUp } from "@/lib/types";
import {
  formatDate,
  priorityColor,
  priorityLabel,
} from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";

// ─── data fetchers ────────────────────────────────────────────────────────────
const fetchStats = async (branch?: string): Promise<DashboardStats> => {
  const params = branch && branch !== "all" ? `?branch=${branch}` : "";
  const { data } = await api.get(`/dashboard/stats${params}`);
  return data;
};
const fetchToday = async (): Promise<FollowUp[]> => {
  const { data } = await api.get("/dashboard/today");
  return data;
};
const fetchUpcoming = async (): Promise<FollowUp[]> => {
  const { data } = await api.get("/dashboard/upcoming?limit=8");
  return data;
};
const fetchOverdue = async (): Promise<FollowUp[]> => {
  const { data } = await api.get("/dashboard/overdue");
  return data;
};

// ─── skeleton ──────────────────────────────────────────────────────────────────
function Skeleton({ className }: { className?: string }) {
  return (
    <div className={`animate-pulse rounded-lg bg-slate-200/70 ${className ?? ""}`} />
  );
}

// ─── follow-up row ─────────────────────────────────────────────────────────────
function FollowUpRow({ fu }: { fu: FollowUp }) {
  return (
    <Link
      href={`/clients/${fu.client_id}`}
      className="flex items-center gap-3 py-2.5 px-3 rounded-lg hover:bg-[#f9fafb] transition-colors border border-transparent hover:border-[#e5e7eb] group"
    >
      <div
        className="w-2 h-2 rounded-full flex-shrink-0"
        style={{ backgroundColor: fu.client_status_color ?? "#0f172a" }}
      />
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold text-[#0f172a] truncate">
          {fu.title}
        </p>
        <p className="text-[11px] text-slate-500 truncate flex items-center gap-1.5 mt-0.5">
          <span className="font-medium text-[#374151]">{fu.client_name}</span>
          {fu.client_company && (
            <>
              <span className="text-slate-300">·</span>
              <span className="truncate">{fu.client_company}</span>
            </>
          )}
        </p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <span className="text-[11px] font-medium text-slate-500 bg-[#f9fafb] border border-[#e5e7eb] px-2 py-0.5 rounded-md tabular-nums">
          {formatDate(fu.follow_up_date)}
        </span>
        {fu.client_priority && (
          <Badge className={`text-[10px] py-0 px-1.5 rounded-md border ${priorityColor(fu.client_priority)}`}>
            {priorityLabel(fu.client_priority)}
          </Badge>
        )}
        <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#0f172a] transition-colors" />
      </div>
    </Link>
  );
}

// ─── follow-up list card ───────────────────────────────────────────────────────
interface FuCardProps {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  pillClass: string;
  items: FollowUp[] | undefined;
  isLoading: boolean;
  emptyMsg: string;
  href: string;
}

function FollowUpCard({ title, icon: Icon, pillClass, items, isLoading, emptyMsg, href }: FuCardProps) {
  return (
    <div className="bg-white rounded-[12px] border border-[#e5e7eb] flex flex-col p-5">
      <div className="flex items-center justify-between pb-3 border-b border-[#e5e7eb] mb-2">
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded-lg ${pillClass}`}>
            <Icon className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-semibold text-[#0f172a]">{title}</h3>
          {items && items.length > 0 && (
            <span className="text-[11px] font-semibold text-[#374151] bg-[#f3f4f6] px-2 py-0.5 rounded-full tabular-nums">
              {items.length}
            </span>
          )}
        </div>
        <Link
          href={href}
          className="text-xs font-medium text-[#374151] hover:text-[#0f172a] flex items-center gap-1 transition-colors"
        >
          View all <ArrowRight className="w-3 h-3" />
        </Link>
      </div>

      <div className="flex-1">
        {isLoading ? (
          <div className="space-y-3 pt-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="flex gap-3 items-center">
                <Skeleton className="w-2 h-2 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
                <Skeleton className="h-4 w-16 rounded-md" />
              </div>
            ))}
          </div>
        ) : !items || items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="w-9 h-9 rounded-full bg-[#ecfdf5] text-[#065f46] flex items-center justify-center mb-2">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <p className="text-xs font-medium text-slate-500">{emptyMsg}</p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {items.map((fu) => (
              <FollowUpRow key={fu.id} fu={fu} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── main dashboard ────────────────────────────────────────────────────────────
function DashboardContent() {
  const { user } = useAuthStore();
  const isAdminOrBoth = user?.role === "admin" || user?.branch === "both";
  const [branchFilter, setBranchFilter] = useState<string>("all");

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ["dashboard-stats", isAdminOrBoth ? branchFilter : "self"],
    queryFn: () => fetchStats(isAdminOrBoth ? branchFilter : undefined),
    staleTime: 60_000,
  });

  const { data: today, isLoading: todayLoading } = useQuery({
    queryKey: ["dashboard-today"],
    queryFn: fetchToday,
    staleTime: 60_000,
  });

  const { data: upcoming, isLoading: upcomingLoading } = useQuery({
    queryKey: ["dashboard-upcoming"],
    queryFn: fetchUpcoming,
    staleTime: 60_000,
  });

  const { data: overdue, isLoading: overdueLoading } = useQuery({
    queryKey: ["dashboard-overdue"],
    queryFn: fetchOverdue,
    staleTime: 60_000,
  });

  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const rightTiles = [
    {
      label: "Due Today",
      value: stats?.follow_ups_today ?? 0,
      pill: "bg-[#fffbeb] text-[#92400e]",
      sub: "Scheduled today",
    },
    {
      label: "Overdue",
      value: stats?.overdue_follow_ups ?? 0,
      pill: "bg-[#fef2f2] text-[#991b1b]",
      sub: "Needs attention",
    },
    {
      label: "Upcoming",
      value: stats?.upcoming_follow_ups ?? 0,
      pill: "bg-[#ede9fe] text-[#5b21b6]",
      sub: "Future queue",
    },
    {
      label: "Won Deals",
      value: stats?.won_leads ?? 0,
      pill: "bg-[#ecfdf5] text-[#065f46]",
      sub: "Closed won",
    },
  ];

  const navCards = [
    {
      href: "/clients",
      title: "Client Directory",
      subtitle: "Manage active solar installations, statuses, and application numbers.",
      icon: Users,
    },
    {
      href: "/leads",
      title: "Lead Pipeline",
      subtitle: "Qualify incoming inquiries, assign priorities, and convert leads to clients.",
      icon: UserPlus,
    },
    {
      href: "/follow-ups",
      title: "Follow-ups & Schedule",
      subtitle: "Track due, overdue, and completed customer calls in chronological order.",
      icon: CalendarClock,
    },
  ];

  return (
    <div className="flex flex-col h-full bg-[#f8fafc]">
      {/* ── Payroll-Matched Top Bar ── */}
      <header className="sticky top-0 z-10 crm-topbar px-4 sm:px-7 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold text-[#0f172a] tracking-tight">
            Overview
          </h1>
          <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#f3f4f6] text-[#374151] border border-[#e5e7eb]">
            {user?.branch === "both"
              ? "Chennai & Hosur"
              : user?.branch
              ? `${user.branch.charAt(0).toUpperCase() + user.branch.slice(1)} Branch`
              : "All Branches"}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="hidden sm:inline text-xs font-medium text-slate-500 tabular-nums px-2.5 py-1.5 rounded-lg bg-[#f9fafb] border border-[#e5e7eb]">
            {dateLabel}
          </span>

          {isAdminOrBoth && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="crm-select h-9 px-3 text-xs font-semibold text-[#374151] cursor-pointer"
            >
              <option value="all">All Branches</option>
              <option value="chennai">Chennai</option>
              <option value="hosur">Hosur</option>
            </select>
          )}

          <Link href="/clients/new">
            <Button id="add-client-btn" size="sm" className="h-9 px-4 rounded-lg">
              <Plus className="w-4 h-4" />
              <span>Add Lead</span>
            </Button>
          </Link>
        </div>
      </header>

      {/* ── Body ── */}
      <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6">
        {/* ── Top Row: Light Split Layout (Hero Card Left + 2x2 Metric Grid Right) ── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Hero Card */}
          <div className="lg:col-span-5 saas-card p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Managed Clients
                </span>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#065f46]">
                  Active Pipeline
                </span>
              </div>

              <div className="mt-4">
                {statsLoading ? (
                  <Skeleton className="h-12 w-28" />
                ) : (
                  <p className="text-4xl sm:text-5xl font-bold text-[#0f172a] tracking-tight tabular-nums">
                    {stats?.total_clients ?? 0}
                  </p>
                )}
                <p className="text-xs text-slate-500 mt-2">
                  {stats?.new_leads ?? 0} new leads awaiting contact · {stats?.lost_leads ?? 0} closed lost
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 mt-6 pt-5 border-t border-[#e5e7eb]">
              <Link href="/clients/new">
                <Button size="sm" className="h-9 px-4 rounded-lg">
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Client</span>
                </Button>
              </Link>
              <Link href="/follow-ups">
                <Button variant="outline" size="sm" className="h-9 px-4 rounded-lg">
                  <span>View Follow-ups</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </div>
          </div>

          {/* Right 2x2 Metric Tiles */}
          <div className="lg:col-span-7 grid grid-cols-2 gap-4">
            {rightTiles.map((tile) => (
              <div
                key={tile.label}
                className="crm-stat-card p-5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {tile.label}
                  </span>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${tile.pill}`}>
                    {tile.sub}
                  </span>
                </div>
                {statsLoading ? (
                  <Skeleton className="h-9 w-16 mt-3" />
                ) : (
                  <p className="text-3xl font-bold text-[#0f172a] tracking-tight tabular-nums mt-3">
                    {tile.value}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* ── Bottom Section: Clean 2-Column Clickable Navigation Cards ── */}
        <section>
          <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-3">
            Quick Workspace Navigation
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {navCards.map(({ href, title, subtitle, icon: Icon }) => (
              <Link key={href} href={href} className="group block">
                <div className="bg-white rounded-[12px] border border-[#e5e7eb] p-4 hover:border-[#0f172a]/35 hover:bg-[#f9fafb]/50 transition-all flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-[#f3f4f6] text-[#374151] flex items-center justify-center shrink-0 group-hover:bg-[#0f172a] group-hover:text-white transition-colors">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0f172a] truncate">{title}</p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-[#0f172a] group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* ── Follow-up Activity Streams ── */}
        <section>
          <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-3">
            Follow-up Streams
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <FollowUpCard
              title="Due Today"
              icon={CalendarClock}
              pillClass="bg-[#fffbeb] text-[#92400e]"
              items={today}
              isLoading={todayLoading}
              emptyMsg="No follow-ups due today"
              href="/follow-ups?filter=today"
            />
            <FollowUpCard
              title="Overdue Attention"
              icon={AlertCircle}
              pillClass="bg-[#fef2f2] text-[#991b1b]"
              items={overdue}
              isLoading={overdueLoading}
              emptyMsg="No overdue items"
              href="/follow-ups?filter=overdue"
            />
            <FollowUpCard
              title="Upcoming Schedule"
              icon={Clock}
              pillClass="bg-[#ede9fe] text-[#5b21b6]"
              items={upcoming}
              isLoading={upcomingLoading}
              emptyMsg="No upcoming follow-ups"
              href="/follow-ups?filter=upcoming"
            />
          </div>
        </section>
      </div>
    </div>
  );
}

// ─── page export ───────────────────────────────────────────────────────────────
export default function DashboardPage() {
  return (
    <RequireAuth>
      <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-[#f8fafc]">
        <Sidebar />
        <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
          <DashboardContent />
        </main>
      </div>
    </RequireAuth>
  );
}
