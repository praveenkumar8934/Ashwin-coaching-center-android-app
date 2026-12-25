import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageCircleQuestion, Plus } from "lucide-react-native";
import { formatDateIST } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function StudentDoubtsScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const { data: dash } = useQuery({ queryKey: ["dashboard", "student"], queryFn: api.getStudentDashboard });
  const studentId = dash?.student_id;

  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("Physics");
  const [question, setQuestion] = useState("");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["student-doubts", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.listStudentDoubts(studentId!),
  });

  const askMut = useMutation({
    mutationFn: () => api.createStudentDoubt({ subject_name: subject, question: question.trim() }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["student-doubts", studentId] });
      setOpen(false);
      setQuestion("");
      Alert.alert("Doubt Posted", "Your question has been sent to your subject teacher.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.secondary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Ask a Doubt</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Get concept clarity directly from faculty</Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => setOpen(true)}>
          <Plus size={16} color={colors.white} />
          <Text style={styles.addText}>Ask</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        {isLoading ? (
          <SkeletonBox height={100} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !data || data.length === 0 ? (
          <EmptyState title="No doubts asked yet" subtitle="Tap Ask whenever you get stuck on a topic." />
        ) : (
          data.map((d) => (
            <Card key={d.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Badge label={d.subject_name} tone="navy" />
                <Badge label={d.status.toUpperCase()} tone={d.status === "answered" ? "green" : "amber"} />
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <MessageCircleQuestion size={16} color={palette.secondary} style={{ marginTop: 2 }} />
                <Text style={[styles.qText, { color: palette.textPrimary }]}>{d.question}</Text>
              </View>
              {d.answer ? (
                <View style={[styles.ansBox, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
                  <Text style={[styles.ansBy, { color: palette.secondary }]}>{d.answered_by_name ?? "Faculty"} answered:</Text>
                  <Text style={[styles.ansBody, { color: palette.textPrimary }]}>{d.answer}</Text>
                </View>
              ) : null}
              <Text style={[styles.date, { color: palette.textMuted }]}>{formatDateIST(d.created_at)}</Text>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 12 }}>
            <Text style={styles.modalTitle}>Ask a Subject Doubt</Text>
            <TextInput style={styles.input} value={subject} onChangeText={setSubject} placeholder="Subject (e.g., Physics)" placeholderTextColor={colors.textMuted} />
            <TextInput
              style={[styles.input, { height: 110, textAlignVertical: "top", paddingTop: 10 }]}
              value={question}
              onChangeText={setQuestion}
              multiline
              placeholder="Describe your question clearly…"
              placeholderTextColor={colors.textMuted}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Post Doubt" loading={askMut.isPending} onPress={() => askMut.mutate()} style={{ flex: 1 }} />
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
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  qText: { flex: 1, fontSize: 14, fontWeight: "800", color: colors.textPrimary },
  ansBox: { backgroundColor: colors.successLight, padding: 10, borderRadius: radii.sm },
  ansBy: { fontSize: 11, fontWeight: "800", color: "#166534" },
  ansBody: { fontSize: 13, color: "#14532D", marginTop: 2, lineHeight: 19 },
  date: { fontSize: 11, color: colors.textMuted },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
