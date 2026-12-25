import React, { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import { api } from "@/services/api";
import { navigateFromNotification, useRealtimeNotifications } from "@/services/notifications";
import { useAutoOtaUpdates } from "@/services/updates";
import { getRefreshToken, getSavedLocale, getSavedThemeMode } from "@/services/storage/secure-store";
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
  useRealtimeNotifications(queryClient);
  useAutoOtaUpdates();

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [savedLocale, savedTheme, refresh] = await Promise.all([
          getSavedLocale(),
          getSavedThemeMode(),
          getRefreshToken(),
        ]);
        if (mounted) {
          setLocale(savedLocale);
          setThemeMode(savedTheme);
        }

        if (refresh) {
          await api.refreshSession();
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
          <Stack
            screenOptions={{
              headerShown: false,
              animation: "slide_from_right",
              animationDuration: 240,
              gestureEnabled: true,
            }}
          />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
