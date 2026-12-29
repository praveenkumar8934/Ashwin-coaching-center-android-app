import React from "react";
import { Alert, RefreshControl, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, BookOpen, CalendarCheck, CreditCard, Share2 } from "lucide-react-native";
import { formatINR } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/hooks/useT";
import { useThemeColors } from "@/hooks/useThemeColors";
import { Badge, Card, EmptyState, ErrorState, KpiTile, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { NotificationBell } from "@/components/NotificationBell";
import { colors, radii, spacing } from "@/theme/tokens";

export default function ParentDashboardScreen() {
  const t = useT();
  const palette = useThemeColors();
  const activeChildId = useAuthStore((s) => s.activeChildId);
  const setActiveChildId = useAuthStore((s) => s.setActiveChildId);

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["dashboard", "parent", activeChildId],
    queryFn: () => api.getParentDashboard(activeChildId ?? undefined),
  });

  const child = data?.selected_child;

  const qc = useQueryClient();
  const { data: weeklyReport } = useQuery({
    queryKey: ["parent-weekly-report", child?.student_id],
    enabled: Boolean(child?.student_id),
    queryFn: () => api.getParentWeeklyReport(child!.student_id),
  });

  const { data: ptmSlots } = useQuery({
    queryKey: ["ptm-slots"],
    queryFn: api.listPtmSlots,
  });

  const bookPtmMut = useMutation({
    mutationFn: (slotId: string) => api.bookPtmSlot(slotId, child!.student_id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ptm-slots"] });
      Alert.alert("PTM Booked!", "Your Parent-Teacher Meeting slot is confirmed.");
    },
    onError: (e) => Alert.alert("Could Not Book", (e as Error).message),
  });

  const shareWeeklyReport = async () => {
    if (!weeklyReport) return;
    await Share.share({
      message:
        `Ashwin Coaching Center — Weekly Progress Report\n` +
        `Student: ${weeklyReport.student_name} (${weeklyReport.batch_name})\n` +
        `Week: ${weeklyReport.week_range}\n` +
        `Attendance: ${weeklyReport.weekly_attendance_pct}% (${weeklyReport.weekly_present_days}/${weeklyReport.weekly_total_days} days)\n` +
        `Homework: ${weeklyReport.homework_completed}/${weeklyReport.homework_total} completed\n` +
        (weeklyReport.latest_exam_title ? `Latest Exam: ${weeklyReport.latest_exam_title} (${weeklyReport.latest_exam_score})\n` : "") +
        `Pending Fees: ${formatINR(weeklyReport.pending_fee_paise)}`,
    });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Text style={[styles.greeting, { color: palette.textPrimary }]}>Parent Portal</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>{t("switchChild")} to view attendance, fees & results</Text>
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
                    style={[
                      styles.childPill,
                      { backgroundColor: palette.surface, borderColor: palette.border },
                      selected && { backgroundColor: palette.primary, borderColor: palette.primary },
                    ]}
                  >
                    <Text style={[styles.childName, { color: palette.textPrimary }, selected && styles.childNameActive]}>{c.full_name}</Text>
                    <Text style={[styles.childGrade, { color: palette.textSecondary }, selected && { color: "rgba(255,255,255,0.8)" }]}>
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

            {weeklyReport ? (
              <Card style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <View>
                    <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Weekly Progress Digest</Text>
                    <Text style={{ fontSize: 11.5, color: palette.textMuted }}>{weeklyReport.week_range}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => { void shareWeeklyReport(); }}
                    style={[styles.shareBtn, { backgroundColor: palette.primaryLight }]}
                  >
                    <Share2 size={14} color={palette.primary} />
                    <Text style={{ fontSize: 11.5, fontWeight: "700", color: palette.primary }}>Share</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.digestRow}>
                  <View style={[styles.digestBox, { backgroundColor: palette.surfaceAlt }]}>
                    <Text style={[styles.digestVal, { color: colors.success }]}>{weeklyReport.weekly_attendance_pct}%</Text>
                    <Text style={[styles.digestLbl, { color: palette.textSecondary }]}>7-Day Attendance</Text>
                  </View>
                  <View style={[styles.digestBox, { backgroundColor: palette.surfaceAlt }]}>
                    <Text style={[styles.digestVal, { color: palette.primary }]}>{weeklyReport.homework_completed}/{weeklyReport.homework_total}</Text>
                    <Text style={[styles.digestLbl, { color: palette.textSecondary }]}>Homework Done</Text>
                  </View>
                </View>
                {weeklyReport.latest_exam_title ? (
                  <Text style={{ fontSize: 12.5, color: palette.textSecondary }}>
                    Latest Exam: <Text style={{ fontWeight: "800", color: palette.textPrimary }}>{weeklyReport.latest_exam_title} ({weeklyReport.latest_exam_score})</Text>
                  </Text>
                ) : null}
              </Card>
            ) : null}

            {ptmSlots && ptmSlots.length > 0 ? (
              <>
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>PTM Slot Booking</Text>
                <Card style={{ gap: 8 }}>
                  {ptmSlots.slice(0, 5).map((slot, idx) => (
                    <View key={slot.id} style={[styles.row, idx > 0 && [styles.rowBorder, { borderTopColor: palette.border }]]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{slot.title} · {slot.teacher_name}</Text>
                        <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{slot.ptm_date} · {slot.time_slot}</Text>
                      </View>
                      {slot.booked_by_me ? (
                        <Badge label="BOOKED BY YOU" tone="green" />
                      ) : slot.status === "booked" ? (
                        <Badge label="TAKEN" tone="red" />
                      ) : (
                        <PrimaryButton
                          title="Book"
                          loading={bookPtmMut.isPending}
                          onPress={() => bookPtmMut.mutate(slot.id)}
                          style={{ height: 36, paddingHorizontal: 14 }}
                        />
                      )}
                    </View>
                  ))}
                </Card>
              </>
            ) : null}

            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>{t("recentResults")}</Text>
            <Card>
              {child.recent_results.length === 0 ? (
                <EmptyState title="No published results yet" subtitle="Published exam scores will appear here." />
              ) : (
                child.recent_results.map((r, idx) => (
                  <View key={`${r.exam_title}-${r.subject_name}`} style={[styles.row, idx > 0 && [styles.rowBorder, { borderTopColor: palette.border }]]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{r.exam_title}</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{r.subject_name}</Text>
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
  childName: { fontSize: 14, fontWeight: "800" },
  childNameActive: { color: colors.white },
  childGrade: { fontSize: 11.5, marginTop: 2 },
  grid: { flexDirection: "row", gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: "800" },
  shareBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full },
  digestRow: { flexDirection: "row", gap: 10 },
  digestBox: { flex: 1, padding: 12, borderRadius: radii.md, alignItems: "center", gap: 2 },
  digestVal: { fontSize: 18, fontWeight: "900" },
  digestLbl: { fontSize: 11.5, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1 },
  rowTitle: { fontSize: 14, fontWeight: "700" },
  rowSub: { fontSize: 12, marginTop: 2 },
});
