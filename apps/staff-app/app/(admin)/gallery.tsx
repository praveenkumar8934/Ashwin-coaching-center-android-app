import React, { useState } from "react";
import { Alert, Image, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Trash2, X } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { HoldToConfirmButton } from "@/components/ui/Motion";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminGalleryScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<"campus" | "event" | "topper" | "achievement">("topper");
  const [imageUrl, setImageUrl] = useState("");
  const [caption, setCaption] = useState("");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["admin-gallery"], queryFn: api.listGallery });

  const addMut = useMutation({
    mutationFn: () => api.createGalleryItem({ title: title.trim(), category, image_url: imageUrl.trim(), caption: caption.trim() }),
    onSuccess: () => {
      setOpen(false);
      setTitle("");
      setImageUrl("");
      setCaption("");
      void qc.invalidateQueries({ queryKey: ["admin-gallery"] });
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const delMut = useMutation({
    mutationFn: api.deleteGalleryItem,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin-gallery"] }),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Gallery & Toppers</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Institute photos, events & achievements</Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => setOpen(true)}>
          <Plus size={16} color={colors.white} />
          <Text style={styles.addText}>Add</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}>
        {isLoading ? <SkeletonBox height={120} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? (
          <EmptyState title="No gallery items" subtitle="Add campus photos, toppers, or event highlights." />
        ) : (
          data.map((g) => (
            <Card key={g.id} style={{ gap: 8 }}>
              {g.image_url.startsWith("http") ? <Image source={{ uri: g.image_url }} style={styles.img} resizeMode="cover" /> : null}
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.name, { color: palette.textPrimary, flex: 1 }]}>{g.title}</Text>
                <Badge label={g.category.toUpperCase()} tone="amber" />
              </View>
              {g.caption ? <Text style={[styles.sub, { color: palette.textSecondary }]}>{g.caption}</Text> : null}
              <View style={{ alignItems: "flex-end" }}>
                <HoldToConfirmButton compact label="Hold Delete" holdingLabel="Deleting..." onConfirm={() => delMut.mutate(g.id)} icon={<Trash2 size={11} color={palette.error} />} />
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Add Gallery / Topper</Text>
              <TouchableOpacity onPress={() => setOpen(false)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {(["topper", "achievement", "event", "campus"] as const).map((c) => (
                <TouchableOpacity key={c} style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, category === c && { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => setCategory(c)}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: category === c ? colors.white : palette.textPrimary }}>{c.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Title (e.g., JEE Topper 2026)" placeholderTextColor={palette.textMuted} value={title} onChangeText={setTitle} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Image URL (https://...)" placeholderTextColor={palette.textMuted} autoCapitalize="none" value={imageUrl} onChangeText={setImageUrl} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Caption / Achievement details" placeholderTextColor={palette.textMuted} value={caption} onChangeText={setCaption} />
            <PrimaryButton title="Publish" loading={addMut.isPending} onPress={() => addMut.mutate()} />
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 12, fontWeight: "700" },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  img: { width: "100%", height: 150, borderRadius: radii.md },
  name: { fontSize: 15, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1 },
  input: { height: 46, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
});
