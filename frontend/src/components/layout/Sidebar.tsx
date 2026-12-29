"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  UserPlus,
  CalendarClock,
  Bell,
  LogOut,
  Menu,
  X,
  ShieldCheck,
} from "lucide-react";
import { useState, useEffect, useLayoutEffect } from "react";
import { useAuthStore } from "@/store/authStore";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: "notif";
  id?: string;
}

const PRIMARY_NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: UserPlus },
  { href: "/clients", label: "Clients", icon: Users },
  { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock },
];

const SECONDARY_NAV: NavItem[] = [
  { href: "/notifications", label: "Notifications", icon: Bell, badgeKey: "notif" },
];

let cachedCollapsed: boolean | null = null;

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, clearAuth, setUser, initFromStorage } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => cachedCollapsed ?? false);
  const [enableTransition, setEnableTransition] = useState(false);

  useLayoutEffect(() => {
    try {
      if (cachedCollapsed === null) {
        cachedCollapsed = localStorage.getItem("leadflow_sidebar_collapsed") === "true";
      }
      if (cachedCollapsed !== collapsed) {
        setCollapsed(cachedCollapsed);
      }
    } catch { }
    const frame = requestAnimationFrame(() => setEnableTransition(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    initFromStorage();
  }, [initFromStorage]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  // Pre-warm CRM routes immediately for instant tab switching
  useEffect(() => {
    const routes = [
      "/dashboard",
      "/leads",
      "/clients",
      "/follow-ups",
      "/notifications",
      ...(user?.role === "admin" ? ["/admin", "/security-settings"] : []),
    ];
    routes.forEach((href) => {
      if (href !== pathname) {
        router.prefetch(href);
      }
    });
  }, [pathname, router, user?.role]);

  const toggleCollapsed = () => {
    setEnableTransition(true);
    setCollapsed((prev) => {
      const next = !prev;
      cachedCollapsed = next;
      try {
        localStorage.setItem("leadflow_sidebar_collapsed", String(next));
      } catch { }
      return next;
    });
  };

  // Sync profile with backend /auth/me
  const { data: meData } = useQuery({
    queryKey: ["current-user-profile"],
    queryFn: async () => {
      const res = await api.get("/auth/me");
      if (res.data) {
        setUser(res.data);
      }
      return res.data;
    },
    enabled: isAuthenticated && !user,
    staleTime: 5 * 60_000,
  });

  const currentUser = meData ?? user;

  // Notifications unread count
  const { data: unreadData } = useQuery<{ count: number }>({
    queryKey: ["unread-notifications-count"],
    queryFn: async () => {
      const res = await api.get("/notifications/unread-count");
      return res.data;
    },
    enabled: !!currentUser,
    staleTime: 30_000,
    refetchInterval: 45_000,
    refetchIntervalInBackground: false,
  });

  const unreadCount = unreadData?.count ?? 0;
  const isAdmin = currentUser?.role === "admin";

  async function handleLogout() {
    try {
      await api.post("/auth/logout");
    } catch { }
    clearAuth();
    router.push("/login");
  }

  const adminItem: NavItem = {
    href: "/admin",
    label: "Admin Panel",
    icon: ShieldCheck,
    id: "nav-admin",
  };

  const commNav: NavItem[] = isAdmin ? [...SECONDARY_NAV, adminItem] : SECONDARY_NAV;

  const renderNavContent = (isMobile = false) => {
    const isCollapsed = !isMobile && collapsed;

    return (
    <div className={cn("flex flex-col h-full text-[#111827]", isMobile ? "bg-[#f7f7f5]" : "bg-white text-[#374151] border-r border-[#e5e7eb]")}>
      {/* ── Brand Logo / Header (clean, no heavy container box) ── */}
      <div
        className={cn(
          isMobile ? "px-6 pt-14 pb-2 flex items-center" : "border-b border-[#e5e7eb] flex items-center",
          isCollapsed ? "px-2 py-4 justify-center" : "px-4 py-4 justify-between"
        )}
      >
        {!isCollapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <svg
              className="w-5 h-5 text-[#0f172a] shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M4 17L10 11L14 15L20 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="20" cy="7" r="2" fill="currentColor" />
            </svg>
            <div className="min-w-0">
              <span className={cn("font-bold text-[#111827] tracking-tight block leading-none", isMobile ? "text-[32px]" : "text-[17px]")}>
                {isMobile ? "IVR CRM" : "LeadFlow"}
              </span>
              <p className="text-[11px] font-medium text-slate-500 truncate mt-1 flex items-center gap-1">
                {currentUser?.branch === "both"
                  ? "Chennai & Hosur"
                  : currentUser?.branch
                  ? `${currentUser.branch.charAt(0).toUpperCase() + currentUser.branch.slice(1)} Branch`
                  : isAdmin
                  ? "Central Organization"
                  : "Workspace"}
              </p>
            </div>
          </div>
        )}

        {!isMobile && (
          <button
            id="desktop-sidebar-toggle"
            type="button"
            onClick={toggleCollapsed}
            title={isCollapsed ? "Expand menu" : "Collapse to icons"}
            aria-label={isCollapsed ? "Expand menu" : "Collapse to icons"}
            className="w-10 h-10 rounded-[12px] border-[1.5px] border-[#111827] bg-white text-[#111827] hover:bg-[#f3f4f6] grid place-items-center transition-colors shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* ── Navigation Items List (Payroll Menu Style) ── */}
      <div className={cn("flex-1 overflow-y-auto scrollbar-thin", isMobile ? "px-3 pt-6 pb-4 space-y-1" : "py-3.5 space-y-1.5", isCollapsed ? "px-2.5 flex flex-col items-center" : !isMobile && "px-3")}>
        {[...PRIMARY_NAV, ...commNav].map((item, itemIndex) => {
          const { href, label, icon: Icon, badgeKey, id } = item;
          const navId = id || `nav-${label.toLowerCase().replace(/[\s&]+/g, "-")}`;
          const isActive = pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
          const count = badgeKey === "notif" ? unreadCount : 0;
          const isAdminItem = href === "/admin";

          return (
            <div key={href}>
              {isMobile && itemIndex === 0 && (
                <p className="px-4 pb-2 text-[12px] font-semibold tracking-[0.14em] text-[#9ca3af]">TABS</p>
              )}
              {isMobile && itemIndex === PRIMARY_NAV.length && (
                <>
                  <div className="mx-4 my-5 border-t border-[#e5e7eb]" />
                  <p className="px-4 pb-2 text-[12px] font-semibold tracking-[0.14em] text-[#9ca3af]">MORE</p>
                </>
              )}
            <Link
              key={href}
              id={navId}
              href={href}
              prefetch={true}
              title={isCollapsed ? label : undefined}
              onClick={() => setOpen(false)}
              className={cn(
                "relative group flex items-center transition-colors duration-150",
                isMobile
                  ? "w-full justify-between px-4 py-[13px] rounded-full text-[17px]"
                  : isCollapsed
                  ? "w-11 h-11 p-0 justify-center rounded-[12px] shrink-0 text-[13.8px]"
                  : "w-full justify-between px-3.5 py-2.5 rounded-[8px] overflow-hidden text-[13.8px]",
                isActive
                  ? isMobile ? "bg-[#ececea] text-[#111827] font-semibold" : "bg-[#f3f4f6] text-[#374151] font-semibold"
                  : isMobile ? "text-[#111827] font-medium active:bg-[#ececea]" : "text-[#4b5563] hover:text-[#111827] hover:bg-[#f3f4f6] font-medium"
              )}
            >
              {isActive && !isMobile && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-[20%] bottom-[20%] rounded-r-[3px]",
                    isCollapsed ? "-left-[10px] w-[4px] bg-[#0f172a]" : "left-0 w-[3px] bg-[#374151]"
                  )}
                />
              )}
              <div className={cn("flex items-center", isCollapsed ? "justify-center" : isMobile ? "gap-4" : "gap-3")}>
                <Icon
                  className={cn(
                    isMobile ? "w-6 h-6 shrink-0" : "w-[18px] h-[18px] transition-colors shrink-0",
                    isActive
                      ? "text-[#374151]"
                      : "text-[#6b7280] group-hover:text-[#111827]"
                  )}
                />
                {!isCollapsed && <span>{label}</span>}
              </div>
              {count > 0 && !isCollapsed && (
                <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#0f172a] text-white text-[10px] font-semibold tabular-nums flex items-center justify-center flex-shrink-0">
                  {count > 99 ? "99+" : count}
                </span>
              )}
              {count > 0 && isCollapsed && (
                <span className="absolute top-1.5 right-2 min-w-4 h-4 px-1 rounded-full bg-[#0f172a] text-white text-[9px] font-semibold tabular-nums flex items-center justify-center">
                  {count > 99 ? "99+" : count}
                </span>
              )}
              {isAdminItem && !isActive && !isCollapsed && (
                <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[#f3f4f6] text-[#374151] tracking-wider border border-[#e5e7eb]">
                  HQ
                </span>
              )}
            </Link>
            </div>
          );
        })}
      </div>

      {/* ── Utility Footer (#f9fafb) ── */}
      <div className={cn(isMobile ? "px-6 pb-8 pt-2" : "border-t border-[#e5e7eb] bg-[#f9fafb]", isCollapsed ? "p-2.5" : !isMobile && "p-4")}>
        <div
          title={isCollapsed ? (currentUser?.name || "User") : undefined}
          className={cn(
            "rounded-xl bg-white border border-[#e5e7eb] flex items-center",
            isCollapsed ? "p-1.5 justify-center" : "p-2.5 gap-3"
          )}
        >
          {!isCollapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#0f172a] truncate leading-tight">
                {currentUser?.name || "User"}
              </p>
              <div className="flex items-center gap-1 mt-1 flex-wrap">
                <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wider bg-[#f3f4f6] text-[#374151] border border-[#e5e7eb]">
                  {isAdmin ? "Admin" : "Employee"}
                </span>
                {currentUser?.branch ? (
                  <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wider bg-[#f3f4f6] text-[#374151] border border-[#e5e7eb]">
                    {currentUser.branch === "both"
                      ? "Both"
                      : currentUser.branch === "hosur"
                      ? "Hosur"
                      : "Chennai"}
                  </span>
                ) : isAdmin ? (
                  <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wider bg-[#f3f4f6] text-[#374151] border border-[#e5e7eb]">
                    All
                  </span>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* Sign Out Button */}
        <button
          id="btn-signout"
          onClick={handleLogout}
          title={isCollapsed ? "Sign out" : undefined}
          aria-label="Sign out"
          className={cn(
            "w-full mt-2.5 flex items-center justify-center rounded-[8px] text-[13px] font-semibold text-[#111827] bg-white border border-[#d1d5db] hover:bg-[#f9fafb] transition-all active:scale-[0.98]",
            isCollapsed ? "p-2.5" : "gap-2 px-3 py-2"
          )}
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {!isCollapsed && <span>Sign out</span>}
        </button>
      </div>
    </div>
    );
  };

  return (
    <>
      {/* Mobile topbar */}
      <div className="lg:hidden sticky top-0 z-30 shrink-0 flex items-center gap-3 px-4 py-2.5 bg-[#f7f7f5]/90 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 flex items-center justify-center text-[#0f172a]">
            <svg
              className="w-5 h-5 stroke-current"
              fill="none"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M3 17l6-6 4 4 8-8" />
              <path d="M17 7h4v4" />
            </svg>
          </div>
          <span className="font-bold text-[#0f172a] text-base tracking-tight">
            LeadFlow
          </span>
        </div>
        <button
          id="mobile-menu-toggle"
          type="button"
          onClick={() => setOpen(!open)}
          aria-label={open ? "Close menu" : "Open menu"}
          className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#e5e7eb] text-[#374151] hover:text-[#0f172a] hover:bg-[#f9fafb] transition-colors"
        >
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile drawer — Muse-style sliding menu, content peeks on the right */}
      <div className={cn("lg:hidden fixed inset-0 z-50 flex", !open && "pointer-events-none")} aria-hidden={!open}>
        <div className={cn("w-[82vw] max-w-[340px] flex flex-col h-[100dvh] shadow-[24px_0_60px_rgba(0,0,0,0.18)] transition-transform duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform", open ? "translate-x-0" : "-translate-x-full")}>
          {renderNavContent(true)}
        </div>
        <div className={cn("flex-1 bg-slate-950/25 transition-opacity duration-[380ms]", open ? "opacity-100" : "opacity-0")} onClick={() => setOpen(false)} />
      </div>

      {/* Desktop sidebar */}
      <aside
        className={cn(
          "hidden lg:flex flex-col h-screen sticky top-0 flex-shrink-0 z-20 transform-gpu [contain:layout_style]",
          enableTransition && "transition-[width] duration-150 ease-out",
          collapsed ? "w-[72px]" : "w-64"
        )}
      >
        {renderNavContent(false)}
      </aside>
    </>
  );
}
