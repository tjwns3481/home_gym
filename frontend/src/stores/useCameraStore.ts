import { create } from 'zustand';
import type { CameraDevice, RecognitionResult } from '../types';

export type CameraStatus = 'idle' | 'starting' | 'running' | 'error';

export type CameraStore = {
  status: CameraStatus;
  setStatus: (status: CameraStatus) => void;

  selectedDeviceId: string | null;
  setSelectedDeviceId: (deviceId: string | null) => void;

  availableDevices: CameraDevice[];
  setAvailableDevices: (devices: CameraDevice[]) => void;

  latestResult: RecognitionResult | null;
  setLatestResult: (result: RecognitionResult | null) => void;

  cameraError: string | null;
  setCameraError: (error: string | null) => void;
  clearCameraError: () => void;
};

export const useCameraStore = create<CameraStore>((set) => ({
  status: 'idle',
  setStatus: (status) => set({ status }),

  selectedDeviceId: null,
  setSelectedDeviceId: (deviceId) => set({ selectedDeviceId: deviceId }),

  availableDevices: [],
  setAvailableDevices: (devices) => set({ availableDevices: devices }),

  latestResult: null,
  setLatestResult: (result) => set({ latestResult: result }),

  cameraError: null,
  setCameraError: (error) => set({ cameraError: error }),
  clearCameraError: () => set({ cameraError: null }),
}));
