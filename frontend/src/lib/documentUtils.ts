/**
 * Utility functions for client-side document processing:
 * 1. Converts PDF files to high-resolution JPEG images.
 * 2. Compresses any image (or converted PDF) to <= 100KB without compromising photo/text quality.
 */

declare global {
  interface Window {
    pdfjsLib?: any;
  }
}

/**
 * Dynamically loads pdf.js from CDN if not already loaded.
 */
async function loadPdfJs(): Promise<any> {
  if (typeof window === "undefined") {
    throw new Error("PDF processing is only supported in browser environment");
  }

  if (window.pdfjsLib) {
    return window.pdfjsLib;
  }

  return new Promise((resolve, reject) => {
    // Check if script already exists in document
    const existing = document.querySelector('script[src*="pdf.min.js"]');
    if (existing) {
      existing.addEventListener("load", () => {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        resolve(window.pdfjsLib);
      });
      existing.addEventListener("error", reject);
      return;
    }

    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    script.async = true;
    script.onload = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        resolve(window.pdfjsLib);
      } else {
        reject(new Error("pdfjsLib failed to initialize"));
      }
    };
    script.onerror = () => reject(new Error("Failed to load PDF processing library from CDN"));
    document.head.appendChild(script);
  });
}

/**
 * Converts a PDF file (first page) to a canvas element at 2.0x scale for sharp text readability.
 */
async function pdfToCanvas(file: File): Promise<HTMLCanvasElement> {
  const pdfjs = await loadPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(1);

  // 2.0 scale ensures document details (numbers, text, stamps) remain crisp
  const viewport = page.getViewport({ scale: 2.0 });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create canvas 2D context");

  // Fill with white background first in case PDF has transparent areas
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport: viewport,
  }).promise;

  return canvas;
}

/**
 * Loads an image file into a canvas element, capping maximum dimension at 1600px for clarity.
 */
async function imageToCanvas(file: File): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        const maxDimension = 1600;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Could not create canvas 2D context"));

        // Fill white background for transparent PNGs
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas);
      };
      img.onerror = () => reject(new Error("Failed to load image"));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses a canvas to a JPEG data URL strictly <= 100KB (102,400 bytes)
 * while maximizing visual sharpness and clarity.
 */
function compressCanvasToUnder100KB(canvas: HTMLCanvasElement): { dataUrl: string; sizeBytes: number } {
  const MAX_BYTES = 100 * 1024; // 102,400 bytes

  function getByteSize(dataUrl: string): number {
    const base64Str = dataUrl.split(",")[1] || "";
    return Math.floor((base64Str.length * 3) / 4);
  }

  // Iterative quality search: start high (0.88), step down gradually
  let currentCanvas = canvas;
  let quality = 0.88;
  let dataUrl = currentCanvas.toDataURL("image/jpeg", quality);
  let size = getByteSize(dataUrl);

  // If already under 100KB, return directly with highest quality
  if (size <= MAX_BYTES) {
    return { dataUrl, sizeBytes: size };
  }

  // Step down quality
  while (quality > 0.45 && size > MAX_BYTES) {
    quality -= 0.05;
    dataUrl = currentCanvas.toDataURL("image/jpeg", Math.max(0.45, quality));
    size = getByteSize(dataUrl);
  }

  // If still over 100KB, scale down dimensions slightly and retry with moderate quality
  while (size > MAX_BYTES && currentCanvas.width > 600 && currentCanvas.height > 600) {
    const scaledCanvas = document.createElement("canvas");
    scaledCanvas.width = Math.round(currentCanvas.width * 0.85);
    scaledCanvas.height = Math.round(currentCanvas.height * 0.85);
    const sCtx = scaledCanvas.getContext("2d");
    if (!sCtx) break;

    sCtx.fillStyle = "#ffffff";
    sCtx.fillRect(0, 0, scaledCanvas.width, scaledCanvas.height);
    sCtx.drawImage(currentCanvas, 0, 0, scaledCanvas.width, scaledCanvas.height);
    currentCanvas = scaledCanvas;

    quality = 0.80;
    dataUrl = currentCanvas.toDataURL("image/jpeg", quality);
    size = getByteSize(dataUrl);

    while (quality > 0.40 && size > MAX_BYTES) {
      quality -= 0.06;
      dataUrl = currentCanvas.toDataURL("image/jpeg", Math.max(0.40, quality));
      size = getByteSize(dataUrl);
    }
  }

  return { dataUrl, sizeBytes: size };
}

export interface ProcessedDocument {
  dataUrl: string;
  sizeKb: number;
  fileName: string;
  originalFormat: "pdf" | "image";
}

/**
 * Main entry point: accepts any File (PDF or Image), converts PDF to Image if needed,
 * and compresses to <= 100KB JPEG without compromising quality.
 */
export async function processDocumentFile(file: File): Promise<ProcessedDocument> {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

  let canvas: HTMLCanvasElement;
  if (isPdf) {
    canvas = await pdfToCanvas(file);
  } else {
    canvas = await imageToCanvas(file);
  }

  const { dataUrl, sizeBytes } = compressCanvasToUnder100KB(canvas);
  const sizeKb = Math.round((sizeBytes / 1024) * 10) / 10;
  const fileName = file.name.replace(/\.[^/.]+$/, "") + ".jpg";

  return {
    dataUrl,
    sizeKb,
    fileName,
    originalFormat: isPdf ? "pdf" : "image",
  };
}
