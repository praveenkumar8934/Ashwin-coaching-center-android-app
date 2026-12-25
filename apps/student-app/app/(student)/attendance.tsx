import React from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarCheck } from "lucide-react-native";
import { api } from "@/services/api";
import { readCache, writeCache } from "@/services/storage/sqlite";
import { AttendanceCalendar } from "@/components/AttendanceCalendar";
import { Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, spacing } from "@/theme/tokens";

export default function StudentAttendanceScreen() {
  const palette = useThemeColors();
  const { data: dash } = useQuery({
    queryKey: ["dashboard", "student"],
    queryFn: api.getStudentDashboard,
  });

  const studentId = dash?.student_id;

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["student-attendance", studentId],
    enabled: Boolean(studentId),
    queryFn: async () => {
      try {
        const fresh = await api.getStudentAttendance(studentId!);
        await writeCache(`att_${studentId}`, fresh);
        return fresh;
      } catch (e) {
        const cached = await readCache<Awaited<ReturnType<typeof api.getStudentAttendance>>>(`att_${studentId}`);
        if (cached) return cached.data;
        throw e;
      }
    },
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        <Text style={[styles.title, { color: palette.textPrimary }]}>My Attendance</Text>
        <Text style={[styles.sub, { color: palette.textSecondary }]}>Daily & batch attendance record</Text>

        {isLoading ? (
          <SkeletonBox height={120} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            {data.attendance_pct < 75 ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.errorLight, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#FCA5A5" }}>
                <AlertTriangle size={16} color={colors.error} />
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#991B1B", flex: 1 }}>
                  Attendance Shortage Alert: {data.attendance_pct}% is below the 75% minimum requirement.
                </Text>
              </View>
            ) : null}

            <View style={{ flexDirection: "row" }}>
              <KpiTile
                label="Overall Attendance"
                value={`${data.attendance_pct}%`}
                hint={`${data.records.length} recorded days`}
                icon={<CalendarCheck size={16} color={colors.success} />}
                tone={data.attendance_pct >= 75 ? "green" : "amber"}
              />
            </View>

            <AttendanceCalendar records={data.records} />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 13, color: colors.textSecondary },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  dateText: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
});
