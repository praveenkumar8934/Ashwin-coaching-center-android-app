import * as SecureStore from "expo-secure-store";

const KEYS = {
  refreshToken: "acc_refresh_token",
  deviceId: "acc_device_id",
  pushToken: "acc_push_token",
  onboardingDone: "acc_onboarding_done",
  locale: "acc_locale",
  themeMode: "acc_theme_mode",
  biometricLock: "acc_biometric_lock",
} as const;

export async function saveRefreshToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS.refreshToken, token);
}

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.refreshToken);
}

export async function clearRefreshToken(): Promise<void> {
  await SecureStore.deleteItemAsync(KEYS.refreshToken);
}

export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEYS.deviceId);
  if (existing) return existing;
  const generated = `mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  await SecureStore.setItemAsync(KEYS.deviceId, generated);
  return generated;
}

export async function savePushToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS.pushToken, token);
}

export async function getSavedPushToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.pushToken);
}

export async function clearPushToken(): Promise<void> {
  await SecureStore.deleteItemAsync(KEYS.pushToken);
}

export async function hasSeenOnboarding(): Promise<boolean> {
  return (await SecureStore.getItemAsync(KEYS.onboardingDone)) === "true";
}

export async function markOnboardingDone(): Promise<void> {
  await SecureStore.setItemAsync(KEYS.onboardingDone, "true");
}

export async function saveLocale(locale: "en" | "hi"): Promise<void> {
  await SecureStore.setItemAsync(KEYS.locale, locale);
}

export async function getSavedLocale(): Promise<"en" | "hi"> {
  const v = await SecureStore.getItemAsync(KEYS.locale);
  return v === "hi" ? "hi" : "en";
}

export async function saveThemeMode(mode: "light" | "dark"): Promise<void> {
  await SecureStore.setItemAsync(KEYS.themeMode, mode);
}

export async function getSavedThemeMode(): Promise<"light" | "dark"> {
  const v = await SecureStore.getItemAsync(KEYS.themeMode);
  return v === "dark" ? "dark" : "light";
}

export async function getBiometricLockEnabled(): Promise<boolean> {
  return (await SecureStore.getItemAsync(KEYS.biometricLock)) === "true";
}

export async function setBiometricLockEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(KEYS.biometricLock, enabled ? "true" : "false");
}
