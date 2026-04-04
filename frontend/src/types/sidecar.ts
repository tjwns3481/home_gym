export interface CameraDevice {
  id: string;
  name: string;
  resolution: string;
}

export interface RecognitionResult {
  exercise: string;
  rep_count: number;
  weight_kg: number;
  confidence: number;
  landmarks: unknown[];
}

/** Confidence level derived from the raw confidence score. */
export type ConfidenceLevel = 'high' | 'medium' | 'low';

export function getConfidenceLevel(confidence: number): ConfidenceLevel {
  if (confidence > 0.8) return 'high';
  if (confidence >= 0.6) return 'medium';
  return 'low';
}

export interface PersonalRecord {
  exercise_id: string;
  exercise_name: string;
  max_weight_kg: number;
}

export interface ExerciseStats {
  exercise_id: string;
  exercise_name: string;
  max_weight_kg: number;
  total_volume_30d: number;
  session_count: number;
}

export interface GrowthTrend {
  date: string;
  exercise_id: string;
  weight_kg: number;
}
