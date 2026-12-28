"use client";
import { useState, use, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Users,
  ArrowLeft,
  Building2,
  Phone,
  Mail,
  Clock,
  AlertCircle,
  Plus,
  FileText,
  Hash,
  Briefcase,
  Check,
  History,
  MapPin,
  Home,
  Zap,
  CreditCard,
  Eye,
  Download,
  X,
  Pencil,
  Trash2,
  UploadCloud,
  RefreshCw,
  Loader2,
  Printer,
} from "lucide-react";
import { toast } from "sonner";
import dynamic from "next/dynamic";
import RequireAuth from "@/components/auth/RequireAuth";
import Sidebar from "@/components/layout/Sidebar";
const PrintableClientSheet = dynamic(
  () => import("@/components/clients/PrintableClientSheet").then((m) => m.PrintableClientSheet),
  { ssr: false }
);
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import api from "@/lib/api";
import type { Client, Status, FollowUp, Activity } from "@/lib/types";
import { processDocumentFile } from "@/lib/documentUtils";
import {
  formatDate,
  followUpStatusColor,
  formatRelativeTime,
  extractErrorMessage,
} from "@/lib/utils";

export default function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const clientId = resolvedParams.id;
  const queryClient = useQueryClient();
  const router = useRouter();

  const deleteClientMutation = useMutation({
    mutationFn: async () => {
      await api.delete(`/clients/${clientId}`);
    },
    onSuccess: () => {
      toast.success("Client deleted successfully!");
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      router.push("/clients");
    },
    onError: (err: any) => {
      const detail = err?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Failed to delete client");
    },
  });

  // State for Add Follow-up modal/form
  const [showAddFollowUp, setShowAddFollowUp] = useState(false);
  const [fuTitle, setFuTitle] = useState("");
  const [fuDate, setFuDate] = useState("");
  const [fuTime, setFuTime] = useState("");
  const [fuNotes, setFuNotes] = useState("");

  // State for Add Note / Activity
  const [activityTitle, setActivityTitle] = useState("");
  const [activityDesc, setActivityDesc] = useState("");
  const [previewDoc, setPreviewDoc] = useState<{ url: string; title: string } | null>(null);
  const [showPrintSheet, setShowPrintSheet] = useState(false);

  // Edit state: Contact Information
  const [isEditingContact, setIsEditingContact] = useState(false);
  const [contactForm, setContactForm] = useState({
    name: "",
    phone: "",
    email: "",
    company_name: "",
    alternate_phone: "",
    designation: "",
    application_no: "",
    reference_no: "",
    lead_source: "",
  });

  // Edit state: Address & Utility
  const [isEditingAddress, setIsEditingAddress] = useState(false);
  const [addressForm, setAddressForm] = useState({
    pin_code: "",
    eb_consumer_number: "",
    address: "",
  });

  // Edit state: Notes
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesForm, setNotesForm] = useState("");

  // KYC Document Refs & upload state
  const aadhaarRef = useRef<HTMLInputElement>(null);
  const panRef = useRef<HTMLInputElement>(null);
  const passbookRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const otherDocsRef = useRef<HTMLInputElement>(null);
  const [uploadingDocKey, setUploadingDocKey] = useState<string | null>(null);

  // Mutation: Update Client Details
  const updateClientMutation = useMutation({
    mutationFn: async (payload: Record<string, any>) => {
      const res = await api.put(`/clients/${clientId}`, payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success("Saved successfully!");
      queryClient.invalidateQueries({ queryKey: ["client", clientId] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["client-activities", clientId] });
    },
    onError: (err: any) => {
      toast.error(extractErrorMessage(err, "Failed to update details"));
    },
  });

  const handleDocUpload = async (docKey: string, file: File | undefined) => {
    if (!file) return;
    try {
      setUploadingDocKey(docKey);
      const processed = await processDocumentFile(file);
      await updateClientMutation.mutateAsync({ [docKey]: processed.dataUrl });
      toast.success("Document updated successfully!");
    } catch (err: any) {
      toast.error(err.message || "Failed to process document");
    } finally {
      setUploadingDocKey(null);
    }
  };

  const handleDocDelete = async (docKey: string, title: string) => {
    if (!window.confirm(`Are you sure you want to delete ${title}?`)) return;
    try {
      await updateClientMutation.mutateAsync({ [docKey]: null });
      toast.success(`${title} removed!`);
    } catch (err: any) {
      toast.error("Failed to delete document");
    }
  };

  const handleOtherDocsUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      setUploadingDocKey("other_docs");
      const newDocs: { name: string; url: string }[] = [];
      for (const file of Array.from(files)) {
        const processed = await processDocumentFile(file);
        newDocs.push({ name: file.name, url: processed.dataUrl });
      }
      const existing = Array.isArray(client?.other_docs) ? client.other_docs : [];
      await updateClientMutation.mutateAsync({ other_docs: [...existing, ...newDocs] });
      toast.success(`${newDocs.length} document(s) uploaded!`);
    } catch (err: any) {
      toast.error(err.message || "Failed to process documents");
    } finally {
      setUploadingDocKey(null);
    }
  };

  const handleOtherDocDelete = async (index: number) => {
    if (!window.confirm("Are you sure you want to delete this document?")) return;
    try {
      const existing = Array.isArray(client?.other_docs) ? client.other_docs : [];
      const updated = existing.filter((_, i) => i !== index);
      await updateClientMutation.mutateAsync({ other_docs: updated });
      toast.success("Document removed!");
    } catch {
      toast.error("Failed to delete document");
    }
  };

  // Fetch client details
  const { data: client, isLoading: clientLoading } = useQuery<Client>({
    queryKey: ["client", clientId],
    queryFn: async () => {
      const res = await api.get(`/clients/${clientId}`);
      return res.data;
    },
    staleTime: 15_000,
  });

  // Fetch statuses for dropdown (Client execution pipeline)
  const { data: statuses } = useQuery<Status[]>({
    queryKey: ["statuses", "client"],
    queryFn: async () => {
      const res = await api.get("/statuses/?category=client");
      return res.data;
    },
    staleTime: 5 * 60_000,
  });

  // Fetch client follow-ups
  const { data: followUps, isLoading: fuLoading } = useQuery<FollowUp[]>({
    queryKey: ["client-follow-ups", clientId],
    queryFn: async () => {
      const res = await api.get(`/clients/${clientId}/follow-ups`);
      return res.data;
    },
    staleTime: 15_000,
  });

  // Fetch client activities
  const { data: activities, isLoading: actLoading } = useQuery<Activity[]>({
    queryKey: ["client-activities", clientId],
    queryFn: async () => {
      const res = await api.get(`/clients/${clientId}/activities`);
      return res.data;
    },
    staleTime: 15_000,
  });

  // Mutation: Change Status (optimistic update for instant UI reflection)
  const statusMutation = useMutation({
    mutationFn: async (statusId: string) => {
      const res = await api.put(`/clients/${clientId}/status`, {
        status_id: statusId,
      });
      return res.data;
    },
    onMutate: async (statusId: string) => {
      await queryClient.cancelQueries({ queryKey: ["client", clientId] });
      const previous = queryClient.getQueryData<Client>(["client", clientId]);
      const nextStatus = statuses?.find((s) => s.id === statusId);
      if (previous && nextStatus) {
        queryClient.setQueryData<Client>(["client", clientId], {
          ...previous,
          current_status: nextStatus,
        });
      }
      return { previous };
    },
    onSuccess: (updatedClient) => {
      queryClient.setQueryData<Client>(["client", clientId], updatedClient);
      toast.success("Client status updated!");
      queryClient.invalidateQueries({ queryKey: ["client-activities", clientId] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (_err, _statusId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["client", clientId], context.previous);
      }
      toast.error("Failed to update status");
    },
  });

  // Mutation: Add Follow-up
  const addFollowUpMutation = useMutation({
    mutationFn: async () => {
      if (!fuTitle.trim() || !fuDate) {
        throw new Error("Title and Date are required");
      }
      const payload: Record<string, any> = {
        client_id: clientId,
        title: fuTitle.trim(),
        follow_up_date: fuDate,
      };
      if (fuTime) payload.follow_up_time = fuTime;
      if (fuNotes.trim()) payload.notes = fuNotes.trim();

      const res = await api.post("/follow-ups/", payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success("Follow-up scheduled!");
      setShowAddFollowUp(false);
      setFuTitle("");
      setFuDate("");
      setFuTime("");
      setFuNotes("");
      queryClient.invalidateQueries({ queryKey: ["client-follow-ups", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-activities", clientId] });
      queryClient.invalidateQueries({ queryKey: ["follow-ups"] });
      queryClient.invalidateQueries({ queryKey: ["activity-timeline"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-today"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-upcoming"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-overdue"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to schedule follow-up");
    },
  });

  // Mutation: Complete Follow-up
  const completeFollowUpMutation = useMutation({
    mutationFn: async (followUpId: string) => {
      const res = await api.post(`/follow-ups/${followUpId}/complete`, {});
      return res.data;
    },
    onSuccess: () => {
      toast.success("Follow-up marked as completed!");
      queryClient.invalidateQueries({ queryKey: ["client-follow-ups", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-activities", clientId] });
      queryClient.invalidateQueries({ queryKey: ["follow-ups"] });
      queryClient.invalidateQueries({ queryKey: ["activity-timeline"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-today"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-upcoming"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-overdue"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
    },
    onError: () => {
      toast.error("Failed to complete follow-up");
    },
  });

  // Mutation: Add Activity Note
  const addActivityMutation = useMutation({
    mutationFn: async () => {
      if (!activityTitle.trim()) throw new Error("Title is required");
      const res = await api.post(`/clients/${clientId}/activities`, {
        type: "note",
        title: activityTitle.trim(),
        description: activityDesc.trim() || null,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success("Note logged successfully!");
      setActivityTitle("");
      setActivityDesc("");
      queryClient.invalidateQueries({ queryKey: ["client-activities", clientId] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to log note");
    },
  });

  if (clientLoading) {
    return (
      <RequireAuth>
        <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-background">
          <Sidebar />
          <main className="flex-1 min-w-0 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </main>
        </div>
      </RequireAuth>
    );
  }

  if (!client) {
    return (
      <RequireAuth>
        <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-background">
          <Sidebar />
          <main className="flex-1 min-w-0 flex flex-col items-center justify-center p-6 text-center">
            <AlertCircle className="w-12 h-12 text-destructive mb-3" />
            <h2 className="text-lg font-semibold text-foreground">Client Not Found</h2>
            <p className="text-sm text-muted-foreground mt-1 mb-4">
              This client record may have been removed or does not exist.
            </p>
            <Link href="/clients">
              <Button size="sm">Back to Clients</Button>
            </Link>
          </main>
        </div>
      </RequireAuth>
    );
  }

  return (
    <RequireAuth>
      <div className="no-print flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-[#f8fafc]">
        <Sidebar />
        <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {/* Frosted-Glass Top Bar */}
          <div className="sticky top-0 z-10 crm-topbar px-4 sm:px-6 lg:px-8 py-3 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link href="/clients">
                <Button variant="outline" size="sm" className="h-9 w-9 p-0 rounded-lg">
                  <ArrowLeft className="w-4 h-4" />
                </Button>
              </Link>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-xl font-bold text-[#0f172a] tracking-tight">{client.name}</h1>
                </div>
                {client.company_name && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                    <Building2 className="w-3.5 h-3.5" />
                    {client.company_name}
                  </p>
                )}
              </div>
            </div>

            {/* Quick Status Selector & Printable Sheet */}
            <div className="flex items-center gap-2.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowPrintSheet(true)}
                className="h-8 px-3 rounded-lg text-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Sheet</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!window.confirm(`Are you sure you want to delete client "${client.name}"? This cannot be undone.`)) return;
                  deleteClientMutation.mutate();
                }}
                disabled={deleteClientMutation.isPending}
                className="h-8 gap-1.5 px-3 rounded-lg text-xs font-semibold border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 hover:border-red-300"
              >
                {deleteClientMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Delete</span>
              </Button>
              <span className="text-xs font-medium text-slate-500">Status:</span>
              <select
                value={client.current_status?.id || ""}
                onChange={(e) => statusMutation.mutate(e.target.value)}
                disabled={statusMutation.isPending}
                className="h-8 rounded-lg border border-[#e5e7eb] bg-white px-2.5 text-xs font-medium text-[#0f172a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f172a]/15"
              >
                {statuses?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* Left Column (Red Line): Contact Info, Address & Utility, KYC Docs, Notes */}
              <div className="space-y-5">
                {/* Contact Card */}
                <Card className="border border-border shadow-xs">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                      Contact Information
                    </CardTitle>
                    {!isEditingContact ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setContactForm({
                            name: client.name || "",
                            phone: client.phone || "",
                            email: client.email || "",
                            company_name: client.company_name || "",
                            alternate_phone: client.alternate_phone || "",
                            designation: client.designation || "",
                            application_no: client.application_no || "",
                            reference_no: client.reference_no || "",
                            lead_source: client.lead_source || "",
                          });
                          setIsEditingContact(true);
                        }}
                        className="h-7 text-xs font-semibold gap-1 text-slate-600 hover:text-[#0f172a] hover:bg-slate-100 rounded-lg px-2.5"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </Button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setIsEditingContact(false)}
                          className="h-7 text-xs text-slate-500 hover:bg-slate-100 rounded-lg px-2"
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            updateClientMutation.mutate(contactForm);
                            setIsEditingContact(false);
                          }}
                          disabled={updateClientMutation.isPending}
                          className="h-7 text-xs gap-1 bg-[#0f172a] text-white hover:bg-[#111827] rounded-lg px-2.5"
                        >
                          {updateClientMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                          <span>Save</span>
                        </Button>
                      </div>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-3.5 text-xs">
                    {isEditingContact ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Contact Name *</label>
                            <input
                              type="text"
                              value={contactForm.name}
                              onChange={(e) => setContactForm((p) => ({ ...p, name: e.target.value }))}
                              className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a]"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Company Name</label>
                            <input
                              type="text"
                              value={contactForm.company_name}
                              onChange={(e) => setContactForm((p) => ({ ...p, company_name: e.target.value }))}
                              className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a]"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Primary Phone *</label>
                            <input
                              type="text"
                              value={contactForm.phone}
                              onChange={(e) => setContactForm((p) => ({ ...p, phone: e.target.value }))}
                              className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a]"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Email Address</label>
                            <input
                              type="email"
                              value={contactForm.email}
                              onChange={(e) => setContactForm((p) => ({ ...p, email: e.target.value }))}
                              className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a]"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Alternate Phone</label>
                            <input
                              type="text"
                              value={contactForm.alternate_phone}
                              onChange={(e) => setContactForm((p) => ({ ...p, alternate_phone: e.target.value }))}
                              className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a]"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Designation</label>
                            <input
                              type="text"
                              value={contactForm.designation}
                              onChange={(e) => setContactForm((p) => ({ ...p, designation: e.target.value }))}
                              className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a]"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">National Portal Application No</label>
                            <input
                              type="text"
                              value={contactForm.application_no}
                              onChange={(e) => setContactForm((p) => ({ ...p, application_no: e.target.value }))}
                              className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a] font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">TN Reference No</label>
                            <input
                              type="text"
                              value={contactForm.reference_no}
                              onChange={(e) => setContactForm((p) => ({ ...p, reference_no: e.target.value }))}
                              className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a] font-mono"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 block mb-1">Lead Source</label>
                          <input
                            type="text"
                            value={contactForm.lead_source}
                            onChange={(e) => setContactForm((p) => ({ ...p, lead_source: e.target.value }))}
                            className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <span className="text-muted-foreground block text-[11px] font-medium">Primary Phone</span>
                          <a
                            href={`tel:${client.phone}`}
                            className="font-semibold text-foreground hover:text-[#0f172a] flex items-center gap-1.5 mt-0.5"
                          >
                            <Phone className="w-3.5 h-3.5 text-muted-foreground" />
                            {client.phone}
                          </a>
                        </div>

                        {client.email && (
                          <div>
                            <span className="text-muted-foreground block text-[11px] font-medium">Email Address</span>
                            <a
                              href={`mailto:${client.email}`}
                              className="font-semibold text-foreground hover:text-[#0f172a] flex items-center gap-1.5 mt-0.5 truncate"
                            >
                              <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                              {client.email}
                            </a>
                          </div>
                        )}

                        {client.alternate_phone && (
                          <div>
                            <span className="text-muted-foreground block text-[11px] font-medium">Alternate Phone</span>
                            <p className="font-semibold text-foreground flex items-center gap-1.5 mt-0.5">
                              <Phone className="w-3.5 h-3.5 text-muted-foreground" />
                              {client.alternate_phone}
                            </p>
                          </div>
                        )}

                        {client.application_no && (
                          <div>
                            <span className="text-muted-foreground block text-[11px] font-medium">National Portal App No</span>
                            <p className="font-semibold text-foreground flex items-center gap-1.5 mt-0.5 font-mono text-[11px]">
                              <FileText className="w-3.5 h-3.5 text-[#0f172a]" />
                              {client.application_no}
                            </p>
                          </div>
                        )}

                        {client.reference_no && (
                          <div>
                            <span className="text-muted-foreground block text-[11px] font-medium">TN Reference No</span>
                            <p className="font-semibold text-foreground flex items-center gap-1.5 mt-0.5 font-mono text-[11px]">
                              <Hash className="w-3.5 h-3.5 text-[#0f172a]" />
                              {client.reference_no}
                            </p>
                          </div>
                        )}

                        {client.designation && (
                          <div>
                            <span className="text-muted-foreground block text-[11px] font-medium">Designation</span>
                            <p className="font-semibold text-foreground flex items-center gap-1.5 mt-0.5">
                              <Briefcase className="w-3.5 h-3.5 text-muted-foreground" />
                              {client.designation}
                            </p>
                          </div>
                        )}

                        {client.lead_source && (
                          <div>
                            <span className="text-muted-foreground block text-[11px] font-medium">Lead Source</span>
                            <p className="font-semibold text-foreground capitalize mt-0.5">
                              {client.lead_source.replace("_", " ")}
                            </p>
                          </div>
                        )}

                        <div>
                          <span className="text-muted-foreground block text-[11px] font-medium">Created On</span>
                          <p className="font-medium text-foreground mt-0.5">
                            {formatDate(client.created_at)}
                          </p>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Address & Utility Details */}
                <Card className="border border-border shadow-xs">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <Home className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                      Address &amp; Utility Details
                    </CardTitle>
                    {!isEditingAddress ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAddressForm({
                            pin_code: client.pin_code || "",
                            eb_consumer_number: client.eb_consumer_number || "",
                            address: client.address || "",
                          });
                          setIsEditingAddress(true);
                        }}
                        className="h-7 text-xs font-semibold gap-1 text-slate-600 hover:text-[#0f172a] hover:bg-slate-100 rounded-lg px-2.5"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </Button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setIsEditingAddress(false)}
                          className="h-7 text-xs text-slate-500 hover:bg-slate-100 rounded-lg px-2"
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            updateClientMutation.mutate(addressForm);
                            setIsEditingAddress(false);
                          }}
                          disabled={updateClientMutation.isPending}
                          className="h-7 text-xs gap-1 bg-[#0f172a] text-white hover:bg-[#111827] rounded-lg px-2.5"
                        >
                          {updateClientMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                          <span>Save</span>
                        </Button>
                      </div>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-3.5 text-xs">
                    {isEditingAddress ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Pin Code</label>
                            <input
                              type="text"
                              value={addressForm.pin_code}
                              onChange={(e) => setAddressForm((p) => ({ ...p, pin_code: e.target.value }))}
                              className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a]"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">EB Consumer Number</label>
                            <input
                              type="text"
                              value={addressForm.eb_consumer_number}
                              onChange={(e) => setAddressForm((p) => ({ ...p, eb_consumer_number: e.target.value }))}
                              className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a]"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 block mb-1">Address</label>
                          <textarea
                            rows={3}
                            value={addressForm.address}
                            onChange={(e) => setAddressForm((p) => ({ ...p, address: e.target.value }))}
                            className="w-full p-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a] leading-relaxed"
                          />
                        </div>
                      </div>
                    ) : client.pin_code || client.address || client.eb_consumer_number ? (
                      <div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {client.pin_code && (
                            <div>
                              <span className="text-muted-foreground block text-[11px] font-medium">Pin Code</span>
                              <p className="font-semibold text-foreground flex items-center gap-1.5 mt-0.5">
                                <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                                {client.pin_code}
                              </p>
                            </div>
                          )}
                          {client.eb_consumer_number && (
                            <div>
                              <span className="text-muted-foreground block text-[11px] font-medium">EB Consumer Number</span>
                              <p className="font-semibold text-foreground flex items-center gap-1.5 mt-0.5">
                                <Zap className="w-3.5 h-3.5 text-amber-500" />
                                {client.eb_consumer_number}
                              </p>
                            </div>
                          )}
                        </div>
                        {client.address && (
                          <div className="pt-2 border-t border-border/60 mt-3">
                            <span className="text-muted-foreground block text-[11px] font-medium">Address</span>
                            <p className="font-medium text-foreground leading-relaxed mt-0.5 whitespace-pre-wrap">
                              {client.address}
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 italic">No address or utility details added yet. Click Edit to add.</p>
                    )}
                  </CardContent>
                </Card>

                {/* KYC Documents */}
                <Card className="border border-border shadow-xs">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                      KYC Documents
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Optimized identification and utility verification proofs (auto-compressed &le; 100KB)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {/* Hidden inputs for each document slot */}
                    <input
                      type="file"
                      ref={aadhaarRef}
                      className="hidden"
                      accept="image/*,application/pdf"
                      onChange={(e) => handleDocUpload("aadhaar_card", e.target.files?.[0])}
                    />
                    <input
                      type="file"
                      ref={panRef}
                      className="hidden"
                      accept="image/*,application/pdf"
                      onChange={(e) => handleDocUpload("pan_card", e.target.files?.[0])}
                    />
                    <input
                      type="file"
                      ref={passbookRef}
                      className="hidden"
                      accept="image/*,application/pdf"
                      onChange={(e) => handleDocUpload("bank_passbook", e.target.files?.[0])}
                    />
                    <input
                      type="file"
                      ref={photoRef}
                      className="hidden"
                      accept="image/*,application/pdf"
                      onChange={(e) => handleDocUpload("passport_photo", e.target.files?.[0])}
                    />

                    <div className="grid grid-cols-2 gap-3.5">
                      {[
                        { key: "aadhaar_card", title: "Aadhaar Card", img: client.aadhaar_card, ref: aadhaarRef },
                        { key: "pan_card", title: "PAN Card", img: client.pan_card, ref: panRef },
                        { key: "bank_passbook", title: "Bank Passbook", img: client.bank_passbook, ref: passbookRef },
                        { key: "passport_photo", title: "Passport Photo", img: client.passport_photo, ref: photoRef },
                      ].map((doc) => (
                        <div
                          key={doc.key}
                          className="group relative rounded-lg border border-border overflow-hidden bg-muted/20"
                        >
                          {uploadingDocKey === doc.key ? (
                            <div className="aspect-[4/3] w-full flex flex-col items-center justify-center bg-slate-50/90 text-center p-3">
                              <Loader2 className="w-6 h-6 animate-spin text-[#0f172a] mb-1" />
                              <span className="text-[11px] font-semibold text-slate-700">Compressing &amp; Uploading...</span>
                            </div>
                          ) : doc.img ? (
                            <>
                              <div className="aspect-[4/3] w-full overflow-hidden bg-black/5 flex items-center justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={doc.img}
                                  alt={doc.title}
                                  className="w-full h-full object-cover transition-transform group-hover:scale-105"
                                />
                              </div>
                              <div className="p-2 flex items-center justify-between text-xs bg-background/90 border-t border-border/50">
                                <span className="font-semibold text-[11px] truncate max-w-[90px]">{doc.title}</span>
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewDoc({ url: doc.img!, title: doc.title })}
                                    className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-[#0f172a] transition-colors"
                                    title="View Full Document"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                  <a
                                    href={doc.img}
                                    download={`${client.name.replace(/\s+/g, "_")}_${doc.title}.jpg`}
                                    className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-[#0f172a] transition-colors"
                                    title="Download Document"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => doc.ref.current?.click()}
                                    className="p-1 rounded hover:bg-blue-50 text-blue-600 transition-colors"
                                    title="Re-upload / Replace Document"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDocDelete(doc.key, doc.title)}
                                    className="p-1 rounded hover:bg-rose-50 text-rose-500 transition-colors"
                                    title="Delete Document"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => doc.ref.current?.click()}
                              className="aspect-[4/3] w-full flex flex-col items-center justify-center p-3 text-center border-2 border-dashed border-slate-200 hover:border-[#0f172a] hover:bg-slate-50/80 transition-all rounded-lg group/btn"
                            >
                              <UploadCloud className="w-6 h-6 text-slate-400 group-hover/btn:text-[#0f172a] mb-1 transition-colors" />
                              <span className="text-[11px] font-bold text-slate-700 block">{doc.title}</span>
                              <span className="text-[10px] text-slate-400 mt-0.5">+ Click to upload</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Other Doc (Multiple Uploads) */}
                    <input
                      type="file"
                      ref={otherDocsRef}
                      multiple
                      className="hidden"
                      accept="image/*,application/pdf"
                      onChange={(e) => {
                        handleOtherDocsUpload(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <div className="pt-2 border-t border-border/60">
                      <div className="flex items-center justify-between mb-2.5">
                        <span className="text-xs font-bold text-foreground">Other Doc</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={uploadingDocKey === "other_docs"}
                          onClick={() => otherDocsRef.current?.click()}
                          className="h-7 text-[11px] gap-1 px-2.5 rounded-lg"
                        >
                          {uploadingDocKey === "other_docs" ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Plus className="w-3 h-3" />
                          )}
                          <span>Upload Multiple</span>
                        </Button>
                      </div>
                      {client.other_docs && client.other_docs.length > 0 ? (
                        <div className="grid grid-cols-2 gap-3">
                          {client.other_docs.map((doc, idx) => (
                            <div
                              key={`${doc.name}-${idx}`}
                              className="group relative rounded-lg border border-border overflow-hidden bg-muted/20"
                            >
                              <div className="aspect-[4/3] w-full overflow-hidden bg-black/5 flex items-center justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={doc.url}
                                  alt={doc.name}
                                  className="w-full h-full object-cover transition-transform group-hover:scale-105"
                                />
                              </div>
                              <div className="p-2 flex items-center justify-between text-xs bg-background/90 border-t border-border/50">
                                <span className="font-semibold text-[11px] truncate max-w-[100px]" title={doc.name}>
                                  {doc.name}
                                </span>
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewDoc({ url: doc.url, title: doc.name })}
                                    className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-[#0f172a] transition-colors"
                                    title="View Full Document"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                  <a
                                    href={doc.url}
                                    download={doc.name}
                                    className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-[#0f172a] transition-colors"
                                    title="Download Document"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleOtherDocDelete(idx)}
                                    className="p-1 rounded hover:bg-rose-50 text-rose-500 transition-colors"
                                    title="Delete Document"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => otherDocsRef.current?.click()}
                          className="w-full py-4 flex flex-col items-center justify-center text-center border-2 border-dashed border-slate-200 hover:border-[#0f172a] hover:bg-slate-50/80 transition-all rounded-lg group/btn"
                        >
                          <UploadCloud className="w-5 h-5 text-slate-400 group-hover/btn:text-[#0f172a] mb-1 transition-colors" />
                          <span className="text-[11px] font-bold text-slate-700 block">Other Doc</span>
                          <span className="text-[10px] text-slate-400 mt-0.5">+ Click to upload multiple documents</span>
                        </button>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Client Notes */}
                <Card className="border border-border shadow-xs">
                  <CardHeader className="pb-2 flex flex-row items-center justify-between">
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                      Client Notes
                    </CardTitle>
                    {!isEditingNotes ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setNotesForm(client.notes || "");
                          setIsEditingNotes(true);
                        }}
                        className="h-7 text-xs font-semibold gap-1 text-slate-600 hover:text-[#0f172a] hover:bg-slate-100 rounded-lg px-2.5"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{client.notes ? "Edit" : "Add Notes"}</span>
                      </Button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setIsEditingNotes(false)}
                          className="h-7 text-xs text-slate-500 hover:bg-slate-100 rounded-lg px-2"
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            updateClientMutation.mutate({ notes: notesForm });
                            setIsEditingNotes(false);
                          }}
                          disabled={updateClientMutation.isPending}
                          className="h-7 text-xs gap-1 bg-[#0f172a] text-white hover:bg-[#111827] rounded-lg px-2.5"
                        >
                          {updateClientMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                          <span>Save</span>
                        </Button>
                      </div>
                    )}
                  </CardHeader>
                  <CardContent>
                    {isEditingNotes ? (
                      <div className="space-y-2">
                        <textarea
                          rows={4}
                          value={notesForm}
                          onChange={(e) => setNotesForm(e.target.value)}
                          className="w-full p-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a] leading-relaxed"
                        />
                      </div>
                    ) : client.notes ? (
                      <p className="text-xs text-foreground/90 leading-relaxed whitespace-pre-wrap">
                        {client.notes}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-400 italic">No notes recorded for this client. Click Edit to add notes.</p>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Right Column (Blue Line): Follow-ups and Activities */}
              <div className="space-y-5">
                {/* Follow-ups Section */}
                <Card className="border border-border shadow-xs">
                  <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#0f172a]" />
                        Follow-ups
                      </CardTitle>
                      <CardDescription className="text-[11px] text-muted-foreground mt-0.5">
                        Scheduled meetings, calls, and next steps
                      </CardDescription>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => setShowAddFollowUp(!showAddFollowUp)}
                      className="gap-1 h-7 px-2.5 text-xs rounded-lg bg-[#0f172a] hover:bg-[#111827] text-white font-medium"
                    >
                      <Plus className="w-3 h-3" />
                      {showAddFollowUp ? "Cancel" : "Add Follow-up"}
                    </Button>
                  </CardHeader>
                  <CardContent className="p-4 pt-1 space-y-2.5">
                    {/* Add Follow-up Form */}
                    {showAddFollowUp && (
                      <div className="p-3 rounded-lg border border-border bg-muted/20 space-y-2 animate-fade-in text-xs">
                        <h4 className="text-xs font-semibold text-foreground">Schedule Follow-up</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="date"
                              value={fuDate}
                              onChange={(e) => setFuDate(e.target.value)}
                              className="w-full h-7 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                            />
                            <input
                              type="time"
                              value={fuTime}
                              onChange={(e) => setFuTime(e.target.value)}
                              className="w-full h-7 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                            />
                          </div>
                          <Input
                            placeholder="Title (e.g. Call to discuss pricing)"
                            value={fuTitle}
                            onChange={(e) => setFuTitle(e.target.value)}
                            className="h-7 text-xs"
                          />
                        </div>
                        <Textarea
                          placeholder="Notes or agenda for this follow-up..."
                          rows={2}
                          value={fuNotes}
                          onChange={(e) => setFuNotes(e.target.value)}
                          className="text-xs py-1.5"
                        />
                        <div className="flex justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 px-2 text-xs"
                            onClick={() => setShowAddFollowUp(false)}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            className="h-6 px-2.5 text-xs bg-[#0f172a] hover:bg-[#111827] text-white font-medium"
                            onClick={() => addFollowUpMutation.mutate()}
                            loading={addFollowUpMutation.isPending}
                          >
                            Save Follow-up
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Follow-up List */}
                    {fuLoading ? (
                      <div className="space-y-1.5 py-1">
                        {[...Array(2)].map((_, i) => (
                          <div key={i} className="h-10 bg-muted animate-pulse rounded-md" />
                        ))}
                      </div>
                    ) : !followUps || followUps.length === 0 ? (
                      <div className="text-center py-3 flex items-center justify-center gap-2 text-muted-foreground text-xs bg-muted/10 rounded-lg border border-dashed border-border/60">
                        <Clock className="w-3.5 h-3.5 opacity-40 shrink-0" />
                        <span className="text-[11px]">No follow-ups scheduled for this client.</span>
                      </div>
                    ) : (
                      <div className="divide-y divide-border/60 max-h-[260px] overflow-y-auto pr-1">
                        {followUps.map((fu) => (
                          <div
                            key={fu.id}
                            className="py-2 flex items-start justify-between gap-2.5 group text-xs"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded ${followUpStatusColor(
                                    fu.status
                                  )}`}
                                >
                                  {fu.status}
                                </span>
                                <h5 className="text-xs font-semibold text-foreground truncate">
                                  {fu.title}
                                </h5>
                              </div>
                              <p className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
                                <span>📅 {formatDate(fu.follow_up_date)}</span>
                                {fu.follow_up_time && <span>⏰ {fu.follow_up_time}</span>}
                              </p>
                              {fu.notes && (
                                <p className="text-[11px] text-muted-foreground/80 mt-0.5 italic truncate">
                                  {fu.notes}
                                </p>
                              )}
                            </div>

                            {fu.status === "pending" && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 px-2 text-[10px] gap-1 hover:border-emerald-500 hover:text-emerald-500"
                                onClick={() => completeFollowUpMutation.mutate(fu.id)}
                                loading={completeFollowUpMutation.isPending}
                              >
                                <Check className="w-3 h-3" />
                                Done
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Activity Log & History */}
                <Card className="border border-border shadow-xs">
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-[#0f172a]" />
                      Activity Timeline
                    </CardTitle>
                    <CardDescription className="text-[11px] text-muted-foreground mt-0.5">
                      Log call notes, updates, and view status history
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 pt-1 space-y-2.5">
                    {/* Quick Log Note Form */}
                    <div className="p-2.5 rounded-lg border border-border bg-muted/20 space-y-1.5 text-xs">
                      <Input
                        placeholder="Log an activity (e.g. Phone call with client)"
                        value={activityTitle}
                        onChange={(e) => setActivityTitle(e.target.value)}
                        className="text-xs h-7 rounded-md"
                      />
                      <Textarea
                        placeholder="Details of the conversation or meeting..."
                        rows={2}
                        value={activityDesc}
                        onChange={(e) => setActivityDesc(e.target.value)}
                        className="text-xs py-1.5 rounded-md"
                      />
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          className="h-6 px-2.5 text-[11px] bg-[#0f172a] hover:bg-[#111827] text-white font-medium rounded-md"
                          onClick={() => addActivityMutation.mutate()}
                          loading={addActivityMutation.isPending}
                          disabled={!activityTitle.trim()}
                        >
                          Log Activity
                        </Button>
                      </div>
                    </div>

                    {/* Timeline List */}
                    {actLoading ? (
                      <div className="space-y-1.5 py-1">
                        {[...Array(3)].map((_, i) => (
                          <div key={i} className="h-8 bg-muted animate-pulse rounded-md" />
                        ))}
                      </div>
                    ) : !activities || activities.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground text-center py-2.5">
                        No activity recorded yet.
                      </p>
                    ) : (
                      <div className="space-y-2 relative before:absolute before:inset-0 before:left-2 before:w-0.5 before:bg-border/60 pl-5 max-h-[360px] overflow-y-auto pr-1">
                        {activities.map((act) => (
                          <div key={act.id} className="relative flex items-start gap-2.5">
                            <div className="absolute left-1 top-2 w-2 h-2 rounded-full bg-[#0f172a] -translate-x-1/2 ring-2 ring-background" />
                            <div className="flex-1 bg-muted/15 p-2 rounded-lg border border-border/40 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <h6 className="text-xs font-semibold text-foreground">
                                  {act.title}
                                </h6>
                                <span className="text-[10px] text-muted-foreground shrink-0">
                                  {formatRelativeTime(act.created_at)}
                                </span>
                              </div>
                              {act.description && (
                                <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed whitespace-pre-wrap">
                                  {act.description}
                                </p>
                              )}
                              <span className="text-[10px] text-muted-foreground/80 block mt-0.5 font-medium">
                                by {act.user_name || "System Administrator"}
                                {act.branch ? ` · ${act.branch.charAt(0).toUpperCase() + act.branch.slice(1)}` : ""}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* KYC Document Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="relative bg-background rounded-xl p-4 max-w-3xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-border mb-3">
              <h3 className="font-semibold text-sm">{previewDoc.title}</h3>
              <div className="flex items-center gap-2">
                <a
                  href={previewDoc.url}
                  download={`${client.name.replace(/\s+/g, "_")}_${previewDoc.title}.jpg`}
                  className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground"
                  title="Download"
                >
                  <Download className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1 rounded-md hover:bg-muted"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="overflow-auto flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewDoc.url}
                alt={previewDoc.title}
                className="max-h-[75vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}

      {showPrintSheet && (
        <PrintableClientSheet
          client={client}
          followUps={followUps || []}
          onClose={() => setShowPrintSheet(false)}
        />
      )}
    </RequireAuth>
  );
}
