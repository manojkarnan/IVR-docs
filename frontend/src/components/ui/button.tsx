import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import React from "react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "outline" | "ghost" | "destructive" | "secondary";
  size?: "sm" | "md" | "lg" | "icon";
  loading?: boolean;
  children: React.ReactNode;
}

export function Button({
  variant = "default",
  size = "md",
  loading,
  children,
  className,
  disabled,
  ...props
}: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f172a]/20 disabled:pointer-events-none disabled:opacity-50";

  const variants = {
    default: "bg-[#0f172a] text-white hover:bg-[#1e293b] shadow-2xs",
    outline: "border border-[#d1d5db] bg-white text-[#111827] hover:bg-[#f9fafb]",
    ghost: "text-[#374151] hover:bg-[#f3f4f6] hover:text-[#111827]",
    destructive: "bg-[#fef2f2] text-[#991b1b] border border-[#fecaca] hover:bg-[#fee2e2]",
    secondary: "bg-[#ffffff] text-[#111827] border border-[#d1d5db] hover:bg-[#f9fafb]",
  };

  const sizes = {
    sm: "h-8 px-3 text-xs",
    md: "h-9 px-4 text-[13.5px]",
    lg: "h-10 px-5 text-sm",
    icon: "h-9 w-9",
  };

  return (
    <button
      className={cn(base, variants[variant], sizes[size], className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
      {children}
    </button>
  );
}
