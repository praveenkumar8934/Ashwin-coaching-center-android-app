import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useThemeColors } from "@/hooks/useThemeColors";
import { PrimaryButton } from "@/components/ui/Primitives";

export default function FeesRedirectScreen() {
  const palette = useThemeColors();
  const user = useAuthStore((s) => s.user);
  const activeChildId = useAuthStore((s) => s.activeChildId);

  const isParent = user?.role_code === "parent";
  const { data: studentDash, isLoading: sLoading } = useQuery({
    queryKey: ["dashboard", "student"],
    queryFn: api.getStudentDashboard,
    enabled: Boolean(user) && !isParent,
  });

  const targetStudentId = isParent
    ? activeChildId ?? user?.linked_children?.[0]?.id
    : studentDash?.student_id;

  useEffect(() => {
    if (targetStudentId) {
      router.replace(`/fees/student/${targetStudentId}`);
    }
  }, [targetStudentId]);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.center}>
        {sLoading ? (
          <>
            <ActivityIndicator size="large" color={palette.primary} />
            <Text style={[styles.text, { color: palette.textSecondary }]}>Loading fee ledger...</Text>
          </>
        ) : !targetStudentId ? (
          <>
            <Text style={[styles.text, { color: palette.textPrimary }]}>No student profile linked yet.</Text>
            <PrimaryButton title="Go Back" onPress={() => router.back()} />
          </>
        ) : (
          <ActivityIndicator size="large" color={palette.primary} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  text: { fontSize: 15, fontWeight: "700" },
});
