import React from "react";
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BellRing } from "lucide-react-native";
import type { NotificationPreferences } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { Card, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

const PREF_ROWS: Array<{ key: keyof NotificationPreferences; label: string; sub: string }> = [
  { key: "push_enabled", label: "Push Notifications", sub: "Receive mobile push alerts even when app is closed" },
  { key: "homework_enabled", label: "Homework & Submissions", sub: "Student submissions and homework updates" },
  { key: "assignment_enabled", label: "Assignments & Doubts", sub: "New student questions and assignment activity" },
  { key: "announcement_enabled", label: "Management Announcements", sub: "Institute notices, holidays & staff circulars" },
  { key: "exam_enabled", label: "Exam Schedules", sub: "Test schedules and timetable updates" },
  { key: "result_enabled", label: "Results & Publishing", sub: "Exam result publishing updates" },
  { key: "fee_enabled", label: "Fee & Collection Alerts", sub: "Invoices and fee payment alerts" },
  { key: "timetable_enabled", label: "Timetable & Class Updates", sub: "Batch changes and class cancellations" },
];

export default function NotificationPreferencesScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["notification-preferences"],
    queryFn: api.getNotificationPreferences,
  });

  const mut = useMutation({
    mutationFn: api.updateNotificationPreferences,
    onSuccess: (updated) => {
      qc.setQueryData(["notification-preferences"], updated);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const toggle = (key: keyof NotificationPreferences) => {
    if (!data) return;
    mut.mutate({ ...data, [key]: !data[key] });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <ArrowLeft size={18} color={palette.primary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Notification Preferences</Text>
            <Text style={[styles.sub, { color: palette.textMuted }]}>Emergency alerts always bypass mute</Text>
          </View>
          <BellRing size={20} color={palette.primary} />
        </View>

        {isLoading ? (
          <SkeletonBox height={280} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <Card style={{ paddingVertical: 4 }}>
            {PREF_ROWS.map((row, idx) => (
              <View key={row.key} style={[styles.row, idx > 0 && [styles.border, { borderTopColor: palette.border }]]}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{row.label}</Text>
                  <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{row.sub}</Text>
                </View>
                <Switch
                  value={data[row.key]}
                  onValueChange={() => toggle(row.key)}
                  trackColor={{ false: palette.border, true: palette.secondary }}
                  thumbColor={colors.white}
                />
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 36 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: radii.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800", color: colors.primary },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
  border: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
});
