export interface Session {
  id: string;
  date: string;
  total_volume_kg: number;
  duration_minutes: number;
  memo: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateSession {
  date: string;
  memo?: string | null;
}

export interface UpdateSession {
  date?: string;
  total_volume_kg?: number;
  duration_minutes?: number;
  memo?: string | null;
}

export interface TodaySummary {
  session: Session | null;
  sets: import('./set').Set[];
  total_volume_kg: number;
}

export interface WeeklyStats {
  session_count: number;
  total_volume_kg: number;
  exercise_count: number;
}
