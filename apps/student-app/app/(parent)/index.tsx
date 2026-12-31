import React, { useEffect, useRef } from "react";
import { Alert, AppState, NativeScrollEvent, NativeSyntheticEvent, RefreshControl, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarOff,
  CreditCard,
  GraduationCap,
  IndianRupee,
  Share2,
  User,
} from "lucide-react-native";
import { formatINR } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/hooks/useT";
import { useThemeColors } from "@/hooks/useThemeColors";
import { Badge, Card, EmptyState, ErrorState, KpiTile, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { NotificationBell } from "@/components/NotificationBell";
import { colors, radii, spacing } from "@/theme/tokens";

const CUBE_SIZE = 84;
const CUBE_GAP = 10;
const CUBE_STEP = CUBE_SIZE + CUBE_GAP;

type QuickCubeItem = {
  key: string;
  label: string;
  route: string;
  tint: string;
  bgTint: string;
  icon: (color: string) => React.ReactNode;
  highlight?: boolean;
};

function FloatingCubeDock({ items, palette }: { items: QuickCubeItem[]; palette: ReturnType<typeof useThemeColors> }) {
  const totalWidth = items.length * CUBE_STEP;
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollXRef = useRef(totalWidth);
  const pausedRef = useRef(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pauseAutoScroll = () => {
    pausedRef.current = true;
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  };

  const scheduleResume = () => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      pausedRef.current = false;
    }, 2500);
  };

  useEffect(() => {
    scrollXRef.current = totalWidth;
    const initTimer = setTimeout(() => {
      scrollRef.current?.scrollTo({ x: totalWidth, animated: false });
    }, 80);

    const interval = setInterval(() => {
      if (pausedRef.current || AppState.currentState !== "active") return;
      let next = scrollXRef.current - 1.4;
      if (next <= 0) {
        next = totalWidth;
      }
      scrollXRef.current = next;
      scrollRef.current?.scrollTo({ x: next, animated: false });
    }, 32);

    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    };
  }, [totalWidth]);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    scrollXRef.current = x;
    if (pausedRef.current) {
      if (x <= 4) {
        scrollXRef.current = totalWidth;
        scrollRef.current?.scrollTo({ x: totalWidth, animated: false });
      } else if (x >= totalWidth * 2 - 4) {
        scrollXRef.current = totalWidth;
        scrollRef.current?.scrollTo({ x: totalWidth, animated: false });
      }
    }
  };

  const renderCube = (item: QuickCubeItem, copyIdx: number) => (
    <TouchableOpacity
      key={`${item.key}-${copyIdx}`}
      activeOpacity={0.78}
      onPress={() => router.push(item.route as never)}
      style={[
        styles.cubeCard,
        {
          backgroundColor: item.highlight ? palette.primary : palette.surface,
          borderColor: item.highlight ? palette.primary : palette.border,
          borderBottomColor: item.highlight ? "#091830" : palette.border,
        },
      ]}
    >
      <View
        style={[
          styles.cubeIconBox,
          { backgroundColor: item.highlight ? "rgba(255,255,255,0.18)" : item.bgTint },
        ]}
      >
        {item.icon(item.highlight ? colors.white : item.tint)}
      </View>
      <Text
        style={[styles.cubeLabel, { color: item.highlight ? colors.white : palette.textPrimary }]}
        numberOfLines={1}
      >
        {item.label}
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.cubeDockWrap}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onTouchStart={pauseAutoScroll}
        onTouchEnd={scheduleResume}
        onScrollBeginDrag={pauseAutoScroll}
        onScrollEndDrag={scheduleResume}
        onMomentumScrollEnd={scheduleResume}
        contentContainerStyle={styles.cubeScrollContent}
      >
        {items.map((item) => renderCube(item, 0))}
        {items.map((item) => renderCube(item, 1))}
      </ScrollView>
    </View>
  );
}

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

            <FloatingCubeDock
              palette={palette}
              items={[
                { key: "attendance", label: "Attendance", route: "/(parent)/attendance", tint: colors.white, bgTint: "rgba(255,255,255,0.18)", highlight: true, icon: (c) => <CalendarCheck size={20} color={c} /> },
                { key: "academics", label: "Academics", route: "/(parent)/academics", tint: "#0284C7", bgTint: "rgba(2,132,199,0.12)", icon: (c) => <GraduationCap size={20} color={c} /> },
                { key: "fees", label: "Pay Fees", route: `/fees/student/${child.student_id}`, tint: "#16A34A", bgTint: "rgba(22,163,74,0.12)", icon: (c) => <IndianRupee size={20} color={c} /> },
                { key: "report-card", label: "Report Card", route: "/student-tools/report-card", tint: "#7C3AED", bgTint: "rgba(124,58,237,0.12)", icon: (c) => <Award size={20} color={c} /> },
                { key: "homework", label: "Homework", route: "/student-tools/homework", tint: "#2563EB", bgTint: "rgba(37,99,235,0.12)", icon: (c) => <BookOpen size={20} color={c} /> },
                { key: "leave", label: "Apply Leave", route: "/(parent)/leave", tint: "#EA580C", bgTint: "rgba(234,88,12,0.12)", icon: (c) => <CalendarOff size={20} color={c} /> },
                { key: "alerts", label: "Alerts", route: "/(parent)/alerts", tint: "#E11D48", bgTint: "rgba(225,29,72,0.12)", icon: (c) => <Bell size={20} color={c} /> },
                { key: "profile", label: "Profile", route: "/(parent)/account", tint: "#475569", bgTint: "rgba(71,85,105,0.14)", icon: (c) => <User size={20} color={c} /> },
              ]}
            />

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
  cubeDockWrap: { marginHorizontal: -spacing.lg },
  cubeScrollContent: { paddingHorizontal: spacing.lg, paddingVertical: 6 },
  cubeCard: {
    width: CUBE_SIZE,
    height: CUBE_SIZE,
    marginRight: CUBE_GAP,
    borderRadius: 18,
    borderWidth: 1,
    borderBottomWidth: 3.5,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    gap: 7,
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  cubeIconBox: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cubeLabel: { fontSize: 11, fontWeight: "800", textAlign: "center" },
});
