"use client";

import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ShieldCheck,
  Users,
  Briefcase,
  Plus,
  Pencil,
  KeyRound,
  XCircle,
  AlertCircle,
  Phone,
  Mail,
  UserCheck,
  UserX,
  Search,
  Filter,
  Eye,
  Activity as ActivityIcon,
  Building2,
  UserPlus,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import RequireAdmin from "@/components/auth/RequireAdmin";
import SecuritySettingsSection from "@/components/admin/SecuritySettingsSection";
import Sidebar from "@/components/layout/Sidebar";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import api from "@/lib/api";
import type {
  Employee,
  UserRole,
  AdminClient,
  AdminClientsResponse,
  Activity,
  Status,
} from "@/lib/types";
import { formatDate, formatRelativeTime, getInitials, extractErrorMessage } from "@/lib/utils";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function Skeleton({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-muted/60 ${className ?? ""}`} />;
}

function SectionHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">{title}</h2>
        {description && <p className="text-xs text-slate-500 mt-1">{description}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════════
// 1. MODALS FOR EMPLOYEE MANAGEMENT
// ═════════════════════════════════════════════════════════════════════════════════

interface EmployeeFormModalProps {
  employee?: Employee | null;
  onClose: () => void;
  onSuccess: () => void;
}

function EmployeeFormModal({ employee, onClose, onSuccess }: EmployeeFormModalProps) {
  const isEdit = !!employee;
  const [name, setName] = useState(employee?.name ?? "");
  const [email, setEmail] = useState(employee?.email ?? "");
  const [password, setPassword] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState(employee?.whatsapp_phone ?? "");
  const [role, setRole] = useState<UserRole>(employee?.role ?? "user");
  const [branch, setBranch] = useState<string>(employee?.branch ?? "chennai");
  const [isActive, setIsActive] = useState<boolean>(employee?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Employee full name is required");
      return;
    }
    if (!email.trim()) {
      setError("Employee email / username is required");
      return;
    }
    if (!isEdit && !password) {
      setError("A temporary password must be provided for the new employee");
      return;
    }

    setSaving(true);
    try {
      if (isEdit) {
        await api.put(`/admin/employees/${employee!.id}`, {
          name: name.trim(),
          email: email.trim().toLowerCase(),
          whatsapp_phone: whatsappPhone.trim() || null,
          role,
          branch: role === "admin" ? (branch || null) : branch,
          is_active: isActive,
          password: password ? password : undefined,
        });
        toast.success(`Employee ${name} updated successfully`);
      } else {
        await api.post("/admin/employees", {
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          whatsapp_phone: whatsappPhone.trim() || undefined,
          role,
          branch: role === "admin" ? (branch || null) : branch,
          is_active: isActive,
        });
        toast.success(`Employee account created for ${name}`);
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.detail || "Failed to save employee";
      setError(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-card border border-border rounded-[12px] shadow-2xl w-full max-w-md animate-fade-in overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-muted/30">
          <h3 className="font-semibold text-foreground flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" />
            {isEdit ? "Edit Employee Account" : "Create New Employee Account"}
          </h3>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <XCircle className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-destructive/10 border border-destructive/20 text-destructive rounded-lg text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-foreground mb-1 block">Full Name *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Robert Smith"
              required
            />
          </div>

          <div>
            <label className="text-xs font-medium text-foreground mb-1 block">
              Username / Login Email *
            </label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. robert@leadflow.local"
              required
            />
          </div>

          <div>
            <label className="text-xs font-medium text-foreground mb-1 block">
              {isEdit ? "New Password (leave blank to keep current)" : "Temporary Password *"}
            </label>
            <Input
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isEdit ? "Leave blank to keep existing password" : "At least 8 characters"}
              required={!isEdit}
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              Provide this temporary password to the employee to sign in.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-foreground mb-1 block">Assigned Branch *</label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full h-9 rounded-lg border border-input bg-background px-3 text-xs focus:ring-1 focus:ring-ring font-medium"
              >
                <option value="chennai">Chennai Branch</option>
                <option value="hosur">Hosur Branch</option>
                <option value="both">Both Branches (Chennai &amp; Hosur)</option>
                {role === "admin" && <option value="">All Branches (Admin)</option>}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-foreground mb-1 block">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full h-9 rounded-lg border border-input bg-background px-3 text-xs focus:ring-1 focus:ring-ring"
              >
                <option value="user">Employee (Standard)</option>
                <option value="admin">Administrator</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-foreground mb-1 block">Account Status</label>
            <select
              value={isActive ? "active" : "inactive"}
              onChange={(e) => setIsActive(e.target.value === "active")}
              className="w-full h-9 rounded-lg border border-input bg-background px-3 text-xs focus:ring-1 focus:ring-ring"
            >
              <option value="active">Active (Permitted)</option>
              <option value="inactive">Deactivated</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-foreground mb-1 block">
              Contact / WhatsApp Phone (Optional)
            </label>
            <Input
              value={whatsappPhone}
              onChange={(e) => setWhatsappPhone(e.target.value)}
              placeholder="+919876543210 (E.164 format)"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={saving} className="bg-primary">
              {isEdit ? "Update Employee" : "Create Account"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Reset Password Modal ─────────────────────────────────────────────────────

function ResetPasswordModal({
  employee,
  onClose,
  onSuccess,
}: {
  employee: Employee;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }
    setSaving(true);
    try {
      await api.put(`/admin/employees/${employee.id}/reset-password`, {
        new_password: newPassword,
      });
      toast.success(`Password reset successfully for ${employee.name}`);
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(extractErrorMessage(err, "Failed to reset password"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-card border border-border rounded-[12px] shadow-2xl w-full max-w-sm animate-fade-in p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h3 className="font-semibold text-foreground flex items-center gap-2 text-sm">
            <KeyRound className="w-4 h-4 text-primary" />
            Reset Password: {employee.name}
          </h3>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <XCircle className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-2.5 bg-destructive/10 text-destructive rounded-lg text-xs">{error}</div>
        )}

        <form onSubmit={handleReset} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-foreground mb-1 block">New Password</label>
            <Input
              type="text"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new employee password"
              required
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              The employee will use this new password to sign in. Existing sessions will be invalidated.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={saving} className="bg-primary">
              Set Password
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Employee Details Modal ───────────────────────────────────────────────────

function EmployeeDetailsModal({
  employee,
  onClose,
}: {
  employee: Employee;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-card border border-border rounded-[12px] shadow-2xl w-full max-w-md animate-fade-in p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center text-sm">
              {getInitials(employee.name)}
            </div>
            <div>
              <h3 className="font-bold text-foreground text-sm">{employee.name}</h3>
              <p className="text-xs text-muted-foreground">{employee.email}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <XCircle className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3 bg-muted/40 rounded-xl border border-border">
            <span className="text-muted-foreground block text-[11px]">Role</span>
            <span className="font-semibold uppercase text-primary mt-0.5 block">{employee.role}</span>
          </div>
          <div className="p-3 bg-muted/40 rounded-xl border border-border">
            <span className="text-muted-foreground block text-[11px]">Status</span>
            <span
              className={`font-semibold mt-0.5 block ${employee.is_active ? "text-emerald-500" : "text-destructive"
                }`}
            >
              {employee.is_active ? "Active" : "Deactivated"}
            </span>
          </div>
          <div className="p-3 bg-muted/40 rounded-xl border border-border">
            <span className="text-muted-foreground block text-[11px]">Assigned Clients</span>
            <span className="text-base font-bold text-foreground mt-0.5 block">
              {employee.total_clients}
            </span>
          </div>
          <div className="p-3 bg-muted/40 rounded-xl border border-border">
            <span className="text-muted-foreground block text-[11px]">Follow-ups Tracked</span>
            <span className="text-base font-bold text-foreground mt-0.5 block">
              {employee.total_follow_ups}
            </span>
          </div>
        </div>

        <div className="space-y-2 text-xs pt-2 border-t border-border">
          <div className="flex justify-between py-1">
            <span className="text-muted-foreground">Contact Phone:</span>
            <span className="font-mono text-foreground">{employee.whatsapp_phone || "Not set"}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-muted-foreground">Account Created:</span>
            <span className="text-foreground">{formatDate(employee.created_at)}</span>
          </div>
        </div>

        <div className="flex justify-end pt-3">
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════════
// SECTION A: EMPLOYEE MANAGEMENT
// ═════════════════════════════════════════════════════════════════════════════════

function EmployeeManagementSection({ branchFilter = "all" }: { branchFilter?: string }) {
  const queryClient = useQueryClient();
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [resettingEmployee, setResettingEmployee] = useState<Employee | null>(null);
  const [viewingEmployee, setViewingEmployee] = useState<Employee | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [search, setSearch] = useState("");

  const { data: employees = [], isLoading } = useQuery<Employee[]>({
    queryKey: ["admin-employees-all", branchFilter],
    queryFn: async () => {
      const res = await api.get("/admin/employees/all");
      return res.data;
    },
  });

  async function handleToggleStatus(emp: Employee) {
    try {
      const res = await api.put(`/admin/employees/${emp.id}/toggle-status`);
      toast.success(res.data.message);
      queryClient.invalidateQueries({ queryKey: ["admin-employees-all"] });
    } catch (err: any) {
      toast.error(extractErrorMessage(err, "Failed to update employee status"));
    }
  }

  const filtered = employees.filter((e) => {
    const matchesSearch =
      e.name.toLowerCase().includes(search.toLowerCase()) ||
      e.email.toLowerCase().includes(search.toLowerCase());
    const matchesBranch =
      branchFilter === "all" ||
      (e.branch || "chennai") === branchFilter ||
      (e.role === "admin" && !e.branch);
    return matchesSearch && matchesBranch;
  });

  return (
    <div>
      <SectionHeader
        title="Employee Accounts & Control"
        action={
          <Button
            size="sm"
            onClick={() => setIsAddOpen(true)}
            className="gap-1.5 bg-[#0f172a] hover:bg-[#374151] text-white shadow-xs"
          >
            <Plus className="w-4 h-4 text-[#f3f4f6]" />
            Add Employee Account
          </Button>
        }
      />

      {/* Filter bar */}
      <div className="flex items-center justify-between mb-4 gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search employees by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-input bg-background text-xs focus:ring-1 focus:ring-ring"
          />
        </div>
        <span className="text-xs text-muted-foreground font-medium">
          Total Employees: <strong>{employees.length}</strong>
        </span>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No employees found. Click &quot;Add Employee Account&quot; to provision a new user.
          </CardContent>
        </Card>
      ) : (
        <div className="bg-white rounded-[10px] border border-[#e5e7eb] overflow-hidden">
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[820px] text-center text-xs">
              <thead className="bg-[#f9fafb] border-b border-[#e5e7eb] text-[11px] text-[#374151] font-semibold uppercase tracking-wider">
                <tr className="divide-x divide-[#e5e7eb]">
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">S.No</th>
                  <th className="py-3.5 px-5 text-left whitespace-nowrap">Employee</th>
                  <th className="py-3.5 px-5 text-center whitespace-nowrap">Branch</th>
                  <th className="py-3.5 px-5 text-center whitespace-nowrap">Role</th>
                  <th className="py-3.5 px-5 text-center whitespace-nowrap">Contact Phone</th>
                  <th className="py-3.5 px-5 text-center whitespace-nowrap">Assigned Clients</th>
                  <th className="py-3.5 px-5 text-center whitespace-nowrap">Account Status</th>
                  <th className="py-3.5 px-5 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e7eb]">
                {filtered.map((emp, index) => (
                  <tr key={emp.id} className="divide-x divide-[#e5e7eb] hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 text-center text-sm font-semibold text-slate-500 tabular-nums whitespace-nowrap">
                      {index + 1}
                    </td>
                    {/* Employee Name & Email */}
                    <td className="py-3.5 px-5 text-left">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-100 text-blue-600 font-bold flex items-center justify-center text-xs flex-shrink-0">
                          {getInitials(emp.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 text-sm truncate">{emp.name}</p>
                          <p className="text-slate-400 text-xs font-mono truncate">{emp.email}</p>
                        </div>
                      </div>
                    </td>

                    {/* Branch */}
                    <td className="py-3.5 px-5 text-center text-sm font-medium text-[#374151] whitespace-nowrap">
                      {emp.branch === "hosur"
                        ? "Hosur"
                        : emp.branch === "chennai"
                          ? "Chennai"
                          : emp.branch === "both"
                            ? "Both Branches"
                            : "All Branches"}
                    </td>

                    {/* Role */}
                    <td className="py-3.5 px-5 text-center text-sm font-medium text-[#374151] capitalize whitespace-nowrap">
                      {emp.role}
                    </td>

                    {/* Phone */}
                    <td className="py-3 px-4 text-center text-sm text-muted-foreground font-mono whitespace-nowrap">
                      {emp.whatsapp_phone ? (
                        <span className="inline-flex items-center justify-center gap-1.5 text-foreground">
                          <Phone className="w-3 h-3 text-emerald-500" />
                          {emp.whatsapp_phone}
                        </span>
                      ) : (
                        <span className="text-muted-foreground/60">—</span>
                      )}
                    </td>

                    {/* Assigned clients count */}
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary/10 text-primary">
                        <Users className="w-3 h-3" />
                        {emp.total_clients}
                      </span>
                    </td>

                    {/* Active / Inactive Status */}
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${emp.is_active
                          ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
                          : "bg-red-500/10 text-red-600 border border-red-500/20"
                          }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${emp.is_active ? "bg-emerald-500" : "bg-red-500"
                            }`}
                        />
                        {emp.is_active ? "Active" : "Deactivated"}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                          onClick={() => setViewingEmployee(emp)}
                          title="View Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                          onClick={() => setEditingEmployee(emp)}
                          title="Edit Employee"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10"
                          onClick={() => setResettingEmployee(emp)}
                          title="Reset Password"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className={`h-7 px-2 text-xs ${emp.is_active
                            ? "text-red-500 hover:bg-red-500/10"
                            : "text-emerald-500 hover:bg-emerald-500/10"
                            }`}
                          onClick={() => handleToggleStatus(emp)}
                          title={emp.is_active ? "Deactivate Account" : "Activate Account"}
                        >
                          {emp.is_active ? (
                            <UserX className="w-3.5 h-3.5" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5" />
                          )}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals */}
      {isAddOpen && (
        <EmployeeFormModal
          onClose={() => setIsAddOpen(false)}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ["admin-employees-all"] });
          }}
        />
      )}
      {editingEmployee && (
        <EmployeeFormModal
          employee={editingEmployee}
          onClose={() => setEditingEmployee(null)}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ["admin-employees-all"] });
          }}
        />
      )}
      {resettingEmployee && (
        <ResetPasswordModal
          employee={resettingEmployee}
          onClose={() => setResettingEmployee(null)}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ["admin-employees-all"] });
          }}
        />
      )}
      {viewingEmployee && (
        <EmployeeDetailsModal
          employee={viewingEmployee}
          onClose={() => setViewingEmployee(null)}
        />
      )}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════════
// SECTION B: LEAD & CLIENT MANAGEMENT
// ═════════════════════════════════════════════════════════════════════════════════

function LeadManagementSection({ branchFilter = "all" }: { branchFilter?: string }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("");
  const [viewingActivitiesClient, setViewingActivitiesClient] = useState<AdminClient | null>(null);
  const [reassigningClient, setReassigningClient] = useState<AdminClient | null>(null);
  const [assignedEmployeeId, setAssignedEmployeeId] = useState("");
  const [isAssigning, setIsAssigning] = useState(false);

  // Fetch employees for assignment dropdown
  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: ["admin-employees-active"],
    queryFn: async () => {
      const res = await api.get("/admin/employees");
      return res.data;
    },
  });

  // Fetch statuses
  const { data: statuses = [] } = useQuery<Status[]>({
    queryKey: ["statuses"],
    queryFn: async () => {
      const res = await api.get("/statuses/");
      return res.data;
    },
  });

  // Fetch all clients
  const { data: clientsData, isLoading } = useQuery<AdminClientsResponse>({
    queryKey: ["admin-clients", search, branchFilter],
    queryFn: async () => {
      const params = new URLSearchParams({ limit: "150" });
      if (search.trim()) params.set("search", search.trim());
      if (branchFilter && branchFilter !== "all") params.set("branch", branchFilter);
      const res = await api.get(`/admin/clients?${params.toString()}`);
      return res.data;
    },
  });

  const clients = clientsData?.items ?? [];

  // Filter clients by pipeline status if selected
  const filteredClients = clients.filter((c) => {
    if (!selectedStatus) return true;
    return c.current_status?.name.toLowerCase() === selectedStatus.toLowerCase();
  });

  async function handleAssignClient(e: React.FormEvent) {
    e.preventDefault();
    if (!reassigningClient || !assignedEmployeeId) return;

    setIsAssigning(true);
    try {
      await api.put(`/admin/clients/${reassigningClient.id}/assign`, {
        employee_id: assignedEmployeeId,
      });
      toast.success("Client assignment updated successfully");
      queryClient.invalidateQueries({ queryKey: ["admin-clients"] });
      queryClient.invalidateQueries({ queryKey: ["admin-employees-all"] });
      setReassigningClient(null);
    } catch (err: any) {
      toast.error(extractErrorMessage(err, "Failed to assign client"));
    } finally {
      setIsAssigning(false);
    }
  }

  // Activities modal query
  const { data: clientActivities = [], isLoading: isLoadingActivities } = useQuery<Activity[]>({
    queryKey: ["admin-client-activities", viewingActivitiesClient?.id],
    queryFn: async () => {
      if (!viewingActivitiesClient) return [];
      const res = await api.get(`/admin/clients/${viewingActivitiesClient.id}/activities`);
      return res.data;
    },
    enabled: !!viewingActivitiesClient,
  });

  return (
    <div>
      <SectionHeader
        title="Lead & Client Pipeline Management"
      />

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mb-5 p-3.5 bg-card rounded-xl border border-border">
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search leads by name, company, phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-8 pl-8 pr-3 rounded-lg border border-input bg-background text-xs focus:ring-1 focus:ring-ring"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-3.5 h-3.5 text-muted-foreground" />
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="h-8 px-3 rounded-lg border border-input bg-background text-xs focus:ring-1 focus:ring-ring"
          >
            <option value="">All Pipeline Statuses</option>
            {statuses.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          {selectedStatus && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedStatus("")}
              className="h-8 text-xs text-muted-foreground"
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : filteredClients.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No clients found matching the search criteria.
          </CardContent>
        </Card>
      ) : (
        <div className="bg-white rounded-[10px] border border-[#e5e7eb] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-center text-sm border-collapse">
              <thead className="bg-[#f9fafb] border-b border-[#e5e7eb] text-[11px] text-[#374151] font-semibold uppercase tracking-wider">
                <tr className="divide-x divide-[#e5e7eb]">
                  <th className="py-3 px-4 text-center align-middle">S.No</th>
                  <th className="py-3 px-4 text-center align-middle">Client / Lead</th>
                  <th className="py-3 px-4 text-center align-middle">Branch</th>
                  <th className="py-3 px-4 text-center align-middle">Contact Info</th>
                  <th className="py-3 px-4 text-center align-middle">Pipeline Status</th>
                  <th className="py-3 px-4 text-center align-middle">Assigned Employee</th>
                  <th className="py-3 px-4 text-center align-middle">Follow-ups</th>
                  <th className="py-3 px-4 text-center align-middle">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e7eb]">
                {filteredClients.map((c, index) => (
                  <tr key={c.id} className="divide-x divide-[#e5e7eb] hover:bg-[#f9fafb] transition-colors">
                    <td className="py-3.5 px-4 text-center align-middle font-medium text-slate-500">
                      {index + 1}
                    </td>
                    {/* Client Name & Company */}
                    <td className="py-3.5 px-4 text-center align-middle">
                      <div className="flex flex-col items-center">
                        <p className="font-medium text-foreground text-sm">{c.name}</p>
                        <span className="text-xs text-muted-foreground mt-0.5">
                          {c.company_name || "Individual"}
                        </span>
                      </div>
                    </td>

                    {/* Branch */}
                    <td className="py-3.5 px-4 text-center align-middle">
                      <span className="text-sm font-medium text-slate-700">
                        {c.branch === "hosur" ? "Hosur" : "Chennai"}
                      </span>
                    </td>

                    {/* Contact */}
                    <td className="py-3.5 px-4 text-center align-middle text-sm font-medium text-foreground">
                      <div className="flex flex-col items-center justify-center gap-0.5">
                        <p className="flex items-center gap-1.5 text-foreground">
                          <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{c.phone}</span>
                        </p>
                        {c.email && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                            <span>{c.email}</span>
                          </p>
                        )}
                      </div>
                    </td>

                    {/* Pipeline Status */}
                    <td className="py-3.5 px-4 text-center align-middle">
                      <span className="text-sm font-medium text-slate-700">
                        {c.current_status ? c.current_status.name : "Unassigned status"}
                      </span>
                    </td>

                    {/* Assigned Employee */}
                    <td className="py-3.5 px-4 text-center align-middle">
                      <span className="text-sm font-medium text-slate-700">
                        {c.assigned_employee_name || "Unassigned"}
                      </span>
                    </td>

                    {/* Follow-ups */}
                    <td className="py-3.5 px-4 text-center align-middle">
                      <span className="font-medium text-sm text-foreground">
                        {(c as any).follow_up_count ?? 0}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-4 text-center align-middle">
                      <div className="flex items-center justify-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                          onClick={() => setViewingActivitiesClient(c)}
                          title="View Lead Activities"
                        >
                          <ActivityIcon className="w-3.5 h-3.5 text-indigo-500" />
                          <span className="hidden sm:inline ml-1">Activities</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 px-2.5 text-xs text-primary font-medium"
                          onClick={() => {
                            setReassigningClient(c);
                            setAssignedEmployeeId(c.assigned_to || "");
                          }}
                        >
                          <UserPlus className="w-3 h-3 mr-1" />
                          {c.assigned_to ? "Reassign" : "Assign"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Reassign Modal */}
      {reassigningClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-[12px] shadow-2xl w-full max-w-sm animate-fade-in p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-semibold text-foreground text-sm flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-primary" />
                Assign Client: {reassigningClient.name}
              </h3>
              <button
                onClick={() => setReassigningClient(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAssignClient} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">
                  Select Employee
                </label>
                <select
                  value={assignedEmployeeId}
                  onChange={(e) => setAssignedEmployeeId(e.target.value)}
                  className="w-full h-9 rounded-lg border border-input bg-background px-3 text-xs focus:ring-1 focus:ring-ring"
                  required
                >
                  <option value="">-- Choose an active employee --</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.branch === "hosur" ? "Hosur" : emp.branch === "chennai" ? "Chennai" : "All Branches"})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Once assigned, this employee will see this lead and its follow-ups in their workspace.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setReassigningClient(null)}
                  disabled={isAssigning}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" loading={isAssigning} className="bg-primary">
                  Save Assignment
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Activities Drawer Modal */}
      {viewingActivitiesClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-[12px] shadow-2xl w-full max-w-lg animate-fade-in p-6 space-y-4 overflow-hidden">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
                  <ActivityIcon className="w-4 h-4 text-primary" />
                  Lead Activities: {viewingActivitiesClient.name}
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Audit log of actions, follow-ups, and status updates
                </p>
              </div>
              <button
                onClick={() => setViewingActivitiesClient(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto space-y-3 pr-1">
              {isLoadingActivities ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-12 w-full rounded-lg" />
                  ))}
                </div>
              ) : clientActivities.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  No logged activities found for this client.
                </div>
              ) : (
                clientActivities.map((act) => (
                  <div
                    key={act.id}
                    className="p-3 rounded-xl bg-muted/30 border border-border/70 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">{act.title}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {formatRelativeTime(act.created_at)}
                      </span>
                    </div>
                    {act.description && (
                      <p className="text-muted-foreground text-[11px]">{act.description}</p>
                    )}
                    {act.user_name && (
                      <span className="text-[10px] text-primary/80 block">By: {act.user_name}</span>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-border">
              <Button variant="outline" size="sm" onClick={() => setViewingActivitiesClient(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════════
// MAIN ADMIN PANEL SECTIONS + BRANCH SWITCHER
// ═════════════════════════════════════════════════════════════════════════════════

function SecuritySettingsTabAdapter() {
  return <SecuritySettingsSection />;
}

const MAIN_SECTIONS = [
  { id: "employees", label: "A. Employee Management", icon: Users, component: EmployeeManagementSection },
  { id: "leads", label: "B. Lead & Client Management", icon: Briefcase, component: LeadManagementSection },
  { id: "security", label: "C. Security Settings", icon: Lock, component: SecuritySettingsTabAdapter },
];

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState<string>("employees");
  const [branchFilter, setBranchFilter] = useState<string>("all");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab && MAIN_SECTIONS.some((s) => s.id === tab)) {
      setActiveTab(tab);
    }
  }, []);

  const ActiveComponent =
    MAIN_SECTIONS.find((s) => s.id === activeTab)?.component ?? EmployeeManagementSection;

  return (
    <RequireAdmin>
      <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-[#f8fafc]">
        <Sidebar />

        <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {/* Frosted-Glass Top Bar */}
          <div className="sticky top-0 z-10 crm-topbar px-4 sm:px-6 lg:px-8 py-3 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-[#0f172a] tracking-tight flex items-center gap-2 truncate">
                <ShieldCheck className="w-5 h-5 text-[#0f172a] shrink-0" />
                <span className="truncate">Admin Central Operations</span>
              </h1>
              <span className="hidden sm:inline-flex text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#f3f4f6] text-[#374151] border border-[#e5e7eb] shrink-0">
                Centralized Admin
              </span>
            </div>

            {/* Central Branch Switcher */}
            <div className="flex items-center gap-1 p-1 bg-[#f9fafb] border border-[#e5e7eb] rounded-xl max-w-full overflow-x-auto scrollbar-thin">
              {[
                { id: "all", label: "All Branches" },
                { id: "chennai", label: "Chennai Branch" },
                { id: "hosur", label: "Hosur Branch" },
              ].map((b) => (
                <button
                  key={b.id}
                  onClick={() => setBranchFilter(b.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${branchFilter === b.id
                    ? "bg-[#0f172a] text-white"
                    : "text-[#374151] hover:text-[#0f172a]"
                    }`}
                >
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3 Main Section Tabs */}
          <div className="px-4 sm:px-6 lg:px-8 pt-3 border-b border-[#e5e7eb] bg-white overflow-x-auto scrollbar-thin">
            <div className="flex items-center gap-2 min-w-max">
              {MAIN_SECTIONS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  id={`admin-tab-${id}`}
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center gap-2 px-3.5 sm:px-4 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-all -mb-px ${activeTab === id
                    ? "border-[#0f172a] text-[#0f172a] bg-[#f3f4f6]/70 rounded-t-lg"
                    : "border-transparent text-slate-500 hover:text-[#0f172a] hover:border-slate-300"
                    }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Tab Content Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6 bg-[#f8fafc]">
            <ActiveComponent branchFilter={branchFilter} />
          </div>
        </main>
      </div>
    </RequireAdmin>
  );
}
