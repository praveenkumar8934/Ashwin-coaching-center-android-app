import React, { useEffect, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Clock, Trophy, XCircle } from "lucide-react-native";
import type { QuizAttemptResult } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { Badge, Card, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function QuizRunnerScreen() {
  const palette = useThemeColors();
  const { quizId } = useLocalSearchParams<{ quizId: string }>();
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<QuizAttemptResult | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["quiz-detail", quizId],
    enabled: Boolean(quizId),
    queryFn: () => api.getPracticeQuiz(quizId),
  });

  const { data: leaderboard } = useQuery({
    queryKey: ["quiz-leaderboard", quizId],
    enabled: Boolean(quizId && result),
    queryFn: () => api.getQuizLeaderboard(quizId),
  });

  const submitMut = useMutation({
    mutationFn: () => api.submitQuizAttempt(quizId, answers),
    onSuccess: (res) => {
      setResult(res);
      void qc.invalidateQueries({ queryKey: ["student-quizzes"] });
      void qc.invalidateQueries({ queryKey: ["quiz-leaderboard", quizId] });
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  useEffect(() => {
    if (data && secondsLeft === null && !result) {
      setSecondsLeft((data.duration_minutes || 15) * 60);
    }
  }, [data, secondsLeft, result]);

  useEffect(() => {
    if (secondsLeft === null || result) return;
    if (secondsLeft <= 0) {
      if (!submitMut.isPending && data) {
        submitMut.mutate();
      }
      return;
    }
    const timer = setInterval(() => {
      setSecondsLeft((s) => (s !== null && s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft, result, submitMut, data]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]} numberOfLines={1}>{data?.title ?? "Practice Quiz"}</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>{data ? `${data.subject_name} · ${data.questions.length} Questions` : "Loading…"}</Text>
        </View>
        {secondsLeft !== null && !result ? (
          <View style={[styles.timerPill, { backgroundColor: secondsLeft < 60 ? palette.errorLight : palette.primaryLight }]}>
            <Clock size={14} color={secondsLeft < 60 ? palette.error : palette.primary} />
            <Text style={[styles.timerText, { color: secondsLeft < 60 ? palette.error : palette.primary }]}>
              {formatTimer(secondsLeft)}
            </Text>
          </View>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {isLoading ? (
          <SkeletonBox height={180} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : result ? (
          <>
            <Card style={styles.scoreCard}>
              <Badge label="MOCK TEST RESULT" tone="green" />
              <Text style={[styles.scoreBig, { color: palette.primary }]}>{result.score} / {result.total_questions}</Text>
              <Text style={[styles.accuracy, { color: palette.success }]}>{result.accuracy_pct}% Accuracy</Text>
              {result.rank ? (
                <View style={[styles.rankBadge, { backgroundColor: palette.accentLight }]}>
                  <Trophy size={16} color="#B45309" />
                  <Text style={styles.rankText}>
                    Batch Rank #{result.rank} of {result.total_participants ?? result.rank}
                  </Text>
                </View>
              ) : null}
            </Card>

            {leaderboard && leaderboard.length > 0 ? (
              <Card style={{ gap: 8 }}>
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Top Leaderboard</Text>
                {leaderboard.slice(0, 5).map((entry) => (
                  <View key={entry.student_id} style={[styles.leaderRow, { borderTopColor: palette.border }]}>
                    <Badge label={`#${entry.rank}`} tone={entry.rank === 1 ? "amber" : "blue"} />
                    <Text style={[styles.leaderName, { color: palette.textPrimary }]} numberOfLines={1}>{entry.student_name}</Text>
                    <Text style={[styles.leaderScore, { color: palette.secondary }]}>{entry.score}/{entry.total_questions}</Text>
                  </View>
                ))}
              </Card>
            ) : null}

            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Detailed Solutions</Text>
            {result.review.map((r, idx) => (
              <Card key={r.question_id} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  {r.is_correct ? <CheckCircle2 size={18} color={colors.success} /> : <XCircle size={18} color={colors.error} />}
                  <Text style={[styles.qText, { color: palette.textPrimary }]}>Q{idx + 1}. {r.question_text}</Text>
                </View>
                <Text style={{ fontSize: 12, fontWeight: "700", color: r.is_correct ? colors.success : colors.error }}>
                  {r.is_correct ? "Correct Answer" : `Selected Option ${r.selected_index >= 0 ? String.fromCharCode(65 + r.selected_index) : "None"} · Correct: Option ${String.fromCharCode(65 + r.correct_index)}`}
                </Text>
                {r.explanation ? <Text style={[styles.expText, { color: palette.textSecondary }]}>{r.explanation}</Text> : null}
              </Card>
            ))}

            <PrimaryButton title="Back to Quizzes" onPress={() => router.back()} />
          </>
        ) : data ? (
          <>
            {data.questions.map((q, idx) => (
              <Card key={q.id} style={{ gap: 10 }}>
                <Text style={[styles.qText, { color: palette.textPrimary }]}>Q{idx + 1}. {q.question_text}</Text>
                {q.options.map((opt, oIdx) => {
                  const selected = answers[q.id] === oIdx;
                  return (
                    <TouchableOpacity
                      key={oIdx}
                      onPress={() => setAnswers((prev) => ({ ...prev, [q.id]: oIdx }))}
                      style={[
                        styles.optBtn,
                        { backgroundColor: palette.surfaceAlt, borderColor: palette.border },
                        selected && { backgroundColor: palette.primary, borderColor: palette.primary },
                      ]}
                    >
                      <Text style={[styles.optText, { color: palette.textPrimary }, selected && { color: colors.white }]}>
                        {String.fromCharCode(65 + oIdx)}. {opt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </Card>
            ))}

            <PrimaryButton
              title="Submit Test"
              loading={submitMut.isPending}
              onPress={() => {
                if (Object.keys(answers).length < data.questions.length) {
                  Alert.alert("Incomplete", "Please answer all questions before submitting.");
                  return;
                }
                submitMut.mutate();
              }}
            />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  timerPill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full },
  timerText: { fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 36 },
  qText: { fontSize: 14, fontWeight: "800", color: colors.textPrimary, flex: 1 },
  optBtn: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, padding: 12, backgroundColor: colors.surface },
  optText: { fontSize: 14, fontWeight: "600", color: colors.textPrimary },
  scoreCard: { alignItems: "center", paddingVertical: 22, gap: 6 },
  scoreBig: { fontSize: 34, fontWeight: "800", color: colors.primary, marginTop: 4 },
  accuracy: { fontSize: 14, fontWeight: "700", color: colors.success },
  rankBadge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radii.full, marginTop: 4 },
  rankText: { fontSize: 13, fontWeight: "800", color: "#92400E" },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  leaderRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 8, borderTopWidth: 1 },
  leaderName: { flex: 1, fontSize: 13.5, fontWeight: "700" },
  leaderScore: { fontSize: 13.5, fontWeight: "800" },
  expText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
});
