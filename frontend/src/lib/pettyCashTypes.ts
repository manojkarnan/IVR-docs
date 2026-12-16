export interface PettyCashAccount {
  id: string;
  slug: string;
  name: string;
  sheet_name: string;
  sheet_title?: string | null;
  is_member_account: boolean;
  opening_balance: number;
  total_received: number;
  total_spent: number;
  closing_balance: number;
  transaction_count: number;
  sort_order: number;
}

export interface PettyCashTransaction {
  id: string;
  account_id: string;
  account_slug: string;
  account_name: string;
  tx_date: string;
  particulars: string;
  category?: string | null;
  cash_received: number;
  amount_spent: number;
  running_balance: number;
  bill_no?: string | null;
  remarks?: string | null;
  source_sheet?: string | null;
  source_row?: number | null;
  sort_order: number;
  created_by?: string | null;
  creator_name?: string | null;
  can_edit: boolean;
  can_delete: boolean;
  created_at: string;
  updated_at: string;
}

export interface PettyCashKpiSummary {
  opening_balance: number;
  total_cash_received: number;
  total_expenses: number;
  closing_balance: number;
  daily_expenses: number;
  daily_cash_received: number;
  monthly_expenses: number;
  monthly_cash_received: number;
  reference_date: string;
  reference_month: string;
  owner_expenses_total: number;
  owner_closing_balance: number;
  transaction_count: number;
}

export interface DailySummaryRow {
  tx_date: string;
  cash_received: number;
  expenses: number;
  net: number;
  closing_balance: number;
}

export interface MonthlySummaryRow {
  month: string;
  month_label: string;
  cash_received: number;
  expenses: number;
  net: number;
  closing_balance: number;
}

export interface PettyCashLedgerResponse {
  kpis: PettyCashKpiSummary;
  accounts: PettyCashAccount[];
  transactions: PettyCashTransaction[];
  categories: string[];
  instructions: string[];
  daily_summary: DailySummaryRow[];
  monthly_summary: MonthlySummaryRow[];
  owner_daily_summary: DailySummaryRow[];
  owner_monthly_summary: MonthlySummaryRow[];
  last_import?: {
    file_name: string;
    rows_imported: number;
    imported_at?: string | null;
  } | null;
}

export interface PettyCashImportResult {
  status: string;
  already_imported: boolean;
  file_name: string;
  file_hash: string;
  sheets_processed: number;
  rows_imported: number;
  rows_skipped: number;
  message: string;
}
