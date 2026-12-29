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
import { ArrowLeft, Camera, Image as ImageIcon, MessageCircleQuestion, Plus, X } from "lucide-react-native";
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
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["student-doubts", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.listStudentDoubts(studentId!),
  });

  const pickPhoto = async (useCamera: boolean) => {
    const perm = useCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission Needed", "Allow camera/gallery access to attach question photos.");
      return;
    }
    const res = useCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.7, base64: false })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
    if (res.canceled || !res.assets[0]) return;

    const asset = res.assets[0];
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", {
        uri: asset.uri,
        name: asset.fileName ?? `doubt-${Date.now()}.jpg`,
        type: asset.mimeType ?? "image/jpeg",
      } as unknown as Blob);
      const uploaded = await api.uploadFile(formData, "doubts");
      setPhotoUrl(uploaded.url);
    } catch (e) {
      Alert.alert("Upload Failed", (e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const askMut = useMutation({
    mutationFn: () =>
      api.createStudentDoubt({
        subject_name: subject.trim(),
        question: question.trim(),
        attachment_url: photoUrl,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["student-doubts", studentId] });
      setOpen(false);
      setQuestion("");
      setPhotoUrl(null);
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
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Text or photo questions to your faculty</Text>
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
          <EmptyState title="No doubts asked yet" subtitle="Tap Ask whenever you get stuck on a question." />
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
              {d.attachment_url ? (
                <Image source={{ uri: d.attachment_url }} style={styles.doubtImg} resizeMode="cover" />
              ) : null}
              {d.answer ? (
                <View style={[styles.ansBox, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
                  <Text style={[styles.ansBy, { color: palette.secondary }]}>{d.answered_by_name ?? "Faculty"} answered:</Text>
                  <Text style={[styles.ansBody, { color: palette.textPrimary }]}>{d.answer}</Text>
                  {d.answer_attachment_url ? (
                    <Image source={{ uri: d.answer_attachment_url }} style={[styles.doubtImg, { marginTop: 8 }]} resizeMode="cover" />
                  ) : null}
                </View>
              ) : null}
              <Text style={[styles.date, { color: palette.textMuted }]}>{formatDateIST(d.created_at)}</Text>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }} keyboardShouldPersistTaps="handled">
            <Card style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Ask a Subject Doubt</Text>
                <TouchableOpacity onPress={() => setOpen(false)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
              </View>
              <TextInput
                style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                value={subject}
                onChangeText={setSubject}
                placeholder="Subject (e.g., Physics)"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={[styles.input, { height: 100, textAlignVertical: "top", paddingTop: 10, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                value={question}
                onChangeText={setQuestion}
                multiline
                placeholder="Describe your question clearly…"
                placeholderTextColor={palette.textMuted}
              />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TouchableOpacity
                  style={[styles.photoBtn, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}
                  onPress={() => void pickPhoto(true)}
                  disabled={uploading}
                >
                  <Camera size={15} color={palette.primary} />
                  <Text style={[styles.photoBtnText, { color: palette.primary }]}>Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.photoBtn, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}
                  onPress={() => void pickPhoto(false)}
                  disabled={uploading}
                >
                  <ImageIcon size={15} color={palette.secondary} />
                  <Text style={[styles.photoBtnText, { color: palette.secondary }]}>Gallery Photo</Text>
                </TouchableOpacity>
              </View>
              {uploading ? <ActivityIndicator size="small" color={palette.primary} /> : null}
              {photoUrl ? (
                <View style={{ position: "relative" }}>
                  <Image source={{ uri: photoUrl }} style={styles.doubtImg} resizeMode="cover" />
                  <TouchableOpacity
                    style={styles.removePhoto}
                    onPress={() => setPhotoUrl(null)}
                  >
                    <X size={14} color={colors.white} />
                  </TouchableOpacity>
                </View>
              ) : null}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
                <PrimaryButton
                  title="Post Doubt"
                  loading={askMut.isPending}
                  onPress={() => {
                    if (question.trim().length < 5) {
                      Alert.alert("Question Too Short", "Please enter at least 5 characters.");
                      return;
                    }
                    askMut.mutate();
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
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  qText: { flex: 1, fontSize: 14, fontWeight: "700", lineHeight: 20 },
  doubtImg: { width: "100%", height: 150, borderRadius: radii.md },
  ansBox: { padding: 12, borderRadius: radii.md, borderWidth: 1, gap: 4 },
  ansBy: { fontSize: 12, fontWeight: "800" },
  ansBody: { fontSize: 13, lineHeight: 19 },
  date: { fontSize: 11 },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center" },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  input: { height: 46, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
  photoBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: radii.md, borderWidth: 1 },
  photoBtnText: { fontSize: 12.5, fontWeight: "700" },
  removePhoto: { position: "absolute", top: 8, right: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(15,23,42,0.7)", alignItems: "center", justifyContent: "center" },
});
