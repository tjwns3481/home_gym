import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CameraSettings from '../components/settings/CameraSettings';
import EquipmentSettings from '../components/settings/EquipmentSettings';
import GeneralSettings from '../components/settings/GeneralSettings';

type TabId = 'camera' | 'equipment' | 'general';

interface Tab {
  id: TabId;
  label: string;
}

const TABS: Tab[] = [
  { id: 'camera', label: 'Camera' },
  { id: 'equipment', label: 'Equipment' },
  { id: 'general', label: 'General' },
];

export default function SettingsPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabId>('camera');
  const [selectedCameraId, setSelectedCameraId] = useState('');

  return (
    <div className="flex flex-col h-full animate-fade-in">
      {/* Page heading */}
      <div className="px-5 pt-5 pb-3">
        <h1 className="text-2xl font-bold text-zinc-100">Settings</h1>
      </div>

      {/* Sub-tab bar */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex gap-1 px-5 pb-1 border-b border-zinc-800"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              id={`tab-${tab.id}`}
              aria-controls={`tabpanel-${tab.id}`}
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={[
                'px-4 py-2 text-sm font-medium rounded-t-md transition-colors duration-150 min-h-[44px]',
                isActive
                  ? 'text-blue-400 border-b-2 border-blue-500 -mb-px'
                  : 'text-zinc-400 hover:text-zinc-200',
              ].join(' ')}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab panels */}
      <div className="flex-1 overflow-auto px-5 py-5">
        {activeTab === 'camera' && (
          <div
            role="tabpanel"
            id="tabpanel-camera"
            aria-labelledby="tab-camera"
          >
            <CameraSettings
              selectedDeviceId={selectedCameraId}
              onDeviceChange={setSelectedCameraId}
            />
          </div>
        )}

        {activeTab === 'equipment' && (
          <div
            role="tabpanel"
            id="tabpanel-equipment"
            aria-labelledby="tab-equipment"
          >
            <EquipmentSettings />
          </div>
        )}

        {activeTab === 'general' && (
          <div
            role="tabpanel"
            id="tabpanel-general"
            aria-labelledby="tab-general"
          >
            <GeneralSettings onSaveSuccess={() => navigate('/')} />
          </div>
        )}
      </div>
    </div>
  );
}
