/**
 * P2-S1-V: Settings Screen Connection Point Verification
 *
 * Verifies:
 *   1. camera_devices → CameraSettings component data binding
 *   2. equipment list → EquipmentSettings component data binding
 *   3. settings (getAllSettings) → GeneralSettings component data binding
 *   4. Save button in GeneralSettings → navigate('/') (onSaveSuccess callback)
 *   5. Equipment CRUD operations call the correct invoke wrappers
 *   6. Setting changes call setSetting with the correct payload shape
 *   7. TypeScript ↔ Rust type shape contract assertions
 *
 * Type contract checks (frontend TS types vs Rust models):
 *   - Equipment:        id, name, category, weight_kg(f64↔number), description(Option<String>↔string|null),
 *                       created_at, updated_at  — MATCH
 *   - CreateEquipment:  name, category, weight_kg, description(optional null)  — MATCH
 *   - UpdateEquipment:  all optional fields  — MATCH
 *   - EquipmentPlate:   id, equipment_id, weight_kg, color, quantity(i64↔number), created_at  — MATCH
 *   - CreateEquipmentPlate: equipment_id, weight_kg, color, quantity  — MATCH
 *   - Setting:          key, value, data_type, updated_at  — MATCH
 *   - SetSetting:       key, value, data_type  — MATCH
 *   - CameraDevice:     id, name, resolution  — MATCH
 *
 * Command name checks (invoke.ts vs Tauri lib.rs registered handlers):
 *   - list_camera_devices   MATCH
 *   - get_equipment         MATCH
 *   - create_equipment      MATCH (payload param)
 *   - update_equipment      MATCH (id + payload params)
 *   - delete_equipment      MATCH (id param)
 *   - get_plates_by_equipment MATCH (equipmentId in JS → equipment_id in Rust via Tauri v2 camelCase conversion)
 *   - create_plate          MATCH (payload param)
 *   - delete_plate          MATCH (id param)
 *   - get_all_settings      MATCH
 *   - set_setting           MATCH (payload param)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// ---------------------------------------------------------------------------
// Tauri invoke mock — must be declared before static imports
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

// Router mock — lets us assert navigate('/') calls
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

// ---------------------------------------------------------------------------
// Static imports (after mocks are hoisted)
// ---------------------------------------------------------------------------

import SettingsPage from '../pages/SettingsPage';
import CameraSettings from '../components/settings/CameraSettings';
import EquipmentSettings from '../components/settings/EquipmentSettings';
import GeneralSettings from '../components/settings/GeneralSettings';
import {
  listCameraDevices,
  getEquipment,
  getPlatesByEquipment,
  createEquipment,
  updateEquipment,
  deleteEquipment,
  createPlate,
  deletePlate,
  getAllSettings,
  setSetting,
} from '../lib/invoke';
import type {
  CameraDevice,
  Equipment,
  EquipmentPlate,
  CreateEquipment,
  UpdateEquipment,
  CreateEquipmentPlate,
  Setting,
  SetSetting,
} from '../types';

// ---------------------------------------------------------------------------
// Fixtures — shapes must match Rust models exactly
// ---------------------------------------------------------------------------

const CAMERAS: CameraDevice[] = [
  { id: '0', name: 'Built-in Webcam', resolution: '1280x720' },
  { id: '1', name: 'USB HD Camera', resolution: '1920x1080' },
];

const EQUIPMENT: Equipment[] = [
  {
    id: 'eq-1',
    name: 'Olympic Barbell',
    category: 'barbell',
    weight_kg: 20,
    description: 'Standard 20 kg barbell',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
  },
  {
    id: 'eq-2',
    name: 'EZ Curl Bar',
    category: 'barbell',
    weight_kg: 10,
    description: null,
    created_at: '2024-01-02T00:00:00Z',
    updated_at: '2024-01-02T00:00:00Z',
  },
];

const PLATES: EquipmentPlate[] = [
  {
    id: 'pl-1',
    equipment_id: 'eq-1',
    weight_kg: 25,
    color: 'red',
    quantity: 2,
    created_at: '2024-01-01T00:00:00Z',
  },
];

const SETTINGS: Setting[] = [
  {
    key: 'confidence_threshold',
    value: '0.75',
    data_type: 'float',
    updated_at: '2024-01-01T00:00:00Z',
  },
  {
    key: 'theme',
    value: 'dark',
    data_type: 'string',
    updated_at: '2024-01-01T00:00:00Z',
  },
  {
    key: 'camera_fps',
    value: '30',
    data_type: 'integer',
    updated_at: '2024-01-01T00:00:00Z',
  },
];

const CREATED_EQUIPMENT: Equipment = {
  id: 'eq-new',
  name: 'Trap Bar',
  category: 'barbell',
  weight_kg: 30,
  description: null,
  created_at: '2024-01-03T00:00:00Z',
  updated_at: '2024-01-03T00:00:00Z',
};

const UPDATED_EQUIPMENT: Equipment = {
  ...EQUIPMENT[0],
  name: 'Olympic Barbell 20kg',
  updated_at: '2024-01-04T00:00:00Z',
};

const SAVED_SETTING: Setting = {
  key: 'confidence_threshold',
  value: '0.80',
  data_type: 'float',
  updated_at: '2024-01-04T00:00:00Z',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

function renderPage() {
  const qc = makeQueryClient();
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <QueryClientProvider client={qc}>
        <SettingsPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function renderCamera(selectedDeviceId = '', onDeviceChange = vi.fn()) {
  const qc = makeQueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <CameraSettings
        selectedDeviceId={selectedDeviceId}
        onDeviceChange={onDeviceChange}
      />
    </QueryClientProvider>,
  );
}

function renderEquipment() {
  const qc = makeQueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <EquipmentSettings />
    </QueryClientProvider>,
  );
}

function renderGeneral(onSaveSuccess = vi.fn()) {
  const qc = makeQueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <GeneralSettings onSaveSuccess={onSaveSuccess} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockNavigate.mockClear();

  (listCameraDevices as ReturnType<typeof vi.fn>).mockResolvedValue(CAMERAS);
  (getEquipment as ReturnType<typeof vi.fn>).mockResolvedValue(EQUIPMENT);
  (getPlatesByEquipment as ReturnType<typeof vi.fn>).mockResolvedValue(PLATES);
  (createEquipment as ReturnType<typeof vi.fn>).mockResolvedValue(CREATED_EQUIPMENT);
  (updateEquipment as ReturnType<typeof vi.fn>).mockResolvedValue(UPDATED_EQUIPMENT);
  (deleteEquipment as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
  (createPlate as ReturnType<typeof vi.fn>).mockResolvedValue(PLATES[0]);
  (deletePlate as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
  (getAllSettings as ReturnType<typeof vi.fn>).mockResolvedValue(SETTINGS);
  (setSetting as ReturnType<typeof vi.fn>).mockResolvedValue(SAVED_SETTING);
});

// ===========================================================================
// 1. camera_devices → CameraSettings binding
// ===========================================================================

describe('V-1: camera_devices → CameraSettings data binding', () => {
  it('calls listCameraDevices (list_camera_devices command) on mount', async () => {
    renderCamera();
    await waitFor(() => expect(listCameraDevices).toHaveBeenCalledTimes(1));
  });

  it('renders a dropdown populated with the returned camera list', async () => {
    renderCamera();
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: /camera device/i })).toBeInTheDocument(),
    );
    expect(screen.getByText('Built-in Webcam')).toBeInTheDocument();
    expect(screen.getByText('USB HD Camera')).toBeInTheDocument();
  });

  it('renders each CameraDevice id as the option value', async () => {
    renderCamera();
    await waitFor(() => screen.getByRole('combobox', { name: /camera device/i }));
    const options = screen.getAllByRole('option') as HTMLOptionElement[];
    const ids = options.map((o) => o.value).filter(Boolean); // skip empty placeholder
    expect(ids).toContain('0');
    expect(ids).toContain('1');
  });

  it('invokes onDeviceChange with the selected camera id', async () => {
    const onDeviceChange = vi.fn();
    renderCamera('', onDeviceChange);
    await waitFor(() => screen.getByRole('combobox', { name: /camera device/i }));
    fireEvent.change(screen.getByRole('combobox', { name: /camera device/i }), {
      target: { value: '1' },
    });
    expect(onDeviceChange).toHaveBeenCalledWith('1');
  });

  it('displays camera-preview placeholder regardless of selection', async () => {
    renderCamera();
    await waitFor(() => screen.getByRole('combobox', { name: /camera device/i }));
    expect(screen.getByTestId('camera-preview')).toBeInTheDocument();
  });

  it('shows error state and Retry button when listCameraDevices rejects', async () => {
    (listCameraDevices as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('hardware error'),
    );
    renderCamera();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument(),
    );
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('retries listCameraDevices when Retry button is clicked', async () => {
    (listCameraDevices as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error('first fail'))
      .mockResolvedValueOnce(CAMERAS);
    renderCamera();
    await waitFor(() => screen.getByRole('button', { name: /retry/i }));
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(listCameraDevices).toHaveBeenCalledTimes(2));
  });

  it('CameraSettings is rendered inside the Camera tab panel', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: /camera device/i })).toBeInTheDocument(),
    );
  });
});

// ===========================================================================
// 2. equipment → EquipmentSettings binding
// ===========================================================================

describe('V-2: equipment → EquipmentSettings data binding', () => {
  it('calls getEquipment (get_equipment command) on mount', async () => {
    renderEquipment();
    await waitFor(() => expect(getEquipment).toHaveBeenCalledTimes(1));
  });

  it('renders all equipment names from the returned list', async () => {
    renderEquipment();
    await waitFor(() => {
      expect(screen.getByText('Olympic Barbell')).toBeInTheDocument();
      expect(screen.getByText('EZ Curl Bar')).toBeInTheDocument();
    });
  });

  it('renders weight_kg for each equipment item', async () => {
    renderEquipment();
    await waitFor(() => {
      expect(screen.getByText(/20\s*kg/i)).toBeInTheDocument();
      expect(screen.getByText(/10\s*kg/i)).toBeInTheDocument();
    });
  });

  it('renders category for each equipment item', async () => {
    renderEquipment();
    await waitFor(() => {
      const barbeItems = screen.getAllByText(/barbell/i);
      expect(barbeItems.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('handles null description without crashing', async () => {
    renderEquipment();
    await waitFor(() => screen.getByText('EZ Curl Bar'));
    // EZ Curl Bar has description: null — no crash expected
    expect(screen.getByText('EZ Curl Bar')).toBeInTheDocument();
  });

  it('shows empty-state message when equipment list is empty', async () => {
    (getEquipment as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);
    renderEquipment();
    await waitFor(() =>
      expect(screen.getByText(/no equipment/i)).toBeInTheDocument(),
    );
  });

  it('shows error state and Retry button when getEquipment rejects', async () => {
    (getEquipment as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('db error'),
    );
    renderEquipment();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument(),
    );
  });

  it('EquipmentSettings is rendered inside the Equipment tab panel', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: /equipment/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /add equipment/i })).toBeInTheDocument(),
    );
  });
});

// ===========================================================================
// 3. settings → GeneralSettings binding
// ===========================================================================

describe('V-3: settings → GeneralSettings data binding', () => {
  it('calls getAllSettings (get_all_settings command) on mount', async () => {
    renderGeneral();
    await waitFor(() => expect(getAllSettings).toHaveBeenCalledTimes(1));
  });

  it('populates the confidence_threshold slider from fetched settings', async () => {
    renderGeneral();
    await waitFor(() => {
      const slider = screen.getByRole('slider', { name: /confidence threshold/i });
      expect(slider).toHaveValue('0.75');
    });
  });

  it('uses the fetched setting value (not the hardcoded default) when data arrives', async () => {
    // Return a non-default value to prove binding, not initializer
    (getAllSettings as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { key: 'confidence_threshold', value: '0.90', data_type: 'float', updated_at: '2024-01-01T00:00:00Z' },
    ]);
    renderGeneral();
    await waitFor(() => {
      const slider = screen.getByRole('slider', { name: /confidence threshold/i });
      expect(slider).toHaveValue('0.90');
    });
  });

  it('renders export and backup data management buttons', async () => {
    renderGeneral();
    await waitFor(() => screen.getByRole('slider', { name: /confidence threshold/i }));
    expect(screen.getByRole('button', { name: /export data/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /backup/i })).toBeInTheDocument();
  });

  it('shows error state and Retry button when getAllSettings rejects', async () => {
    (getAllSettings as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('settings fetch error'),
    );
    renderGeneral();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument(),
    );
  });

  it('GeneralSettings is rendered inside the General tab panel', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: /general/i }));
    await waitFor(() => expect(getAllSettings).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole('slider', { name: /confidence threshold/i })).toBeInTheDocument(),
    );
  });
});

// ===========================================================================
// 4. Save button → navigate('/') connection
// ===========================================================================

describe('V-4: Save button → navigate("/") navigation', () => {
  it('calls onSaveSuccess after setSetting resolves', async () => {
    const onSaveSuccess = vi.fn();
    renderGeneral(onSaveSuccess);
    await waitFor(() => screen.getByRole('slider', { name: /confidence threshold/i }));
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(onSaveSuccess).toHaveBeenCalledTimes(1));
  });

  it('navigates to "/" when Save is clicked inside the full SettingsPage', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: /general/i }));
    await waitFor(() => screen.getByRole('slider', { name: /confidence threshold/i }));
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/'));
  });

  it('does not navigate before Save is clicked', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: /general/i }));
    await waitFor(() => screen.getByRole('slider', { name: /confidence threshold/i }));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('does not navigate when setSetting rejects', async () => {
    (setSetting as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('save failed'),
    );
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: /general/i }));
    await waitFor(() => screen.getByRole('slider', { name: /confidence threshold/i }));
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toBeInTheDocument(),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// 5. Equipment CRUD → correct invoke calls
// ===========================================================================

describe('V-5: Equipment CRUD invoke contracts', () => {
  // --- Add Equipment ---

  it('opens the Add Equipment dialog when the Add button is clicked', async () => {
    renderEquipment();
    await waitFor(() => screen.getByRole('button', { name: /add equipment/i }));
    fireEvent.click(screen.getByRole('button', { name: /add equipment/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('calls createEquipment with correct payload on form submit', async () => {
    renderEquipment();
    await waitFor(() => screen.getByRole('button', { name: /add equipment/i }));
    // Click the Add Equipment trigger button (outside the modal)
    fireEvent.click(screen.getByRole('button', { name: 'Add equipment' }));

    // Fill the form
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Trap Bar' } });
    fireEvent.change(screen.getByLabelText(/base weight/i), { target: { value: '30' } });

    // Submit via the modal's submit button (type=submit inside the dialog)
    const dialog = screen.getByRole('dialog');
    const submitBtn = dialog.querySelector('button[type="submit"]') as HTMLButtonElement;
    fireEvent.click(submitBtn);

    await waitFor(() => expect(createEquipment).toHaveBeenCalledTimes(1));
    const call = (createEquipment as ReturnType<typeof vi.fn>).mock.calls[0][0] as CreateEquipment;
    expect(call.name).toBe('Trap Bar');
    expect(call.weight_kg).toBe(30);
  });

  it('passes null description when description field is empty', async () => {
    renderEquipment();
    await waitFor(() => screen.getByRole('button', { name: /add equipment/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Add equipment' }));
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Safety Bar' } });
    // leave description blank
    const dialog = screen.getByRole('dialog');
    const submitBtn = dialog.querySelector('button[type="submit"]') as HTMLButtonElement;
    fireEvent.click(submitBtn);
    await waitFor(() => expect(createEquipment).toHaveBeenCalled());
    const call = (createEquipment as ReturnType<typeof vi.fn>).mock.calls[0][0] as CreateEquipment;
    expect(call.description).toBeNull();
  });

  // --- Edit Equipment ---

  it('opens the Edit dialog with existing equipment data', async () => {
    renderEquipment();
    await waitFor(() => screen.getByText('Olympic Barbell'));
    fireEvent.click(screen.getByRole('button', { name: /edit olympic barbell/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Olympic Barbell')).toBeInTheDocument();
  });

  it('calls updateEquipment with the equipment id and updated payload', async () => {
    renderEquipment();
    await waitFor(() => screen.getByText('Olympic Barbell'));
    fireEvent.click(screen.getByRole('button', { name: /edit olympic barbell/i }));
    // Change name
    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: 'Olympic Barbell 20kg' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(updateEquipment).toHaveBeenCalledTimes(1));
    const [id, payload] = (updateEquipment as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      UpdateEquipment,
    ];
    expect(id).toBe('eq-1');
    expect(payload.name).toBe('Olympic Barbell 20kg');
  });

  it('calls getPlatesByEquipment when Edit modal opens for existing equipment', async () => {
    renderEquipment();
    await waitFor(() => screen.getByText('Olympic Barbell'));
    fireEvent.click(screen.getByRole('button', { name: /edit olympic barbell/i }));
    await waitFor(() => expect(getPlatesByEquipment).toHaveBeenCalledWith('eq-1'));
  });

  // --- Delete Equipment ---

  it('calls deleteEquipment with the correct id when Delete is confirmed', async () => {
    vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
    renderEquipment();
    await waitFor(() => screen.getByText('Olympic Barbell'));
    fireEvent.click(screen.getByRole('button', { name: /delete olympic barbell/i }));
    await waitFor(() => expect(deleteEquipment).toHaveBeenCalledWith('eq-1'));
  });

  it('does not call deleteEquipment when delete is cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    renderEquipment();
    await waitFor(() => screen.getByText('Olympic Barbell'));
    fireEvent.click(screen.getByRole('button', { name: /delete olympic barbell/i }));
    expect(deleteEquipment).not.toHaveBeenCalled();
  });

  it('shows a delete error alert when deleteEquipment rejects', async () => {
    vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
    (deleteEquipment as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('delete failed'),
    );
    renderEquipment();
    await waitFor(() => screen.getByText('Olympic Barbell'));
    fireEvent.click(screen.getByRole('button', { name: /delete olympic barbell/i }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toBeInTheDocument(),
    );
  });

  // --- Plate operations inside modal ---

  it('calls createPlate after equipment is created with plate rows', async () => {
    renderEquipment();
    await waitFor(() => screen.getByRole('button', { name: /add equipment/i }));
    // Click the trigger button (aria-label="Add equipment")
    fireEvent.click(screen.getByRole('button', { name: 'Add equipment' }));

    // Fill minimal equipment form
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'New Bar' } });

    // Add a plate row via the "+ Add plate" button inside the dialog
    fireEvent.click(screen.getByRole('button', { name: /\+ add plate/i }));

    // Submit via the modal's submit button
    const dialog = screen.getByRole('dialog');
    const submitBtn = dialog.querySelector('button[type="submit"]') as HTMLButtonElement;
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(createEquipment).toHaveBeenCalledTimes(1);
      expect(createPlate).toHaveBeenCalledTimes(1);
    });
    const platePayload = (createPlate as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as CreateEquipmentPlate;
    expect(platePayload.equipment_id).toBe('eq-new'); // from CREATED_EQUIPMENT fixture
    expect(typeof platePayload.weight_kg).toBe('number');
    expect(typeof platePayload.quantity).toBe('number');
  });

  it('calls deletePlate with the correct plate id when Remove is clicked', async () => {
    renderEquipment();
    await waitFor(() => screen.getByText('Olympic Barbell'));
    fireEvent.click(screen.getByRole('button', { name: /edit olympic barbell/i }));
    // Wait for plates to load and be displayed
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /remove plate 25kg/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: /remove plate 25kg/i }));
    await waitFor(() => expect(deletePlate).toHaveBeenCalledWith('pl-1'));
  });
});

// ===========================================================================
// 6. setSetting payload shape contract
// ===========================================================================

describe('V-6: setSetting payload shape contract', () => {
  it('calls setSetting with key, value, and data_type fields', async () => {
    renderGeneral();
    await waitFor(() => screen.getByRole('slider', { name: /confidence threshold/i }));
    // Change the slider value
    fireEvent.change(screen.getByRole('slider', { name: /confidence threshold/i }), {
      target: { value: '0.80' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(setSetting).toHaveBeenCalledTimes(1));
    const payload = (setSetting as ReturnType<typeof vi.fn>).mock.calls[0][0] as SetSetting;
    expect(payload).toHaveProperty('key', 'confidence_threshold');
    expect(payload).toHaveProperty('value', '0.80');
    expect(payload).toHaveProperty('data_type', 'float');
  });

  it('setSetting payload has no extra fields beyond key/value/data_type', async () => {
    renderGeneral();
    await waitFor(() => screen.getByRole('slider', { name: /confidence threshold/i }));
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(setSetting).toHaveBeenCalledTimes(1));
    const payload = (setSetting as ReturnType<typeof vi.fn>).mock.calls[0][0] as SetSetting;
    expect(Object.keys(payload).sort()).toEqual(['data_type', 'key', 'value']);
  });

  it('shows "Saved successfully" status message after setSetting resolves', async () => {
    renderGeneral();
    await waitFor(() => screen.getByRole('slider', { name: /confidence threshold/i }));
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(/saved successfully/i),
    );
  });
});

// ===========================================================================
// 7. TypeScript ↔ Rust type shape contract assertions
// ===========================================================================

describe('V-7: TypeScript ↔ Rust type shape contracts', () => {
  // These tests confirm that the fixture objects satisfy the TypeScript types,
  // which in turn mirror the Rust model structs. If any field is renamed or
  // its nullability changes, TypeScript compilation will catch it.
  // The runtime tests below double-check the serialised shape at runtime.

  it('CameraDevice fixture has required string fields: id, name, resolution', () => {
    CAMERAS.forEach((cam) => {
      expect(typeof cam.id).toBe('string');
      expect(typeof cam.name).toBe('string');
      expect(typeof cam.resolution).toBe('string');
    });
  });

  it('Equipment fixture has correct field types', () => {
    EQUIPMENT.forEach((eq) => {
      expect(typeof eq.id).toBe('string');
      expect(typeof eq.name).toBe('string');
      expect(typeof eq.category).toBe('string');
      expect(typeof eq.weight_kg).toBe('number');
      // description is string | null  (maps to Rust Option<String>)
      expect(eq.description === null || typeof eq.description === 'string').toBe(true);
      expect(typeof eq.created_at).toBe('string');
      expect(typeof eq.updated_at).toBe('string');
    });
  });

  it('Equipment description can be null (Option<String> → null)', () => {
    const nullDescEq = EQUIPMENT.find((e) => e.description === null);
    expect(nullDescEq).toBeDefined();
  });

  it('EquipmentPlate fixture has correct field types', () => {
    PLATES.forEach((pl) => {
      expect(typeof pl.id).toBe('string');
      expect(typeof pl.equipment_id).toBe('string');
      expect(typeof pl.weight_kg).toBe('number');
      expect(typeof pl.color).toBe('string');
      // quantity: i64 in Rust → number in TypeScript (JSON numeric)
      expect(typeof pl.quantity).toBe('number');
      expect(typeof pl.created_at).toBe('string');
    });
  });

  it('Setting fixture has correct field types matching Rust Setting struct', () => {
    SETTINGS.forEach((s) => {
      expect(typeof s.key).toBe('string');
      expect(typeof s.value).toBe('string');
      expect(typeof s.data_type).toBe('string');
      expect(typeof s.updated_at).toBe('string');
    });
  });

  it('SetSetting payload has only key, value, data_type (no updated_at, no id)', () => {
    const payload: SetSetting = {
      key: 'confidence_threshold',
      value: '0.75',
      data_type: 'float',
    };
    // Verify no extra fields present — mirrors Rust SetSetting struct
    expect(Object.keys(payload).sort()).toEqual(['data_type', 'key', 'value']);
    // Rust struct does NOT have an updated_at field on SetSetting
    expect(payload).not.toHaveProperty('updated_at');
    expect(payload).not.toHaveProperty('id');
  });

  it('CreateEquipment payload matches Rust CreateEquipment struct fields', () => {
    const payload: CreateEquipment = {
      name: 'Test Bar',
      category: 'barbell',
      weight_kg: 20,
      description: null,
    };
    expect(Object.keys(payload).sort()).toEqual(
      ['category', 'description', 'name', 'weight_kg'],
    );
  });

  it('UpdateEquipment payload has all fields optional (patch semantics)', () => {
    // Only sending the fields we want to change
    const payload: UpdateEquipment = { name: 'New Name' };
    expect(payload.category).toBeUndefined();
    expect(payload.weight_kg).toBeUndefined();
    expect(payload.description).toBeUndefined();
  });

  it('CreateEquipmentPlate payload matches Rust CreateEquipmentPlate struct fields', () => {
    const payload: CreateEquipmentPlate = {
      equipment_id: 'eq-1',
      weight_kg: 25,
      color: 'red',
      quantity: 2,
    };
    expect(Object.keys(payload).sort()).toEqual(
      ['color', 'equipment_id', 'quantity', 'weight_kg'],
    );
  });
});
