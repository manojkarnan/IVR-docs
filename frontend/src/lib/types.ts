export type UserRole = "admin" | "manager" | "user" | "viewer";

export interface Branch {
  id: string;
  name: string;
  code: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  branch?: string | null;
  avatar_url?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export type Priority = "low" | "medium" | "high" | "urgent";
export type LeadSource = string;

export interface Status {
  id: string;
  name: string;
  slug: string;
  color: string;
  order_index: number;
  is_system: boolean;
}

export interface ClientListItem {
  id: string;
  name: string;
  company_name?: string | null;
  phone: string;
  email?: string | null;
  branch?: string;
  priority: Priority;
  is_lead?: boolean;
  lead_source?: string | null;
  application_no?: string | null;
  reference_no?: string | null;
  current_status?: Status | null;
  created_at: string;
  updated_at: string;
  next_follow_up_date?: string | null;
}

export interface Client {
  id: string;
  name: string;
  company_name?: string | null;
  phone: string;
  email?: string | null;
  alternate_phone?: string | null;
  designation?: string | null;
  lead_source?: LeadSource | null;
  branch: string;
  priority: Priority;
  is_lead?: boolean;
  application_no?: string | null;
  reference_no?: string | null;
  pin_code?: string | null;
  address?: string | null;
  eb_consumer_number?: string | null;
  aadhaar_card?: string | null;
  pan_card?: string | null;
  bank_passbook?: string | null;
  passport_photo?: string | null;
  other_docs?: { name: string; url: string }[] | null;
  notes?: string | null;
  current_status?: Status | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ClientCreate {
  name: string;
  phone: string;
  company_name?: string;
  email?: string;
  is_lead?: boolean;
  alternate_phone?: string;
  designation?: string;
  lead_source?: LeadSource;
  branch?: string;
  priority?: Priority;
  application_no?: string;
  reference_no?: string;
  pin_code?: string;
  address?: string;
  eb_consumer_number?: string;
  aadhaar_card?: string;
  pan_card?: string;
  bank_passbook?: string;
  passport_photo?: string;
  notes?: string;
  current_status_id?: string;
}

export type FollowUpStatus = "pending" | "completed" | "cancelled" | "overdue";

export interface FollowUp {
  id: string;
  client_id: string;
  title: string;
  follow_up_date: string;
  follow_up_time?: string | null;
  notes?: string | null;
  status: FollowUpStatus;
  created_by: string;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
  client_name?: string | null;
  client_company?: string | null;
  client_priority?: string | null;
  client_status_name?: string | null;
  client_status_color?: string | null;
}

export interface FollowUpCreate {
  client_id: string;
  title: string;
  follow_up_date: string;
  follow_up_time?: string;
  notes?: string;
}

export interface DashboardStats {
  total_clients: number;
  new_leads: number;
  follow_ups_today: number;
  upcoming_follow_ups: number;
  overdue_follow_ups: number;
  won_leads: number;
  lost_leads: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface Activity {
  id: string;
  client_id: string;
  user_id?: string | null;
  type: string;
  title: string;
  description?: string | null;
  created_at: string;
  user_name?: string | null;
  client_name?: string | null;
  branch?: string | null;
}

export interface Notification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body?: string | null;
  client_id?: string | null;
  follow_up_id?: string | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
  // Enriched fields for follow-up reminder notifications
  client_name?: string | null;
  client_phone?: string | null;
  follow_up_title?: string | null;
  follow_up_date?: string | null;
  follow_up_time?: string | null;
  follow_up_status?: FollowUpStatus | null;
}

// ─── Admin Panel Types ────────────────────────────────────────────────────────

export interface Employee {
  id: string;
  name: string;
  email: string;
  whatsapp_phone?: string | null;
  role: UserRole;
  branch?: string | null;
  is_active: boolean;
  created_at: string;
  total_clients: number;
  total_follow_ups: number;
}

export interface EmployeeCreate {
  name: string;
  email: string;
  password: string;
  whatsapp_phone?: string;
  role?: UserRole;
  branch?: string;
  is_active?: boolean;
}

export interface EmployeeUpdate {
  name?: string;
  email?: string;
  whatsapp_phone?: string;
  role?: UserRole;
  branch?: string;
  is_active?: boolean;
}

export interface EmployeePerformance {
  employee_id: string;
  employee_name: string;
  email: string;
  branch?: string | null;
  total_clients: number;
  follow_ups_completed: number;
  follow_ups_pending: number;
  follow_ups_overdue: number;
  clients_won: number;
  clients_lost: number;
}

export interface PerformanceResponse {
  employees: EmployeePerformance[];
  summary: {
    total_employees: number;
    total_clients: number;
    total_clients_assigned: number;
    total_follow_ups_completed: number;
    follow_ups_due_today: number;
    overdue_follow_ups: number;
    total_clients_won: number;
    chennai_clients?: number;
    hosur_clients?: number;
    chennai_won?: number;
    hosur_won?: number;
  };
  branch_comparison?: {
    chennai: {
      total_employees: number;
      total_clients: number;
      total_won: number;
      total_lost: number;
      follow_ups_completed: number;
      follow_ups_pending: number;
      follow_ups_overdue: number;
    };
    hosur: {
      total_employees: number;
      total_clients: number;
      total_won: number;
      total_lost: number;
      follow_ups_completed: number;
      follow_ups_pending: number;
      follow_ups_overdue: number;
    };
  };
}

export interface AdminFollowUp {
  id: string;
  client_id: string;
  client_name: string;
  client_phone?: string | null;
  branch?: string | null;
  assigned_employee_id?: string | null;
  assigned_employee_name?: string | null;
  assigned_employee_whatsapp?: string | null;
  title: string;
  follow_up_date: string;
  follow_up_time?: string | null;
  notes?: string | null;
  status: FollowUpStatus;
  notification_sent: boolean;
  whatsapp_status?: string | null;
  created_at: string;
}

export interface WhatsAppConfigStatus {
  enabled: boolean;
  provider_configured: boolean;
  message: string;
}

export interface WhatsAppLog {
  id: string;
  follow_up_id: string;
  recipient_user_id: string;
  recipient_phone?: string | null;
  status: string;
  error_message?: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface AdminClient {
  id: string;
  name: string;
  email?: string | null;
  phone: string;
  company?: string | null;
  company_name?: string | null;
  branch?: string;
  current_status?: {
    id: string;
    name: string;
    color: string;
  } | null;
  status_id?: string | null;
  status_name?: string | null;
  status_color?: string | null;
  assigned_to?: string | null;
  assigned_employee_name?: string | null;
  created_at: string;
}

export interface AdminClientsResponse {
  items: AdminClient[];
  total: number;
  page: number;
  limit: number;
}
