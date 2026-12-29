import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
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
import * as ImagePicker from "expo-image-picker";
import { ArrowLeft, Image as ImageIcon, MessageSquareReply, X } from "lucide-react-native";
import type { ManagedDoubtItem } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function DoubtsInboxScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [activeDoubt, setActiveDoubt] = useState<ManagedDoubtItem | null>(null);
  const [answer, setAnswer] = useState("");
  const [answerPhotoUrl, setAnswerPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["manage-doubts"], queryFn: api.manageDoubts });

  const pickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission Needed", "Allow gallery access to attach a solution image.");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", {
        uri: asset.uri,
        name: asset.fileName ?? `solution-${Date.now()}.jpg`,
        type: asset.mimeType ?? "image/jpeg",
      } as unknown as Blob);
      const uploaded = await api.uploadFile(formData, "doubts");
      setAnswerPhotoUrl(uploaded.url);
    } catch (e) {
      Alert.alert("Upload Failed", (e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const replyMut = useMutation({
    mutationFn: () => api.answerDoubt(activeDoubt!.id, answer.trim(), answerPhotoUrl),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["manage-doubts"] });
      setActiveDoubt(null);
      setAnswer("");
      setAnswerPhotoUrl(null);
      Alert.alert("Reply Sent", "Student has been notified.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Student Doubts Inbox</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Answer text & photo questions from students</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}>
        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? (
          <EmptyState title="No doubts yet" subtitle="Questions asked by students appear here." />
        ) : (
          data.map((d) => (
            <Card key={d.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Badge label={`${d.student_name} · ${d.subject_name}`} tone="navy" />
                <Badge label={d.status.toUpperCase()} tone={d.status === "answered" ? "green" : "amber"} />
              </View>
              <Text style={[styles.qText, { color: palette.textPrimary }]}>{d.question}</Text>
              {d.attachment_url ? <Image source={{ uri: d.attachment_url }} style={styles.img} resizeMode="cover" /> : null}
              {d.answer ? <Text style={[styles.ansText, { color: palette.success }]}>Reply: {d.answer}</Text> : null}
              {d.answer_attachment_url ? <Image source={{ uri: d.answer_attachment_url }} style={styles.img} resizeMode="cover" /> : null}
              <TouchableOpacity
                style={[styles.replyBtn, { backgroundColor: palette.primary }]}
                onPress={() => {
                  setActiveDoubt(d);
                  setAnswer(d.answer ?? "");
                  setAnswerPhotoUrl(d.answer_attachment_url ?? null);
                }}
              >
                <MessageSquareReply size={14} color={colors.white} />
                <Text style={styles.replyText}>{d.status === "answered" ? "Edit Answer" : "Answer Doubt"}</Text>
              </TouchableOpacity>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={Boolean(activeDoubt)} transparent animationType="slide" onRequestClose={() => setActiveDoubt(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }} keyboardShouldPersistTaps="handled">
            <Card style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Reply to {activeDoubt?.student_name}</Text>
                <TouchableOpacity onPress={() => setActiveDoubt(null)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
              </View>
              <Text style={[styles.sub, { color: palette.textSecondary }]}>{activeDoubt?.question}</Text>
              <TextInput
                style={[styles.textArea, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                multiline
                placeholder="Write a clear explanation…"
                placeholderTextColor={palette.textMuted}
                value={answer}
                onChangeText={setAnswer}
              />
              <TouchableOpacity
                style={[styles.photoBtn, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}
                onPress={() => void pickPhoto()}
                disabled={uploading}
              >
                <ImageIcon size={15} color={palette.secondary} />
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.secondary }}>
                  {answerPhotoUrl ? "Change Solution Photo" : "Attach Solution Photo"}
                </Text>
              </TouchableOpacity>
              {uploading ? <ActivityIndicator size="small" color={palette.primary} /> : null}
              {answerPhotoUrl ? <Image source={{ uri: answerPhotoUrl }} style={styles.img} resizeMode="cover" /> : null}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <PrimaryButton title="Cancel" variant="outline" onPress={() => setActiveDoubt(null)} style={{ flex: 1 }} />
                <PrimaryButton
                  title="Send Answer"
                  loading={replyMut.isPending}
                  onPress={() => {
                    if (answer.trim().length < 3) {
                      Alert.alert("Answer Required", "Please write at least 3 characters.");
                      return;
                    }
                    replyMut.mutate();
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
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
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  qText: { fontSize: 14, fontWeight: "800", color: colors.textPrimary },
  img: { width: "100%", height: 150, borderRadius: radii.md },
  ansText: { fontSize: 13, color: colors.success, fontWeight: "600" },
  replyBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 38, borderRadius: radii.md, backgroundColor: colors.primary },
  replyText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center" },
  modalTitle: { fontSize: 17, fontWeight: "800", color: colors.textPrimary },
  textArea: { height: 100, borderWidth: 1.5, borderRadius: radii.md, padding: 10, textAlignVertical: "top" },
  photoBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: radii.md, borderWidth: 1 },
});
