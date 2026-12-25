import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckSquare, Plus, Square } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function SyllabusTrackerScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [subject, setSubject] = useState("Physics");
  const [title, setTitle] = useState("");

  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["syllabus"], queryFn: () => api.listSyllabus() });

  const addMut = useMutation({
    mutationFn: () => api.createSyllabusTopic({ batch_id: batchId || (batches?.[0]?.id ?? ""), subject_name: subject, title }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["syllabus"] });
      setOpen(false);
      setTitle("");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const toggleMut = useMutation({
    mutationFn: api.toggleSyllabusTopic,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["syllabus"] }),
  });

  const completed = (data ?? []).filter((t) => t.is_completed).length;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}><ArrowLeft size={20} color={palette.primary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Syllabus Tracker</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>{data ? `${completed} of ${data.length} topics completed` : "Chapter progress"}</Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => { if (batches?.[0] && !batchId) setBatchId(batches[0].id); setOpen(true); }}>
          <Plus size={16} color={colors.white} /><Text style={styles.addText}>Topic</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}>
        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? (
          <EmptyState title="No syllabus topics" subtitle="Add chapters to track completion." />
        ) : (
          data.map((t) => (
            <TouchableOpacity key={t.id} activeOpacity={0.8} onPress={() => toggleMut.mutate(t.id)}>
              <Card style={styles.row}>
                {t.is_completed ? <CheckSquare size={22} color={palette.success} /> : <Square size={22} color={palette.textMuted} />}
                <View style={{ flex: 1 }}>
                  <Text style={[styles.tTitle, { color: palette.textPrimary }, t.is_completed && { textDecorationLine: "line-through", color: palette.textMuted }]}>{t.title}</Text>
                  <Text style={[styles.sub, { color: palette.textSecondary }]}>{t.batch_name} · {t.subject_name}</Text>
                </View>
                <Badge label={t.is_completed ? "Done" : "Pending"} tone={t.is_completed ? "green" : "amber"} />
              </Card>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Add Syllabus Topic</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {(batches ?? []).map((b) => (
                <TouchableOpacity key={b.id} style={[styles.chip, { backgroundColor: palette.surfaceAlt }, (batchId || batches?.[0]?.id) === b.id && { backgroundColor: palette.primary }]} onPress={() => setBatchId(b.id)}>
                  <Text style={[styles.chipText, { color: palette.textPrimary }, (batchId || batches?.[0]?.id) === b.id && { color: colors.white }]}>{b.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Subject" placeholderTextColor={palette.textMuted} value={subject} onChangeText={setSubject} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Chapter / Topic title" placeholderTextColor={palette.textMuted} value={title} onChangeText={setTitle} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Add" loading={addMut.isPending} onPress={() => addMut.mutate()} style={{ flex: 1 }} />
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
  scroll: { padding: spacing.lg, gap: 10, paddingBottom: 32 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  tTitle: { fontSize: 14, fontWeight: "800", color: colors.textPrimary },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, backgroundColor: colors.surfaceAlt },
  chipActive: { backgroundColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: "700", color: colors.textPrimary },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
