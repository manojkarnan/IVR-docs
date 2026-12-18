"use client";
import { X } from "lucide-react";

interface DocumentPreviewModalProps {
  url: string;
  title: string;
  onClose: () => void;
}

export default function DocumentPreviewModal({ url, title, onClose }: DocumentPreviewModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${title} preview`}
    >
      <div
        className="relative bg-background rounded-xl p-4 max-w-3xl max-h-[90vh] overflow-hidden flex flex-col w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-border mb-3">
          <h3 className="font-semibold text-sm truncate pr-2">{title} Preview</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="p-1 rounded-md hover:bg-muted shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-auto flex items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={title}
            className="max-h-[75vh] w-auto object-contain rounded"
          />
        </div>
      </div>
    </div>
  );
}
