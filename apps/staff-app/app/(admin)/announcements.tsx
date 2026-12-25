import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus } from "lucide-react-native";
import { formatDateIST } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function AnnouncementsScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState<"normal" | "important" | "urgent">("important");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["announcements"], queryFn: api.listAnnouncements });

  const postMut = useMutation({
    mutationFn: api.createAnnouncement,
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["announcements"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      setOpen(false);
      setTitle("");
      setBody("");
      Alert.alert("Broadcast Sent", `Notified ${res.notified_users} active user(s).`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}><ArrowLeft size={20} color={palette.primary} /></TouchableOpacity>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Announcements</Text>
          <TouchableOpacity onPress={() => setOpen(true)} style={[styles.addBtn, { backgroundColor: palette.primary }]}><Plus size={16} color={colors.white} /><Text style={styles.addText}>Post</Text></TouchableOpacity>
        </View>

        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? <EmptyState title="No announcements" subtitle="Post updates for students, parents, and staff." /> : (
          data.map((a) => (
            <Card key={a.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.name, { flex: 1, color: palette.textPrimary }]}>{a.title}</Text>
                <Badge label={a.priority} tone={a.priority === "urgent" ? "red" : a.priority === "important" ? "amber" : "blue"} />
              </View>
              <Text style={[styles.body, { color: palette.textSecondary }]}>{a.body}</Text>
              <Text style={[styles.date, { color: palette.textMuted }]}>{formatDateIST(a.published_at)}</Text>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 12 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Broadcast Announcement</Text>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Title" placeholderTextColor={palette.textMuted} value={title} onChangeText={setTitle} />
            <TextInput style={[styles.input, { height: 96, textAlignVertical: "top", paddingTop: 10, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Message body..." placeholderTextColor={palette.textMuted} multiline value={body} onChangeText={setBody} />
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["normal", "important", "urgent"] as const).map((p) => (
                <TouchableOpacity key={p} style={[styles.pChip, { backgroundColor: palette.surfaceAlt }, priority === p && { backgroundColor: palette.primary }]} onPress={() => setPriority(p)}>
                  <Text style={[styles.pText, { color: palette.textSecondary }, priority === p && { color: colors.white }]}>{p}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Broadcast" loading={postMut.isPending} onPress={() => postMut.mutate({ title, body, priority })} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 12, fontWeight: "700" },
  name: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  body: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  date: { fontSize: 11, color: colors.textMuted },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
  pChip: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: radii.md, backgroundColor: colors.surfaceAlt },
  pChipActive: { backgroundColor: colors.primary },
  pText: { fontSize: 12, fontWeight: "700", color: colors.textSecondary, textTransform: "capitalize" },
});
