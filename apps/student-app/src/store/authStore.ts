import { create } from "zustand";
import type { SupportedLocale, UserProfile } from "@coachingos/shared-types";

interface AuthState {
  user: UserProfile | null;
  accessToken: string | null;
  sessionId: string | null;
  isHydrated: boolean;
  sessionExpiredBanner: boolean;
  activeChildId: string | null;
  locale: SupportedLocale;
  themeMode: "light" | "dark";

  setSession: (params: { user: UserProfile; accessToken: string; sessionId: string }) => void;
  updateUser: (user: UserProfile) => void;
  clearSession: (expired?: boolean) => void;
  setHydrated: (value: boolean) => void;
  setActiveChildId: (childId: string | null) => void;
  setLocale: (locale: SupportedLocale) => void;
  setThemeMode: (mode: "light" | "dark") => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  sessionId: null,
  isHydrated: false,
  sessionExpiredBanner: false,
  activeChildId: null,
  locale: "en",
  themeMode: "light",

  setSession: ({ user, accessToken, sessionId }) =>
    set({
      user,
      accessToken,
      sessionId,
      sessionExpiredBanner: false,
      activeChildId: user.linked_children?.[0]?.id ?? null,
    }),

  updateUser: (user) => set({ user }),

  clearSession: (expired = false) =>
    set({
      user: null,
      accessToken: null,
      sessionId: null,
      activeChildId: null,
      sessionExpiredBanner: expired,
    }),

  setHydrated: (isHydrated) => set({ isHydrated }),
  setActiveChildId: (activeChildId) => set({ activeChildId }),
  setLocale: (locale) => set({ locale }),
  setThemeMode: (themeMode) => set({ themeMode }),
}));
