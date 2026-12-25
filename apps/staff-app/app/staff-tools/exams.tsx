import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Award, CheckCircle2, Plus } from "lucide-react-native";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function ManageExamsScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role_code === "admin" || user?.role_code === "owner";

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("Physics");
  const [maxMarks, setMaxMarks] = useState("50");
  const [examDate, setExamDate] = useState(new Date().toISOString().slice(0, 10));
  const [batchId, setBatchId] = useState<string>("");

  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["staff-exams"], queryFn: api.listExams });

  const createMut = useMutation({
    mutationFn: () =>
      api.createExam({
        batch_id: batchId || (batches?.[0]?.id ?? ""),
        title: title.trim(),
        subject_name: subject.trim(),
        exam_date: examDate,
        max_marks: Number(maxMarks) || 50,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["staff-exams"] });
      setOpen(false);
      setTitle("");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const publishMut = useMutation({
    mutationFn: api.publishExamResults,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["staff-exams"] });
      Alert.alert("Published", "Exam results are now visible to Students & Parents.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}><ArrowLeft size={20} color={palette.primary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Exams & Results</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Create tests, enter marks & publish</Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => { if (batches?.[0] && !batchId) setBatchId(batches[0].id); setOpen(true); }}>
          <Plus size={16} color={colors.white} />
          <Text style={styles.addText}>New</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        {isLoading ? <SkeletonBox height={110} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? (
          <EmptyState title="No exams yet" subtitle="Create an exam to enter student marks." />
        ) : (
          data.map((ex) => (
            <Card key={ex.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Badge label={ex.subject_name} tone="navy" />
                <Badge label={ex.status.toUpperCase()} tone={ex.status === "published" ? "green" : "amber"} />
              </View>
              <Text style={[styles.exTitle, { color: palette.textPrimary }]}>{ex.title}</Text>
              <Text style={[styles.exSub, { color: palette.textSecondary }]}>{ex.batch_name} · {ex.exam_date} · Max {ex.max_marks} marks</Text>

              <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                <TouchableOpacity style={[styles.marksBtn, { backgroundColor: palette.primary }]} onPress={() => router.push(`/staff-tools/exam-marks/${ex.id}`)}>
                  <Award size={15} color={colors.white} />
                  <Text style={styles.btnText}>Enter Marks</Text>
                </TouchableOpacity>

                {isAdmin && ex.status !== "published" ? (
                  <TouchableOpacity
                    style={[styles.pubBtn, { backgroundColor: palette.success }]}
                    onPress={() => Alert.alert("Publish Results", `Make ${ex.title} visible to students & parents?`, [{ text: "Cancel", style: "cancel" }, { text: "Publish", onPress: () => publishMut.mutate(ex.id) }])}
                  >
                    <CheckCircle2 size={15} color={colors.white} />
                    <Text style={styles.btnText}>Publish</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Create Exam</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {(batches ?? []).map((b) => (
                <TouchableOpacity key={b.id} style={[styles.chip, { backgroundColor: palette.surfaceAlt }, (batchId || batches?.[0]?.id) === b.id && { backgroundColor: palette.primary }]} onPress={() => setBatchId(b.id)}>
                  <Text style={[styles.chipText, { color: palette.textPrimary }, (batchId || batches?.[0]?.id) === b.id && { color: colors.white }]}>{b.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Exam title (e.g., Unit Test 4)" placeholderTextColor={palette.textMuted} value={title} onChangeText={setTitle} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Subject" placeholderTextColor={palette.textMuted} value={subject} onChangeText={setSubject} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Exam date (YYYY-MM-DD)" placeholderTextColor={palette.textMuted} value={examDate} onChangeText={setExamDate} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Max marks" placeholderTextColor={palette.textMuted} keyboardType="numeric" value={maxMarks} onChangeText={setMaxMarks} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Create" loading={createMut.isPending} onPress={() => createMut.mutate()} style={{ flex: 1 }} />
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
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 12, fontWeight: "700" },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  exTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  exSub: { fontSize: 12, color: colors.textSecondary },
  marksBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, borderRadius: radii.md, backgroundColor: colors.primary },
  pubBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, borderRadius: radii.md, backgroundColor: colors.success },
  btnText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, backgroundColor: colors.surfaceAlt },
  chipActive: { backgroundColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: "700", color: colors.textPrimary },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
