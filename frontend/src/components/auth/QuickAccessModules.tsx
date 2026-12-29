"use client";

import { Layers, ChevronRight } from "lucide-react";

export type QuickModuleId = "leadflow" | "payroll" | "petty_cash" | "material_spec";

function FunnelIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="7" cy="4.5" r="1.4" />
      <circle cx="12" cy="4.5" r="1.4" />
      <circle cx="17" cy="4.5" r="1.4" />
      <path d="M5.5 8.5h13l-4.8 5.6v4.6a1.1 1.1 0 0 1-1.1 1.1h-1.2a1.1 1.1 0 0 1-1.1-1.1v-4.6L5.5 8.5Z" />
    </svg>
  );
}

function UsersGroupIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="9.5" r="2.6" />
      <path d="M7.6 18.5v-.8a4.4 4.4 0 0 1 8.8 0v.8" />
      <path d="M8.6 7.8a2.3 2.3 0 1 0-1.6 3.7" />
      <path d="M4.2 16.5v-.5a3.4 3.4 0 0 1 2.4-3.2" />
      <path d="M15.4 7.8a2.3 2.3 0 1 1 1.6 3.7" />
      <path d="M19.8 16.5v-.5a3.4 3.4 0 0 0-2.4-3.2" />
    </svg>
  );
}

function WalletBillIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5.5 7.5 14.5 4.2l1.2 3.3" />
      <rect x="3.5" y="7.5" width="17" height="12" rx="2.5" />
      <path d="M20.5 11.7h-3.6a1.8 1.8 0 0 0 0 3.6h3.6" />
      <circle cx="17" cy="13.5" r="0.6" fill="currentColor" />
    </svg>
  );
}

function BoxPackageIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 3 4.5 7.3v9.4L12 21l7.5-4.3V7.3L12 3Z" />
      <path d="M4.5 7.3 12 11.6l7.5-4.3" />
      <path d="M12 11.6V21" />
      <path d="M8.3 5.1 15.8 9.4v2.8" />
    </svg>
  );
}

interface QuickModuleConfig {
  id: QuickModuleId;
  name: string;
  desc: string;
  tint: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const QUICK_MODULES: QuickModuleConfig[] = [
  {
    id: "leadflow",
    name: "LeadFlow",
    desc: "Leads, clients & follow-ups",
    tint: "bg-red-50 text-red-600",
    Icon: FunnelIcon,
  },
  {
    id: "payroll",
    name: "Payroll",
    desc: "Salary & payslips",
    tint: "bg-blue-50 text-blue-600",
    Icon: UsersGroupIcon,
  },
  {
    id: "petty_cash",
    name: "Petty Cash",
    desc: "Daily expenses",
    tint: "bg-emerald-50 text-emerald-600",
    Icon: WalletBillIcon,
  },
  {
    id: "material_spec",
    name: "Material Specification",
    desc: "Materials & specifications",
    tint: "bg-amber-50 text-amber-600",
    Icon: BoxPackageIcon,
  },
];

interface QuickAccessModulesProps {
  onSelectModule: (id: QuickModuleId) => void;
}

export default function QuickAccessModules({ onSelectModule }: QuickAccessModulesProps) {
  return (
    <>
      {/* Mobile-only redesign: light, Muse-style module list */}
      <div className="lg:hidden fixed inset-0 z-20 overflow-y-auto bg-[#f7f7f5] text-[#111827]">
        <div className="mx-auto w-full max-w-md px-6 pb-10 pt-16">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#d92323] text-[22px] font-extrabold tracking-tight text-white shadow-[0_12px_30px_rgba(217,35,35,0.35)]">IVR</div>
          <h1 className="mt-6 text-[34px] font-bold leading-tight tracking-tight">Business Operations</h1>
          <p className="mt-2 text-[16px] text-[#6b7280]">Choose a module to continue</p>
          <p className="mb-3 mt-9 text-[12px] font-semibold tracking-[0.14em] text-[#9ca3af]">MODULES</p>
          <div className="space-y-3">
            {QUICK_MODULES.map((mod) => {
              const Icon = mod.Icon;
              return (
                <button key={mod.id} type="button" onClick={() => onSelectModule(mod.id)} className="flex w-full items-center gap-4 rounded-[24px] bg-white p-4 text-left shadow-[0_2px_14px_rgba(0,0,0,0.05)] transition-transform duration-200 active:scale-[0.98]">
                  <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${mod.tint}`}><Icon className="h-7 w-7" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[17px] font-semibold">{mod.name}</span>
                    <span className="mt-0.5 block text-[14px] text-[#6b7280]">{mod.desc}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-[#c4c4c4]" />
                </button>
              );
            })}
          </div>
          <p className="mt-10 text-center text-[13px] text-[#9ca3af]">IVR Energy · Chennai & Hosur</p>
        </div>
      </div>

    <div
      aria-label="Business Operations Suite"
      className="relative z-10 hidden w-full max-w-4xl flex-col items-center text-center select-none lg:flex"
    >
      {/* Top Emblem */}
      <Layers className="w-8 h-8 text-white mb-5 opacity-95" strokeWidth={1.75} />

      {/* Main Heading */}
      <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-white uppercase tracking-[0.26em] leading-tight">
        Business Operations Suite
      </h1>

      {/* Divider Subtitle */}
      <div className="w-full max-w-md flex items-center gap-4 mt-4 mb-12 sm:mb-14">
        <span className="h-px flex-1 bg-gradient-to-r from-transparent to-white/30" />
        <span className="font-mono-tech text-[10px] sm:text-[11px] uppercase tracking-[0.24em] text-neutral-300 whitespace-nowrap">
          Quick Access Modules
        </span>
        <span className="h-px flex-1 bg-gradient-to-l from-transparent to-white/30" />
      </div>

      {/* 4 Centered Module Icons */}
      <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-8 items-start justify-items-center">
        {QUICK_MODULES.map((mod) => {
          const Icon = mod.Icon;
          return (
            <button
              key={mod.id}
              id={`quick-module-${mod.id}`}
              type="button"
              onClick={() => onSelectModule(mod.id)}
              className="group w-full max-w-[170px] flex flex-col items-center text-center gap-4 focus:outline-none select-none cursor-pointer"
            >
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border border-white/15 bg-black/55 backdrop-blur-xl flex items-center justify-center transition-all duration-300 overflow-hidden shadow-[0_12px_36px_rgba(0,0,0,0.55)] group-hover:border-white/90 group-hover:bg-white/[0.06] group-hover:shadow-[0_0_28px_rgba(255,255,255,0.28)] group-hover:scale-105">
                <Icon className="w-9 h-9 sm:w-10 sm:h-10 text-neutral-100 group-hover:text-white transition-colors" />
              </div>

              <span className="font-mono-tech text-[11px] sm:text-xs font-medium uppercase tracking-[0.2em] text-neutral-300 group-hover:text-white transition-colors leading-relaxed">
                {mod.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
    </>
  );
}
