import React, { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Eye, Plus, Send, X } from "lucide-react-native";
import { formatDateIST } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function AnnouncementsScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [priority, setPriority] = useState<"normal" | "important" | "urgent">("important");
  const [formErr, setFormErr] = useState<string | null>(null);
  const [readSummary, setReadSummary] = useState<{ title: string; total: number; read: number; readers: string[] } | null>(null);

  const checkReads = async (id: string, annTitle: string) => {
    try {
      const res = await api.getAnnouncementReads(id);
      setReadSummary({
        title: annTitle,
        total: res.total_sent,
        read: res.read_count,
        readers: res.readers.map((r) => r.name),
      });
    } catch (e) {
      Alert.alert("Error", (e as Error).message);
    }
  };

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["announcements"],
    queryFn: api.listAnnouncements,
  });

  const postMut = useMutation({
    mutationFn: api.createAnnouncement,
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["announcements"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      setOpen(false);
      setTitle("");
      setBody("");
      setAttachmentUrl("");
      setFormErr(null);
      Alert.alert("Broadcast Sent", `Notified ${res.notified_users} active user(s).`);
    },
    onError: (e) => {
      const msg = (e as Error).message || "Could not send announcement.";
      setFormErr(msg);
      Alert.alert("Error", msg);
    },
  });

  const handleSend = () => {
    setFormErr(null);
    if (!title.trim() || !body.trim()) {
      setFormErr("Please enter both an announcement title and message.");
      Alert.alert("Missing Details", "Please enter both an announcement title and message.");
      return;
    }
    postMut.mutate({
      title: title.trim(),
      body: body.trim(),
      priority,
      attachment_url: attachmentUrl.trim() || null,
    });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            <ArrowLeft size={20} color={palette.primary} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Announcements</Text>
          <TouchableOpacity
            onPress={() => setOpen(true)}
            style={[styles.addBtn, { backgroundColor: palette.primary }]}
          >
            <Plus size={16} color={colors.white} />
            <Text style={styles.addText}>New</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.actionRow}>
          <PrimaryButton
            title="Create & Send Announcement"
            onPress={() => setOpen(true)}
            style={{ flex: 1 }}
          />
          <TouchableOpacity
            onPress={() => router.push("/(admin)/send-notification")}
            style={[styles.targetBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}
            activeOpacity={0.8}
          >
            <Send size={16} color={palette.secondary} />
            <Text style={[styles.targetText, { color: palette.secondary }]}>Targeted</Text>
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <SkeletonBox height={100} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !data || data.length === 0 ? (
          <EmptyState
            title="No announcements"
            subtitle="Tap 'Create & Send Announcement' above to broadcast to all students, parents, and staff."
          />
        ) : (
          data.map((a) => (
            <Card key={a.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.name, { flex: 1, color: palette.textPrimary }]}>{a.title}</Text>
                <Badge
                  label={a.priority}
                  tone={a.priority === "urgent" ? "red" : a.priority === "important" ? "amber" : "blue"}
                />
              </View>
              <Text style={[styles.body, { color: palette.textSecondary }]}>{a.body}</Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.date, { color: palette.textMuted }]}>{formatDateIST(a.published_at)}</Text>
                <TouchableOpacity
                  onPress={() => { void checkReads(a.id, a.title); }}
                  style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full, backgroundColor: palette.surfaceAlt }}
                >
                  <Eye size={13} color={palette.secondary} />
                  <Text style={{ fontSize: 11.5, fontWeight: "700", color: palette.secondary }}>Read Receipts</Text>
                </TouchableOpacity>
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.backdrop}
        >
          <ScrollView
            contentContainerStyle={styles.modalScroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Card style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Broadcast Announcement</Text>
                <TouchableOpacity onPress={() => setOpen(false)} hitSlop={8}>
                  <X size={20} color={palette.textMuted} />
                </TouchableOpacity>
              </View>
              <TextInput
                style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                placeholder="Announcement title"
                placeholderTextColor={palette.textMuted}
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={[styles.input, { height: 108, textAlignVertical: "top", paddingTop: 10, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                placeholder="Write announcement message..."
                placeholderTextColor={palette.textMuted}
                multiline
                value={body}
                onChangeText={setBody}
              />
              <TextInput
                style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                placeholder="PDF / Image URL (optional)"
                placeholderTextColor={palette.textMuted}
                autoCapitalize="none"
                keyboardType="url"
                value={attachmentUrl}
                onChangeText={setAttachmentUrl}
              />
              <View style={{ flexDirection: "row", gap: 8 }}>
                {(["normal", "important", "urgent"] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.pChip, { backgroundColor: palette.surfaceAlt }, priority === p && { backgroundColor: palette.primary }]}
                    onPress={() => setPriority(p)}
                  >
                    <Text style={[styles.pText, { color: palette.textSecondary }, priority === p && { color: colors.white }]}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {formErr ? (
                <Text style={{ color: palette.error, fontSize: 12.5, fontWeight: "700" }}>{formErr}</Text>
              ) : null}
              <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
                <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
                <PrimaryButton title="Send Announcement" loading={postMut.isPending} onPress={handleSend} style={{ flex: 1 }} />
              </View>
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={Boolean(readSummary)} transparent animationType="fade" onRequestClose={() => setReadSummary(null)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10, margin: 20 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Notice Read Receipts</Text>
              <TouchableOpacity onPress={() => setReadSummary(null)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <Text style={{ fontSize: 14, fontWeight: "700", color: palette.textPrimary }}>{readSummary?.title}</Text>
            <Text style={{ fontSize: 13, color: palette.textSecondary }}>
              Read by {readSummary?.read ?? 0} of {readSummary?.total ?? 0} recipients
            </Text>
            {readSummary && readSummary.readers.length > 0 ? (
              <Text style={{ fontSize: 12, color: palette.textMuted }} numberOfLines={6}>
                Readers: {readSummary.readers.join(", ")}
              </Text>
            ) : null}
            <PrimaryButton title="Close" onPress={() => setReadSummary(null)} />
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
  actionRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  targetBtn: { height: 50, paddingHorizontal: 14, borderRadius: radii.md, borderWidth: 1.5, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  targetText: { fontSize: 13, fontWeight: "700" },
  name: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  body: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  date: { fontSize: 11, color: colors.textMuted },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center" },
  modalScroll: { flexGrow: 1, justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  input: { height: 46, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
  pChip: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: radii.md },
  pText: { fontSize: 12, fontWeight: "700", textTransform: "capitalize" },
});
