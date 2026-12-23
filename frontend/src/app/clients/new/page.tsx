"use client";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import Link from "next/link";
import {
  ArrowLeft,
  User,
  Tag,
  FileText,
  Home,
  CreditCard,
  FileCheck,
  Landmark,
  Camera,
  UploadCloud,
  X,
  CheckCircle2,
  Loader2,
  Eye,
} from "lucide-react";
import RequireAuth from "@/components/auth/RequireAuth";
import Sidebar from "@/components/layout/Sidebar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Select } from "@/components/ui/input";
import { useAuthStore } from "@/store/authStore";
import api from "@/lib/api";
import type { Status } from "@/lib/types";
import { processDocumentFile, type ProcessedDocument } from "@/lib/documentUtils";

function sanitizePhoneInput(raw: string): string {
  const digits = (raw || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

const schema = z.object({
  name: z.string().min(1, "Client or Lead name is required"),
  phone: z.string().regex(/^\d{10}$/, "Enter a 10-digit phone number"),
  email: z.string().email("Invalid email address").optional().or(z.literal("")),
  application_no: z.string().optional(),
  reference_no: z.string().optional(),
  pin_code: z.string().optional(),
  address: z.string().optional(),
  eb_consumer_number: z.string().optional(),
  lead_source: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  current_status_id: z.string().optional(),
  notes: z.string().optional(),
});

type FormData = z.infer<typeof schema>;

interface DocUploadState {
  aadhaar_card: ProcessedDocument | null;
  pan_card: ProcessedDocument | null;
  bank_passbook: ProcessedDocument | null;
  passport_photo: ProcessedDocument | null;
}

export default function NewClientPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [selectedBranch, setSelectedBranch] = useState("chennai");

  // Document upload state
  const [docs, setDocs] = useState<DocUploadState>({
    aadhaar_card: null,
    pan_card: null,
    bank_passbook: null,
    passport_photo: null,
  });
  const [otherDocs, setOtherDocs] = useState<ProcessedDocument[]>([]);

  const [uploadingDoc, setUploadingDoc] = useState<string | null>(null);
  const [previewModalImg, setPreviewModalImg] = useState<{ url: string; title: string } | null>(null);

  // Hidden file inputs
  const aadhaarInputRef = useRef<HTMLInputElement>(null);
  const panInputRef = useRef<HTMLInputElement>(null);
  const passbookInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const otherDocsInputRef = useRef<HTMLInputElement>(null);

  // Fetch available statuses (Client execution pipeline)
  const { data: statuses } = useQuery<Status[]>({
    queryKey: ["statuses", "client"],
    queryFn: async () => {
      const { data } = await api.get("/statuses/?category=client");
      return data;
    },
    staleTime: 60_000,
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      phone: "",
      email: "",
      application_no: "",
      reference_no: "",
      pin_code: "",
      address: "",
      eb_consumer_number: "",
      lead_source: "",
      priority: "medium",
      current_status_id: "",
      notes: "",
    },
  });

  // Handle document file processing
  const handleFileUpload = async (key: keyof DocUploadState, file: File | undefined) => {
    if (!file) return;

    setUploadingDoc(key);
    try {
      const processed = await processDocumentFile(file);
      setDocs((prev) => ({ ...prev, [key]: processed }));
      toast.success(
        `${key.replace("_", " ").toUpperCase()} optimized to ${processed.sizeKb} KB (${processed.originalFormat === "pdf" ? "Converted from PDF to Image" : "Image compressed"
        })`
      );
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to process document file");
    } finally {
      setUploadingDoc(null);
    }
  };

  const removeDoc = (key: keyof DocUploadState) => {
    setDocs((prev) => ({ ...prev, [key]: null }));
  };

  const handleOtherDocsUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingDoc("other_docs");
    try {
      const processedList: ProcessedDocument[] = [];
      for (const file of Array.from(files)) {
        const processed = await processDocumentFile(file);
        processedList.push(processed);
      }
      setOtherDocs((prev) => [...prev, ...processedList]);
      toast.success(`${processedList.length} document(s) added to Other Doc`);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to process document file(s)");
    } finally {
      setUploadingDoc(null);
    }
  };

  const removeOtherDoc = (index: number) => {
    setOtherDocs((prev) => prev.filter((_, i) => i !== index));
  };

  const createMutation = useMutation({
    mutationFn: async (values: FormData) => {
      const payload: Record<string, any> = {
        name: values.name.trim(),
        priority: values.priority,
      };
      if (values.phone?.trim()) payload.phone = values.phone.trim();

      if (values.email?.trim()) payload.email = values.email.trim();
      if (values.application_no?.trim()) payload.application_no = values.application_no.trim();
      if (values.reference_no?.trim()) payload.reference_no = values.reference_no.trim();
      if (values.pin_code?.trim()) payload.pin_code = values.pin_code.trim();
      if (values.address?.trim()) payload.address = values.address.trim();
      if (values.eb_consumer_number?.trim()) payload.eb_consumer_number = values.eb_consumer_number.trim();
      if (values.lead_source?.trim()) payload.lead_source = values.lead_source.trim();
      if (values.current_status_id?.trim()) payload.current_status_id = values.current_status_id.trim();
      if (values.notes?.trim()) payload.notes = values.notes.trim();

      // Attached processed document images (compressed to <= 100KB)
      if (docs.aadhaar_card) payload.aadhaar_card = docs.aadhaar_card.dataUrl;
      if (docs.pan_card) payload.pan_card = docs.pan_card.dataUrl;
      if (docs.bank_passbook) payload.bank_passbook = docs.bank_passbook.dataUrl;
      if (docs.passport_photo) payload.passport_photo = docs.passport_photo.dataUrl;
      if (otherDocs.length > 0) {
        payload.other_docs = otherDocs.map((d) => ({ name: d.fileName, url: d.dataUrl }));
      }

      if (user?.role === "admin" || user?.branch === "both") {
        payload.branch = selectedBranch;
      }

      const { data } = await api.post("/clients", payload);
      return data;
    },
    onSuccess: (data) => {
      toast.success(`Client "${data.name}" created successfully!`);
      void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["clients"] });
      router.push("/clients");
    },
    onError: (err: any) => {
      const statusCode = err?.response?.status;
      const detail = err?.response?.data?.detail;
      let msg = "Failed to create client";
      if (statusCode === 409) {
        msg =
          typeof detail === "string" && detail.trim()
            ? detail
            : "A client with this phone number or email address already exists in this branch.";
      } else if (typeof detail === "string") {
        msg = detail;
      } else if (Array.isArray(detail) && detail.length > 0) {
        msg = detail[0]?.msg || msg;
      } else if (err?.response?.data?.message) {
        msg = err.response.data.message;
      } else if (err?.message) {
        msg = err.message;
      }
      toast.error(msg);
    },
  });

  const onSubmit = (values: FormData) => {
    if (createMutation.isPending) return;
    createMutation.mutate(values);
  };

  const onInvalid = (fieldErrors: any) => {
    const firstError = Object.values(fieldErrors)[0] as any;
    if (firstError?.message) {
      toast.error(firstError.message);
    }
  };

  const docSlots: Array<{
    key: keyof DocUploadState;
    title: string;
    icon: any;
    ref: React.RefObject<HTMLInputElement | null>;
  }> = [
      {
        key: "aadhaar_card",
        title: "Aadhaar Card",
        icon: CreditCard,
        ref: aadhaarInputRef,
      },
      {
        key: "pan_card",
        title: "PAN Card",
        icon: FileCheck,
        ref: panInputRef,
      },
      {
        key: "bank_passbook",
        title: "Bank Passbook",
        icon: Landmark,
        ref: passbookInputRef,
      },
      {
        key: "passport_photo",
        title: "Passport Size Photo",
        icon: Camera,
        ref: photoInputRef,
      },
    ];

  return (
    <RequireAuth>
      <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-background">
        <Sidebar />
        <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {/* Header */}
          <div className="sticky top-0 z-10 crm-topbar border-b border-border px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <Link href="/clients">
                <Button variant="outline" size="sm" className="h-8 w-8 p-0">
                  <ArrowLeft className="w-4 h-4" />
                </Button>
              </Link>
              <div>
                <h1 className="text-xl font-bold text-foreground">Add New Client</h1>
              </div>
            </div>
          </div>

          {/* Form */}
          <div className="flex-1 overflow-y-auto p-6 max-w-4xl mx-auto w-full space-y-6">
            <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-6">
              {/* Primary Contact Information */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <User className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                    Primary Contact Information
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Input
                      label="Contact Name *"
                      error={errors.name?.message}
                      {...register("name")}
                    />

                    <Input
                      label="Phone Number *"
                      inputMode="numeric"
                      maxLength={10}
                      error={errors.phone?.message}
                      {...register("phone", {
                        onChange: (e) => {
                          e.target.value = sanitizePhoneInput(e.target.value);
                        },
                      })}
                    />

                    <Input
                      label="Email Address"
                      type="email"
                      error={errors.email?.message}
                      {...register("email")}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Input
                      label="National Portal Application No"
                      error={errors.application_no?.message}
                      {...register("application_no")}
                    />

                    <Input
                      label="TN Reference No"
                      error={errors.reference_no?.message}
                      {...register("reference_no")}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Address & Utility Information */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Home className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                    Address & Utility Details
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Input
                      label="Pin Code"
                      error={errors.pin_code?.message}
                      {...register("pin_code")}
                    />

                    <Input
                      label="EB Consumer Number"
                      error={errors.eb_consumer_number?.message}
                      {...register("eb_consumer_number")}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-foreground">Address</label>
                    <textarea
                      rows={2}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      {...register("address")}
                    />
                    {errors.address && <p className="text-xs text-destructive">{errors.address.message}</p>}
                  </div>
                </CardContent>
              </Card>

              {/* Document Uploads (Aadhaar, PAN, Bank Passbook, Passport Photo) */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                    Document Uploads (KYC & Identification)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {docSlots.map((slot) => {
                      const Icon = slot.icon;
                      const uploaded = docs[slot.key];
                      const isUploading = uploadingDoc === slot.key;

                      return (
                        <div
                          key={slot.key}
                          className="rounded-xl border border-border bg-card/60 p-4 flex flex-col justify-between transition-all hover:border-[#0f172a]/50"
                        >
                          {/* Hidden file input */}
                          <input
                            type="file"
                            ref={slot.ref as any}
                            accept="image/jpeg,image/png,image/webp,image/jpg,application/pdf"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              handleFileUpload(slot.key, file);
                              e.target.value = "";
                            }}
                          />

                          <div>
                            <div className="flex items-center justify-between gap-2 mb-3">
                              <span className="text-sm font-semibold text-foreground flex items-center gap-2">
                                <Icon className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                                {slot.title}
                              </span>
                              {uploaded && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                                  <CheckCircle2 className="w-3 h-3" />
                                  {uploaded.sizeKb} KB
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Upload state or Preview */}
                          {uploaded ? (
                            <div className="space-y-2 mt-auto">
                              <div className="relative group rounded-lg overflow-hidden border border-border bg-black/5 aspect-[16/9] flex items-center justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={uploaded.dataUrl}
                                  alt={slot.title}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewModalImg({ url: uploaded.dataUrl, title: slot.title })}
                                    className="p-1.5 rounded-full bg-white text-slate-800 hover:bg-slate-100 transition"
                                    title="View full image"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeDoc(slot.key)}
                                    className="p-1.5 rounded-full bg-rose-600 text-white hover:bg-rose-700 transition"
                                    title="Remove document"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                              <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                                <span className="truncate max-w-[160px]" title={uploaded.fileName}>
                                  {uploaded.fileName}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => (slot.ref.current as any)?.click()}
                                  className="text-[#0f172a] hover:underline font-medium"
                                >
                                  Replace
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isUploading}
                              onClick={() => (slot.ref.current as any)?.click()}
                              className="mt-auto w-full border border-dashed border-border hover:border-[#0f172a]/60 rounded-lg p-4 flex flex-col items-center justify-center text-center transition-colors bg-muted/20 hover:bg-[#0f172a]/5 cursor-pointer disabled:opacity-50"
                            >
                              {isUploading ? (
                                <div className="flex flex-col items-center gap-1.5 py-1 text-[#0f172a] dark:text-[#0f172a]">
                                  <Loader2 className="w-5 h-5 animate-spin" />
                                  <span className="text-xs font-medium">Processing & compressing...</span>
                                </div>
                              ) : (
                                <>
                                  <UploadCloud className="w-6 h-6 text-muted-foreground mb-1 group-hover:text-[#0f172a]" />
                                  <span className="text-xs font-medium text-foreground">Upload Image or PDF</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {/* Other Doc (Multiple Files) */}
                    <div className="sm:col-span-2 rounded-xl border border-border bg-card/60 p-4 flex flex-col justify-between transition-all hover:border-[#0f172a]/50">
                      <input
                        type="file"
                        ref={otherDocsInputRef}
                        multiple
                        accept="image/jpeg,image/png,image/webp,image/jpg,application/pdf"
                        className="hidden"
                        onChange={(e) => {
                          handleOtherDocsUpload(e.target.files);
                          e.target.value = "";
                        }}
                      />
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className="text-sm font-semibold text-foreground flex items-center gap-2">
                          <FileText className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                          Other Doc
                        </span>
                        {otherDocs.length > 0 && (
                          <button
                            type="button"
                            disabled={uploadingDoc === "other_docs"}
                            onClick={() => otherDocsInputRef.current?.click()}
                            className="text-xs font-semibold text-[#0f172a] hover:underline"
                          >
                            + Add More
                          </button>
                        )}
                      </div>

                      {otherDocs.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                          {otherDocs.map((doc, idx) => (
                            <div key={`${doc.fileName}-${idx}`} className="space-y-1.5">
                              <div className="relative group rounded-lg overflow-hidden border border-border bg-black/5 aspect-[16/9] flex items-center justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={doc.dataUrl}
                                  alt={doc.fileName}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewModalImg({ url: doc.dataUrl, title: doc.fileName })}
                                    className="p-1.5 rounded-full bg-white text-slate-800 hover:bg-slate-100 transition"
                                    title="View full image"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeOtherDoc(idx)}
                                    className="p-1.5 rounded-full bg-rose-600 text-white hover:bg-rose-700 transition"
                                    title="Remove document"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                                <span className="truncate max-w-[140px]" title={doc.fileName}>
                                  {doc.fileName}
                                </span>
                                <span>{doc.sizeKb} KB</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={uploadingDoc === "other_docs"}
                          onClick={() => otherDocsInputRef.current?.click()}
                          className="w-full border border-dashed border-border hover:border-[#0f172a]/60 rounded-lg p-5 flex flex-col items-center justify-center text-center transition-colors bg-muted/20 hover:bg-[#0f172a]/5 cursor-pointer disabled:opacity-50"
                        >
                          {uploadingDoc === "other_docs" ? (
                            <div className="flex flex-col items-center gap-1.5 py-1 text-[#0f172a] dark:text-[#0f172a]">
                              <Loader2 className="w-5 h-5 animate-spin" />
                              <span className="text-xs font-medium">Processing &amp; compressing...</span>
                            </div>
                          ) : (
                            <>
                              <UploadCloud className="w-6 h-6 text-muted-foreground mb-1" />
                              <span className="text-xs font-medium text-foreground">Upload Multiple Images or PDFs</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Lead Pipeline & Classification */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Tag className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                    Lead Classification & Pipeline Status
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Select
                      label="Application / Pipeline Status"
                      error={errors.current_status_id?.message}
                      {...register("current_status_id")}
                    >
                      <option value="">Select status</option>
                      {statuses?.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>

                    <Select
                      label="Priority"
                      error={errors.priority?.message}
                      {...register("priority")}
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </Select>

                    <Input
                      label="Lead Source"
                      error={errors.lead_source?.message}
                      {...register("lead_source")}
                    />
                  </div>

                  {user?.role === "admin" || user?.branch === "both" ? (
                    <div className="pt-2 border-t border-border">
                      <label className="text-xs font-medium text-foreground mb-1 block">
                        Assigned Branch
                      </label>
                      <select
                        value={selectedBranch}
                        onChange={(e) => setSelectedBranch(e.target.value)}
                        className="w-full md:w-64 h-9 rounded-lg border border-input bg-background px-3 text-xs focus:ring-1 focus:ring-ring font-medium"
                      >
                        <option value="chennai">Chennai Branch</option>
                        <option value="hosur">Hosur Branch</option>
                      </select>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-border flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Branch Assignment:</span>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#0f172a]/10 text-[#0f172a] dark:text-[#0f172a] capitalize">
                        {user?.branch || "Chennai"} Branch (Auto-assigned)
                      </span>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Notes */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                    Initial Notes & Requirement Details
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Textarea
                    rows={4}
                    error={errors.notes?.message}
                    {...register("notes")}
                  />
                </CardContent>
              </Card>

              {/* Form Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <Link href="/clients">
                  <Button variant="outline" type="button">
                    Cancel
                  </Button>
                </Link>
                <Button
                  type="submit"
                  disabled={createMutation.isPending || isSubmitting}
                  loading={createMutation.isPending || isSubmitting}
                  className="bg-[#0f172a] hover:bg-[#111827] text-white"
                >
                  {createMutation.isPending ? "Creating..." : "Create Client"}
                </Button>
              </div>
            </form>
          </div>
        </main>
      </div>

      {/* Full preview modal */}
      {previewModalImg && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewModalImg(null)}
        >
          <div
            className="relative bg-background rounded-xl p-4 max-w-3xl max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-border mb-3">
              <h3 className="font-semibold text-sm">{previewModalImg.title} Preview</h3>
              <button
                type="button"
                onClick={() => setPreviewModalImg(null)}
                className="p-1 rounded-md hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-auto flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewModalImg.url}
                alt={previewModalImg.title}
                className="max-h-[75vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </RequireAuth>
  );
}
