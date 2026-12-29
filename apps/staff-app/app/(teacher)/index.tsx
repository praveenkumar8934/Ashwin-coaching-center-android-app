import React from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Award, BookOpen, CheckSquare, ChevronRight, Clock, FileCheck, FileText, HelpCircle, Layers } from "lucide-react-native";
import { formatTimeShort } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { listPendingAttendanceDrafts } from "@/services/storage/sqlite";
import { useT } from "@/hooks/useT";
import { useThemeColors } from "@/hooks/useThemeColors";
import { Badge, Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
import { NotificationBell } from "@/components/NotificationBell";
import { colors, radii, spacing } from "@/theme/tokens";

export default function TeacherDashboardScreen() {
  const t = useT();
  const palette = useThemeColors();
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["dashboard", "teacher"],
    queryFn: api.getTeacherDashboard,
  });
  const { data: atRisk } = useQuery({
    queryKey: ["at-risk-students"],
    queryFn: api.getAtRiskStudents,
  });
  const { data: events } = useQuery({
    queryKey: ["upcoming-events"],
    queryFn: api.listEvents,
  });
  const nextEvent = (events ?? []).find((e) => e.event_date >= new Date().toISOString().slice(0, 10));

  const { data: drafts } = useQuery({
    queryKey: ["pending-attendance-drafts"],
    queryFn: listPendingAttendanceDrafts,
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        <View style={styles.header}>
          <View>
            <Text style={[styles.greeting, { color: palette.textPrimary }]}>{data ? data.teacher_name : t("welcome")}</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>{data ? `${data.employee_code} · Assigned Batches Only` : "Faculty Portal"}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {drafts && drafts.length > 0 ? (
              <TouchableOpacity style={styles.syncChip} onPress={() => router.push("/(teacher)/attendance")}>
                <Text style={styles.syncChipText}>{drafts.length} Pending Sync</Text>
              </TouchableOpacity>
            ) : null}
            <NotificationBell />
          </View>
        </View>

        {isLoading ? (
          <>
            <SkeletonBox height={96} />
            <SkeletonBox height={160} />
          </>
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <View style={styles.grid}>
              <KpiTile label={t("assignedBatches")} value={String(data.assigned_batches.length)} icon={<Layers size={16} color={colors.primary} />} tone="navy" />
              <KpiTile label={t("pendingReviews")} value={String(data.pending_homework_reviews)} icon={<FileCheck size={16} color={colors.accent} />} tone="amber" />
            </View>

            <Text style={styles.sectionTitle}>Quick Teaching Tools</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickStrip}>
              {[
                { label: "Homework", href: "/staff-tools/homework", icon: FileText, bg: colors.primaryLight, fg: colors.primary },
                { label: "Exams & Marks", href: "/staff-tools/exams", icon: Award, bg: colors.accentLight, fg: "#92400E" },
                { label: "Doubts", href: "/staff-tools/doubts", icon: HelpCircle, bg: colors.errorLight, fg: colors.error },
                { label: "Materials", href: "/staff-tools/materials", icon: BookOpen, bg: colors.secondaryLight, fg: colors.secondary },
                { label: "Syllabus", href: "/staff-tools/syllabus", icon: CheckSquare, bg: colors.successLight, fg: colors.success },
              ].map((q) => {
                const QIcon = q.icon;
                return (
                  <TouchableOpacity key={q.href} style={[styles.quickChip, { backgroundColor: q.bg }]} onPress={() => router.push(q.href as never)}>
                    <QIcon size={15} color={q.fg} />
                    <Text style={[styles.quickLabel, { color: q.fg }]}>{q.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.sectionRow}>
              <Text style={styles.sectionTitle}>{t("todaySchedule")}</Text>
              <Text style={styles.hintText}>Tap class to mark attendance</Text>
            </View>
            <Card>
              {data.today_schedule.length === 0 ? (
                <EmptyState title="No classes today" subtitle="Enjoy your day or check your assigned batches." />
              ) : (
                data.today_schedule.map((slot, idx) => (
                  <TouchableOpacity
                    key={slot.id}
                    style={[styles.row, idx > 0 && styles.rowBorder]}
                    onPress={() => router.push(`/(teacher)/attendance/${slot.batch_id}`)}
                  >
                    <View style={styles.timeCol}>
                      <Clock size={14} color={colors.secondary} />
                      <Text style={styles.timeText}>{formatTimeShort(slot.start_time)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{slot.subject_name}</Text>
                      <Text style={styles.rowSub}>{slot.batch_name} · {slot.room_name}</Text>
                    </View>
                    <Badge label={slot.attendance_marked ? "Marked" : "Mark"} tone={slot.attendance_marked ? "green" : "amber"} />
                  </TouchableOpacity>
                ))
              )}
            </Card>

            {nextEvent ? (
              <Card style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: colors.primaryLight }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>UPCOMING EVENT</Text>
                  <Text style={styles.rowTitle}>{nextEvent.title}</Text>
                  <Text style={styles.rowSub}>{nextEvent.event_date}</Text>
                </View>
                <Badge label={nextEvent.event_type.toUpperCase()} tone="blue" />
              </Card>
            ) : null}

            {atRisk && atRisk.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>Attention Needed ({atRisk.length})</Text>
                <Card>
                  {atRisk.slice(0, 4).map((st, idx) => (
                    <View key={st.student_id} style={[styles.row, idx > 0 && styles.rowBorder]}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{st.full_name}</Text>
                        <Text style={styles.rowSub}>{st.batch_name} · {st.reasons.join(" · ")}</Text>
                      </View>
                      <Badge label="At Risk" tone="red" />
                    </View>
                  ))}
                </Card>
              </>
            ) : null}

            <Text style={styles.sectionTitle}>{t("assignedBatches")}</Text>
            <Card>
              {data.assigned_batches.map((b, idx) => (
                <TouchableOpacity
                  key={`${b.id}-${b.subject_name}`}
                  style={[styles.row, idx > 0 && styles.rowBorder]}
                  onPress={() => router.push(`/(teacher)/attendance/${b.id}`)}
                >
                  <BookOpen size={18} color={colors.primary} style={{ marginRight: 10 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{b.name}</Text>
                    <Text style={styles.rowSub}>{b.grade_name} · {b.subject_name}</Text>
                  </View>
                  <Badge label={`${b.student_count} students`} tone="blue" />
                  <ChevronRight size={16} color={colors.textMuted} style={{ marginLeft: 6 }} />
                </TouchableOpacity>
              ))}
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
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  greeting: { fontSize: 20, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  syncChip: { backgroundColor: colors.accentLight, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full },
  syncChipText: { fontSize: 11, fontWeight: "800", color: "#92400E" },
  grid: { flexDirection: "row", gap: spacing.md },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.textPrimary },
  hintText: { fontSize: 11, fontWeight: "600", color: colors.secondary },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 11 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  timeCol: { width: 78, flexDirection: "row", alignItems: "center", gap: 4 },
  timeText: { fontSize: 12, fontWeight: "700", color: colors.secondary },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  quickStrip: { gap: 8, paddingVertical: 2 },
  quickChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: radii.full },
  quickLabel: { fontSize: 12, fontWeight: "700" },
});
