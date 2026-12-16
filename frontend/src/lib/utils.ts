import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function parseServerDate(dateStr: string): Date {
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    return new Date(Number(y), Number(m) - 1, Number(d));
  }
  const normalized = dateStr.includes("T") ? dateStr : dateStr.replace(" ", "T");
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
  return new Date(hasTz ? normalized : `${normalized}Z`);
}

export function formatTime(timeStr: string | undefined | null): string {
  if (!timeStr) return "";
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(timeStr.trim());
  if (!match) return timeStr;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return timeStr;
  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 || 12;
  return `${String(displayHour).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${period}`;
}

export function formatDate(dateStr: string | undefined | null): string {
  if (!dateStr) return "—";
  return parseServerDate(dateStr).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateDDMMYYYY(dateStr: string | undefined | null): string {
  if (!dateStr) return "—";
  return parseServerDate(dateStr).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function formatRelativeTime(dateStr: string): string {
  const now = new Date();
  const date = parseServerDate(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(dateStr);
}

export function priorityColor(priority: string): string {
  const map: Record<string, string> = {
    urgent: "bg-[#fef2f2] text-[#991b1b] border-[#fecaca]",
    high: "bg-[#fffbeb] text-[#92400e] border-[#fde68a]",
    medium: "bg-[#ede9fe] text-[#5b21b6] border-[#ddd6fe]",
    low: "bg-[#ecfdf5] text-[#065f46] border-[#a7f3d0]",
  };
  return map[priority] || "bg-[#f3f4f6] text-[#374151] border-[#e5e7eb]";
}

export function priorityLabel(priority: string): string {
  return priority.charAt(0).toUpperCase() + priority.slice(1);
}

export function followUpStatusColor(status: string): string {
  const map: Record<string, string> = {
    pending: "bg-[#fffbeb] text-[#92400e]",
    completed: "bg-[#ecfdf5] text-[#065f46]",
    cancelled: "bg-[#f3f4f6] text-[#374151]",
    overdue: "bg-[#fef2f2] text-[#991b1b]",
  };
  return map[status] || "bg-[#f3f4f6] text-[#374151]";
}

export function getInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function isOverdue(dateStr: string): boolean {
  return new Date(dateStr) < new Date(new Date().toDateString());
}

export function extractErrorMessage(err: any, fallback = "Something went wrong"): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first === "string") return first;
    if (first && typeof first === "object" && typeof first.msg === "string") {
      return first.msg;
    }
    return JSON.stringify(detail);
  }
  if (detail && typeof detail === "object") {
    if (typeof detail.msg === "string") return detail.msg;
    return JSON.stringify(detail);
  }
  if (typeof err?.response?.data?.message === "string" && err.response.data.message.trim()) {
    return err.response.data.message;
  }
  if (typeof err?.message === "string" && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function triggerBlobDownload(blobData: BlobPart, filename: string, mimeType: string) {
  const blob = new Blob([blobData], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
