import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Clock, Plus, Trash2 } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

type DraftQuestion = {
  question_text: string;
  options: [string, string, string, string];
  correct_index: number;
  explanation: string;
};

const emptyQuestion = (): DraftQuestion => ({
  question_text: "",
  options: ["", "", "", ""],
  correct_index: 0,
  explanation: "",
});

export default function ManageQuizzesScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [subject, setSubject] = useState("Physics");
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState("15");
  const [questions, setQuestions] = useState<DraftQuestion[]>([emptyQuestion()]);

  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["manage-quizzes"],
    queryFn: api.manageQuizzes,
  });

  const createMut = useMutation({
    mutationFn: () =>
      api.createQuiz({
        batch_id: batchId || (batches?.[0]?.id ?? ""),
        subject_name: subject.trim(),
        title: title.trim(),
        duration_minutes: Math.max(1, Number(duration) || 15),
        questions: questions.map((q) => ({
          question_text: q.question_text.trim(),
          options: q.options.map((o) => o.trim()).filter(Boolean),
          correct_index: q.correct_index,
          explanation: q.explanation.trim(),
        })),
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["manage-quizzes"] });
      setOpen(false);
      setTitle("");
      setQuestions([emptyQuestion()]);
      Alert.alert("MCQ Test Published!", `"${res.title}" (${res.question_count} Qs, ${res.duration_minutes} min) is now live for ${res.batch_name}.`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const updateQuestion = (idx: number, patch: Partial<DraftQuestion>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const updateOption = (qIdx: number, oIdx: number, val: string) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const next: [string, string, string, string] = [...q.options] as [string, string, string, string];
        next[oIdx] = val;
        return { ...q, options: next };
      })
    );
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Timed MCQ Tests</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Create timed quizzes with instant auto-result</Text>
        </View>
        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: palette.primary }]}
          onPress={() => {
            if (batches?.[0] && !batchId) setBatchId(batches[0].id);
            setOpen(true);
          }}
        >
          <Plus size={16} color={colors.white} />
          <Text style={styles.addText}>New Test</Text>
        </TouchableOpacity>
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
          <EmptyState title="No MCQ tests yet" subtitle="Tap New Test to publish a timed quiz for a batch." />
        ) : (
          data.map((q) => (
            <Card key={q.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Badge label={q.subject_name} tone="navy" />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Clock size={13} color={palette.secondary} />
                  <Text style={[styles.meta, { color: palette.secondary }]}>{q.duration_minutes} min</Text>
                </View>
              </View>
              <Text style={[styles.qTitle, { color: palette.textPrimary }]}>{q.title}</Text>
              <Text style={[styles.sub, { color: palette.textSecondary }]}>
                {q.batch_name} · {q.question_count} Questions · {q.attempt_count} Attempts
              </Text>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ maxHeight: "90%", gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Create Timed MCQ Test</Text>
            <ScrollView contentContainerStyle={{ gap: 10 }} showsVerticalScrollIndicator={false}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {(batches ?? []).map((b) => (
                  <TouchableOpacity
                    key={b.id}
                    style={[styles.chip, { backgroundColor: palette.surfaceAlt }, (batchId || batches?.[0]?.id) === b.id && { backgroundColor: palette.primary }]}
                    onPress={() => setBatchId(b.id)}
                  >
                    <Text style={[styles.chipText, { color: palette.textPrimary }, (batchId || batches?.[0]?.id) === b.id && { color: colors.white }]}>
                      {b.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                  placeholder="Subject (e.g. Physics)"
                  placeholderTextColor={palette.textMuted}
                  value={subject}
                  onChangeText={setSubject}
                />
                <TextInput
                  style={[styles.input, { width: 95, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                  placeholder="Min"
                  keyboardType="numeric"
                  placeholderTextColor={palette.textMuted}
                  value={duration}
                  onChangeText={setDuration}
                />
              </View>

              <TextInput
                style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                placeholder="Test Title (e.g. Electrostatics Weekly MCQ)"
                placeholderTextColor={palette.textMuted}
                value={title}
                onChangeText={setTitle}
              />

              {questions.map((q, qIdx) => (
                <View key={qIdx} style={[styles.qBox, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={[styles.qNum, { color: palette.primary }]}>Question {qIdx + 1}</Text>
                    {questions.length > 1 ? (
                      <TouchableOpacity onPress={() => setQuestions((prev) => prev.filter((_, i) => i !== qIdx))}>
                        <Trash2 size={16} color={palette.error} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  <TextInput
                    style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surface }]}
                    placeholder="Enter question..."
                    placeholderTextColor={palette.textMuted}
                    value={q.question_text}
                    onChangeText={(v) => updateQuestion(qIdx, { question_text: v })}
                  />
                  {q.options.map((opt, oIdx) => {
                    const isCorrect = q.correct_index === oIdx;
                    return (
                      <View key={oIdx} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <TouchableOpacity
                          onPress={() => updateQuestion(qIdx, { correct_index: oIdx })}
                          style={[
                            styles.optTag,
                            { borderColor: isCorrect ? palette.success : palette.border, backgroundColor: isCorrect ? palette.successLight : palette.surface },
                          ]}
                        >
                          <Text style={{ fontSize: 12, fontWeight: "800", color: isCorrect ? palette.success : palette.textSecondary }}>
                            {String.fromCharCode(65 + oIdx)}
                          </Text>
                        </TouchableOpacity>
                        <TextInput
                          style={[styles.input, { flex: 1, height: 40, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surface }]}
                          placeholder={`Option ${String.fromCharCode(65 + oIdx)}${isCorrect ? " (Correct)" : ""}`}
                          placeholderTextColor={palette.textMuted}
                          value={opt}
                          onChangeText={(v) => updateOption(qIdx, oIdx, v)}
                        />
                      </View>
                    );
                  })}
                  <TextInput
                    style={[styles.input, { height: 40, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surface }]}
                    placeholder="Explanation (optional)"
                    placeholderTextColor={palette.textMuted}
                    value={q.explanation}
                    onChangeText={(v) => updateQuestion(qIdx, { explanation: v })}
                  />
                </View>
              ))}

              <TouchableOpacity
                style={[styles.addQBtn, { borderColor: palette.primary }]}
                onPress={() => setQuestions((prev) => [...prev, emptyQuestion()])}
              >
                <Plus size={15} color={palette.primary} />
                <Text style={{ color: palette.primary, fontSize: 13, fontWeight: "700" }}>Add Question</Text>
              </TouchableOpacity>
            </ScrollView>

            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Publish Test" loading={createMut.isPending} onPress={() => createMut.mutate()} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  meta: { fontSize: 12, fontWeight: "700" },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 12, fontWeight: "700" },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  qTitle: { fontSize: 15, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 16 },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full },
  chipText: { fontSize: 12, fontWeight: "700" },
  input: { height: 44, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
  qBox: { padding: 12, borderRadius: radii.md, borderWidth: 1, gap: 8 },
  qNum: { fontSize: 13, fontWeight: "800" },
  optTag: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  addQBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, borderRadius: radii.md, borderWidth: 1.5, borderStyle: "dashed" },
});
