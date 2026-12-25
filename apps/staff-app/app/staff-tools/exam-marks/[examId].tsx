import React, { useEffect, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react-native";
import { api } from "@/services/api";
import { Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function ExamMarksEntryScreen() {
  const palette = useThemeColors();
  const { examId } = useLocalSearchParams<{ examId: string }>();
  const qc = useQueryClient();
  const [marks, setMarks] = useState<Record<string, { val: string; absent: boolean }>>({});

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["exam-marks", examId],
    enabled: Boolean(examId),
    queryFn: () => api.getExamMarksRoster(examId),
  });

  useEffect(() => {
    if (!data) return;
    const init: Record<string, { val: string; absent: boolean }> = {};
    for (const e of data.entries) {
      init[e.student_id] = {
        val: e.marks_obtained !== null ? String(e.marks_obtained) : "",
        absent: e.is_absent,
      };
    }
    setMarks(init);
  }, [data]);

  const saveMut = useMutation({
    mutationFn: () => {
      if (!data) throw new Error("No exam loaded");
      const entries = data.entries.map((e) => {
        const cur = marks[e.student_id] ?? { val: "", absent: false };
        return {
          student_id: e.student_id,
          is_absent: cur.absent,
          marks_obtained: cur.absent || cur.val.trim() === "" ? null : Number(cur.val),
        };
      });
      return api.saveExamMarks(examId, entries);
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["exam-marks", examId] });
      Alert.alert("Marks Saved", `Saved marks for ${res.saved} student(s).`, [{ text: "Done", onPress: () => router.back() }]);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}><ArrowLeft size={20} color={palette.primary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]} numberOfLines={1}>{data?.exam.title ?? "Marks Entry"}</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>{data ? `${data.exam.subject_name} · Max ${data.exam.max_marks}` : "Loading…"}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {isLoading ? <SkeletonBox height={140} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.entries.length === 0 ? (
          <EmptyState title="No students in batch" subtitle="Enroll students before entering marks." />
        ) : (
          data.entries.map((e) => {
            const cur = marks[e.student_id] ?? { val: "", absent: false };
            return (
              <Card key={e.student_id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{e.full_name}</Text>
                  <Text style={[styles.adm, { color: palette.textMuted }]}>{e.admission_number}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setMarks((p) => ({ ...p, [e.student_id]: { val: "", absent: !cur.absent } }))}
                  style={[styles.absBtn, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, cur.absent && { backgroundColor: palette.error, borderColor: palette.error }]}
                >
                  <Text style={[styles.absText, { color: palette.textSecondary }, cur.absent && { color: colors.white }]}>AB</Text>
                </TouchableOpacity>
                <TextInput
                  style={[styles.markInput, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }, cur.absent && { opacity: 0.4 }]}
                  editable={!cur.absent}
                  keyboardType="numeric"
                  placeholder="Marks"
                  placeholderTextColor={palette.textMuted}
                  value={cur.val}
                  onChangeText={(txt) => setMarks((p) => ({ ...p, [e.student_id]: { val: txt, absent: false } }))}
                />
              </Card>
            );
          })
        )}
      </ScrollView>

      {data && data.entries.length > 0 ? (
        <View style={[styles.footer, { backgroundColor: palette.surface, borderTopColor: palette.border }]}>
          <PrimaryButton title="Save Marks" loading={saveMut.isPending} onPress={() => saveMut.mutate()} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  scroll: { padding: spacing.lg, gap: 10, paddingBottom: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
  name: { fontSize: 14, fontWeight: "800", color: colors.textPrimary },
  adm: { fontSize: 11, color: colors.textMuted },
  absBtn: { width: 40, height: 42, borderRadius: radii.md, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  absBtnActive: { backgroundColor: colors.error, borderColor: colors.error },
  absText: { fontSize: 12, fontWeight: "800", color: colors.textSecondary },
  markInput: { width: 76, height: 42, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, textAlign: "center", fontSize: 15, fontWeight: "800", color: colors.textPrimary, backgroundColor: colors.surface },
  footer: { padding: spacing.lg, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
});
