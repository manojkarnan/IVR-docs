"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Eye, EyeOff, AlertCircle, ArrowRight, ChevronDown, Check, Lock } from "lucide-react";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/lib/utils";
import QuickAccessModules from "@/components/auth/QuickAccessModules";

const schema = z.object({
  email: z.string().min(1, "Username or email is required"),
  password: z.string().min(1, "Password is required"),
});

type FormData = z.infer<typeof schema>;
type PortalMode = "crm" | "payroll";
type LoginMode = "employee" | "admin";
type ProtectedSectionId = "material_spec" | "petty_cash";

const PROTECTED_SECTIONS: { id: ProtectedSectionId; label: string }[] = [
  { id: "material_spec", label: "MATERIAL & SPECIFICATION RECORD" },
  { id: "petty_cash", label: "PETTY CASH MANAGEMENT" },
];

const PAYROLL_AUTH_KEY = "ivr_energy_auth_v1";

export default function LoginPage() {
  const router = useRouter();
  const { setAuth } = useAuthStore();
  const [view, setView] = useState<"hub" | "signin">("hub");
  const [portal, setPortal] = useState<PortalMode>("crm");
  const [mode, setMode] = useState<LoginMode>("employee");
  const [showPass, setShowPass] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [selectedTopOption, setSelectedTopOption] = useState<string | null>(null);
  const [expandedSection, setExpandedSection] = useState<ProtectedSectionId | null>(null);
  const [sectionPin, setSectionPin] = useState("");
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [sectionUnlocking, setSectionUnlocking] = useState(false);
  const [redirectTarget, setRedirectTarget] = useState<string | null>(null);
  const topMenuRef = useRef<HTMLDivElement>(null);
  const sectionPinInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const expandParam = params.get("expand");
    if (params.get("portal") === "payroll") {
      setPortal("payroll");
      setView("signin");
    }
    if (expandParam === "material_spec" || expandParam === "petty_cash") {
      const matched = PROTECTED_SECTIONS.find((s) => s.id === expandParam);
      if (matched) {
        setTopMenuOpen(true);
        setExpandedSection(matched.id);
        setSelectedTopOption(matched.label);
      }
    }
    const nextParam = params.get("next");
    if (nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")) {
      setRedirectTarget(nextParam);
      if (nextParam === "/petty-cash") {
        setSelectedTopOption("PETTY CASH MANAGEMENT");
      } else {
        setView("signin");
      }
    }
  }, []);

  useEffect(() => {
    if (topMenuOpen && expandedSection) {
      const timer = setTimeout(() => {
        sectionPinInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [topMenuOpen, expandedSection]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (topMenuRef.current && !topMenuRef.current.contains(e.target as Node)) {
        setTopMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTopMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      setParallax({ x: nx, y: ny });
    };
    window.addEventListener("mousemove", handleMove, { passive: true });
    return () => window.removeEventListener("mousemove", handleMove);
  }, []);

  function handleToggleSection(section: { id: ProtectedSectionId; label: string }) {
    setSectionPin("");
    setSectionError(null);
    if (expandedSection === section.id) {
      setExpandedSection(null);
      return;
    }
    setSelectedTopOption(section.label);
    setExpandedSection(section.id);
  }

  async function handleUnlockSection(e: React.FormEvent, sectionId: ProtectedSectionId) {
    e.preventDefault();
    if (!/^\d{6}$/.test(sectionPin)) {
      setSectionError("Enter a valid 6-digit PIN.");
      return;
    }
    setSectionUnlocking(true);
    setSectionError(null);
    try {
      const { data } = await api.post("/section-access/verify-pin", {
        section: sectionId,
        pin: sectionPin,
      });
      if (data?.unlocked && data?.redirect_to) {
        window.location.href = data.redirect_to;
        return;
      }
      setSectionError("Unable to verify PIN.");
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setSectionError(typeof detail === "string" ? detail : "Incorrect PIN.");
    } finally {
      setSectionUnlocking(false);
    }
  }

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  async function onSubmit(values: FormData) {
    setErrorMessage(null);

    if (portal === "payroll") {
      try {
        const { data } = await api.post("/section-access/payroll-login", {
          user_id: values.email.trim(),
          password: values.password,
        });
        if (data?.unlocked) {
          sessionStorage.setItem(PAYROLL_AUTH_KEY, "1");
          toast.success(`Welcome to IVR Energy Payroll Portal (${data.label})!`);
          window.location.href = data.redirect_to || "/payroll/index.html";
          return;
        }
      } catch (err: unknown) {
        const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
        const msg = typeof detail === "string" ? detail : "Invalid Payroll User ID or Password.";
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }
      return;
    }

    try {
      const endpoint = mode === "admin" ? "/auth/admin-login" : "/auth/login";
      const { data } = await api.post(endpoint, {
        email: values.email.trim().toLowerCase(),
        password: values.password,
      });

      setAuth(data.user, data.access_token, data.refresh_token);

      const params =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const nextParam = params?.get("next");
      const safeNext =
        nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
          ? nextParam
          : null;

      if (safeNext) {
        toast.success(`Welcome back, ${data.user.name}!`);
        router.push(safeNext);
      } else if (mode === "admin") {
        toast.success(`Welcome Administrator, ${data.user.name}!`);
        router.push("/admin");
      } else {
        toast.success(`Welcome back, ${data.user.name}!`);
        router.push("/dashboard");
      }
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: { detail?: unknown } } };
      let msg = "Invalid email or password.";
      if (!e?.response) {
        msg = "Cannot reach backend server. Please verify the FastAPI backend is running on port 8000.";
      } else if (e.response?.data?.detail) {
        msg =
          typeof e.response.data.detail === "string"
            ? e.response.data.detail
            : JSON.stringify(e.response.data.detail);
      } else if (e.response?.status === 401) {
        msg = "Incorrect email or password.";
      } else if (e.response?.status === 403) {
        msg =
          mode === "admin"
            ? "Access denied: This portal is reserved for authorized System Administrators."
            : "Your account is deactivated. Contact your administrator.";
      } else if ((e.response?.status ?? 0) >= 500) {
        msg = "Backend server error. Please ensure the FastAPI server is running on port 8000.";
      }
      setErrorMessage(msg);
      toast.error(msg);
    }
  }

  const isPayroll = portal === "payroll";
  const isAdmin = !isPayroll && mode === "admin";

  return (
    <div className="min-h-screen bg-[#050505] text-white relative overflow-hidden flex flex-col items-center justify-center gap-8 px-6 py-12 selection:bg-white selection:text-[#050505]">
      {/* SVG Gooey Filter for Liquid-Mercury Blobs */}
      <svg className="hidden" aria-hidden="true">
        <defs>
          <filter id="mercury-goo">
            <feGaussianBlur in="SourceGraphic" stdDeviation="24" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 28 -10"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* Ambient Liquid-Mercury Field with Mouse Parallax */}
      <div
        className="absolute inset-0 pointer-events-none select-none overflow-hidden opacity-45"
        style={{ filter: "url(#mercury-goo)" }}
      >
        <div
          className="absolute rounded-full blur-2xl transition-transform duration-500 ease-out"
          style={{
            width: 380,
            height: 380,
            top: "8%",
            right: "10%",
            background: "radial-gradient(circle at 35% 35%, #e0e0e0 0%, #a8a8a8 45%, #555555 100%)",
            transform: `translate3d(${parallax.x * -28}px, ${parallax.y * -22}px, 0)`,
          }}
        />
        <div
          className="absolute rounded-full blur-2xl transition-transform duration-700 ease-out"
          style={{
            width: 300,
            height: 300,
            top: "26%",
            right: "22%",
            background: "radial-gradient(circle at 30% 30%, #f5f5f5 0%, #9e9e9e 50%, #444444 100%)",
            transform: `translate3d(${parallax.x * 24}px, ${parallax.y * 18}px, 0)`,
          }}
        />
        <div
          className="absolute rounded-full blur-2xl transition-transform duration-700 ease-out"
          style={{
            width: 340,
            height: 340,
            bottom: "-6%",
            left: "-4%",
            background: "radial-gradient(circle at 40% 40%, #d4d4d4 0%, #888888 60%, #2b2b2b 100%)",
            transform: `translate3d(${parallax.x * 20}px, ${parallax.y * -16}px, 0)`,
          }}
        />
        <div
          className="absolute rounded-full blur-xl transition-transform duration-500 ease-out"
          style={{
            width: 170,
            height: 170,
            bottom: "18%",
            right: "14%",
            background: "radial-gradient(circle at 35% 35%, #ffffff 0%, #999999 65%, #525252 100%)",
            transform: `translate3d(${parallax.x * -18}px, ${parallax.y * 24}px, 0)`,
          }}
        />
      </div>

      {/* Subtle vignette overlay for crisp typography contrast */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(circle at 30% 50%, rgba(5,5,5,0.45) 0%, rgba(5,5,5,0.88) 75%)",
        }}
      />

      {/* Top-Left Dropdown */}
      <div ref={topMenuRef} className="fixed top-4 left-4 sm:top-6 sm:left-6 z-30">
        <button
          id="login-top-dropdown"
          type="button"
          onClick={() => setTopMenuOpen((prev) => !prev)}
          aria-expanded={topMenuOpen}
          aria-haspopup="menu"
          aria-label={selectedTopOption ?? "Open menu"}
          title={selectedTopOption ?? "Open menu"}
          className="w-9 h-9 inline-flex items-center justify-center rounded-full border border-white/15 bg-black/60 backdrop-blur-xl text-neutral-200 hover:text-white hover:border-white/30 transition-all shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          <ChevronDown
            strokeWidth={2.75}
            className={cn(
              "w-5 h-5 text-white transition-transform duration-200",
              topMenuOpen && "rotate-180"
            )}
          />
        </button>

        {topMenuOpen && (
          <div
            role="menu"
            className="mt-2 w-80 rounded-xl border border-white/15 bg-[#0a0a0a]/95 backdrop-blur-xl p-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.75)] [color-scheme:dark]"
          >
            {PROTECTED_SECTIONS.map((option) => {
              const isExpanded = expandedSection === option.id;
              const isSelected = isExpanded || selectedTopOption === option.label;
              return (
                <div key={option.id} className="rounded-lg">
                  <button
                    id={`top-menu-section-${option.id}`}
                    type="button"
                    role="menuitem"
                    aria-expanded={isExpanded}
                    onClick={() => handleToggleSection(option)}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-left text-xs font-medium transition-colors focus:outline-none",
                      isExpanded
                        ? "bg-white/10 text-white font-semibold border border-white/15"
                        : isSelected
                          ? "bg-white/[0.08] text-white font-semibold"
                          : "text-neutral-200 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    <span className="truncate">{option.label}</span>
                    <ChevronDown
                      className={cn(
                        "w-3.5 h-3.5 shrink-0 transition-transform duration-200",
                        isExpanded && "rotate-180"
                      )}
                    />
                  </button>

                  <div
                    className={cn(
                      "grid transition-all duration-200 ease-out",
                      isExpanded
                        ? "grid-rows-[1fr] opacity-100 mt-1.5 mb-1.5"
                        : "grid-rows-[0fr] opacity-0 pointer-events-none"
                    )}
                  >
                    <div className="overflow-hidden">
                      <form
                        onSubmit={(e) => handleUnlockSection(e, option.id)}
                        className="px-2 py-2.5 rounded-lg bg-white/[0.04] border border-white/10 space-y-2"
                      >
                        <div className="flex items-center gap-1.5">
                          <div className="relative flex-1 min-w-0">
                            <Lock className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              ref={isExpanded ? sectionPinInputRef : undefined}
                              id={`pin-input-${option.id}`}
                              type="password"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={6}
                              autoComplete="one-time-code"
                              placeholder="Enter 6-digit PIN"
                              disabled={!isExpanded || sectionUnlocking}
                              value={isExpanded ? sectionPin : ""}
                              onChange={(e) => {
                                const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 6);
                                setSectionPin(digitsOnly);
                                if (sectionError) setSectionError(null);
                              }}
                              className="login-dark-input w-full h-9 pl-8 pr-2.5 rounded-md bg-black/50 border border-white/15 text-xs text-white placeholder:text-neutral-500 placeholder:tracking-normal tracking-[0.16em] focus:outline-none focus:border-white/45 transition-colors"
                            />
                          </div>
                          <button
                            id={`pin-unlock-${option.id}`}
                            type="submit"
                            disabled={!isExpanded || sectionUnlocking}
                            className="h-9 px-3 rounded-md bg-white text-[#050505] text-[11px] font-bold uppercase tracking-wider hover:bg-neutral-200 active:scale-[0.98] disabled:opacity-60 transition-all shrink-0"
                          >
                            {sectionUnlocking ? "..." : "Unlock"}
                          </button>
                        </div>
                        {isExpanded && sectionError && (
                          <p
                            id={`pin-error-${option.id}`}
                            className="text-[11px] text-red-400 flex items-center gap-1.5 leading-snug"
                          >
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{sectionError}</span>
                          </p>
                        )}
                      </form>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Access Modules Hub OR Selected Portal Sign-In */}
      {view === "hub" ? (
        <QuickAccessModules
          onOpenPortal={(targetPortal) => {
            setPortal(targetPortal);
            setErrorMessage(null);
            setView("signin");
          }}
        />
      ) : (
      <div className="relative z-10 w-full max-w-5xl space-y-6">
        <button
          type="button"
          onClick={() => {
            setErrorMessage(null);
            setView("hub");
          }}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/15 bg-black/50 backdrop-blur-xl text-xs text-neutral-300 hover:text-white hover:border-white/35 transition-all"
        >
          <span>← Back to Modules</span>
        </button>

      {/* Main Split Container */}
      <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        {/* Left: Editorial Typography */}
        <div className="lg:col-span-6 text-left space-y-6">
          <div className="inline-flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.85)]" />
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.22em] text-neutral-300">
              {isPayroll
                ? "IVR ENERGY // PAYROLL & PAYSLIP PORTAL"
                : isAdmin
                  ? "SYSTEM CONTROL // HQ PORTAL"
                  : "LEADFLOW CRM // WORKSPACE"}
            </span>
          </div>

          <h1 className="text-5xl sm:text-6xl lg:text-7xl font-extrabold text-white tracking-[-0.045em] leading-[0.95]">
            {isPayroll ? (
              <>
                PAYROLL
                <br />
                <span className="text-neutral-400">PORTAL.</span>
              </>
            ) : isAdmin ? (
              <>
                ADMIN
                <br />
                <span className="text-neutral-400">ACCESS.</span>
              </>
            ) : (
              <>
                SIGN IN
                <br />
                <span className="text-neutral-400">TO FLOW.</span>
              </>
            )}
          </h1>

          <div className="pt-2 font-mono-tech text-[11px] uppercase tracking-[0.16em] text-neutral-500">
            Chennai · Hosur · Branch-Isolated Security
          </div>
        </div>

        {/* Right: Minimal Dark Glass Auth Panel */}
        <div className="lg:col-span-6 w-full max-w-md lg:ml-auto">
          <div className="rounded-2xl border border-white/15 bg-black/55 backdrop-blur-xl p-7 sm:p-9 shadow-[0_24px_80px_rgba(0,0,0,0.65)] [color-scheme:dark]">
            {/* Portal Selector: CRM Portal vs Payroll Portal */}
            <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.06] border border-white/10 mb-3">
              <button
                type="button"
                id="portal-crm-tab"
                onClick={() => {
                  setPortal("crm");
                  setErrorMessage(null);
                }}
                className={cn(
                  "flex-1 py-2 rounded-full text-xs font-semibold transition-all duration-200",
                  portal === "crm"
                    ? "bg-white text-[#050505] shadow-sm"
                    : "text-neutral-400 hover:text-white"
                )}
              >
                CRM Portal
              </button>
              <button
                type="button"
                id="portal-payroll-tab"
                onClick={() => {
                  setPortal("payroll");
                  setErrorMessage(null);
                }}
                className={cn(
                  "flex-1 py-2 rounded-full text-xs font-semibold transition-all duration-200",
                  portal === "payroll"
                    ? "bg-white text-[#050505] shadow-sm"
                    : "text-neutral-400 hover:text-white"
                )}
              >
                Payroll Portal
              </button>
            </div>

            {/* CRM Role Switcher (Employee / Admin) */}
            {!isPayroll ? (
              <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/10 mb-7">
                <button
                  type="button"
                  onClick={() => {
                    setMode("employee");
                    setErrorMessage(null);
                  }}
                  className={cn(
                    "flex-1 py-1.5 rounded-full text-[11px] font-semibold transition-all duration-200",
                    mode === "employee"
                      ? "bg-white/15 text-white shadow-sm"
                      : "text-neutral-400 hover:text-white"
                  )}
                >
                  Employee
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("admin");
                    setErrorMessage(null);
                  }}
                  className={cn(
                    "flex-1 py-1.5 rounded-full text-[11px] font-semibold transition-all duration-200",
                    mode === "admin"
                      ? "bg-white/15 text-white shadow-sm"
                      : "text-neutral-400 hover:text-white"
                  )}
                >
                  Admin
                </button>
              </div>
            ) : (
              <div className="mb-7" />
            )}

            {errorMessage && (
              <div className="mb-6 p-3.5 rounded-xl text-xs flex items-start gap-2.5 bg-red-500/10 border border-red-400/30 text-red-200">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-400" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
              {/* Username / Email — bottom-border-only with sliding silver glow bar */}
              <div>
                <label className="block font-mono-tech text-[10px] uppercase tracking-[0.18em] text-neutral-400 mb-2">
                  {isPayroll
                    ? "Payroll User ID"
                    : isAdmin
                      ? "Admin Username / Email"
                      : "Employee Username / Email"}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder={
                      isPayroll
                        ? "IVR@2026"
                        : isAdmin
                          ? "admin@leadflow.com"
                          : "username or email"
                    }
                    autoComplete="username"
                    className={cn(
                      "login-dark-input peer w-full bg-transparent border-0 border-b py-3 pr-2 text-sm text-white placeholder:text-neutral-600 focus:outline-none transition-colors",
                      errors.email ? "border-red-400" : "border-white/20"
                    )}
                    {...register("email")}
                  />
                  <span
                    className={cn(
                      "pointer-events-none absolute left-0 bottom-0 h-[2px] w-full origin-left scale-x-0 transition-transform duration-300 peer-focus:scale-x-100",
                      errors.email
                        ? "bg-red-400 shadow-[0_0_12px_rgba(248,113,113,0.7)]"
                        : "bg-gradient-to-r from-white via-neutral-200 to-neutral-400 shadow-[0_0_14px_rgba(255,255,255,0.65)]"
                    )}
                  />
                </div>
                {errors.email && (
                  <p className="text-xs mt-1.5 text-red-400">{errors.email.message}</p>
                )}
              </div>

              {/* Password — bottom-border-only with sliding silver glow bar */}
              <div>
                <label className="block font-mono-tech text-[10px] uppercase tracking-[0.18em] text-neutral-400 mb-2">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPass ? "text" : "password"}
                    placeholder="••••••••••"
                    autoComplete="current-password"
                    className={cn(
                      "login-dark-input peer w-full bg-transparent border-0 border-b py-3 pr-9 text-sm text-white placeholder:text-neutral-600 focus:outline-none transition-colors",
                      errors.password ? "border-red-400" : "border-white/20"
                    )}
                    {...register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="z-10 absolute right-0 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white focus:outline-none transition-colors p-1"
                    tabIndex={-1}
                    aria-label={showPass ? "Hide password" : "Show password"}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <span
                    className={cn(
                      "pointer-events-none absolute left-0 bottom-0 h-[2px] w-full origin-left scale-x-0 transition-transform duration-300 peer-focus:scale-x-100",
                      errors.password
                        ? "bg-red-400 shadow-[0_0_12px_rgba(248,113,113,0.7)]"
                        : "bg-gradient-to-r from-white via-neutral-200 to-neutral-400 shadow-[0_0_14px_rgba(255,255,255,0.65)]"
                    )}
                  />
                </div>
                {errors.password && (
                  <p className="text-xs mt-1.5 text-red-400">{errors.password.message}</p>
                )}
              </div>

              {/* White Pill Submit Button with Expanding Letter-Spacing on Hover */}
              <button
                id="login-submit"
                type="submit"
                disabled={isSubmitting}
                className="w-full h-12 rounded-full bg-white text-[#050505] text-xs font-bold uppercase tracking-[0.06em] hover:tracking-[0.14em] transition-all duration-300 flex items-center justify-center gap-2 mt-4 shadow-[0_8px_30px_rgba(255,255,255,0.18)] hover:bg-neutral-100 active:scale-[0.99] disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    <span>Authenticating</span>
                  </>
                ) : (
                  <>
                    <span>
                      {isPayroll
                        ? "Enter Payroll Portal"
                        : isAdmin
                          ? "Enter Admin Portal"
                          : "Enter Workspace"}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-7 pt-5 border-t border-white/10 flex items-center justify-between text-[11px] text-neutral-500">
              <span className="font-mono-tech uppercase tracking-wider">Authorized Only</span>
              <button
                type="button"
                onClick={() => {
                  if (isPayroll) {
                    setPortal("crm");
                  } else {
                    setMode(isAdmin ? "employee" : "admin");
                  }
                  setErrorMessage(null);
                }}
                className="text-neutral-300 hover:text-white focus:outline-none focus-visible:underline transition-colors font-medium"
              >
                {isPayroll
                  ? "Switch to CRM Portal →"
                  : isAdmin
                    ? "Switch to Employee →"
                    : "Switch to Admin →"}
              </button>
            </div>
          </div>
        </div>
      </div>
      </div>
      )}
    </div>
  );
}
