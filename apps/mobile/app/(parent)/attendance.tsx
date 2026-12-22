import React from "react";
import { RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck } from "lucide-react-native";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { readCache, writeCache } from "@/services/storage/sqlite";
import { Badge, Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
import { colors, spacing } from "@/theme/tokens";

export default function ParentChildAttendanceScreen() {
  const user = useAuthStore((s) => s.user);
  const activeChildId = useAuthStore((s) => s.activeChildId) ?? user?.linked_children?.[0]?.id;

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["student-attendance", activeChildId],
    enabled: Boolean(activeChildId),
    queryFn: async () => {
      try {
        const fresh = await api.getStudentAttendance(activeChildId!);
        await writeCache(`att_${activeChildId}`, fresh);
        return fresh;
      } catch (e) {
        const cached = await readCache<Awaited<ReturnType<typeof api.getStudentAttendance>>>(`att_${activeChildId}`);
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
        <Text style={styles.title}>{data ? `${data.full_name}'s Attendance` : "Child Attendance"}</Text>
        <Text style={styles.sub}>Live daily attendance & absent history</Text>

        {!activeChildId ? (
          <EmptyState title="No child selected" subtitle="Link a child account via Ashwin Coaching Center." />
        ) : isLoading ? (
          <SkeletonBox height={120} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <View style={{ flexDirection: "row" }}>
              <KpiTile
                label="Attendance Rate"
                value={`${data.attendance_pct}%`}
                hint={`${data.records.length} recorded days`}
                icon={<CalendarCheck size={16} color={colors.success} />}
                tone={data.attendance_pct >= 75 ? "green" : "amber"}
              />
            </View>
            <Card>
              {data.records.length === 0 ? (
                <EmptyState title="No records yet" subtitle="Attendance logs appear once marked." />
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
