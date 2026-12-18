import { z } from "zod";

const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const PIN_CODE_RE = /^\d{6}$/;

/**
 * Normalize Indian 10-digit mobile numbers (+91 / 91 / 0 / 10 digits) to +91XXXXXXXXXX.
 * Returns null when invalid.
 */
export function normalizeIndianPhone(raw: string): string | null {
  const cleaned = (raw || "").trim().replace(/[\s\-().]+/g, "");
  let national = "";
  if (cleaned.startsWith("+")) {
    const digits = cleaned.slice(1);
    if (digits.length === 12 && digits.startsWith("91")) {
      national = digits.slice(2);
    }
  } else if (cleaned.length === 12 && cleaned.startsWith("91")) {
    national = cleaned.slice(2);
  } else if (cleaned.length === 11 && cleaned.startsWith("0")) {
    national = cleaned.slice(1);
  } else {
    national = cleaned;
  }
  return INDIAN_MOBILE_RE.test(national) ? `+91${national}` : null;
}

export const clientFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Client or Lead name is required")
    .max(120, "Name must be 120 characters or fewer"),
  phone: z
    .string()
    .trim()
    .min(1, "Phone number is required")
    .refine(
      (v) => normalizeIndianPhone(v) !== null,
      "Enter a valid 10-digit Indian mobile number (+91)"
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Email must be 254 characters or fewer")
    .email("Invalid email address")
    .optional()
    .or(z.literal("")),
  application_no: z
    .string()
    .trim()
    .max(100, "Application No must be 100 characters or fewer")
    .optional(),
  reference_no: z
    .string()
    .trim()
    .max(100, "TN Reference No must be 100 characters or fewer")
    .optional(),
  pin_code: z
    .string()
    .trim()
    .refine((v) => !v || PIN_CODE_RE.test(v), "PIN code must be 6 digits")
    .optional(),
  address: z
    .string()
    .trim()
    .max(1000, "Address must be 1000 characters or fewer")
    .optional(),
  eb_consumer_number: z
    .string()
    .trim()
    .max(50, "EB Consumer Number must be 50 characters or fewer")
    .optional(),
  lead_source: z
    .string()
    .trim()
    .max(100, "Lead Source must be 100 characters or fewer")
    .optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  current_status_id: z.string().optional(),
  notes: z
    .string()
    .trim()
    .max(5000, "Notes must be 5000 characters or fewer")
    .optional(),
});

export type ClientFormValues = z.infer<typeof clientFormSchema>;
