import { cn } from "@/lib/utils";
import React from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  leftIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, leftIcon, className, id, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s/g, "_");
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-semibold text-[#6b7280]">
            {label}
          </label>
        )}
        <div className="relative">
          {leftIcon && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7280]">
              {leftIcon}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={error && inputId ? `${inputId}-error` : undefined}
            className={cn(
              "w-full h-9 rounded-lg border border-[#d1d5db] bg-white px-3 py-2 text-[13.5px] text-[#111827]",
              "placeholder:text-[#9ca3af]",
              "focus-visible:outline-none focus-visible:border-[#0f172a] focus-visible:ring-[3px] focus-visible:ring-[#0f172a]/10",
              "disabled:cursor-not-allowed disabled:opacity-50",
              leftIcon && "pl-9",
              error && "border-rose-500 focus-visible:ring-rose-500/20",
              className
            )}
            {...props}
          />
        </div>
        {error && (
          <p id={inputId ? `${inputId}-error` : undefined} role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  }
);
Input.displayName = "Input";

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, className, id, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s/g, "_");
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-semibold text-[#6b7280]">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={inputId}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error && inputId ? `${inputId}-error` : undefined}
          className={cn(
            "w-full rounded-lg border border-[#d1d5db] bg-white px-3 py-2 text-[13.5px] text-[#111827]",
            "placeholder:text-[#9ca3af] resize-none",
            "focus-visible:outline-none focus-visible:border-[#0f172a] focus-visible:ring-[3px] focus-visible:ring-[#0f172a]/10",
            "disabled:cursor-not-allowed disabled:opacity-50",
            error && "border-rose-500",
            className
          )}
          {...props}
        />
        {error && (
          <p id={inputId ? `${inputId}-error` : undefined} role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  }
);
Textarea.displayName = "Textarea";

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  placeholder?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, className, id, children, placeholder, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s/g, "_");
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-sm font-medium text-foreground">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={inputId}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error && inputId ? `${inputId}-error` : undefined}
          className={cn(
            "w-full h-9 rounded-lg border border-input bg-background px-3 py-2 text-sm",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            "disabled:cursor-not-allowed disabled:opacity-50",
            error && "border-destructive",
            className
          )}
          {...props}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {children}
        </select>
        {error && (
          <p id={inputId ? `${inputId}-error` : undefined} role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  }
);
Select.displayName = "Select";
