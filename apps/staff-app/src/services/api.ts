import Constants from "expo-constants";
import { createCoachingApiClient } from "@coachingos/api-client";
import {
  clearRefreshToken,
  getOrCreateDeviceId,
  getRefreshToken,
  saveRefreshToken,
} from "./storage/secure-store";
import { clearOfflineCache } from "./storage/sqlite";
import { useAuthStore } from "@/store/authStore";

const apiUrl =
  process.env.EXPO_PUBLIC_API_URL ??
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ??
  "http://10.38.123.150:8000";

export const api = createCoachingApiClient({
  baseUrl: apiUrl,
  getAccessToken: () => useAuthStore.getState().accessToken,
  getRefreshToken,
  getDeviceId: getOrCreateDeviceId,
  getAppVersion: () => Constants.expoConfig?.version ?? "1.0.0",
  onTokensRefreshed: async (tokens) => {
    await saveRefreshToken(tokens.refresh_token);
    useAuthStore.getState().setSession({
      user: tokens.user,
      accessToken: tokens.access_token,
      sessionId: tokens.session_id,
    });
  },
  onSessionExpired: async () => {
    await clearRefreshToken();
    await clearOfflineCache();
    useAuthStore.getState().clearSession(true);
  },
});

export const ALLOWED_STAFF_APP_ROLES = new Set(["owner", "admin", "accountant", "receptionist", "teacher"]);

export function getDashboardRouteForRole(roleCode: string): string {
  switch (roleCode) {
    case "owner":
    case "admin":
    case "accountant":
    case "receptionist":
      return "/(admin)";
    case "teacher":
      return "/(teacher)";
    default:
      return "/(auth)/login";
  }
}
