import React from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Award, BookOpen, ChevronRight, Clock, FileText, HelpCircle, Megaphone, Sparkles } from "lucide-react-native";
import Svg, { Rect, Text as SvgText } from "react-native-svg";
import { formatDateIST, formatTimeShort } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, spacing } from "@/theme/tokens";

export default function StudentAcademicsScreen() {
  const palette = useThemeColors();
  const { data: dash, refetch: refetchDash, isRefetching } = useQuery({
    queryKey: ["dashboard", "student"],
    queryFn: api.getStudentDashboard,
  });
  const studentId = dash?.student_id;

  const { data: tt, isLoading: ttLoading } = useQuery({
    queryKey: ["student-timetable", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.getStudentTimetable(studentId!),
  });

  const { data: exams, isLoading: exLoading, isError, error, refetch } = useQuery({
    queryKey: ["student-exams", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.getStudentExamsAndResults(studentId!),
  });

  const { data: announcements } = useQuery({
    queryKey: ["announcements"],
    queryFn: api.listAnnouncements,
  });

  const { data: syllabus } = useQuery({
    queryKey: ["student-syllabus", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.getStudentSyllabus(studentId!),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              void refetchDash();
              void refetch();
            }}
            tintColor={palette.primary}
          />
        }
      >
        <Text style={[styles.title, { color: palette.textPrimary }]}>Academics</Text>
        <Text style={[styles.sub, { color: palette.textSecondary }]}>{tt ? tt.batch_name : "Timetable, Materials, Homework & Quizzes"}</Text>

        <Card style={{ gap: 2, paddingVertical: 6 }}>
          {[
            { label: "Homework & Submissions", icon: BookOpen, href: "/student-tools/homework" },
            { label: "Study Materials & Notes", icon: FileText, href: "/student-tools/materials" },
            { label: "Formula Flashcards", icon: Sparkles, href: "/student-tools/flashcards" },
            { label: "Practice MCQ Quizzes", icon: Sparkles, href: "/student-tools/quizzes" },
            { label: "Exam Admit Card", icon: Award, href: "/student-tools/admit-card" },
            { label: "Term Report Card", icon: Award, href: "/student-tools/report-card" },
            { label: "Ask a Doubt to Faculty", icon: HelpCircle, href: "/student-tools/doubts" },
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <TouchableOpacity
                key={item.href}
                style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}
                onPress={() => router.push(item.href as never)}
              >
                <Icon size={17} color={palette.secondary} style={{ marginRight: 10 }} />
                <Text style={[styles.rowTitle, { flex: 1, color: palette.textPrimary }]}>{item.label}</Text>
                <ChevronRight size={16} color={palette.textMuted} />
              </TouchableOpacity>
            );
          })}
        </Card>

        {ttLoading || exLoading ? (
          <SkeletonBox height={140} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : (
          <>
            <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Weekly Timetable</Text>
            <Card>
              {!tt || tt.slots.length === 0 ? (
                <EmptyState title="No timetable slots" subtitle="Batch schedule will appear once configured." />
              ) : (
                tt.slots.map((s, idx) => (
                  <View key={s.id} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{s.day_name} · {s.subject_name}</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{s.teacher_name} · {s.room_name}</Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Clock size={12} color={palette.secondary} />
                      <Text style={[styles.time, { color: palette.secondary }]}>{formatTimeShort(s.start_time)}</Text>
                    </View>
                  </View>
                ))
              )}
            </Card>

            <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Batch Syllabus Progress</Text>
            <Card style={{ gap: 12 }}>
              {!syllabus || syllabus.length === 0 ? (
                <EmptyState title="No syllabus topics yet" subtitle="Subject progress will appear once teachers add chapters." />
              ) : (
                syllabus.map((sub) => (
                  <View key={sub.subject_name} style={{ gap: 4 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{sub.subject_name}</Text>
                      <Text style={{ fontSize: 12, fontWeight: "800", color: palette.primary }}>
                        {sub.completed}/{sub.total} ({sub.pct}%)
                      </Text>
                    </View>
                    <View style={{ height: 8, borderRadius: 4, backgroundColor: palette.surfaceAlt, overflow: "hidden" }}>
                      <View style={{ height: 8, borderRadius: 4, width: `${Math.min(100, sub.pct)}%`, backgroundColor: sub.pct >= 75 ? colors.success : palette.secondary }} />
                    </View>
                  </View>
                ))
              )}
            </Card>

            <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Upcoming Examinations</Text>
            <Card>
              {!exams || exams.upcoming_exams.length === 0 ? (
                <EmptyState title="No upcoming exams" subtitle="Exam schedules will appear here." />
              ) : (
                exams.upcoming_exams.map((ex, idx) => (
                  <View key={ex.id} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{ex.title}</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{ex.subject_name} · Max {ex.max_marks} marks</Text>
                    </View>
                    <Badge label={ex.exam_date} tone="blue" />
                  </View>
                ))
              )}
            </Card>

            <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Published Results & Performance</Text>
            {exams && exams.published_results.length > 0 ? (
              <Card style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>Score Trend (%)</Text>
                  <Badge
                    label={`Avg ${Math.round(
                      exams.published_results.reduce(
                        (acc, r) => acc + (!r.is_absent && r.max_marks > 0 ? ((r.marks_obtained ?? 0) / r.max_marks) * 100 : 0),
                        0
                      ) / exams.published_results.length
                    )}%`}
                    tone="blue"
                  />
                </View>
                <Svg width="100%" height={110} viewBox={`0 0 ${Math.max(exams.published_results.length * 64, 240)} 110`}>
                  {exams.published_results.slice(0, 6).map((r, i) => {
                    const pct = !r.is_absent && r.max_marks > 0 ? Math.round(((r.marks_obtained ?? 0) / r.max_marks) * 100) : 0;
                    const barH = Math.max(8, Math.round((pct / 100) * 68));
                    const x = i * 56 + 14;
                    return (
                      <React.Fragment key={r.exam_id}>
                        <Rect x={x} y={80 - barH} width={30} height={barH} rx={6} fill={pct >= 75 ? colors.success : pct >= 50 ? colors.secondary : colors.accent} />
                        <SvgText x={x + 15} y={74 - barH} fontSize="10" fontWeight="700" fill={colors.textPrimary} textAnchor="middle">
                          {pct}%
                        </SvgText>
                        <SvgText x={x + 15} y={98} fontSize="9" fill={colors.textMuted} textAnchor="middle">
                          {r.subject_name.slice(0, 6)}
                        </SvgText>
                      </React.Fragment>
                    );
                  })}
                </Svg>
              </Card>
            ) : null}
            <Card>
              {!exams || exams.published_results.length === 0 ? (
                <EmptyState title="No published results" subtitle="Results appear after teacher evaluation." />
              ) : (
                exams.published_results.map((r, idx) => (
                  <View key={r.exam_id} style={[styles.row, idx > 0 && styles.rowBorder]}>
                    <Award size={16} color={colors.primary} style={{ marginRight: 8 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{r.exam_title}</Text>
                      <Text style={styles.rowSub}>{r.subject_name} · {r.exam_date}</Text>
                    </View>
                    <Badge label={r.is_absent ? "Absent" : `${r.marks_obtained}/${r.max_marks}`} tone={r.is_absent ? "red" : "green"} />
                  </View>
                ))
              )}
            </Card>

            <Text style={styles.secTitle}>Announcements</Text>
            <Card>
              {!announcements || announcements.length === 0 ? (
                <EmptyState title="No notices" subtitle="Institute notices appear here." />
              ) : (
                announcements.map((a, idx) => (
                  <View key={a.id} style={[styles.row, idx > 0 && styles.rowBorder]}>
                    <Megaphone size={16} color={colors.primary} style={{ marginRight: 8 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{a.title}</Text>
                      <Text style={styles.rowSub}>{a.body}</Text>
                      <Text style={styles.date}>{formatDateIST(a.published_at)}</Text>
                    </View>
                  </View>
                ))
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 13, color: colors.textSecondary },
  secTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  time: { fontSize: 12, fontWeight: "700", color: colors.secondary },
  date: { fontSize: 11, color: colors.textMuted, marginTop: 4 },
});
