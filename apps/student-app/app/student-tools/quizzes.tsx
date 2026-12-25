import React from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Award, Clock, Play } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function PracticeQuizzesScreen() {
  const palette = useThemeColors();
  const { data: dash } = useQuery({ queryKey: ["dashboard", "student"], queryFn: api.getStudentDashboard });
  const studentId = dash?.student_id;

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["student-quizzes", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.listPracticeQuizzes(studentId!),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.secondary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Practice MCQ Quizzes</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Self-test with instant auto-grading & explanations</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        {isLoading ? (
          <SkeletonBox height={110} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !data || data.length === 0 ? (
          <EmptyState title="No quizzes published" subtitle="Practice quizzes for your batch will appear here." />
        ) : (
          data.map((q) => (
            <Card key={q.id} style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Badge label={q.subject_name} tone="navy" />
                {q.best_score !== null ? (
                  <Badge label={`Best: ${q.best_score}/${q.question_count}`} tone="green" />
                ) : (
                  <Badge label="New" tone="amber" />
                )}
              </View>
              <Text style={[styles.qTitle, { color: palette.textPrimary }]}>{q.title}</Text>
              <View style={styles.metaRow}>
                <View style={styles.metaItem}>
                  <Clock size={13} color={palette.textMuted} />
                  <Text style={[styles.metaText, { color: palette.textSecondary }]}>{q.duration_minutes} mins</Text>
                </View>
                <View style={styles.metaItem}>
                  <Award size={13} color={palette.textMuted} />
                  <Text style={[styles.metaText, { color: palette.textSecondary }]}>{q.question_count} questions · {q.attempts_count} attempt(s)</Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.startBtn}
                onPress={() => router.push(`/student-tools/quiz/${q.id}`)}
              >
                <Play size={15} color={colors.white} />
                <Text style={styles.startText}>{q.attempts_count > 0 ? "Retake Quiz" : "Start Quiz"}</Text>
              </TouchableOpacity>
            </Card>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  qTitle: { fontSize: 16, fontWeight: "800", color: colors.textPrimary },
  metaRow: { flexDirection: "row", gap: 16 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  metaText: { fontSize: 12, color: colors.textSecondary, fontWeight: "600" },
  startBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 42, borderRadius: radii.md, backgroundColor: colors.primary },
  startText: { color: colors.white, fontSize: 13, fontWeight: "800" },
});
