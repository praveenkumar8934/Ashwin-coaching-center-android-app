import React, { useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react-native";
import type { QuizAttemptResult } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { Badge, Card, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

export default function QuizRunnerScreen() {
  const { quizId } = useLocalSearchParams<{ quizId: string }>();
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<QuizAttemptResult | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["quiz-detail", quizId],
    enabled: Boolean(quizId),
    queryFn: () => api.getPracticeQuiz(quizId),
  });

  const submitMut = useMutation({
    mutationFn: () => api.submitQuizAttempt(quizId, answers),
    onSuccess: (res) => {
      setResult(res);
      void qc.invalidateQueries({ queryKey: ["student-quizzes"] });
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={20} color={colors.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{data?.title ?? "Practice Quiz"}</Text>
          <Text style={styles.sub}>{data ? `${data.subject_name} · ${data.questions.length} Questions` : "Loading…"}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {isLoading ? (
          <SkeletonBox height={180} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : result ? (
          <>
            <Card style={styles.scoreCard}>
              <Badge label="QUIZ GRADED" tone="green" />
              <Text style={styles.scoreBig}>{result.score} / {result.total_questions}</Text>
              <Text style={styles.accuracy}>{result.accuracy_pct}% Accuracy</Text>
            </Card>

            {result.review.map((r, idx) => (
              <Card key={r.question_id} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  {r.is_correct ? <CheckCircle2 size={18} color={colors.success} /> : <XCircle size={18} color={colors.error} />}
                  <Text style={styles.qText}>Q{idx + 1}. {r.question_text}</Text>
                </View>
                <Text style={styles.expText}>{r.explanation}</Text>
              </Card>
            ))}

            <PrimaryButton title="Back to Quizzes" onPress={() => router.back()} />
          </>
        ) : data ? (
          <>
            {data.questions.map((q, idx) => (
              <Card key={q.id} style={{ gap: 10 }}>
                <Text style={styles.qText}>Q{idx + 1}. {q.question_text}</Text>
                {q.options.map((opt, oIdx) => {
                  const selected = answers[q.id] === oIdx;
                  return (
                    <TouchableOpacity
                      key={oIdx}
                      onPress={() => setAnswers((prev) => ({ ...prev, [q.id]: oIdx }))}
                      style={[styles.optBtn, selected && styles.optBtnSelected]}
                    >
                      <Text style={[styles.optText, selected && { color: colors.white }]}>
                        {String.fromCharCode(65 + oIdx)}. {opt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </Card>
            ))}

            <PrimaryButton
              title="Submit Quiz"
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
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 36 },
  qText: { fontSize: 14, fontWeight: "800", color: colors.textPrimary, flex: 1 },
  optBtn: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, padding: 12, backgroundColor: colors.surface },
  optBtnSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  optText: { fontSize: 14, fontWeight: "600", color: colors.textPrimary },
  scoreCard: { alignItems: "center", paddingVertical: 22, gap: 6 },
  scoreBig: { fontSize: 34, fontWeight: "800", color: colors.primary, marginTop: 4 },
  accuracy: { fontSize: 14, fontWeight: "700", color: colors.success },
  expText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
});
