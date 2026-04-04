export interface Set {
  id: string;
  session_id: string;
  exercise_id: string;
  set_number: number;
  reps: number;
  weight_kg: number;
  /** Computed as reps * weight_kg */
  volume_kg: number;
  estimated_at: string;
  notes: string | null;
  created_at: string;
}

export interface CreateSet {
  session_id: string;
  exercise_id: string;
  set_number: number;
  reps: number;
  weight_kg: number;
  estimated_at?: string;
  notes?: string | null;
}

export interface UpdateSet {
  reps?: number;
  weight_kg?: number;
  notes?: string | null;
}
