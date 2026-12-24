import React, { useState } from "react";
import { Alert, Modal, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

export default function ManageMaterialsScreen() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [subject, setSubject] = useState("Physics");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [type, setType] = useState<"pdf" | "video" | "worksheet" | "syllabus">("pdf");
  const [url, setUrl] = useState("https://");

  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["manage-materials"], queryFn: api.manageMaterials });

  const addMut = useMutation({
    mutationFn: () =>
      api.createMaterial({
        batch_id: batchId || (batches?.[0]?.id ?? ""),
        subject_name: subject,
        title,
        description: desc,
        material_type: type,
        resource_url: url,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["manage-materials"] });
      setOpen(false);
      setTitle("");
      setDesc("");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}><ArrowLeft size={20} color={colors.primary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Study Materials</Text>
          <Text style={styles.sub}>Share PDFs, worksheets & video links</Text>
        </View>
        <TouchableOpacity style={styles.addBtn} onPress={() => { if (batches?.[0] && !batchId) setBatchId(batches[0].id); setOpen(true); }}>
          <Plus size={16} color={colors.white} /><Text style={styles.addText}>Publish</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={colors.primary} />}>
        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? (
          <EmptyState title="No materials published" subtitle="Tap Publish to share study notes with a batch." />
        ) : (
          data.map((m) => (
            <Card key={m.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Badge label={m.subject_name} tone="navy" />
                <Badge label={m.material_type.toUpperCase()} tone="blue" />
              </View>
              <Text style={styles.mTitle}>{m.title}</Text>
              <Text style={styles.sub}>{m.batch_name} · {m.resource_url}</Text>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={styles.modalTitle}>Publish Study Material</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {(batches ?? []).map((b) => (
                <TouchableOpacity key={b.id} style={[styles.chip, (batchId || batches?.[0]?.id) === b.id && styles.chipActive]} onPress={() => setBatchId(b.id)}>
                  <Text style={[styles.chipText, (batchId || batches?.[0]?.id) === b.id && { color: colors.white }]}>{b.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TextInput style={styles.input} placeholder="Subject" placeholderTextColor={colors.textMuted} value={subject} onChangeText={setSubject} />
            <TextInput style={styles.input} placeholder="Material title" placeholderTextColor={colors.textMuted} value={title} onChangeText={setTitle} />
            <TextInput style={styles.input} placeholder="Resource URL (PDF / Drive / Video)" placeholderTextColor={colors.textMuted} value={url} onChangeText={setUrl} />
            <View style={{ flexDirection: "row", gap: 6 }}>
              {(["pdf", "worksheet", "video", "syllabus"] as const).map((t) => (
                <TouchableOpacity key={t} style={[styles.chip, type === t && styles.chipActive]} onPress={() => setType(t)}>
                  <Text style={[styles.chipText, type === t && { color: colors.white }]}>{t.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Publish" loading={addMut.isPending} onPress={() => addMut.mutate()} style={{ flex: 1 }} />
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
  mTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: radii.full, backgroundColor: colors.surfaceAlt },
  chipActive: { backgroundColor: colors.primary },
  chipText: { fontSize: 11, fontWeight: "700", color: colors.textPrimary },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
