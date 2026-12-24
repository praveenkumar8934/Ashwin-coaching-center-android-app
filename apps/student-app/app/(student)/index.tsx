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
import { AnimatedProgressBar, FadeInSlide, PulseDot, ScalePressable } from "@/components/ui/Motion";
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
          {[
            { label: "Homework", route: "/student-tools/homework", Icon: BookOpen, primary: true, fg: colors.white },
            { label: "Materials", route: "/student-tools/materials", Icon: FileText, primary: false, fg: colors.secondary },
            { label: "Quizzes", route: "/student-tools/quizzes", Icon: Sparkles, primary: false, fg: "#D97706" },
            { label: "Ask Doubt", route: "/student-tools/doubts", Icon: HelpCircle, primary: false, fg: colors.primary },
            { label: "ID Card", route: "/student-tools/id-card", Icon: IdCard, primary: false, fg: colors.primary },
          ].map((tool, idx) => {
            const TIcon = tool.Icon;
            return (
              <FadeInSlide key={tool.route} index={idx} direction="right">
                <ScalePressable
                  style={[styles.toolCard, tool.primary && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  onPress={() => router.push(tool.route as never)}
                >
                  <TIcon size={18} color={tool.fg} />
                  <Text style={[styles.toolLabel, tool.primary && { color: colors.white }]}>{tool.label}</Text>
                </ScalePressable>
              </FadeInSlide>
            );
          })}
        </ScrollView>

        {isLoading ? (
          <>
            <SkeletonBox height={116} />
            <SkeletonBox height={96} />
            <SkeletonBox height={140} />
          </>
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <FadeInSlide index={0}>
              <View style={styles.heroBanner}>
                <View style={styles.heroTop}>
                  <View style={styles.livePill}>
                    <PulseDot color="#4ADE80" size={7} />
                    <Text style={styles.livePillText}>ACTIVE TERM</Text>
                  </View>
                  <Text style={styles.heroAdm}>{data.admission_number}</Text>
                </View>
                <Text style={styles.heroTitle}>{data.batch_name}</Text>
                <View style={styles.heroProgressRow}>
                  <Text style={styles.heroProgressLabel}>Attendance Progress</Text>
                  <Text style={styles.heroProgressPct}>{data.attendance_pct}%</Text>
                </View>
                <AnimatedProgressBar percent={data.attendance_pct} fillColor="#FBBF24" />
              </View>
            </FadeInSlide>

            <FadeInSlide index={1}>
              <View style={styles.grid}>
                <KpiTile label={t("attendancePct")} value={`${data.attendance_pct}%`} icon={<CalendarCheck size={16} color={colors.success} />} tone="green" />
                <ScalePressable style={{ flex: 1 }} onPress={() => router.push("/student-tools/homework")}>
                  <KpiTile label={t("pendingHomework")} value={String(data.pending_homework_count)} hint="Tap to submit" icon={<BookOpen size={16} color={colors.accent} />} tone="amber" />
                </ScalePressable>
              </View>
            </FadeInSlide>
            <FadeInSlide index={2}>
              <View style={styles.grid}>
                <KpiTile label={t("upcomingExams")} value={String(data.upcoming_exams_count)} icon={<Award size={16} color={colors.secondary} />} tone="blue" />
                <ScalePressable style={{ flex: 1 }} onPress={() => router.push(`/fees/student/${data.student_id}`)}>
                  <KpiTile label={t("pendingFees")} value={formatINR(data.pending_fee_paise)} hint="Tap to pay / receipts" icon={<CreditCard size={16} color={data.pending_fee_paise > 0 ? colors.error : colors.success} />} tone={data.pending_fee_paise > 0 ? "red" : "green"} />
                </ScalePressable>
              </View>
            </FadeInSlide>

            <FadeInSlide index={3}>
              <Text style={styles.sectionTitle}>{t("todaySchedule")}</Text>
              <Card style={{ marginTop: 8 }}>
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
            </FadeInSlide>

            <FadeInSlide index={4}>
              <Text style={styles.sectionTitle}>{t("recentResults")}</Text>
              <Card style={{ marginTop: 8 }}>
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
            </FadeInSlide>

            {data.latest_announcements.length > 0 ? (
              <FadeInSlide index={5}>
                <Text style={styles.sectionTitle}>{t("announcements")}</Text>
                <Card style={{ marginTop: 8 }}>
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
              </FadeInSlide>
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
  heroBanner: {
    backgroundColor: colors.primary,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: 10,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 6,
  },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  livePill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.14)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full },
  livePillText: { fontSize: 10, fontWeight: "800", color: colors.white, letterSpacing: 0.7 },
  heroAdm: { fontSize: 12, fontWeight: "700", color: "rgba(255,255,255,0.75)" },
  heroTitle: { fontSize: 19, fontWeight: "800", color: colors.white },
  heroProgressRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 2 },
  heroProgressLabel: { fontSize: 12, fontWeight: "600", color: "rgba(255,255,255,0.8)" },
  heroProgressPct: { fontSize: 13, fontWeight: "800", color: "#FBBF24" },
});
