import React from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { Award, Clock, Megaphone } from "lucide-react-native";
import { formatDateIST, formatTimeShort } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { colors, spacing } from "@/theme/tokens";

export default function ParentChildAcademicsScreen() {
  const user = useAuthStore((s) => s.user);
  const activeChildId = useAuthStore((s) => s.activeChildId) ?? user?.linked_children?.[0]?.id;
  const activeChild = user?.linked_children?.find((c) => c.id === activeChildId);

  const { data: tt, isLoading: ttLoading } = useQuery({
    queryKey: ["student-timetable", activeChildId],
    enabled: Boolean(activeChildId),
    queryFn: () => api.getStudentTimetable(activeChildId!),
  });

  const { data: exams, isLoading: exLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["student-exams", activeChildId],
    enabled: Boolean(activeChildId),
    queryFn: () => api.getStudentExamsAndResults(activeChildId!),
  });

  const { data: announcements } = useQuery({
    queryKey: ["announcements"],
    queryFn: api.listAnnouncements,
  });

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={colors.primary} />}
      >
        <Text style={styles.title}>{activeChild ? `${activeChild.full_name} — Academics` : "Academics"}</Text>
        <Text style={styles.sub}>{tt ? tt.batch_name : "Timetable, Exams & Results"}</Text>

        {!activeChildId ? (
          <EmptyState title="No child linked" subtitle="Contact Ashwin Coaching Center." />
        ) : ttLoading || exLoading ? (
          <SkeletonBox height={140} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : (
          <>
            <Text style={styles.secTitle}>Weekly Timetable</Text>
            <Card>
              {!tt || tt.slots.length === 0 ? (
                <EmptyState title="No timetable slots" subtitle="Batch schedule will appear here." />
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

            <Text style={styles.secTitle}>Upcoming Exams</Text>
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
                <EmptyState title="No published results" subtitle="Published exam scores appear here." />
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

            <Text style={styles.secTitle}>Institute Announcements</Text>
            <Card>
              {!announcements || announcements.length === 0 ? (
                <EmptyState title="No notices" subtitle="Institute announcements appear here." />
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
