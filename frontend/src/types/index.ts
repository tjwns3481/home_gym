export type { Exercise, CreateExercise, UpdateExercise } from './exercise';

export type { Session, CreateSession, UpdateSession, TodaySummary, WeeklyStats } from './session';

export type { Set, CreateSet, UpdateSet } from './set';

export type {
  Equipment,
  CreateEquipment,
  UpdateEquipment,
  EquipmentPlate,
  CreateEquipmentPlate,
} from './equipment';

export type { Setting, SetSetting, SettingKey } from './setting';

export type {
  CameraDevice,
  RecognitionResult,
  ConfidenceLevel,
  PersonalRecord,
  ExerciseStats,
  GrowthTrend,
} from './sidecar';

export { getConfidenceLevel } from './sidecar';

// ---------------------------------------------------------------------------
// Generic pagination helpers
// ---------------------------------------------------------------------------

export interface PaginationParams {
  limit?: number;
  offset?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}
