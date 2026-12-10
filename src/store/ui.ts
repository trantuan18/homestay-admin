import { create } from "zustand";
interface UIState {
  sidebarCollapsed: boolean;
  dark: boolean;
  toggleSidebar: () => void;
  toggleDark: () => void;
}

const getSavedDark = (): boolean => {
  try {
    const saved = localStorage.getItem("theme");
    if (saved !== null) return saved === "dark";
  } catch {
    // ignore
  }
  // Default: dark mode
  return true;
};

export const useUIStore = create<UIState>((set) => ({
  sidebarCollapsed: false,
  dark: getSavedDark(),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  toggleDark: () =>
    set((s) => {
      const next = !s.dark;
      try {
        localStorage.setItem("theme", next ? "dark" : "light");
      } catch {
        // ignore
      }
      return { dark: next };
    }),
}));
