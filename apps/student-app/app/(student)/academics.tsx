import React from "react";
import { RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Award, BookOpen, ChevronRight, Clock, FileText, HelpCircle, Megaphone, Sparkles } from "lucide-react-native";
import { formatDateIST, formatTimeShort } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { colors, spacing } from "@/theme/tokens";

export default function StudentAcademicsScreen() {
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

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              void refetchDash();
              void refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        <Text style={styles.title}>Academics</Text>
        <Text style={styles.sub}>{tt ? tt.batch_name : "Timetable, Materials, Homework & Quizzes"}</Text>

        <Card style={{ gap: 2, paddingVertical: 6 }}>
          {[
            { label: "Homework & Submissions", icon: BookOpen, href: "/student-tools/homework" },
            { label: "Study Materials & Notes", icon: FileText, href: "/student-tools/materials" },
            { label: "Practice MCQ Quizzes", icon: Sparkles, href: "/student-tools/quizzes" },
            { label: "Ask a Doubt to Faculty", icon: HelpCircle, href: "/student-tools/doubts" },
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <TouchableOpacity
                key={item.href}
                style={[styles.row, idx > 0 && styles.rowBorder]}
                onPress={() => router.push(item.href as never)}
              >
                <Icon size={17} color={colors.primary} style={{ marginRight: 10 }} />
                <Text style={[styles.rowTitle, { flex: 1 }]}>{item.label}</Text>
                <ChevronRight size={16} color={colors.textMuted} />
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
            <Text style={styles.secTitle}>Weekly Timetable</Text>
            <Card>
              {!tt || tt.slots.length === 0 ? (
                <EmptyState title="No timetable slots" subtitle="Batch schedule will appear once configured." />
              ) : (
                tt.slots.map((s, idx) => (
                  <View key={s.id} style={[styles.row, idx > 0 && styles.rowBorder]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{s.day_name} · {s.subject_name}</Text>
                      <Text style={styles.rowSub}>{s.teacher_name} · {s.room_name}</Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Clock size={12} color={colors.secondary} />
                      <Text style={styles.time}>{formatTimeShort(s.start_time)}</Text>
                    </View>
                  </View>
                ))
              )}
            </Card>

            <Text style={styles.secTitle}>Upcoming Examinations</Text>
            <Card>
              {!exams || exams.upcoming_exams.length === 0 ? (
                <EmptyState title="No upcoming exams" subtitle="Exam schedules will appear here." />
              ) : (
                exams.upcoming_exams.map((ex, idx) => (
                  <View key={ex.id} style={[styles.row, idx > 0 && styles.rowBorder]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{ex.title}</Text>
                      <Text style={styles.rowSub}>{ex.subject_name} · Max {ex.max_marks} marks</Text>
                    </View>
                    <Badge label={ex.exam_date} tone="blue" />
                  </View>
                ))
              )}
            </Card>

            <Text style={styles.secTitle}>Published Results</Text>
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
