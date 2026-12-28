"use client";

import {
  LayoutDashboard,
  Users,
  Wallet,
  FileSpreadsheet,
} from "lucide-react";

export type QuickModuleId = "leadflow" | "payroll" | "petty_cash" | "material_spec";

interface QuickModuleConfig {
  id: QuickModuleId;
  name: string;
  /** Replace with actual image path (e.g. "/icons/leadflow.png") when provided. */
  iconImage?: string;
  PlaceholderIcon: React.ComponentType<{ className?: string }>;
}

const QUICK_MODULES: QuickModuleConfig[] = [
  {
    id: "leadflow",
    name: "LeadFlow",
    PlaceholderIcon: LayoutDashboard,
  },
  {
    id: "payroll",
    name: "Payroll",
    PlaceholderIcon: Users,
  },
  {
    id: "petty_cash",
    name: "Petty Cash",
    PlaceholderIcon: Wallet,
  },
  {
    id: "material_spec",
    name: "Material Specification",
    PlaceholderIcon: FileSpreadsheet,
  },
];

interface QuickAccessModulesProps {
  onSelectModule: (id: QuickModuleId) => void;
}

export default function QuickAccessModules({ onSelectModule }: QuickAccessModulesProps) {
  return (
    <div
      aria-label="Modules"
      className="relative z-10 w-full max-w-4xl grid grid-cols-2 sm:grid-cols-4 gap-5 sm:gap-7 items-start justify-items-center"
    >
      {QUICK_MODULES.map((mod) => {
        const Icon = mod.PlaceholderIcon;
        return (
          <button
            key={mod.id}
            id={`quick-module-${mod.id}`}
            type="button"
            onClick={() => onSelectModule(mod.id)}
            className="group w-full max-w-[160px] flex flex-col items-center text-center gap-3.5 p-4 rounded-2xl transition-all duration-300 hover:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 select-none cursor-pointer"
          >
            {/* Fixed-size Icon Slot (swap PlaceholderIcon for <img> when provided) */}
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border border-white/15 bg-black/55 backdrop-blur-xl flex items-center justify-center transition-all duration-300 overflow-hidden shadow-[0_12px_36px_rgba(0,0,0,0.55)] group-hover:border-white/40 group-hover:bg-white/10 group-hover:scale-105">
              {mod.iconImage ? (
                <img
                  src={mod.iconImage}
                  alt={mod.name}
                  className="w-full h-full object-contain p-2"
                />
              ) : (
                <Icon className="w-7 h-7 sm:w-8 sm:h-8 text-neutral-200 group-hover:text-white transition-colors" />
              )}
            </div>

            {/* Module Name Only */}
            <span className="font-mono-tech text-[11px] sm:text-xs font-medium uppercase tracking-[0.16em] text-neutral-300 group-hover:text-white transition-colors leading-relaxed">
              {mod.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}
