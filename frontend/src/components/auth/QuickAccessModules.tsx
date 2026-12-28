"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Eye,
  EyeOff,
  Lock,
  AlertCircle,
  ArrowRight,
  ChevronDown,
  LayoutDashboard,
  Users,
  Wallet,
  FileSpreadsheet,
} from "lucide-react";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/lib/utils";

export type QuickModuleId = "leadflow" | "payroll" | "petty_cash" | "material_spec";

interface QuickModuleConfig {
  id: QuickModuleId;
  name: string;
  label: string;
  authType: "credentials" | "payroll" | "pin";
  /** Replace with actual image path (e.g. "/icons/leadflow.png") when provided. */
  iconImage?: string;
  PlaceholderIcon: React.ComponentType<{ className?: string }>;
}

const QUICK_MODULES: QuickModuleConfig[] = [
  {
    id: "leadflow",
    name: "LeadFlow",
    label: "CRM Workspace",
    authType: "credentials",
    PlaceholderIcon: LayoutDashboard,
  },
  {
    id: "payroll",
    name: "Payroll",
    label: "Payroll & Payslip",
    authType: "payroll",
    PlaceholderIcon: Users,
  },
  {
    id: "petty_cash",
    name: "Petty Cash",
    label: "Cash Management",
    authType: "pin",
    PlaceholderIcon: Wallet,
  },
  {
    id: "material_spec",
    name: "Material Specification",
    label: "Spec Records",
    authType: "pin",
    PlaceholderIcon: FileSpreadsheet,
  },
];

const PAYROLL_AUTH_KEY = "ivr_energy_auth_v1";

interface QuickAccessModulesProps {
  onOpenPortal?: (portal: "crm" | "payroll") => void;
}

export default function QuickAccessModules({ onOpenPortal }: QuickAccessModulesProps) {
  const router = useRouter();
  const { setAuth } = useAuthStore();

  const [expandedId, setExpandedId] = useState<QuickModuleId | null>(null);
  const [identifier, setIdentifier] = useState("");
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const primaryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!expandedId) return;
    const t = setTimeout(() => primaryInputRef.current?.focus(), 80);
    return () => clearTimeout(t);
  }, [expandedId]);

  function handleSelect(id: QuickModuleId) {
    if ((id === "leadflow" || id === "payroll") && onOpenPortal) {
      setExpandedId(null);
      setSecret("");
      setError(null);
      onOpenPortal(id === "leadflow" ? "crm" : "payroll");
      return;
    }
    setIdentifier("");
    setSecret("");
    setShowSecret(false);
    setError(null);
    setExpandedId((prev) => (prev === id ? null : id));
  }

  async function handleUnlock(e: React.FormEvent, mod: QuickModuleConfig) {
    e.preventDefault();
    setError(null);

    if (mod.authType === "pin") {
      if (!/^\d{6}$/.test(secret)) {
        setError("Enter a valid 6-digit PIN.");
        return;
      }
      setSubmitting(true);
      try {
        const { data } = await api.post("/section-access/verify-pin", {
          section: mod.id,
          pin: secret,
        });
        if (data?.unlocked && data?.redirect_to) {
          window.location.href = data.redirect_to;
          return;
        }
        setError("Unable to verify PIN.");
      } catch (err: unknown) {
        const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data
          ?.detail;
        setError(typeof detail === "string" ? detail : "Incorrect PIN.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mod.authType === "payroll") {
      if (!identifier.trim() || !secret) {
        setError("Enter both Payroll User ID and password.");
        return;
      }
      setSubmitting(true);
      try {
        const { data } = await api.post("/section-access/payroll-login", {
          user_id: identifier.trim(),
          password: secret,
        });
        if (data?.unlocked) {
          sessionStorage.setItem(PAYROLL_AUTH_KEY, "1");
          toast.success(`Welcome to IVR Energy Payroll Portal (${data.label})!`);
          window.location.href = data.redirect_to || "/payroll/index.html";
          return;
        }
        setError("Invalid Payroll User ID or password.");
      } catch (err: unknown) {
        const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data
          ?.detail;
        setError(typeof detail === "string" ? detail : "Invalid Payroll User ID or password.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // LeadFlow (CRM credentials)
    if (!identifier.trim() || !secret) {
      setError("Enter both username/email and password.");
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await api.post("/auth/login", {
        email: identifier.trim().toLowerCase(),
        password: secret,
      });
      setAuth(data.user, data.access_token, data.refresh_token);
      toast.success(`Welcome back, ${data.user.name}!`);
      router.push("/dashboard");
    } catch (err: unknown) {
      const e2 = err as { response?: { status?: number; data?: { detail?: unknown } } };
      if (!e2?.response) {
        setError("Cannot reach backend server.");
      } else if (typeof e2.response.data?.detail === "string") {
        setError(e2.response.data.detail);
      } else if (e2.response.status === 401) {
        setError("Incorrect email or password.");
      } else {
        setError("Unable to sign in. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-label="Quick Access Modules"
      className="relative z-10 w-full max-w-5xl rounded-2xl border border-white/15 bg-black/55 backdrop-blur-xl p-5 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)] [color-scheme:dark]"
    >
      {/* Subtle top sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px rounded-t-2xl bg-gradient-to-r from-transparent via-white/30 to-transparent"
      />

      {/* Section Title */}
      <div className="flex items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.85)]" />
          <h2 className="font-mono-tech text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-neutral-200">
            Quick Access Modules
          </h2>
        </div>
        <span className="hidden sm:inline font-mono-tech text-[10px] uppercase tracking-[0.16em] text-neutral-500">
          Select a module to verify
        </span>
      </div>

      {/* 4 Horizontal Module Cards with Inline Expandable Verification */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-start">
        {QUICK_MODULES.map((mod) => {
          const isExpanded = expandedId === mod.id;
          const Icon = mod.PlaceholderIcon;

          return (
            <div
              key={mod.id}
              className={cn(
                "rounded-xl border transition-all duration-300 overflow-hidden",
                isExpanded
                  ? "border-white/35 bg-white/[0.08] shadow-[0_12px_36px_rgba(0,0,0,0.5)]"
                  : "border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]"
              )}
            >
              {/* Clickable Card */}
              <button
                id={`quick-module-${mod.id}`}
                type="button"
                aria-expanded={isExpanded}
                aria-controls={`quick-module-panel-${mod.id}`}
                onClick={() => handleSelect(mod.id)}
                className="group w-full p-4 flex flex-col items-center text-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-xl"
              >
                {/* Fixed-size Icon Slot (swap PlaceholderIcon for <img> when provided) */}
                <div
                  className={cn(
                    "w-14 h-14 rounded-xl border flex items-center justify-center transition-all duration-300 overflow-hidden",
                    isExpanded
                      ? "border-white/40 bg-white/15 scale-105"
                      : "border-white/15 bg-black/50 group-hover:border-white/35 group-hover:bg-white/10 group-hover:scale-105"
                  )}
                >
                  {mod.iconImage ? (
                    <img
                      src={mod.iconImage}
                      alt={mod.name}
                      className="w-full h-full object-contain p-1.5"
                    />
                  ) : (
                    <Icon className="w-6 h-6 text-neutral-200 group-hover:text-white transition-colors" />
                  )}
                </div>

                {/* Module Name & Label */}
                <div className="space-y-0.5 min-w-0 w-full">
                  <div className="text-xs font-semibold text-white leading-snug truncate">
                    {mod.name}
                  </div>
                  <div className="text-[10px] font-mono-tech uppercase tracking-[0.12em] text-neutral-400 truncate">
                    {mod.label}
                  </div>
                </div>

                {mod.authType === "pin" ? (
                  <ChevronDown
                    className={cn(
                      "w-3.5 h-3.5 text-neutral-500 transition-transform duration-300",
                      isExpanded && "rotate-180 text-white"
                    )}
                  />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5 text-neutral-500 group-hover:text-white group-hover:translate-x-0.5 transition-all duration-300" />
                )}
              </button>

              {/* Inline Expandable Verification Panel */}
              <div
                id={`quick-module-panel-${mod.id}`}
                className={cn(
                  "grid transition-all duration-300 ease-out",
                  isExpanded
                    ? "grid-rows-[1fr] opacity-100"
                    : "grid-rows-[0fr] opacity-0 pointer-events-none"
                )}
              >
                <div className="overflow-hidden">
                  <form
                    onSubmit={(e) => handleUnlock(e, mod)}
                    className="px-3.5 pb-4 pt-2 border-t border-white/10 space-y-2.5"
                  >
                    {mod.authType !== "pin" && (
                      <input
                        ref={isExpanded ? primaryInputRef : undefined}
                        type="text"
                        autoComplete="username"
                        placeholder={
                          mod.authType === "payroll" ? "Payroll User ID" : "Username / Email"
                        }
                        disabled={!isExpanded || submitting}
                        value={isExpanded ? identifier : ""}
                        onChange={(e) => {
                          setIdentifier(e.target.value);
                          if (error) setError(null);
                        }}
                        className="login-dark-input w-full h-9 px-3 rounded-lg bg-black/60 border border-white/15 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/45 transition-colors"
                      />
                    )}

                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={
                          isExpanded && mod.authType === "pin" ? primaryInputRef : undefined
                        }
                        id={`quick-module-input-${mod.id}`}
                        type={showSecret ? "text" : "password"}
                        inputMode={mod.authType === "pin" ? "numeric" : "text"}
                        pattern={mod.authType === "pin" ? "[0-9]*" : undefined}
                        maxLength={mod.authType === "pin" ? 6 : undefined}
                        autoComplete={
                          mod.authType === "pin" ? "one-time-code" : "current-password"
                        }
                        placeholder={
                          mod.authType === "pin" ? "Enter 6-digit PIN" : "Password"
                        }
                        disabled={!isExpanded || submitting}
                        value={isExpanded ? secret : ""}
                        onChange={(e) => {
                          const val =
                            mod.authType === "pin"
                              ? e.target.value.replace(/\D/g, "").slice(0, 6)
                              : e.target.value;
                          setSecret(val);
                          if (error) setError(null);
                        }}
                        className={cn(
                          "login-dark-input w-full h-9 pl-8 pr-8 rounded-lg bg-black/60 border border-white/15 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/45 transition-colors",
                          mod.authType === "pin" && "tracking-[0.16em] placeholder:tracking-normal"
                        )}
                      />
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={showSecret ? "Hide password" : "Show password"}
                        onClick={() => setShowSecret((p) => !p)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white transition-colors p-0.5"
                      >
                        {showSecret ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <button
                      id={`quick-module-submit-${mod.id}`}
                      type="submit"
                      disabled={!isExpanded || submitting}
                      className="w-full h-9 rounded-lg bg-white text-[#050505] text-[11px] font-bold uppercase tracking-wider hover:bg-neutral-200 active:scale-[0.98] disabled:opacity-60 transition-all flex items-center justify-center gap-1.5"
                    >
                      {submitting ? (
                        <span>Verifying...</span>
                      ) : (
                        <>
                          <span>{mod.authType === "pin" ? "Unlock" : "Continue"}</span>
                          <ArrowRight className="w-3 h-3" />
                        </>
                      )}
                    </button>

                    {isExpanded && error && (
                      <p
                        role="alert"
                        className="text-[11px] text-red-400 flex items-start gap-1.5 leading-snug text-left"
                      >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </p>
                    )}
                  </form>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
