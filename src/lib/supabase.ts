import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// -------------------------------------------------------------
// Database TypeScript Interfaces
// -------------------------------------------------------------

export interface Profile {
  id: string;
  display_name: string;
  split_id: string;
  updated_at?: string;
}

export interface Group {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
  member_count?: number;
}

export interface GroupMember {
  group_id: string;
  user_id: string;
  joined_at: string;
  profiles?: Profile;
}

export interface Expense {
  id: string;
  group_id: string;
  paid_by: string;
  title: string;
  amount: number;
  receipt_path?: string;
  created_at: string;
  payer_profile?: Profile;
  splits?: ExpenseSplit[];
}

export interface ExpenseSplit {
  expense_id: string;
  user_id: string;
  amount: number;
  user_profile?: Profile;
}

export interface Settlement {
  id: string;
  group_id: string;
  from_user: string;
  to_user: string;
  amount: number;
  status?: string;
  created_at: string;
  payer_profile?: Profile;
  payee_profile?: Profile;
}
