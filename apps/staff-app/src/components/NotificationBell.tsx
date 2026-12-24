import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react-native";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { colors, radii } from "@/theme/tokens";

export function NotificationBell() {
  const user = useAuthStore((s) => s.user);
  const { data } = useQuery({
    queryKey: ["unread-count"],
    queryFn: api.getUnreadNotificationCount,
    enabled: Boolean(user),
    refetchInterval: 60_000,
  });

  const count = data?.unread_count ?? 0;

  return (
    <TouchableOpacity
      style={styles.btn}
      onPress={() => router.push("/notifications")}
      accessibilityLabel={`Notifications${count > 0 ? `, ${count} unread` : ""}`}
      activeOpacity={0.75}
    >
      <Bell size={20} color={colors.primary} />
      {count > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{count > 99 ? "99+" : count}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.error,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  badgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: "800",
  },
});
