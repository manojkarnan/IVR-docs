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
  Loader2,
  FileText,
  UploadCloud,
  Eye,
  X,
} from "lucide-react";
import RequireAuth from "@/components/auth/RequireAuth";
import Sidebar from "@/components/layout/Sidebar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { useAuthStore } from "@/store/authStore";
import api from "@/lib/api";
import type { Status } from "@/lib/types";
import { processDocumentFile, type ProcessedDocument } from "@/lib/documentUtils";

const schema = z.object({
  name: z.string().min(1, "Lead name is required"),
  phone: z.string().min(1, "Phone number is required"),
  email: z.string().email("Invalid email address").optional().or(z.literal("")),
  eb_consumer_number: z.string().optional(),
  lead_source: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  current_status_id: z.string().optional(),
  notes: z.string().optional(),
});

type FormData = z.infer<typeof schema>;

export default function NewLeadPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [selectedBranch, setSelectedBranch] = useState("chennai");
  const [otherDocs, setOtherDocs] = useState<ProcessedDocument[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [previewModalImg, setPreviewModalImg] = useState<{ url: string; title: string } | null>(null);
  const docsInputRef = useRef<HTMLInputElement>(null);

  const handleDocsUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingDoc(true);
    try {
      const processedList: ProcessedDocument[] = [];
      for (const file of Array.from(files)) {
        const processed = await processDocumentFile(file);
        processedList.push(processed);
      }
      setOtherDocs((prev) => [...prev, ...processedList]);
      toast.success(`${processedList.length} document(s) uploaded`);
    } catch (err: any) {
      toast.error(err.message || "Failed to process document file(s)");
    } finally {
      setUploadingDoc(false);
    }
  };

  const removeDoc = (index: number) => {
    setOtherDocs((prev) => prev.filter((_, i) => i !== index));
  };

  // Fetch available statuses (Lead pipeline)
  const { data: statuses } = useQuery<Status[]>({
    queryKey: ["statuses", "lead"],
    queryFn: async () => {
      const { data } = await api.get("/statuses/?category=lead");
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
      eb_consumer_number: "",
      lead_source: "website",
      priority: "medium",
      current_status_id: "",
      notes: "",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (values: FormData) => {
      const payload: Record<string, any> = {
        name: values.name.trim(),
        phone: values.phone.trim(),
        priority: values.priority,
        is_lead: true,
      };

      if (values.email?.trim()) payload.email = values.email.trim();
      if (values.eb_consumer_number?.trim()) payload.eb_consumer_number = values.eb_consumer_number.trim();
      if (values.lead_source?.trim()) payload.lead_source = values.lead_source.trim();
      if (values.current_status_id?.trim()) payload.current_status_id = values.current_status_id.trim();
      if (values.notes?.trim()) payload.notes = values.notes.trim();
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
      toast.success(`Lead "${data.name}" added successfully!`);
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      router.push("/leads");
    },
    onError: (err: any) => {
      const detail = err?.response?.data?.detail;
      let msg = "Failed to add lead";
      if (typeof detail === "string") {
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
    createMutation.mutate(values);
  };

  const onInvalid = (fieldErrors: any) => {
    const firstError = Object.values(fieldErrors)[0] as any;
    if (firstError?.message) {
      toast.error(firstError.message);
    }
  };

  return (
    <RequireAuth>
      <div className="flex flex-col lg:flex-row h-[100dvh] overflow-hidden bg-background">
        <Sidebar />
        <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {/* Header */}
          <div className="sticky top-0 z-10 crm-topbar border-b border-border px-4 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <Link href="/leads">
                <Button variant="outline" size="sm" className="h-8 w-8 p-0">
                  <ArrowLeft className="w-4 h-4" />
                </Button>
              </Link>
              <div>
                <h1 className="text-xl font-bold text-foreground">Add New Lead</h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link href="/leads">
                <Button variant="outline" size="sm">
                  Cancel
                </Button>
              </Link>
              <Button
                size="sm"
                onClick={handleSubmit(onSubmit, onInvalid)}
                disabled={isSubmitting || createMutation.isPending}
                className="gap-2 bg-[#0f172a] hover:bg-[#374151] text-white"
              >
                {createMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Lead</span>
              </Button>
            </div>
          </div>

          {/* Form Content */}
          <div className="flex-1 overflow-y-auto p-6">
            <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="max-w-4xl mx-auto space-y-6">
              {/* Primary Lead Information */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <User className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                    Lead Information
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Input
                      label="Lead Name *"
                      error={errors.name?.message}
                      {...register("name")}
                    />

                    <Input
                      label="Phone Number *"
                      error={errors.phone?.message}
                      {...register("phone")}
                    />

                    <Input
                      label="Email Address"
                      type="email"
                      error={errors.email?.message}
                      {...register("email")}
                    />

                    <Input
                      label="EB Consumer Number"
                      error={errors.eb_consumer_number?.message}
                      {...register("eb_consumer_number")}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Document Uploads (Multiple) */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                    Documents
                  </CardTitle>
                  {otherDocs.length > 0 && (
                    <button
                      type="button"
                      disabled={uploadingDoc}
                      onClick={() => docsInputRef.current?.click()}
                      className="text-xs font-semibold text-[#0f172a] hover:underline"
                    >
                      + Add More
                    </button>
                  )}
                </CardHeader>
                <CardContent>
                  <input
                    type="file"
                    ref={docsInputRef}
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/jpg,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      handleDocsUpload(e.target.files);
                      e.target.value = "";
                    }}
                  />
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
                                onClick={() => removeDoc(idx)}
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
                      disabled={uploadingDoc}
                      onClick={() => docsInputRef.current?.click()}
                      className="w-full border border-dashed border-border hover:border-[#0f172a]/60 rounded-lg p-5 flex flex-col items-center justify-center text-center transition-colors bg-muted/20 hover:bg-[#0f172a]/5 cursor-pointer disabled:opacity-50"
                    >
                      {uploadingDoc ? (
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
                </CardContent>
              </Card>

              {/* Classification & Pipeline */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Tag className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                    Classification &amp; Pipeline
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Select
                      label="Pipeline Status"
                      {...register("current_status_id")}
                    >
                      <option value="">Select Initial Status</option>
                      {statuses?.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>

                    <Select label="Priority" {...register("priority")}>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </Select>

                    <Select
                      label="Lead Source"
                      {...register("lead_source")}
                    >
                      <option value="website">Website</option>
                      <option value="referral">Referral</option>
                      <option value="cold_call">Cold Call</option>
                      <option value="social">Social Media</option>
                      <option value="exhibition">Exhibition</option>
                      <option value="other">Other</option>
                    </Select>
                  </div>

                  {(user?.role === "admin" || user?.branch === "both") && (
                    <div className="pt-2">
                      <Select
                        label="Assigned Branch"
                        value={selectedBranch}
                        onChange={(e) => setSelectedBranch(e.target.value)}
                      >
                        <option value="chennai">Chennai Branch</option>
                        <option value="hosur">Hosur Branch</option>
                      </Select>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Initial Notes / Discussion */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#0f172a] dark:text-[#0f172a]" />
                    Initial Notes &amp; Discussion
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <textarea
                    rows={4}
                    className="w-full rounded-lg border border-input bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    {...register("notes")}
                  />
                </CardContent>
              </Card>

              {/* Bottom Actions */}
              <div className="flex items-center justify-end gap-3 pb-8">
                <Link href="/leads">
                  <Button variant="outline" type="button">
                    Cancel
                  </Button>
                </Link>
                <Button
                  type="submit"
                  disabled={isSubmitting || createMutation.isPending}
                  className="gap-2 bg-[#0f172a] hover:bg-[#374151] text-white px-6"
                >
                  {createMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Lead</span>
                </Button>
              </div>
            </form>
          </div>
        </main>
      </div>

      {/* Document Preview Modal */}
      {previewModalImg && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewModalImg(null)}
        >
          <div
            className="relative bg-background rounded-xl p-3 max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-border mb-2">
              <h3 className="font-semibold text-sm">{previewModalImg.title}</h3>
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
                className="max-w-full max-h-[75vh] object-contain rounded-md"
              />
            </div>
          </div>
        </div>
      )}
    </RequireAuth>
  );
}
