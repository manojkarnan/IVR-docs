"use client";

import {
  Layers,
  Filter,
  Users,
  Wallet,
  Box,
} from "lucide-react";

export type QuickModuleId = "leadflow" | "payroll" | "petty_cash" | "material_spec";

interface QuickModuleConfig {
  id: QuickModuleId;
  name: string;
  /** Replace with actual image path (e.g. "/icons/leadflow.png") when provided. */
  iconImage?: string;
  PlaceholderIcon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const QUICK_MODULES: QuickModuleConfig[] = [
  {
    id: "leadflow",
    name: "LeadFlow",
    PlaceholderIcon: Filter,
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
    PlaceholderIcon: Box,
  },
];

interface QuickAccessModulesProps {
  onSelectModule: (id: QuickModuleId) => void;
}

export default function QuickAccessModules({ onSelectModule }: QuickAccessModulesProps) {
  return (
    <div
      aria-label="Business Operations Suite"
      className="relative z-10 w-full max-w-4xl flex flex-col items-center text-center select-none"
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
          const Icon = mod.PlaceholderIcon;
          return (
            <button
              key={mod.id}
              id={`quick-module-${mod.id}`}
              type="button"
              onClick={() => onSelectModule(mod.id)}
              className="group w-full max-w-[170px] flex flex-col items-center text-center gap-4 focus:outline-none select-none cursor-pointer"
            >
              {/* Fixed-size Icon Slot (swap PlaceholderIcon for <img> when provided) */}
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border border-white/15 bg-black/55 backdrop-blur-xl flex items-center justify-center transition-all duration-300 overflow-hidden shadow-[0_12px_36px_rgba(0,0,0,0.55)] group-hover:border-white/90 group-hover:bg-white/[0.06] group-hover:shadow-[0_0_28px_rgba(255,255,255,0.28)] group-hover:scale-105">
                {mod.iconImage ? (
                  <img
                    src={mod.iconImage}
                    alt={mod.name}
                    className="w-full h-full object-contain p-3"
                  />
                ) : (
                  <Icon
                    className="w-8 h-8 sm:w-9 sm:h-9 text-neutral-200 group-hover:text-white transition-colors"
                    strokeWidth={1.6}
                  />
                )}
              </div>

              {/* Module Name */}
              <span className="font-mono-tech text-[11px] sm:text-xs font-medium uppercase tracking-[0.2em] text-neutral-300 group-hover:text-white transition-colors leading-relaxed">
                {mod.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
