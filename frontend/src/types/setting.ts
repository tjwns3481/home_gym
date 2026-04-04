export interface Setting {
  key: string;
  value: string;
  data_type: string;
  updated_at: string;
}

export interface SetSetting {
  key: string;
  value: string;
  data_type: string;
}

/** Well-known setting keys used throughout the app. */
export type SettingKey =
  | 'confidence_threshold'
  | 'theme'
  | 'camera_fps'
  | (string & {});
