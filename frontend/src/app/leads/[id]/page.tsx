"use client";
import { use, useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Phone,
  Mail,
  Zap,
  FileText,
  Clock,
  Check,
  Plus,
  History,
  Eye,
  Download,
  UserCheck,
  X,
  Pencil,
  Trash2,
  UploadCloud,
  Loader2,
  Tag,
} from "lucide-react";
import { toast } from "sonner";
import RequireAuth from "@/components/auth/RequireAuth";
import Sidebar from "@/components/layout/Sidebar";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import api from "@/lib/api";
import type { Client, Status, FollowUp, Activity } from "@/lib/types";
import { processDocumentFile } from "@/lib/documentUtils";
import {
  formatDateDDMMYYYY,
  priorityLabel,
  followUpStatusColor,
  formatRelativeTime,
  extractErrorMessage,
} from "@/lib/utils";

export default function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const leadId = resolvedParams.id;
  const router = useRouter();
  const queryClient = useQueryClient();

  // Follow-up form state
  const [showAddFollowUp, setShowAddFollowUp] = useState(false);
  const [fuTitle, setFuTitle] = useState("");
  const [fuDate, setFuDate] = useState("");
  const [fuTime, setFuTime] = useState("");
  const [fuNotes, setFuNotes] = useState("");

  // Activity form state
  const [activityTitle, setActivityTitle] = useState("");
  const [activityDesc, setActivityDesc] = useState("");

  // Preview modal
  const [previewDoc, setPreviewDoc] = useState<{ url: string; title: string } | null>(null);

  // Edit Lead Info
  const [isEditingInfo, setIsEditingInfo] = useState(false);
  const [infoForm, setInfoForm] = useState({
    name: "",
    phone: "",
    email: "",
    eb_consumer_number: "",
    lead_source: "",
    priority: "medium",
  });

  // Edit Notes
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesForm, setNotesForm] = useState("");

  // Documents
  const docsInputRef = useRef<HTMLInputElement>(null);
  const [uploadingDocs, setUploadingDocs] = useState(false);

  // Fetch lead details
  const { data: lead, isLoading: leadLoading } = useQuery<Client>({
    queryKey: ["lead", leadId],
    queryFn: async () => {
      const res = await api.get(`/clients/${leadId}`);
      return res.data;
    },
    staleTime: 15_000,
  });

  // Fetch lead statuses
  const { data: statuses } = useQuery<Status[]>({
    queryKey: ["statuses", "lead"],
    queryFn: async () => {
      const res = await api.get("/statuses/?category=lead");
      return res.data;
    },
    staleTime: 5 * 60_000,
  });

  // Fetch follow-ups
  const { data: followUps, isLoading: fuLoading } = useQuery<FollowUp[]>({
    queryKey: ["client-follow-ups", leadId],
    queryFn: async () => {
      const res = await api.get(`/clients/${leadId}/follow-ups`);
      return res.data;
    },
    staleTime: 15_000,
  });

  // Fetch activities
  const { data: activities, isLoading: actLoading } = useQuery<Activity[]>({
    queryKey: ["client-activities", leadId],
    queryFn: async () => {
      const res = await api.get(`/clients/${leadId}/activities`);
      return res.data;
    },
    staleTime: 15_000,
  });

  // Update Lead
  const updateLeadMutation = useMutation({
    mutationFn: async (payload: Record<string, any>) => {
      const res = await api.put(`/clients/${leadId}`, payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success("Saved successfully!");
      queryClient.invalidateQueries({ queryKey: ["lead", leadId] });
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["client-activities", leadId] });
    },
    onError: (err: any) => {
      toast.error(extractErrorMessage(err, "Failed to update lead"));
    },
  });

  // Change Status (optimistic update for instant UI reflection)
  const statusMutation = useMutation({
    mutationFn: async (statusId: string) => {
      const res = await api.put(`/clients/${leadId}/status`, { status_id: statusId });
      return res.data;
    },
    onMutate: async (statusId: string) => {
      await queryClient.cancelQueries({ queryKey: ["lead", leadId] });
      const previous = queryClient.getQueryData<Client>(["lead", leadId]);
      const nextStatus = statuses?.find((s) => s.id === statusId);
      if (previous && nextStatus) {
        queryClient.setQueryData<Client>(["lead", leadId], {
          ...previous,
          current_status: nextStatus,
        });
      }
      return { previous };
    },
    onSuccess: (updatedLead) => {
      queryClient.setQueryData<Client>(["lead", leadId], updatedLead);
      toast.success("Lead status updated!");
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["client-activities", leadId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err: any, _statusId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["lead", leadId], context.previous);
      }
      toast.error(extractErrorMessage(err, "Failed to update status"));
    },
  });

  // Convert Lead to Client
  const convertMutation = useMutation({
    mutationFn: async () => {
      const res = await api.put(`/clients/${leadId}`, { is_lead: false });
      return res.data;
    },
    onSuccess: () => {
      toast.success(`"${lead?.name}" converted to Client!`);
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["client-activities", leadId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      router.push(`/clients/${leadId}`);
    },
    onError: (err: any) => {
      toast.error(extractErrorMessage(err, "Failed to convert lead"));
    },
  });

  // Add Follow-up
  const addFollowUpMutation = useMutation({
    mutationFn: async () => {
      if (!fuTitle.trim() || !fuDate) {
        throw new Error("Title and Date are required");
      }
      const payload: Record<string, any> = {
        client_id: leadId,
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
      queryClient.invalidateQueries({ queryKey: ["client-follow-ups", leadId] });
      queryClient.invalidateQueries({ queryKey: ["client-activities", leadId] });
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
      toast.error(extractErrorMessage(err, "Failed to schedule follow-up"));
    },
  });

  // Complete Follow-up
  const completeFollowUpMutation = useMutation({
    mutationFn: async (followUpId: string) => {
      const res = await api.post(`/follow-ups/${followUpId}/complete`, {});
      return res.data;
    },
    onSuccess: () => {
      toast.success("Follow-up marked as completed!");
      queryClient.invalidateQueries({ queryKey: ["client-follow-ups", leadId] });
      queryClient.invalidateQueries({ queryKey: ["client-activities", leadId] });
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

  // Add Activity Note
  const addActivityMutation = useMutation({
    mutationFn: async () => {
      if (!activityTitle.trim()) throw new Error("Title is required");
      const res = await api.post(`/clients/${leadId}/activities`, {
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
      queryClient.invalidateQueries({ queryKey: ["client-activities", leadId] });
    },
    onError: (err: any) => {
      toast.error(extractErrorMessage(err, "Failed to log note"));
    },
  });

  const handleDocsUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      setUploadingDocs(true);
      const newDocs: { name: string; url: string }[] = [];
      for (const file of Array.from(files)) {
        const processed = await processDocumentFile(file);
        newDocs.push({ name: file.name, url: processed.dataUrl });
      }
      const existing = Array.isArray(lead?.other_docs) ? lead.other_docs : [];
      await updateLeadMutation.mutateAsync({ other_docs: [...existing, ...newDocs] });
    } catch (err: any) {
      toast.error(err.message || "Failed to process documents");
    } finally {
      setUploadingDocs(false);
    }
  };

  const handleDocDelete = async (index: number) => {
    if (!window.confirm("Are you sure you want to delete this document?")) return;
    const existing = Array.isArray(lead?.other_docs) ? lead.other_docs : [];
    const updated = existing.filter((_, i) => i !== index);
    await updateLeadMutation.mutateAsync({ other_docs: updated });
  };

  // Delete Lead
  const deleteLeadMutation = useMutation({
    mutationFn: async () => {
      await api.delete(`/clients/${leadId}`);
    },
    onSuccess: () => {
      toast.success("Lead deleted successfully!");
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      router.push("/leads");
    },
    onError: (err: any) => {
      toast.error(extractErrorMessage(err, "Failed to delete lead"));
    },
  });

  const handleDeleteLead = () => {
    if (!lead) return;
    if (!window.confirm(`Are you sure you want to delete lead "${lead.name}"? This cannot be undone.`)) return;
    deleteLeadMutation.mutate();
  };

  if (leadLoading) {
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

  if (!lead) {
    return (
      <RequireAuth>
        <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-background">
          <Sidebar />
          <main className="flex-1 min-w-0 flex flex-col items-center justify-center p-8 text-center">
            <h2 className="text-xl font-bold mb-2">Lead not found</h2>
            <p className="text-sm text-muted-foreground mb-4">
              The lead record you are looking for does not exist or you do not have permission.
            </p>
            <Link href="/leads">
              <Button>Back to Leads</Button>
            </Link>
          </main>
        </div>
      </RequireAuth>
    );
  }

  return (
    <RequireAuth>
      <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-slate-50/60">
        <Sidebar />
        <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {/* Header */}
          <div className="sticky top-0 z-10 crm-topbar border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 py-3 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-3">
              <Link href="/leads">
                <Button variant="outline" size="sm" className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-700 hover:bg-slate-100">
                  <ArrowLeft className="w-4 h-4" />
                </Button>
              </Link>
              <div>
                <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">{lead.name}</h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lead · Added {formatDateDDMMYYYY(lead.created_at)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Status:</span>
                <select
                  value={lead.current_status?.id || ""}
                  onChange={(e) => statusMutation.mutate(e.target.value)}
                  disabled={statusMutation.isPending}
                  className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {!lead.current_status && <option value="" disabled>Select status</option>}
                  {statuses?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                size="sm"
                onClick={() => convertMutation.mutate()}
                disabled={convertMutation.isPending}
                className="h-8 gap-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {convertMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5" />
                )}
                <span>Convert to Client</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleDeleteLead}
                disabled={deleteLeadMutation.isPending}
                className="h-8 gap-1.5 text-xs font-semibold rounded-lg border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 hover:border-red-300"
              >
                {deleteLeadMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Delete</span>
              </Button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* Left Column */}
              <div className="space-y-5">
                {/* Lead Information */}
                <Card className="border border-border shadow-xs">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <Phone className="w-4 h-4 text-[#0f172a]" />
                      Lead Information
                    </CardTitle>
                    {!isEditingInfo ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setInfoForm({
                            name: lead.name || "",
                            phone: lead.phone || "",
                            email: lead.email || "",
                            eb_consumer_number: lead.eb_consumer_number || "",
                            lead_source: lead.lead_source || "website",
                            priority: lead.priority || "medium",
                          });
                          setIsEditingInfo(true);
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
                          onClick={() => setIsEditingInfo(false)}
                          className="h-7 text-xs text-slate-500 hover:bg-slate-100 rounded-lg px-2"
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            updateLeadMutation.mutate(infoForm);
                            setIsEditingInfo(false);
                          }}
                          disabled={updateLeadMutation.isPending}
                          className="h-7 text-xs gap-1 bg-[#0f172a] text-white hover:bg-[#111827] rounded-lg px-2.5"
                        >
                          {updateLeadMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                          <span>Save</span>
                        </Button>
                      </div>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-3.5 text-xs">
                    {isEditingInfo ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 block mb-1">Lead Name *</label>
                          <input
                            type="text"
                            value={infoForm.name}
                            onChange={(e) => setInfoForm((p) => ({ ...p, name: e.target.value }))}
                            className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 block mb-1">Phone Number *</label>
                          <input
                            type="text"
                            value={infoForm.phone}
                            onChange={(e) => setInfoForm((p) => ({ ...p, phone: e.target.value }))}
                            className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 block mb-1">Email Address</label>
                          <input
                            type="email"
                            value={infoForm.email}
                            onChange={(e) => setInfoForm((p) => ({ ...p, email: e.target.value }))}
                            className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 block mb-1">EB Consumer Number</label>
                          <input
                            type="text"
                            value={infoForm.eb_consumer_number}
                            onChange={(e) => setInfoForm((p) => ({ ...p, eb_consumer_number: e.target.value }))}
                            className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 block mb-1">Lead Source</label>
                          <select
                            value={infoForm.lead_source}
                            onChange={(e) => setInfoForm((p) => ({ ...p, lead_source: e.target.value }))}
                            className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background"
                          >
                            <option value="website">Website</option>
                            <option value="referral">Referral</option>
                            <option value="cold_call">Cold Call</option>
                            <option value="social">Social Media</option>
                            <option value="exhibition">Exhibition</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 block mb-1">Priority</label>
                          <select
                            value={infoForm.priority}
                            onChange={(e) => setInfoForm((p) => ({ ...p, priority: e.target.value }))}
                            className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-background"
                          >
                            <option value="low">Low</option>
                            <option value="medium">Medium</option>
                            <option value="high">High</option>
                            <option value="urgent">Urgent</option>
                          </select>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <span className="text-muted-foreground block text-[11px] font-medium">Phone Number</span>
                          <p className="font-semibold text-foreground flex items-center gap-1.5 mt-0.5">
                            <Phone className="w-3.5 h-3.5 text-emerald-500" />
                            {lead.phone}
                          </p>
                        </div>
                        {lead.email && (
                          <div>
                            <span className="text-muted-foreground block text-[11px] font-medium">Email Address</span>
                            <p className="font-semibold text-foreground flex items-center gap-1.5 mt-0.5">
                              <Mail className="w-3.5 h-3.5 text-indigo-400" />
                              {lead.email}
                            </p>
                          </div>
                        )}
                        {lead.eb_consumer_number && (
                          <div>
                            <span className="text-muted-foreground block text-[11px] font-medium">EB Consumer Number</span>
                            <p className="font-semibold text-foreground flex items-center gap-1.5 mt-0.5">
                              <Zap className="w-3.5 h-3.5 text-amber-500" />
                              {lead.eb_consumer_number}
                            </p>
                          </div>
                        )}
                        {lead.lead_source && (
                          <div>
                            <span className="text-muted-foreground block text-[11px] font-medium">Lead Source</span>
                            <p className="font-medium text-foreground capitalize mt-0.5 flex items-center gap-1.5">
                              <Tag className="w-3.5 h-3.5 text-muted-foreground" />
                              {lead.lead_source.replace("_", " ")}
                            </p>
                          </div>
                        )}
                        <div>
                          <span className="text-muted-foreground block text-[11px] font-medium">Priority</span>
                          <p className="font-medium text-foreground mt-0.5">{priorityLabel(lead.priority)}</p>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[11px] font-medium">Branch</span>
                          <p className="font-medium text-foreground mt-0.5">
                            {lead.branch === "hosur" ? "Hosur" : "Chennai"}
                          </p>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Documents (Multiple) */}
                <Card className="border border-border shadow-xs">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-sm font-bold flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#0f172a]" />
                        Documents
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Multiple uploaded images or PDFs
                      </CardDescription>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingDocs}
                      onClick={() => docsInputRef.current?.click()}
                      className="h-7 text-[11px] gap-1 px-2.5 rounded-lg"
                    >
                      {uploadingDocs ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                      <span>Upload</span>
                    </Button>
                  </CardHeader>
                  <CardContent>
                    <input
                      type="file"
                      ref={docsInputRef}
                      multiple
                      className="hidden"
                      accept="image/*,application/pdf"
                      onChange={(e) => {
                        handleDocsUpload(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    {lead.other_docs && lead.other_docs.length > 0 ? (
                      <div className="grid grid-cols-2 gap-3">
                        {lead.other_docs.map((doc, idx) => (
                          <div
                            key={`${doc.name}-${idx}`}
                            className="group relative rounded-lg border border-border overflow-hidden bg-muted/20"
                          >
                            <div className="aspect-[4/3] w-full overflow-hidden bg-black/5 flex items-center justify-center">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={doc.url}
                                alt={doc.name}
                                className="w-full h-full object-cover"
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
                                  className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-[#0f172a]"
                                  title="View"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <a
                                  href={doc.url}
                                  download={doc.name}
                                  className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-[#0f172a]"
                                  title="Download"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleDocDelete(idx)}
                                  className="p-1 rounded hover:bg-rose-50 text-rose-500"
                                  title="Delete"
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
                        onClick={() => docsInputRef.current?.click()}
                        className="w-full py-6 flex flex-col items-center justify-center text-center border-2 border-dashed border-slate-200 hover:border-[#0f172a] hover:bg-slate-50/80 transition-all rounded-lg"
                      >
                        <UploadCloud className="w-5 h-5 text-slate-400 mb-1" />
                        <span className="text-[11px] font-bold text-slate-700">Click to upload multiple documents</span>
                      </button>
                    )}
                  </CardContent>
                </Card>

                {/* Notes */}
                <Card className="border border-border shadow-xs">
                  <CardHeader className="pb-2 flex flex-row items-center justify-between">
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#0f172a]" />
                      Lead Notes
                    </CardTitle>
                    {!isEditingNotes ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setNotesForm(lead.notes || "");
                          setIsEditingNotes(true);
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
                          onClick={() => setIsEditingNotes(false)}
                          className="h-7 text-xs text-slate-500 hover:bg-slate-100 rounded-lg px-2"
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            updateLeadMutation.mutate({ notes: notesForm });
                            setIsEditingNotes(false);
                          }}
                          disabled={updateLeadMutation.isPending}
                          className="h-7 text-xs gap-1 bg-[#0f172a] text-white hover:bg-[#111827] rounded-lg px-2.5"
                        >
                          <Check className="w-3 h-3" />
                          <span>Save</span>
                        </Button>
                      </div>
                    )}
                  </CardHeader>
                  <CardContent>
                    {isEditingNotes ? (
                      <textarea
                        rows={4}
                        value={notesForm}
                        onChange={(e) => setNotesForm(e.target.value)}
                        className="w-full p-2.5 text-xs border border-slate-200 rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-[#0f172a] leading-relaxed"
                      />
                    ) : lead.notes ? (
                      <p className="text-xs text-foreground/90 leading-relaxed whitespace-pre-wrap">{lead.notes}</p>
                    ) : (
                      <p className="text-xs text-slate-400 italic">No notes recorded for this lead. Click Edit to add notes.</p>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Right Column: Follow-ups & Activity Timeline */}
              <div className="space-y-5">
                {/* Follow-ups */}
                <Card className="border border-border shadow-xs">
                  <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#0f172a]" />
                        Follow-ups
                      </CardTitle>
                      <CardDescription className="text-[11px] text-muted-foreground mt-0.5">
                        Scheduled calls and meetings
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
                    {showAddFollowUp && (
                      <div className="p-3 rounded-lg border border-border bg-muted/20 space-y-2 text-xs">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="date"
                              value={fuDate}
                              onChange={(e) => setFuDate(e.target.value)}
                              className="w-full h-7 rounded-md border border-input bg-background px-2 text-xs"
                            />
                            <input
                              type="time"
                              value={fuTime}
                              onChange={(e) => setFuTime(e.target.value)}
                              className="w-full h-7 rounded-md border border-input bg-background px-2 text-xs"
                            />
                          </div>
                          <Input
                            placeholder="Title (e.g. Call to discuss site visit)"
                            value={fuTitle}
                            onChange={(e) => setFuTitle(e.target.value)}
                            className="h-7 text-xs"
                          />
                        </div>
                        <Textarea
                          placeholder="Notes or agenda..."
                          rows={2}
                          value={fuNotes}
                          onChange={(e) => setFuNotes(e.target.value)}
                          className="text-xs py-1.5"
                        />
                        <div className="flex justify-end gap-1.5">
                          <Button variant="outline" size="sm" className="h-6 px-2 text-xs" onClick={() => setShowAddFollowUp(false)}>
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            className="h-6 px-2.5 text-xs bg-[#0f172a] text-white"
                            onClick={() => addFollowUpMutation.mutate()}
                            loading={addFollowUpMutation.isPending}
                          >
                            Save Follow-up
                          </Button>
                        </div>
                      </div>
                    )}

                    {fuLoading ? (
                      <div className="h-10 bg-muted animate-pulse rounded-md" />
                    ) : !followUps || followUps.length === 0 ? (
                      <div className="text-center py-3 flex items-center justify-center gap-2 text-muted-foreground text-xs bg-muted/10 rounded-lg border border-dashed border-border/60">
                        <Clock className="w-3.5 h-3.5 opacity-40" />
                        <span className="text-[11px]">No follow-ups scheduled for this lead.</span>
                      </div>
                    ) : (
                      <div className="divide-y divide-border/60 max-h-[260px] overflow-y-auto pr-1">
                        {followUps.map((fu) => (
                          <div key={fu.id} className="py-2 flex items-start justify-between gap-2.5 text-xs">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded ${followUpStatusColor(fu.status)}`}>
                                  {fu.status}
                                </span>
                                <h5 className="text-xs font-semibold text-foreground truncate">{fu.title}</h5>
                              </div>
                              <p className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
                                <span>{formatDateDDMMYYYY(fu.follow_up_date)}</span>
                                {fu.follow_up_time && <span>{fu.follow_up_time}</span>}
                              </p>
                            </div>
                            {fu.status === "pending" && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 px-2 text-[10px] gap-1"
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

                {/* Activity Timeline */}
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
                    <div className="p-2.5 rounded-lg border border-border bg-muted/20 space-y-1.5 text-xs">
                      <Input
                        placeholder="Log an activity (e.g. Phone call with lead)"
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

                    {actLoading ? (
                      <div className="h-12 bg-muted animate-pulse rounded-md" />
                    ) : !activities || activities.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground text-center py-2.5">No activity recorded yet.</p>
                    ) : (
                      <div className="space-y-2 relative before:absolute before:inset-0 before:left-2 before:w-0.5 before:bg-border/60 pl-5 max-h-[360px] overflow-y-auto pr-1">
                        {activities.map((act) => (
                          <div key={act.id} className="relative flex items-start gap-2.5">
                            <div className="absolute left-1 top-2 w-2 h-2 rounded-full bg-[#0f172a] -translate-x-1/2 ring-2 ring-background" />
                            <div className="flex-1 bg-muted/15 p-2 rounded-lg border border-border/40 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <h6 className="text-xs font-semibold text-foreground">{act.title}</h6>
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

      {/* Document Preview Modal */}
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
              <button type="button" onClick={() => setPreviewDoc(null)} className="p-1 rounded-md hover:bg-muted">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-auto flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewDoc.url} alt={previewDoc.title} className="max-w-full max-h-[75vh] object-contain rounded-md" />
            </div>
          </div>
        </div>
      )}
    </RequireAuth>
  );
}
