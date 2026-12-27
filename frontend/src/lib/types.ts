export type Role = 'tenant' | 'landlord' | 'seeker';

export interface Profile {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: Role | null;
  notification_prefs: Record<string, boolean>;
}

export interface Apartment {
  id: string;
  address: string;
  landlord_id: string | null;
  rent_amount: number;
  contract_path: string | null;
  rules_json: Record<string, unknown>;
  invite_code: string;
  task_mode: 'auto' | 'free';
  premium_until: string | null;
}

export interface Expense {
  id: string;
  apartment_id: string;
  period_id: string;
  created_by: string;
  amount: number;
  category: string;
  description: string;
  receipt_path: string | null;
  created_at: string;
}

export interface Period {
  id: string;
  started_at: string;
  ended_at: string | null;
  kind: 'monthly' | 'reset' | 'leave' | 'join' | null;
}

export interface Settlement {
  id: string;
  period_id: string;
  from_user: string;
  to_user: string;
  amount: number;
  paid_at: string | null;
  /** null = סומן ידנית, demo = שולם בהדגמה */
  paid_via: string | null;
}

export interface Task {
  id: string;
  title: string;
  assigned_to: string | null;
  due_date: string;
  status: 'pending' | 'done';
  recurrence: 'none' | 'daily' | 'weekly';
}

export interface Issue {
  id: string;
  apartment_id: string;
  reported_by: string | null;
  title: string;
  description: string;
  photo_path: string | null;
  status: 'open' | 'in_progress' | 'technician_sent' | 'closed';
  receipt_path: string | null;
  receipt_amount: number | null;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  apartment_id: string;
  channel: 'internal' | 'landlord';
  sender_id: string | null;
  content: string;
  meta: Record<string, unknown>;
  created_at: string;
}

export interface Listing {
  id: string;
  publisher_id: string;
  publisher_type: 'landlord' | 'tenants';
  city: string;
  rooms: number;
  price: number;
  entry_date: string | null;
  description: string;
  contact_name: string;
  contact_phone: string;
  smoking: boolean;
  pets: boolean;
  parking: boolean;
  closed_at: string | null;
  closed_name: string | null;
  closed_start: string | null;
  tour_rooms: number;
  /** מודעה שהמפרסם שילם על הקפצתה */
  is_premium?: boolean;
  created_at: string;
}

export interface ListingQuestion {
  id: string;
  listing_id: string;
  question: string;
  answer: string | null;
  created_at: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}
