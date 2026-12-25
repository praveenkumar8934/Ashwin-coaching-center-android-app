import React from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Award, BookOpen, CalendarCheck, CreditCard } from "lucide-react-native";
import { formatINR } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/hooks/useT";
import { Badge, Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
import { NotificationBell } from "@/components/NotificationBell";
import { colors, radii, spacing } from "@/theme/tokens";

export default function ParentDashboardScreen() {
  const t = useT();
  const activeChildId = useAuthStore((s) => s.activeChildId);
  const setActiveChildId = useAuthStore((s) => s.setActiveChildId);

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["dashboard", "parent", activeChildId],
    queryFn: () => api.getParentDashboard(activeChildId ?? undefined),
  });

  const child = data?.selected_child;

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={colors.primary} />}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Text style={styles.greeting}>Parent Portal</Text>
            <Text style={styles.sub}>{t("switchChild")} to view attendance, fees & results</Text>
          </View>
          <NotificationBell />
        </View>

        {isLoading ? (
          <>
            <SkeletonBox height={60} />
            <SkeletonBox height={100} />
          </>
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data && data.children.length === 0 ? (
          <EmptyState title="No children linked" subtitle="Contact Ashwin Coaching Center to link your child's account." />
        ) : data && child ? (
          <>
            {/* Multi-Child Switcher */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.switcherRow}>
              {data.children.map((c) => {
                const selected = c.id === child.student_id;
                return (
                  <TouchableOpacity
                    key={c.id}
                    onPress={() => setActiveChildId(c.id)}
                    style={[styles.childPill, selected && styles.childPillActive]}
                  >
                    <Text style={[styles.childName, selected && styles.childNameActive]}>{c.full_name}</Text>
                    <Text style={[styles.childGrade, selected && { color: "rgba(255,255,255,0.8)" }]}>
                      {c.grade_name} · {c.admission_number}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.grid}>
              <KpiTile label={t("attendancePct")} value={`${child.attendance_pct}%`} icon={<CalendarCheck size={16} color={colors.success} />} tone="green" />
              <KpiTile label={t("pendingHomework")} value={String(child.pending_homework_count)} icon={<BookOpen size={16} color={colors.accent} />} tone="amber" />
            </View>
            <View style={styles.grid}>
              <KpiTile label={t("upcomingExams")} value={String(child.upcoming_exams_count)} icon={<Award size={16} color={colors.secondary} />} tone="blue" />
              <TouchableOpacity style={{ flex: 1 }} activeOpacity={0.82} onPress={() => router.push(`/fees/student/${child.student_id}`)}>
                <KpiTile label={t("pendingFees")} value={formatINR(child.pending_fee_paise)} hint={child.pending_fee_paise > 0 ? "Tap to pay via UPI" : "Tap for receipts"} icon={<CreditCard size={16} color={child.pending_fee_paise > 0 ? colors.error : colors.success} />} tone={child.pending_fee_paise > 0 ? "red" : "green"} />
              </TouchableOpacity>
            </View>

            <Text style={styles.sectionTitle}>{t("recentResults")}</Text>
            <Card>
              {child.recent_results.length === 0 ? (
                <EmptyState title="No published results yet" subtitle="Published exam scores will appear here." />
              ) : (
                child.recent_results.map((r, idx) => (
                  <View key={`${r.exam_title}-${r.subject_name}`} style={[styles.row, idx > 0 && styles.rowBorder]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{r.exam_title}</Text>
                      <Text style={styles.rowSub}>{r.subject_name}</Text>
                    </View>
                    <Badge label={r.is_absent ? "Absent" : `${r.marks_obtained}/${r.max_marks}`} tone={r.is_absent ? "red" : "green"} />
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
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 32 },
  greeting: { fontSize: 20, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 13, color: colors.textSecondary },
  switcherRow: { gap: 10, paddingVertical: 4 },
  childPill: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  childPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  childName: { fontSize: 14, fontWeight: "800", color: colors.textPrimary },
  childNameActive: { color: colors.white },
  childGrade: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  grid: { flexDirection: "row", gap: spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.textPrimary, marginTop: 6 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
});
