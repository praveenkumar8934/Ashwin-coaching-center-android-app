import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Upload } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function ManageMaterialsScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [subject, setSubject] = useState("Physics");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [type, setType] = useState<"pdf" | "video" | "worksheet" | "syllabus">("pdf");
  const [url, setUrl] = useState("https://");
  const [uploading, setUploading] = useState(false);

  const pickAndUploadFile = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", {
        uri: asset.uri,
        name: asset.fileName ?? `material-${Date.now()}.jpg`,
        type: asset.mimeType ?? "image/jpeg",
      } as unknown as Blob);
      const uploaded = await api.uploadFile(formData, "materials");
      setUrl(uploaded.url);
      if (type === "video") setType("worksheet");
      Alert.alert("Uploaded", "File uploaded to Cloudflare R2!");
    } catch (e) {
      Alert.alert("Upload Failed", (e as Error).message);
    } finally {
      setUploading(false);
    }
  };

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
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}><ArrowLeft size={20} color={palette.primary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Study Materials</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Share PDFs, worksheets & video links</Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => { if (batches?.[0] && !batchId) setBatchId(batches[0].id); setOpen(true); }}>
          <Plus size={16} color={colors.white} /><Text style={styles.addText}>Publish</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}>
        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? (
          <EmptyState title="No materials published" subtitle="Tap Publish to share study notes with a batch." />
        ) : (
          data.map((m) => (
            <Card key={m.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Badge label={m.subject_name} tone="navy" />
                <Badge label={m.material_type.toUpperCase()} tone="blue" />
              </View>
              <Text style={[styles.mTitle, { color: palette.textPrimary }]}>{m.title}</Text>
              <Text style={[styles.sub, { color: palette.textSecondary }]}>{m.batch_name} · {m.resource_url}</Text>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Publish Study Material</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {(batches ?? []).map((b) => (
                <TouchableOpacity key={b.id} style={[styles.chip, { backgroundColor: palette.surfaceAlt }, (batchId || batches?.[0]?.id) === b.id && { backgroundColor: palette.primary }]} onPress={() => setBatchId(b.id)}>
                  <Text style={[styles.chipText, { color: palette.textPrimary }, (batchId || batches?.[0]?.id) === b.id && { color: colors.white }]}>{b.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Subject" placeholderTextColor={palette.textMuted} value={subject} onChangeText={setSubject} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Material title" placeholderTextColor={palette.textMuted} value={title} onChangeText={setTitle} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Resource URL (PDF / Drive / Video)" placeholderTextColor={palette.textMuted} value={url} onChangeText={setUrl} />
            <TouchableOpacity style={[styles.uploadBtn, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]} onPress={() => void pickAndUploadFile()} disabled={uploading}>
              <Upload size={15} color={palette.primary} />
              <Text style={[styles.chipText, { color: palette.primary }]}>{uploading ? "Uploading to R2…" : "Upload Photo / Worksheet (R2)"}</Text>
            </TouchableOpacity>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {(["pdf", "worksheet", "video", "syllabus"] as const).map((t) => (
                <TouchableOpacity key={t} style={[styles.chip, { backgroundColor: palette.surfaceAlt }, type === t && { backgroundColor: palette.primary }]} onPress={() => setType(t)}>
                  <Text style={[styles.chipText, { color: palette.textPrimary }, type === t && { color: colors.white }]}>{t.toUpperCase()}</Text>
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
  uploadBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 42, borderWidth: 1.5, borderRadius: radii.md, borderStyle: "dashed" },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
