"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/store/authStore";

function formatAuditTimestamp(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

type ProtectedSection = "material_spec" | "petty_cash";

interface SectionModuleSummary {
  section: ProtectedSection;
  module_label: string;
  route_path: string;
  description: string;
  is_configured: boolean;
  last_updated_at: string | null;
  last_changed_by: string | null;
}

interface SectionPinAuditLog {
  id: string;
  section: ProtectedSection;
  module_label: string;
  admin_name: string;
  admin_email: string;
  client_ip: string | null;
  action: string;
  changed_at: string;
}

interface SecurityOverviewResponse {
  modules: SectionModuleSummary[];
  audit_logs: SectionPinAuditLog[];
}

interface PinInputFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (digits: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

function PinInputField({
  id,
  label,
  value,
  onChange,
  placeholder = "Enter 6-digit PIN",
  disabled = false,
}: PinInputFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700 mb-1.5">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          autoComplete="off"
          placeholder={placeholder}
          disabled={disabled}
          value={value}
          onChange={(e) => {
            const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 6);
            onChange(digitsOnly);
          }}
          className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 pr-10 text-sm text-[#0f172a] placeholder:text-slate-400 placeholder:tracking-normal tracking-[0.22em] font-medium focus:outline-none focus:ring-2 focus:ring-[#0f172a]/15 focus:border-[#0f172a] transition-colors"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#0f172a] transition-colors"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

interface ModuleSecurityCardProps {
  module: SectionModuleSummary;
  onUpdated: () => void;
}

function ModuleSecurityCard({ module, onUpdated }: ModuleSecurityCardProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmNewPin, setConfirmNewPin] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const changePinMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post("/section-access/change-pin", {
        section: module.section,
        current_pin: currentPin,
        new_pin: newPin,
        confirm_new_pin: confirmNewPin,
      });
      return data as { message?: string };
    },
    onSuccess: (data) => {
      setCurrentPin("");
      setNewPin("");
      setConfirmNewPin("");
      setFormError(null);
      setFormOpen(false);
      const msg =
        data?.message ||
        `${module.module_label} PIN updated successfully. Existing unlock sessions have been invalidated.`;
      setSuccessMsg(msg);
      toast.success(msg);
      onUpdated();
    },
    onError: (err: unknown) => {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      const msg = typeof detail === "string" ? detail : "Unable to update module PIN.";
      setFormError(msg);
      toast.error(msg);
    },
  });

  function resetAndClose() {
    setCurrentPin("");
    setNewPin("");
    setConfirmNewPin("");
    setFormError(null);
    setFormOpen(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);

    if (!/^\d{6}$/.test(currentPin)) {
      setFormError("Current PIN must contain exactly 6 numeric digits.");
      return;
    }
    if (!/^\d{6}$/.test(newPin)) {
      setFormError("New 6-digit PIN must contain exactly 6 numeric digits.");
      return;
    }
    if (!/^\d{6}$/.test(confirmNewPin)) {
      setFormError("Confirm New PIN must contain exactly 6 numeric digits.");
      return;
    }
    if (newPin !== confirmNewPin) {
      setFormError("New PIN and Confirm New PIN do not match.");
      return;
    }
    if (newPin === currentPin) {
      setFormError("New PIN must be different from the Current PIN.");
      return;
    }

    changePinMutation.mutate();
  }

  const Icon = module.section === "material_spec" ? FileSpreadsheet : KeyRound;

  return (
    <div
      id={`security-card-${module.section}`}
      className="saas-card p-6 flex flex-col justify-between gap-5 shadow-2xs"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0f172a]/5 border border-slate-200 flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5 text-[#0f172a]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-[#0f172a]">{module.module_label}</h3>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                  {module.route_path}
                </span>
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
            <Lock className="w-3 h-3" />
            {module.is_configured ? "6-Digit PIN Active" : "Not Set"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50/80 border border-slate-200/80 rounded-xl p-3.5 text-xs">
          <div>
            <span className="text-slate-400 block text-[11px] font-medium">Last Updated</span>
            <span className="font-semibold text-slate-700 mt-0.5 block">
              {module.last_updated_at ? formatAuditTimestamp(module.last_updated_at) : "Initial Setup"}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[11px] font-medium">Last Changed By</span>
            <span className="font-semibold text-slate-700 mt-0.5 block">
              {module.last_changed_by || "System Policy"}
            </span>
          </div>
        </div>

        {successMsg && !formOpen && (
          <div
            id={`security-success-${module.section}`}
            className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}
      </div>

      {!formOpen ? (
        <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-3">
          <Button
            id={`btn-change-pin-${module.section}`}
            type="button"
            size="sm"
            onClick={() => {
              setSuccessMsg(null);
              setFormError(null);
              setFormOpen(true);
            }}
            className="shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5 mr-1.5" />
            Change PIN
          </Button>
        </div>
      ) : (
        <form
          id={`form-change-pin-${module.section}`}
          onSubmit={handleSubmit}
          className="pt-4 border-t border-slate-200 space-y-3.5 animate-fade-in"
        >
          <PinInputField
            id={`current-pin-${module.section}`}
            label="Current PIN"
            value={currentPin}
            onChange={(val) => {
              setCurrentPin(val);
              if (formError) setFormError(null);
            }}
            placeholder="Enter current 6-digit PIN"
            disabled={changePinMutation.isPending}
          />

          <PinInputField
            id={`new-pin-${module.section}`}
            label="New 6-digit PIN"
            value={newPin}
            onChange={(val) => {
              setNewPin(val);
              if (formError) setFormError(null);
            }}
            placeholder="Enter new 6-digit PIN"
            disabled={changePinMutation.isPending}
          />

          <PinInputField
            id={`confirm-pin-${module.section}`}
            label="Confirm New PIN"
            value={confirmNewPin}
            onChange={(val) => {
              setConfirmNewPin(val);
              if (formError) setFormError(null);
            }}
            placeholder="Re-enter new 6-digit PIN"
            disabled={changePinMutation.isPending}
          />

          {formError && (
            <div
              id={`security-error-${module.section}`}
              className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              id={`btn-cancel-pin-${module.section}`}
              type="button"
              variant="outline"
              size="sm"
              onClick={resetAndClose}
              disabled={changePinMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              id={`btn-save-pin-${module.section}`}
              type="submit"
              size="sm"
              loading={changePinMutation.isPending}
            >
              Save Changes
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function SecuritySettingsSection() {
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery<SecurityOverviewResponse>({
    queryKey: ["security-settings-overview"],
    queryFn: async () => {
      const { data: res } = await api.get("/section-access/security-overview");
      return res;
    },
    staleTime: 30_000,
  });

  const modules = data?.modules ?? [
    {
      section: "material_spec" as ProtectedSection,
      module_label: "Material & Specification Record",
      route_path: "/material-spec",
      description: "Protects access to the Material & Specification Record generator and records.",
      is_configured: true,
      last_updated_at: null,
      last_changed_by: null,
    },
    {
      section: "petty_cash" as ProtectedSection,
      module_label: "Petty Cash",
      route_path: "/petty-cash",
      description: "Protects access to the IVR Energy daily and monthly Petty Cash registers.",
      is_configured: true,
      last_updated_at: null,
      last_changed_by: null,
    },
  ];
  const auditLogs = data?.audit_logs ?? [];

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#0f172a]" />
            Security Settings
          </h2>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>Unable to load security settings metadata. Ensure you are signed in as an Administrator.</span>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="saas-card p-6 h-56 animate-pulse bg-slate-100/60" />
          <div className="saas-card p-6 h-56 animate-pulse bg-slate-100/60" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {modules.map((mod) => (
            <ModuleSecurityCard
              key={mod.section}
              module={mod}
              onUpdated={() =>
                queryClient.invalidateQueries({ queryKey: ["security-settings-overview"] })
              }
            />
          ))}
        </div>
      )}

      {/* PIN Change Audit Log */}
      <div className="saas-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-700" />
            <h3 className="text-sm font-bold text-[#0f172a]">PIN Change Audit Log</h3>
          </div>
          <span className="text-[11px] text-slate-500">
            Admin actions logged without storing any PIN values
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No PIN changes recorded yet. Updates made using Change PIN will appear here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="divide-x divide-[#e5e7eb] border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 bg-white">
                  <th className="py-3 px-5">Module</th>
                  <th className="py-3 px-4">Administrator</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">IP Address</th>
                  <th className="py-3 px-5 text-right">Date & Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e7eb] bg-white">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="divide-x divide-[#e5e7eb] hover:bg-slate-50/70">
                    <td className="py-3 px-5 font-semibold text-[#0f172a]">{log.module_label}</td>
                    <td className="py-3 px-4">
                      <span className="font-medium text-slate-800">{log.admin_name}</span>
                      <span className="text-slate-400 ml-1.5">({log.admin_email})</span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                        PIN Rotated
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-500">{log.client_ip || "—"}</td>
                    <td className="py-3 px-5 text-right text-slate-600 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {formatAuditTimestamp(log.changed_at)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function InlineModuleSecurityWidget({
  section,
  onClose,
}: {
  section: ProtectedSection;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { user, isAuthenticated } = useAuthStore();
  const isEmployee = isAuthenticated && user?.role !== "admin";
  const isAdmin = isAuthenticated && user?.role === "admin";

  const [newPin, setNewPin] = useState("");
  const [confirmNewPin, setConfirmNewPin] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const moduleLabel =
    section === "material_spec" ? "Material & Specification Record" : "Petty Cash";

  const updatePinMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post("/section-access/module-pin", {
        section,
        new_pin: newPin,
        confirm_new_pin: confirmNewPin,
      });
      return data as { message?: string };
    },
    onSuccess: (data) => {
      setNewPin("");
      setConfirmNewPin("");
      setFormError(null);
      const msg = data?.message || `${moduleLabel} PIN updated successfully.`;
      setSuccessMsg(msg);
      toast.success(msg);
      if (isAdmin) {
        queryClient.invalidateQueries({ queryKey: ["security-settings-overview"] });
      }
    },
    onError: (err: unknown) => {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      const msg = typeof detail === "string" ? detail : "Unable to update module PIN.";
      setFormError(msg);
      toast.error(msg);
    },
  });

  if (isEmployee) {
    return null;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);

    if (!/^\d{6}$/.test(newPin)) {
      setFormError("New 6-digit PIN must contain exactly 6 numeric digits.");
      return;
    }
    if (!/^\d{6}$/.test(confirmNewPin)) {
      setFormError("Confirm New PIN must contain exactly 6 numeric digits.");
      return;
    }
    if (newPin !== confirmNewPin) {
      setFormError("New PIN and Confirm New PIN do not match.");
      return;
    }

    updatePinMutation.mutate();
  }

  return (
    <div
      id={`inline-security-panel-${section}`}
      className="saas-card p-4 bg-slate-50/70 border-slate-200 animate-fade-in space-y-3 w-full"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-[#0f172a] shrink-0" />
          <h2 className="text-xs sm:text-sm font-bold text-[#0f172a] truncate">
            Security Settings — {moduleLabel}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <Link
              href="/security-settings"
              className="text-xs font-semibold text-slate-600 hover:text-[#0f172a] underline underline-offset-2"
            >
              All Security Settings
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              setNewPin("");
              setConfirmNewPin("");
              setFormError(null);
              setSuccessMsg(null);
              onClose();
            }}
            className="text-slate-400 hover:text-slate-700 p-1"
            aria-label="Close security settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <form
        id={`form-change-pin-${section}`}
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5"
      >
        <PinInputField
          id={`new-pin-${section}`}
          label="New 6-digit PIN"
          value={newPin}
          onChange={(val) => {
            setNewPin(val);
            if (formError) setFormError(null);
          }}
          placeholder="Enter new 6-digit PIN"
          disabled={updatePinMutation.isPending}
        />

        <PinInputField
          id={`confirm-pin-${section}`}
          label="Confirm New PIN"
          value={confirmNewPin}
          onChange={(val) => {
            setConfirmNewPin(val);
            if (formError) setFormError(null);
          }}
          placeholder="Re-enter new 6-digit PIN"
          disabled={updatePinMutation.isPending}
        />

        {formError && (
          <div
            id={`security-error-${section}`}
            className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {successMsg && (
          <div
            id={`security-success-${section}`}
            className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            id={`btn-cancel-pin-${section}`}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setNewPin("");
              setConfirmNewPin("");
              setFormError(null);
              setSuccessMsg(null);
              onClose();
            }}
            disabled={updatePinMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            id={`btn-save-pin-${section}`}
            type="submit"
            size="sm"
            loading={updatePinMutation.isPending}
          >
            Save Changes
          </Button>
        </div>
      </form>
    </div>
  );
}
