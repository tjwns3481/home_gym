export interface Exercise {
  id: string;
  name: string;
  category: string;
  created_at: string;
  updated_at: string;
}

export interface CreateExercise {
  name: string;
  category: string;
}

export interface UpdateExercise {
  name?: string;
  category?: string;
}
