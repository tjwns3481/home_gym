import { create } from 'zustand';

export type ActiveSession = {
  id: string;
  startedAt: string;
};

export type AppStore = {
  // Active workout session (null when not in a session)
  activeSession: ActiveSession | null;
  setActiveSession: (session: ActiveSession | null) => void;

  // Sidebar / overlay visibility
  isSidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;

  // Global error banner
  globalError: string | null;
  setGlobalError: (error: string | null) => void;
  clearGlobalError: () => void;
};

export const useAppStore = create<AppStore>((set) => ({
  activeSession: null,
  setActiveSession: (session) => set({ activeSession: session }),

  isSidebarOpen: false,
  setSidebarOpen: (open) => set({ isSidebarOpen: open }),
  toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),

  globalError: null,
  setGlobalError: (error) => set({ globalError: error }),
  clearGlobalError: () => set({ globalError: null }),
}));
