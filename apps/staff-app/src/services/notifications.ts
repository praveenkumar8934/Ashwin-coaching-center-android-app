import { useEffect } from "react";
import { Platform } from "react-native";
import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import type { QueryClient } from "@tanstack/react-query";
import { API_BASE_URL, api } from "@/services/api";
import { getOrCreateDeviceId } from "@/services/storage/secure-store";
import { useAuthStore } from "@/store/authStore";

const isExpoGoAndroid = Platform.OS === "android" && isRunningInExpoGo();
let oneSignalInitialized = false;

function syncOneSignalUser(userId: string): void {
  if (isRunningInExpoGo()) return;
  const appId =
    process.env.EXPO_PUBLIC_ONESIGNAL_APP_ID ??
    (Constants.expoConfig?.extra?.oneSignalAppId as string | undefined) ??
    "";
  if (!appId) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { OneSignal } = require("react-native-onesignal") as typeof import("react-native-onesignal");
    if (!oneSignalInitialized) {
      OneSignal.initialize(appId);
      void OneSignal.Notifications.requestPermission(true);
      oneSignalInitialized = true;
    }
    OneSignal.login(userId);
  } catch {
    // Native OneSignal module not present in this build
  }
}

export async function registerDeviceForPushNotifications(): Promise<void> {
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Ashwin Coaching Center Staff Alerts",
        importance: Notifications.AndroidImportance.MAX,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        enableVibrate: true,
        enableLights: true,
        showBadge: true,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#173B68",
      });
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted" || isExpoGoAndroid) return;

    const projectId =
      (Constants.expoConfig?.extra?.eas?.projectId as string | undefined) ??
      Constants.easConfig?.projectId;

    const tokenResp = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const deviceId = await getOrCreateDeviceId();
    await api.registerDeviceToken({
      device_token: tokenResp.data,
      platform: Platform.OS === "ios" ? "ios" : "android",
      device_name: Constants.deviceName ?? "Android Device",
      device_id: deviceId,
      token_type: "expo",
    });
  } catch {
    // Expo Go on SDK 53+ may omit remote push tokens; WebSocket real-time alerts remain active
  }
}

export function navigateFromNotification(
  item: {
    entity_type?: string | null;
    entity_id?: string | null;
    category?: string | null;
    student_id?: string | null;
  },
  roleCode?: string
): void {
  const type = (item.entity_type || item.category || "").toLowerCase();
  const isTeacher = roleCode === "teacher";

  if (type.includes("homework") || type.includes("assignment")) {
    router.push("/staff-tools/homework" as never);
    return;
  }
  if (type.includes("material")) {
    router.push("/staff-tools/materials" as never);
    return;
  }
  if (type.includes("exam") || type.includes("result")) {
    router.push("/staff-tools/exams" as never);
    return;
  }
  if (type.includes("doubt")) {
    router.push("/staff-tools/doubts" as never);
    return;
  }
  if (type.includes("leave")) {
    router.push((isTeacher ? "/(teacher)/leave" : "/(admin)/leaves") as never);
    return;
  }
  if ((type.includes("enquiry") || type.includes("teacher_request")) && !isTeacher) {
    router.push("/(admin)/enquiries" as never);
    return;
  }
  if (type.includes("fee") || type.includes("invoice") || type.includes("payment")) {
    if (item.student_id && !isTeacher) {
      router.push(`/fees/student/${item.student_id}` as never);
    } else if (!isTeacher) {
      router.push("/(admin)/fees" as never);
    } else {
      router.push("/notifications" as never);
    }
    return;
  }
  router.push("/notifications" as never);
}

export function useRealtimeNotifications(queryClient: QueryClient): void {
  const accessToken = useAuthStore((s) => s.accessToken);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    if (!accessToken || !userId) return;

    void registerDeviceForPushNotifications();
    syncOneSignalUser(userId);

    let tokenSub: Notifications.EventSubscription | null = null;
    if (!isExpoGoAndroid) {
      try {
        tokenSub = Notifications.addPushTokenListener(() => {
          void registerDeviceForPushNotifications();
        });
      } catch {
        // Ignore when running inside Expo Go
      }
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;

    const connect = () => {
      if (stopped) return;
      const wsBase = API_BASE_URL.replace(/^http/i, "ws").replace(/\/+$/, "");
      const url = `${wsBase}/api/v1/notifications/ws?token=${encodeURIComponent(accessToken)}`;
      try {
        ws = new WebSocket(url);
        ws.onopen = () => {
          pingTimer = setInterval(() => {
            if (ws?.readyState === WebSocket.OPEN) ws.send("ping");
          }, 25_000);
        };
        ws.onmessage = (event) => {
          try {
            if (event.data === "pong") return;
            const msg = JSON.parse(String(event.data)) as {
              type?: string;
              unread_count?: number;
              notification?: {
                title?: string;
                body?: string;
                category?: string;
                entity_type?: string | null;
                entity_id?: string | null;
                student_id?: string | null;
              };
            };
            if (typeof msg.unread_count === "number") {
              queryClient.setQueryData(["unread-count"], { unread_count: msg.unread_count });
            }
            if (msg.type === "notification.new" && msg.notification?.title) {
              if (msg.notification.entity_type === "teacher_approved") {
                void api.refreshSession().then(() => queryClient.invalidateQueries());
              }
              if (
                msg.notification.entity_type === "enquiry" ||
                msg.notification.entity_type === "teacher_request"
              ) {
                void queryClient.invalidateQueries({ queryKey: ["enquiries"] });
                void queryClient.invalidateQueries({ queryKey: ["teacher-requests"] });
                void queryClient.invalidateQueries({ queryKey: ["dashboard", "admin"] });
              }
              void Notifications.scheduleNotificationAsync({
                content: {
                  title: msg.notification.title,
                  body: msg.notification.body ?? "",
                  sound: "default",
                  data: {
                    category: msg.notification.category,
                    entity_type: msg.notification.entity_type,
                    entity_id: msg.notification.entity_id,
                    student_id: msg.notification.student_id,
                  },
                },
                trigger: null,
              });
            }
            if (msg.type === "notification.new" || msg.type === "notification.unread_count") {
              void queryClient.invalidateQueries({ queryKey: ["notifications"] });
              void queryClient.invalidateQueries({ queryKey: ["unread-count"] });
            }
          } catch {
            // Ignore malformed socket frames
          }
        };
        ws.onclose = () => {
          if (pingTimer) clearInterval(pingTimer);
          if (!stopped) {
            reconnectTimer = setTimeout(connect, 4000);
          }
        };
        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        if (!stopped) {
          reconnectTimer = setTimeout(connect, 5000);
        }
      }
    };

    connect();

    return () => {
      stopped = true;
      tokenSub?.remove();
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [accessToken, userId, queryClient]);
}
