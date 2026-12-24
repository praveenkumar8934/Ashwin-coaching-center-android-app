import React from "react";
import { RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Award, BookOpen, CalendarCheck, CreditCard, Megaphone } from "lucide-react-native";
import { formatINR, formatTimeShort } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useT } from "@/hooks/useT";
import { Badge, Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
import { colors, spacing } from "@/theme/tokens";

export default function StudentDashboardScreen() {
  const t = useT();
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["dashboard", "student"],
    queryFn: api.getStudentDashboard,
  });

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={colors.primary} />}
      >
        <Text style={styles.greeting}>{data ? `Hi, ${data.full_name.split(" ")[0]}` : t("welcome")}</Text>
        <Text style={styles.sub}>{data ? `${data.batch_name} · ${data.admission_number}` : "Student Portal"}</Text>

        {isLoading ? (
          <>
            <SkeletonBox height={96} />
            <SkeletonBox height={140} />
          </>
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <View style={styles.grid}>
              <KpiTile label={t("attendancePct")} value={`${data.attendance_pct}%`} icon={<CalendarCheck size={16} color={colors.success} />} tone="green" />
              <KpiTile label={t("pendingHomework")} value={String(data.pending_homework_count)} icon={<BookOpen size={16} color={colors.accent} />} tone="amber" />
            </View>
            <View style={styles.grid}>
              <KpiTile label={t("upcomingExams")} value={String(data.upcoming_exams_count)} icon={<Award size={16} color={colors.secondary} />} tone="blue" />
              <TouchableOpacity style={{ flex: 1 }} activeOpacity={0.82} onPress={() => router.push(`/fees/student/${data.student_id}`)}>
                <KpiTile label={t("pendingFees")} value={formatINR(data.pending_fee_paise)} hint="Tap to pay / receipts" icon={<CreditCard size={16} color={data.pending_fee_paise > 0 ? colors.error : colors.success} />} tone={data.pending_fee_paise > 0 ? "red" : "green"} />
              </TouchableOpacity>
            </View>

            <Text style={styles.sectionTitle}>{t("todaySchedule")}</Text>
            <Card>
              {data.today_schedule.length === 0 ? (
                <EmptyState title="No classes scheduled today" subtitle="Check back tomorrow for your timetable." />
              ) : (
                data.today_schedule.map((slot, idx) => (
                  <View key={slot.id} style={[styles.row, idx > 0 && styles.rowBorder]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{slot.subject_name}</Text>
                      <Text style={styles.rowSub}>{slot.teacher_name} · {slot.room_name}</Text>
                    </View>
                    <Badge label={formatTimeShort(slot.start_time)} tone="blue" />
                  </View>
                ))
              )}
            </Card>

            <Text style={styles.sectionTitle}>{t("recentResults")}</Text>
            <Card>
              {data.recent_results.length === 0 ? (
                <EmptyState title="No published results yet" subtitle="Scores appear here once exams are published." />
              ) : (
                data.recent_results.map((r, idx) => (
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

            {data.latest_announcements.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>{t("announcements")}</Text>
                <Card>
                  {data.latest_announcements.map((a, idx) => (
                    <View key={a.id} style={[styles.row, idx > 0 && styles.rowBorder]}>
                      <Megaphone size={16} color={colors.primary} style={{ marginRight: 10 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{a.title}</Text>
                        <Text style={styles.rowSub} numberOfLines={2}>{a.body}</Text>
                      </View>
                    </View>
                  ))}
                </Card>
              </>
            ) : null}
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
  sub: { fontSize: 13, color: colors.textSecondary, marginBottom: 4 },
  grid: { flexDirection: "row", gap: spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.textPrimary, marginTop: 6 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
});
