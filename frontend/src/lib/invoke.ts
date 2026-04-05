/**
 * Typed wrappers around `@tauri-apps/api/core` invoke.
 *
 * Each function maps 1:1 to a Tauri command registered in lib.rs.
 * All payloads and return types are derived from `src/types/index.ts`.
 */

import { invoke } from '@tauri-apps/api/core';
import type {
  Exercise,
  CreateExercise,
  UpdateExercise,
  Session,
  CreateSession,
  UpdateSession,
  TodaySummary,
  WeeklyStats,
  Set,
  CreateSet,
  UpdateSet,
  Equipment,
  CreateEquipment,
  UpdateEquipment,
  EquipmentPlate,
  CreateEquipmentPlate,
  Setting,
  SetSetting,
  CameraDevice,
  RecognitionResult,
  PersonalRecord,
  ExerciseStats,
  GrowthTrend,
  PaginationParams,
  PaginatedResult,
} from '../types';

// ---------------------------------------------------------------------------
// Exercises
// ---------------------------------------------------------------------------

export function getExercises(): Promise<Exercise[]> {
  return invoke('get_exercises');
}

export function getExercise(id: string): Promise<Exercise> {
  return invoke('get_exercise', { id });
}

export function createExercise(payload: CreateExercise): Promise<Exercise> {
  return invoke('create_exercise', { payload });
}

export function updateExercise(id: string, payload: UpdateExercise): Promise<Exercise> {
  return invoke('update_exercise', { id, payload });
}

export function deleteExercise(id: string): Promise<void> {
  return invoke('delete_exercise', { id });
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export function getSessions(pagination?: PaginationParams): Promise<PaginatedResult<Session>> {
  return invoke('get_sessions', { pagination: pagination ?? null });
}

export function getSessionById(id: string): Promise<Session> {
  return invoke('get_session_by_id', { id });
}

export function getSessionsByDate(
  dateFrom: string,
  dateTo: string,
  pagination?: PaginationParams,
): Promise<PaginatedResult<Session>> {
  return invoke('get_sessions_by_date', {
    dateFrom,
    dateTo,
    pagination: pagination ?? null,
  });
}

export function createSession(payload: CreateSession): Promise<Session> {
  return invoke('create_session', { payload });
}

export function updateSession(id: string, payload: UpdateSession): Promise<Session> {
  return invoke('update_session', { id, payload });
}

export function deleteSession(id: string): Promise<void> {
  return invoke('delete_session', { id });
}

// ---------------------------------------------------------------------------
// Sets
// ---------------------------------------------------------------------------

export function getSetsBySession(sessionId: string): Promise<Set[]> {
  return invoke('get_sets_by_session', { sessionId });
}

export function createSet(payload: CreateSet): Promise<Set> {
  return invoke('create_set', { payload });
}

export function updateSet(id: string, payload: UpdateSet): Promise<Set> {
  return invoke('update_set', { id, payload });
}

export function deleteSet(id: string): Promise<void> {
  return invoke('delete_set', { id });
}

// ---------------------------------------------------------------------------
// Equipment
// ---------------------------------------------------------------------------

export function getEquipment(): Promise<Equipment[]> {
  return invoke('get_equipment');
}

export function getEquipmentById(id: string): Promise<Equipment> {
  return invoke('get_equipment_by_id', { id });
}

export function createEquipment(payload: CreateEquipment): Promise<Equipment> {
  return invoke('create_equipment', { payload });
}

export function updateEquipment(id: string, payload: UpdateEquipment): Promise<Equipment> {
  return invoke('update_equipment', { id, payload });
}

export function deleteEquipment(id: string): Promise<void> {
  return invoke('delete_equipment', { id });
}

export function getPlatesByEquipment(equipmentId: string): Promise<EquipmentPlate[]> {
  return invoke('get_plates_by_equipment', { equipmentId });
}

export function createPlate(payload: CreateEquipmentPlate): Promise<EquipmentPlate> {
  return invoke('create_plate', { payload });
}

export function deletePlate(id: string): Promise<void> {
  return invoke('delete_plate', { id });
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function getSetting(key: string): Promise<Setting | null> {
  return invoke('get_setting', { key });
}

export function getAllSettings(): Promise<Setting[]> {
  return invoke('get_all_settings');
}

export function setSetting(payload: SetSetting): Promise<Setting> {
  return invoke('set_setting', { payload });
}

// ---------------------------------------------------------------------------
// Sidecar / Camera
// ---------------------------------------------------------------------------

export function initCamera(cameraId?: string): Promise<void> {
  return invoke('init_camera', { cameraId: cameraId ?? null });
}

export function getFrameResult(): Promise<{
  pose_detected: boolean;
  exercise: string;
  confidence: number;
  rep_count: number;
  partial_body: boolean;
  landmarks: Array<{ x: number; y: number; z: number; visibility: number }>;
  frame: string; // base64 JPEG from OpenCV
}> {
  return invoke('get_frame_result');
}

export function resetRepCounter(): Promise<{ rep_count: number }> {
  return invoke('reset_rep_counter');
}

export function processFrame(frameBase64: string): Promise<RecognitionResult> {
  return invoke('process_frame', { frameBase64 });
}

export function closeCamera(): Promise<void> {
  return invoke('close_camera');
}

export function listCameraDevices(): Promise<CameraDevice[]> {
  return invoke('list_camera_devices');
}

// ---------------------------------------------------------------------------
// Derived queries
// ---------------------------------------------------------------------------

export function getTodaySummary(): Promise<TodaySummary | null> {
  return invoke('get_today_summary');
}

export function getWeeklyStats(): Promise<WeeklyStats> {
  return invoke('get_weekly_stats');
}

export function getPersonalRecords(): Promise<PersonalRecord[]> {
  return invoke('get_personal_records');
}

export function getExerciseStats(exerciseId?: string): Promise<ExerciseStats[]> {
  return invoke('get_exercise_stats', { exerciseId: exerciseId ?? null });
}

export function getGrowthTrend(
  exerciseId: string,
  dateFrom?: string,
  dateTo?: string,
): Promise<GrowthTrend[]> {
  return invoke('get_growth_trend', {
    exerciseId,
    dateFrom: dateFrom ?? null,
    dateTo: dateTo ?? null,
  });
}
