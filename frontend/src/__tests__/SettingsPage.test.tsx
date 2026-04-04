/**
 * SettingsPage tests - TDD
 *
 * Tests for Settings screen with 3 sub-tabs:
 *   Camera | Equipment | General
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// ---------------------------------------------------------------------------
// Mock Tauri invoke and derived wrappers
// vi.mock calls are hoisted to the top so they run before imports
// ---------------------------------------------------------------------------

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

vi.mock('../lib/invoke', () => ({
  listCameraDevices: vi.fn(),
  getEquipment: vi.fn(),
  getPlatesByEquipment: vi.fn(),
  createEquipment: vi.fn(),
  updateEquipment: vi.fn(),
  deleteEquipment: vi.fn(),
  createPlate: vi.fn(),
  deletePlate: vi.fn(),
  getAllSettings: vi.fn(),
  setSetting: vi.fn(),
}));

// Static imports - vi.mock hoisting ensures mocks are set before module code runs
import SettingsPage from '../pages/SettingsPage';
import {
  listCameraDevices,
  getEquipment,
  getAllSettings,
  setSetting,
} from '../lib/invoke';

import type { CameraDevice, Equipment, Setting } from '../types';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const CAMERAS: CameraDevice[] = [
  { id: '0', name: 'Integrated Webcam', resolution: '1280x720' },
  { id: '1', name: 'USB Camera', resolution: '1920x1080' },
];

const EQUIPMENT: Equipment[] = [
  {
    id: 'eq-1',
    name: 'Olympic Barbell',
    category: 'barbell',
    weight_kg: 20,
    description: 'Standard 20kg barbell',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
  },
];

const SETTINGS: Setting[] = [
  { key: 'confidence_threshold', value: '0.75', data_type: 'float', updated_at: '2024-01-01T00:00:00Z' },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

function renderSettings() {
  const qc = makeQueryClient();
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <QueryClientProvider client={qc}>
        <SettingsPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  (listCameraDevices as ReturnType<typeof vi.fn>).mockResolvedValue(CAMERAS);
  (getEquipment as ReturnType<typeof vi.fn>).mockResolvedValue(EQUIPMENT);
  (getAllSettings as ReturnType<typeof vi.fn>).mockResolvedValue(SETTINGS);
  (setSetting as ReturnType<typeof vi.fn>).mockResolvedValue(SETTINGS[0]);
});

// ---------------------------------------------------------------------------
// Tab navigation
// ---------------------------------------------------------------------------

describe('SettingsPage – tab navigation', () => {
  it('renders three sub-tabs: Camera, Equipment, General', () => {
    renderSettings();
    expect(screen.getByRole('tab', { name: /camera/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /equipment/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /general/i })).toBeInTheDocument();
  });

  it('shows Camera tab content by default', () => {
    renderSettings();
    expect(screen.getByRole('tab', { name: /camera/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('switches to Equipment tab on click', () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /equipment/i }));
    expect(screen.getByRole('tab', { name: /equipment/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('switches to General tab on click', () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /general/i }));
    expect(screen.getByRole('tab', { name: /general/i })).toHaveAttribute('aria-selected', 'true');
  });
});

// ---------------------------------------------------------------------------
// Camera tab
// ---------------------------------------------------------------------------

describe('CameraSettings', () => {
  it('calls listCameraDevices on mount', async () => {
    renderSettings();
    await waitFor(() => expect(listCameraDevices).toHaveBeenCalledTimes(1));
  });

  it('renders a device dropdown with the loaded cameras', async () => {
    renderSettings();
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /camera device/i })).toBeInTheDocument();
    });
  });

  it('lists all camera options in the dropdown', async () => {
    renderSettings();
    await waitFor(() => screen.getByRole('combobox', { name: /camera device/i }));
    expect(screen.getByText('Integrated Webcam')).toBeInTheDocument();
    expect(screen.getByText('USB Camera')).toBeInTheDocument();
  });

  it('shows a preview placeholder area', async () => {
    renderSettings();
    await waitFor(() => screen.getByRole('combobox', { name: /camera device/i }));
    expect(screen.getByTestId('camera-preview')).toBeInTheDocument();
  });

  it('shows an error retry button when camera list fetch fails', async () => {
    (listCameraDevices as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('device error'),
    );
    renderSettings();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument(),
    );
  });
});

// ---------------------------------------------------------------------------
// Equipment tab
// ---------------------------------------------------------------------------

describe('EquipmentSettings', () => {
  it('calls getEquipment when Equipment tab is active', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /equipment/i }));
    await waitFor(() => expect(getEquipment).toHaveBeenCalledTimes(1));
  });

  it('lists equipment items with name and weight', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /equipment/i }));
    await waitFor(() => {
      expect(screen.getByText('Olympic Barbell')).toBeInTheDocument();
      expect(screen.getByText(/20\s*kg/i)).toBeInTheDocument();
    });
  });

  it('shows Add Equipment button', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /equipment/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /add equipment/i })).toBeInTheDocument(),
    );
  });

  it('opens Add Equipment modal when button is clicked', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /equipment/i }));
    await waitFor(() => screen.getByRole('button', { name: /add equipment/i }));
    fireEvent.click(screen.getByRole('button', { name: /add equipment/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('has Edit and Delete buttons per equipment row', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /equipment/i }));
    await waitFor(() => screen.getByText('Olympic Barbell'));
    expect(screen.getByRole('button', { name: /edit olympic barbell/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /delete olympic barbell/i })).toBeInTheDocument();
  });

  it('shows error retry button when equipment fetch fails', async () => {
    (getEquipment as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('db error'),
    );
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /equipment/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument(),
    );
  });
});

// ---------------------------------------------------------------------------
// General tab
// ---------------------------------------------------------------------------

describe('GeneralSettings', () => {
  it('renders confidence threshold input', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /general/i }));
    await waitFor(() =>
      expect(
        screen.getByRole('slider', { name: /confidence threshold/i }),
      ).toBeInTheDocument(),
    );
  });

  it('loads current confidence_threshold value', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /general/i }));
    await waitFor(() => {
      const slider = screen.getByRole('slider', { name: /confidence threshold/i });
      expect(slider).toHaveValue('0.75');
    });
  });

  it('renders Export Data button', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /general/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /export data/i })).toBeInTheDocument(),
    );
  });

  it('renders Backup button', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /general/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /backup/i })).toBeInTheDocument(),
    );
  });

  it('calls setSetting when Save is clicked', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('tab', { name: /general/i }));
    await waitFor(() => screen.getByRole('slider', { name: /confidence threshold/i }));
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(setSetting).toHaveBeenCalled());
  });
});
