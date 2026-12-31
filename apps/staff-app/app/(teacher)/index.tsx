import React, { useEffect, useRef } from "react";
import { AppState, Linking, NativeScrollEvent, NativeSyntheticEvent, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarOff,
  CheckSquare,
  ChevronRight,
  Clock,
  FileCheck,
  FileText,
  HelpCircle,
  Layers,
  MessageCircle,
  User,
} from "lucide-react-native";
import { formatTimeShort } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { listPendingAttendanceDrafts } from "@/services/storage/sqlite";
import { useT } from "@/hooks/useT";
import { useThemeColors } from "@/hooks/useThemeColors";
import { Badge, Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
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

  const teacherCubes: QuickCubeItem[] = [
    { key: "attendance", label: "Attendance", route: "/(teacher)/attendance", tint: colors.white, bgTint: "rgba(255,255,255,0.18)", highlight: true, icon: (c) => <CalendarCheck size={20} color={c} /> },
    { key: "homework", label: "Homework", route: "/staff-tools/homework", tint: "#2563EB", bgTint: "rgba(37,99,235,0.12)", icon: (c) => <FileText size={20} color={c} /> },
    { key: "exams", label: "Exams", route: "/staff-tools/exams", tint: "#D97706", bgTint: "rgba(217,119,6,0.12)", icon: (c) => <Award size={20} color={c} /> },
    { key: "doubts", label: "Doubts", route: "/staff-tools/doubts", tint: "#DC2626", bgTint: "rgba(220,38,38,0.12)", icon: (c) => <HelpCircle size={20} color={c} /> },
    { key: "materials", label: "Materials", route: "/staff-tools/materials", tint: "#0EA5E9", bgTint: "rgba(14,165,233,0.12)", icon: (c) => <BookOpen size={20} color={c} /> },
    { key: "syllabus", label: "Syllabus", route: "/staff-tools/syllabus", tint: "#059669", bgTint: "rgba(5,150,105,0.12)", icon: (c) => <CheckSquare size={20} color={c} /> },
    { key: "leave", label: "Leave", route: "/(teacher)/leave", tint: "#EA580C", bgTint: "rgba(234,88,12,0.12)", icon: (c) => <CalendarOff size={20} color={c} /> },
    { key: "tools", label: "All Tools", route: "/(teacher)/tools", tint: "#7C3AED", bgTint: "rgba(124,58,237,0.12)", icon: (c) => <Layers size={20} color={c} /> },
    { key: "alerts", label: "Alerts", route: "/(teacher)/alerts", tint: "#E11D48", bgTint: "rgba(225,29,72,0.12)", icon: (c) => <Bell size={20} color={c} /> },
    { key: "profile", label: "Profile", route: "/(teacher)/account", tint: "#475569", bgTint: "rgba(71,85,105,0.14)", icon: (c) => <User size={20} color={c} /> },
  ];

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

            <FloatingCubeDock items={teacherCubes} palette={palette} />

            <View style={styles.sectionRow}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>{t("todaySchedule")}</Text>
              <Text style={[styles.hintText, { color: palette.secondary }]}>Tap class to mark attendance</Text>
            </View>
            <Card>
              {data.today_schedule.length === 0 ? (
                <EmptyState title="No classes today" subtitle="Enjoy your day or check your assigned batches." />
              ) : (
                data.today_schedule.map((slot, idx) => (
                  <TouchableOpacity
                    key={slot.id}
                    style={[styles.row, idx > 0 && [styles.rowBorder, { borderTopColor: palette.border }]]}
                    onPress={() => router.push(`/(teacher)/attendance/${slot.batch_id}`)}
                  >
                    <View style={styles.timeCol}>
                      <Clock size={14} color={palette.secondary} />
                      <Text style={[styles.timeText, { color: palette.secondary }]}>{formatTimeShort(slot.start_time)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{slot.subject_name}</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{slot.batch_name} · {slot.room_name}</Text>
                    </View>
                    <Badge label={slot.attendance_marked ? "Marked" : "Mark"} tone={slot.attendance_marked ? "green" : "amber"} />
                  </TouchableOpacity>
                ))
              )}
            </Card>

            {nextEvent ? (
              <Card style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: palette.primaryLight, borderColor: palette.border }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: palette.primary }}>UPCOMING EVENT</Text>
                  <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{nextEvent.title}</Text>
                  <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{nextEvent.event_date}</Text>
                </View>
                <Badge label={nextEvent.event_type.toUpperCase()} tone="blue" />
              </Card>
            ) : null}

            {atRisk && atRisk.length > 0 ? (
              <>
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Attention Needed ({atRisk.length})</Text>
                <Card>
                  {atRisk.slice(0, 6).map((st, idx) => (
                    <View key={st.student_id} style={[styles.row, idx > 0 && [styles.rowBorder, { borderTopColor: palette.border }]]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{st.full_name}</Text>
                        <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{st.batch_name} · {st.reasons.join(" · ")}</Text>
                      </View>
                      <Badge label="At Risk" tone="red" />
                      {st.parent_phone ? (
                        <TouchableOpacity
                          style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: palette.successLight, alignItems: "center", justifyContent: "center", marginLeft: 8 }}
                          onPress={() => {
                            const digits = st.parent_phone!.replace(/\D/g, "");
                            const waNum = digits.length === 10 ? `91${digits}` : digits;
                            const msg = `Dear Parent, this is an attendance & academic alert from Ashwin Coaching Center for ${st.full_name} (${st.batch_name}): ${st.reasons.join(", ")}. Please ensure regular attendance.`;
                            void Linking.openURL(`https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`);
                          }}
                        >
                          <MessageCircle size={15} color={colors.success} />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  ))}
                </Card>
              </>
            ) : null}

            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>{t("assignedBatches")}</Text>
            <Card>
              {data.assigned_batches.map((b, idx) => (
                <TouchableOpacity
                  key={`${b.id}-${b.subject_name}`}
                  style={[styles.row, idx > 0 && [styles.rowBorder, { borderTopColor: palette.border }]]}
                  onPress={() => router.push(`/(teacher)/attendance/${b.id}`)}
                >
                  <BookOpen size={18} color={palette.primary} style={{ marginRight: 10 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{b.name}</Text>
                    <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{b.grade_name} · {b.subject_name}</Text>
                  </View>
                  <Badge label={`${b.student_count} students`} tone="blue" />
                  <ChevronRight size={16} color={palette.textMuted} style={{ marginLeft: 6 }} />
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
