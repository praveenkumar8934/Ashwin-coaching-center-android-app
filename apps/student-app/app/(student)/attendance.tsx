import React from "react";
import { RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck } from "lucide-react-native";
import { api } from "@/services/api";
import { readCache, writeCache } from "@/services/storage/sqlite";
import { Badge, Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
import { colors, spacing } from "@/theme/tokens";

export default function StudentAttendanceScreen() {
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
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={colors.primary} />}
      >
        <Text style={styles.title}>My Attendance</Text>
        <Text style={styles.sub}>Daily & batch attendance record</Text>

        {isLoading ? (
          <SkeletonBox height={120} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <View style={{ flexDirection: "row" }}>
              <KpiTile
                label="Overall Attendance"
                value={`${data.attendance_pct}%`}
                hint={`${data.records.length} recorded days`}
                icon={<CalendarCheck size={16} color={colors.success} />}
                tone={data.attendance_pct >= 75 ? "green" : "amber"}
              />
            </View>

            <Card>
              {data.records.length === 0 ? (
                <EmptyState title="No attendance records" subtitle="Your attendance log will appear here." />
              ) : (
                data.records.map((rec, idx) => (
                  <View key={rec.id} style={[styles.row, idx > 0 && styles.rowBorder]}>
                    <Text style={styles.dateText}>{rec.attendance_date}</Text>
                    <Badge
                      label={rec.status.toUpperCase()}
                      tone={rec.status === "present" ? "green" : rec.status === "absent" ? "red" : "amber"}
                    />
                  </View>
                ))
              )}
            </Card>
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
