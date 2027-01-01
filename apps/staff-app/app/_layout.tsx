import React, { useEffect, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import * as LocalAuthentication from "expo-local-authentication";
import { api } from "@/services/api";
import { navigateFromNotification, useRealtimeNotifications } from "@/services/notifications";
import { useAutoOtaUpdates } from "@/services/updates";
import { getBiometricLockEnabled, getRefreshToken, getSavedLocale, getSavedThemeMode } from "@/services/storage/secure-store";
import { useAuthStore } from "@/store/authStore";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 90_000,
      gcTime: 15 * 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

export default function RootLayout() {
  const setHydrated = useAuthStore((s) => s.setHydrated);
  const setLocale = useAuthStore((s) => s.setLocale);
  const setThemeMode = useAuthStore((s) => s.setThemeMode);
  const themeMode = useAuthStore((s) => s.themeMode);
  const user = useAuthStore((s) => s.user);
  const [locked, setLocked] = useState(false);
  useRealtimeNotifications(queryClient);
  useAutoOtaUpdates();

  const promptBiometricUnlock = async () => {
    try {
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: "Unlock Ashwin Coaching Staff",
      });
      if (res.success) setLocked(false);
    } catch {
      // Fail closed: keep the lock screen active so authentication cannot be bypassed on error.
    }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [savedLocale, savedTheme, refresh, bioOn] = await Promise.all([
          getSavedLocale(),
          getSavedThemeMode(),
          getRefreshToken(),
          getBiometricLockEnabled(),
        ]);
        if (mounted) {
          setLocale(savedLocale);
          setThemeMode(savedTheme);
          if (refresh && bioOn) {
            setLocked(true);
          }
        }

        if (refresh) {
          await api.refreshSession();
          if (mounted && bioOn) {
            void promptBiometricUnlock();
          }
        }
      } catch {
        // Silent — user stays unauthenticated
      } finally {
        if (mounted) setHydrated(true);
      }
    })();

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as {
        entity_type?: string | null;
        entity_id?: string | null;
        category?: string | null;
        student_id?: string | null;
      };
      const roleCode = useAuthStore.getState().user?.role_code;
      navigateFromNotification(data ?? {}, roleCode);
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, [setHydrated, setLocale]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style={themeMode === "dark" ? "light" : "dark"} />
          {locked && user ? (
            <View style={{ flex: 1, backgroundColor: "#0B1F3A", alignItems: "center", justifyContent: "center", padding: 28, gap: 14 }}>
              <Text style={{ fontSize: 22, fontWeight: "900", color: "#FFFFFF" }}>Ashwin Coaching Staff</Text>
              <Text style={{ fontSize: 13.5, color: "rgba(255,255,255,0.75)", textAlign: "center" }}>
                App Lock is enabled. Verify your fingerprint or PIN to continue.
              </Text>
              <TouchableOpacity
                onPress={() => { void promptBiometricUnlock(); }}
                style={{ marginTop: 8, backgroundColor: "#2563EB", paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 }}
              >
                <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "800" }}>Unlock App</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <Stack screenOptions={{ headerShown: false }} />
          )}
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
