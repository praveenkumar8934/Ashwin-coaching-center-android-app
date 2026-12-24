import React from "react";
import { Image, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  Bell,
  BookOpen,
  CalendarCheck,
  CreditCard,
  FileText,
  HelpCircle,
  IdCard,
  Megaphone,
  Sparkles,
} from "lucide-react-native";
import { formatINR, formatTimeShort } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useT } from "@/hooks/useT";
import { Badge, Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
import { NotificationBell } from "@/components/NotificationBell";
import { colors, radii, spacing } from "@/theme/tokens";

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
        <View style={styles.header}>
          <Image source={require("../../assets/images/logo.jpg")} style={styles.miniLogo} resizeMode="contain" />
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{data ? `Hi, ${data.full_name.split(" ")[0]}` : t("welcome")}</Text>
            <Text style={styles.sub} numberOfLines={1}>{data ? `${data.batch_name} · ${data.admission_number}` : "Student Portal"}</Text>
          </View>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.push("/student-tools/id-card")}>
            <IdCard size={18} color={colors.primary} />
          </TouchableOpacity>
          <NotificationBell />
        </View>

        {/* Rich Student Feature Launcher */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolsRow}>
          <TouchableOpacity style={[styles.toolCard, { backgroundColor: colors.primary }]} onPress={() => router.push("/student-tools/homework")}>
            <BookOpen size={18} color={colors.white} />
            <Text style={[styles.toolLabel, { color: colors.white }]}>Homework</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push("/student-tools/materials")}>
            <FileText size={18} color={colors.secondary} />
            <Text style={styles.toolLabel}>Materials</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push("/student-tools/quizzes")}>
            <Sparkles size={18} color="#D97706" />
            <Text style={styles.toolLabel}>Quizzes</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push("/student-tools/doubts")}>
            <HelpCircle size={18} color={colors.primary} />
            <Text style={styles.toolLabel}>Ask Doubt</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolCard} onPress={() => router.push("/student-tools/id-card")}>
            <IdCard size={18} color={colors.primary} />
            <Text style={styles.toolLabel}>ID Card</Text>
          </TouchableOpacity>
        </ScrollView>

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
              <TouchableOpacity style={{ flex: 1 }} activeOpacity={0.82} onPress={() => router.push("/student-tools/homework")}>
                <KpiTile label={t("pendingHomework")} value={String(data.pending_homework_count)} hint="Tap to submit" icon={<BookOpen size={16} color={colors.accent} />} tone="amber" />
              </TouchableOpacity>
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
                <EmptyState title="No classes scheduled today" subtitle="Check Academics for your full weekly timetable." />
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
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  miniLogo: { width: 42, height: 42, borderRadius: 10, backgroundColor: colors.white },
  greeting: { fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 1 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  toolsRow: { gap: 8, paddingVertical: 2 },
  toolCard: { flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.full, paddingHorizontal: 14, paddingVertical: 9 },
  toolLabel: { fontSize: 13, fontWeight: "700", color: colors.textPrimary },
  grid: { flexDirection: "row", gap: spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.textPrimary, marginTop: 6 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
});
