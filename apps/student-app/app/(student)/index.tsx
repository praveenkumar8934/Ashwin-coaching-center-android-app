import React, { useState } from "react";
import { Image, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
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
import { useThemeColors } from "@/hooks/useThemeColors";
import { Badge, Card, EmptyState, ErrorState, KpiTile, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useIsStudentExploreMode } from "@/components/ExploreBatchModal";
import { useAuthStore } from "@/store/authStore";
import { AnimatedProgressBar, FadeInSlide, LiquidHeart, PulseDot, ScalePressable, SkeletonHandoff } from "@/components/ui/Motion";
import { NotificationBell } from "@/components/NotificationBell";
import { colors, radii, spacing } from "@/theme/tokens";

export default function StudentDashboardScreen() {
  const t = useT();
  const palette = useThemeColors();
  const user = useAuthStore((s) => s.user);
  const setJoinBatchModalOpen = useAuthStore((s) => s.setJoinBatchModalOpen);
  const isExploreMode = useIsStudentExploreMode();
  const [likedNotices, setLikedNotices] = useState<Record<string, boolean>>({});
  const toggleNoticeLike = (id: string) =>
    setLikedNotices((prev) => ({ ...prev, [id]: !prev[id] }));
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["dashboard", "student"],
    queryFn: api.getStudentDashboard,
    enabled: !isExploreMode,
  });

  const { data: achievements } = useQuery({
    queryKey: ["student-achievements", data?.student_id],
    queryFn: () => api.getStudentAchievements(data!.student_id),
    enabled: Boolean(data?.student_id) && !isExploreMode,
  });

  const { data: events } = useQuery({
    queryKey: ["student-events"],
    queryFn: api.listEvents,
    enabled: !isExploreMode,
  });

  const { data: gallery } = useQuery({
    queryKey: ["student-gallery"],
    queryFn: api.listGallery,
    enabled: !isExploreMode,
  });

  const { data: starStudents } = useQuery({
    queryKey: ["star-students"],
    queryFn: api.getStarStudents,
    enabled: !isExploreMode,
  });

  const nextEvent = (events ?? []).find((e) => e.event_date >= new Date().toISOString().slice(0, 10));
  const daysUntilNextEvent = nextEvent
    ? Math.max(0, Math.ceil((new Date(nextEvent.event_date).getTime() - Date.now()) / 86400000))
    : null;

  const firstName = (data?.full_name ?? user?.full_name ?? "Student").split(" ")[0];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { if (!isExploreMode) void refetch(); }} tintColor={palette.primary} />}
      >
        <View style={styles.header}>
          <Image source={require("../../assets/images/logo.jpg")} style={styles.miniLogo} resizeMode="contain" />
          <View style={{ flex: 1 }}>
            <Text style={[styles.greeting, { color: palette.textPrimary }]}>{`Hi, ${firstName}`}</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]} numberOfLines={1}>
              {isExploreMode ? "Explore Mode · Join a Batch" : data ? `${data.batch_name} · ${data.admission_number}` : "Student Portal"}
            </Text>
          </View>
          <TouchableOpacity style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={() => router.push("/student-tools/id-card")}>
            <IdCard size={18} color={palette.primary} />
          </TouchableOpacity>
          <NotificationBell />
        </View>

        {/* Rich Student Feature Launcher */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolsRow}>
          {[
            { label: "AI Assistant", route: "/(student)/assistant", Icon: Sparkles, primary: true, fg: colors.white },
            { label: "Homework", route: "/student-tools/homework", Icon: BookOpen, primary: false, fg: colors.primary },
            { label: "Materials", route: "/student-tools/materials", Icon: FileText, primary: false, fg: colors.secondary },
            { label: "Quizzes", route: "/student-tools/quizzes", Icon: Sparkles, primary: false, fg: "#D97706" },
            { label: "Ask Doubt", route: "/student-tools/doubts", Icon: HelpCircle, primary: false, fg: colors.primary },
            { label: "ID Card", route: "/student-tools/id-card", Icon: IdCard, primary: false, fg: colors.primary },
          ].map((tool, idx) => {
            const TIcon = tool.Icon;
            return (
              <FadeInSlide key={tool.route} index={idx} direction="right">
                <ScalePressable
                  style={[
                    styles.toolCard,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                    tool.primary && { backgroundColor: palette.primary, borderColor: palette.primary },
                  ]}
                  onPress={() => router.push(tool.route as never)}
                >
                  <TIcon size={18} color={tool.primary ? colors.white : tool.fg} />
                  <Text style={[styles.toolLabel, { color: palette.textPrimary }, tool.primary && { color: colors.white }]}>{tool.label}</Text>
                </ScalePressable>
              </FadeInSlide>
            );
          })}
        </ScrollView>

        {isExploreMode ? (
          <Card style={{ gap: 12, padding: 18 }}>
            <Badge
              label={user?.admission_status === "pending_approval" ? "APPROVAL PENDING" : "EXPLORE MODE"}
              tone={user?.admission_status === "pending_approval" ? "amber" : "blue"}
            />
            <Text style={{ fontSize: 18, fontWeight: "900", color: palette.textPrimary }}>
              {user?.admission_status === "pending_approval"
                ? "Batch Request Sent to Admin"
                : "Join a Batch at Ashwin Coaching"}
            </Text>
            <Text style={{ fontSize: 13.5, color: palette.textSecondary, lineHeight: 20 }}>
              {user?.admission_status === "pending_approval"
                ? "Your request has been accepted and sent for approval to Admin. AI Assistant, live notifications, and class schedules will unlock once approved."
                : "You are exploring the Student App. Join a batch to unlock classes, homework, AI Assistant, and live notifications."}
            </Text>
            {user?.admission_status !== "pending_approval" ? (
              <PrimaryButton title="Join a Batch" onPress={() => setJoinBatchModalOpen(true)} />
            ) : null}
          </Card>
        ) : (
        <SkeletonHandoff
          loading={isLoading}
          skeleton={
            <>
              <SkeletonBox height={116} />
              <SkeletonBox height={96} />
              <SkeletonBox height={140} />
            </>
          }
        >
        {isError ? (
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
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Text style={styles.heroAdm}>{data.admission_number}</Text>
                    <LiquidHeart liked={Boolean(likedNotices["hero_term"])} onToggle={() => toggleNoticeLike("hero_term")} size={20} />
                  </View>
                </View>
                <Text style={styles.heroTitle}>{data.batch_name}</Text>
                <View style={styles.heroProgressRow}>
                  <Text style={styles.heroProgressLabel}>Attendance Progress</Text>
                  <Text style={styles.heroProgressPct}>{data.attendance_pct}%</Text>
                </View>
                <AnimatedProgressBar percent={data.attendance_pct} fillColor="#FBBF24" />
              </View>
            </FadeInSlide>

            <View style={styles.kpiSection}>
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
            </View>

            <FadeInSlide index={3}>
              {nextEvent ? (
                <Card style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: palette.primaryLight, borderColor: palette.border, marginBottom: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11, fontWeight: "800", color: palette.primary }}>NEXT {nextEvent.event_type.toUpperCase()}</Text>
                    <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{nextEvent.title}</Text>
                    <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{nextEvent.event_date}</Text>
                  </View>
                  <Badge label={daysUntilNextEvent === 0 ? "TODAY" : `IN ${daysUntilNextEvent}D`} tone="amber" />
                </Card>
              ) : null}

              {achievements ? (
                <Card style={{ gap: 8, marginBottom: 8 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>Study Streak & Badges</Text>
                    <Badge label={`${achievements.attendance_streak}d Streak`} tone="green" />
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {achievements.badges.length > 0 ? (
                      achievements.badges.map((b) => <Badge key={b.id} label={b.title} tone="blue" />)
                    ) : (
                      <Text style={{ fontSize: 12, color: palette.textMuted }}>Attend classes & submit homework to unlock badges!</Text>
                    )}
                  </View>
                </Card>
              ) : null}

              {gallery && gallery.length > 0 ? (
                <View style={{ marginBottom: 8 }}>
                  <Text style={[styles.sectionTitle, { color: palette.textPrimary, marginBottom: 8 }]}>Hall of Fame & Toppers</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                    {gallery.slice(0, 6).map((g) => (
                      <Card key={g.id} style={{ width: 200, gap: 6, padding: 10 }}>
                        {g.image_url.startsWith("http") ? (
                          <Image source={{ uri: g.image_url }} style={{ width: "100%", height: 96, borderRadius: radii.md }} resizeMode="cover" />
                        ) : null}
                        <Text style={[styles.rowTitle, { color: palette.textPrimary }]} numberOfLines={1}>{g.title}</Text>
                        <Text style={[styles.rowSub, { color: palette.textSecondary }]} numberOfLines={2}>{g.caption || g.category.toUpperCase()}</Text>
                      </Card>
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              {starStudents && starStudents.length > 0 ? (
                <Card style={{ gap: 8, marginBottom: 8 }}>
                  <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>Star Students of the Month</Text>
                  {starStudents.slice(0, 3).map((s, idx) => (
                    <View key={s.student_id} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                      <Badge label={`#${idx + 1}`} tone={idx === 0 ? "amber" : "blue"} />
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{s.full_name}</Text>
                        <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{s.batch_name} · {s.attendance_pct}% Att.</Text>
                      </View>
                      <Badge label={`${s.points} pts`} tone="green" />
                    </View>
                  ))}
                </Card>
              ) : null}

              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>{t("todaySchedule")}</Text>
              <Card style={{ marginTop: 8 }}>
                {data.today_schedule.length === 0 ? (
                  <EmptyState title="No classes scheduled today" subtitle="Check Academics for your full weekly timetable." />
                ) : (
                  data.today_schedule.map((slot, idx) => (
                    <View key={slot.id} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{slot.subject_name}</Text>
                        <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{slot.teacher_name} · {slot.room_name}</Text>
                      </View>
                      <Badge label={formatTimeShort(slot.start_time)} tone="blue" />
                    </View>
                  ))
                )}
              </Card>
            </FadeInSlide>

            <FadeInSlide index={4}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>{t("recentResults")}</Text>
              <Card style={{ marginTop: 8 }}>
                {data.recent_results.length === 0 ? (
                  <EmptyState title="No published results yet" subtitle="Scores appear here once exams are published." />
                ) : (
                  data.recent_results.map((r, idx) => (
                    <View key={`${r.exam_title}-${r.subject_name}`} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{r.exam_title}</Text>
                        <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{r.subject_name}</Text>
                      </View>
                      <Badge label={r.is_absent ? "Absent" : `${r.marks_obtained}/${r.max_marks}`} tone={r.is_absent ? "red" : "green"} />
                    </View>
                  ))
                )}
              </Card>
            </FadeInSlide>

            {data.latest_announcements.length > 0 ? (
              <FadeInSlide index={5}>
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>{t("announcements")}</Text>
                <Card style={{ marginTop: 8 }}>
                  {data.latest_announcements.map((a, idx) => (
                    <View key={a.id} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                      <Megaphone size={16} color={palette.secondary} style={{ marginRight: 10 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{a.title}</Text>
                        <Text style={[styles.rowSub, { color: palette.textSecondary }]} numberOfLines={2}>{a.body}</Text>
                      </View>
                      <LiquidHeart liked={Boolean(likedNotices[a.id])} onToggle={() => toggleNoticeLike(a.id)} size={18} />
                    </View>
                  ))}
                </Card>
              </FadeInSlide>
            ) : null}
          </>
        ) : null}
        </SkeletonHandoff>
        )}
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
  kpiSection: { gap: 14, marginVertical: 4 },
  grid: { flexDirection: "row", gap: 14 },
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
