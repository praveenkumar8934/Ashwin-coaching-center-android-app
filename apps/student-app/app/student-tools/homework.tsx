import React, { useMemo, useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, BookOpen, CheckCircle2, Paperclip, Send } from "lucide-react-native";
import type { StudentHomeworkItem } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function StudentHomeworkScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const { data: dash } = useQuery({
    queryKey: ["dashboard", "student"],
    queryFn: api.getStudentDashboard,
    enabled: user?.role_code === "student",
  });
  const studentId = dash?.student_id;

  const [tab, setTab] = useState<"all" | "pending" | "submitted">("all");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [selectedHw, setSelectedHw] = useState<StudentHomeworkItem | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["student-homework", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.listStudentHomework(studentId!),
  });

  const submitMut = useMutation({
    mutationFn: () => {
      const fullAnswer = attachmentUrl
        ? `${answerText.trim()}\n[Attachment: ${attachmentUrl}]`
        : answerText.trim();
      return api.submitHomework(selectedHw!.id, fullAnswer);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["student-homework", studentId] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "student"] });
      setSelectedHw(null);
      setAnswerText("");
      setAttachmentUrl(null);
      Alert.alert("Homework Submitted", "Your answer has been saved and sent to your teacher.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const pickAttachment = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.75,
    });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    setUploading(true);
    try {
      const formData = new FormData();
      const filename = asset.fileName ?? `homework-${Date.now()}.jpg`;
      const mime = asset.mimeType ?? "image/jpeg";
      formData.append("file", { uri: asset.uri, name: filename, type: mime } as unknown as Blob);
      const uploaded = await api.uploadFile(formData, "homework");
      setAttachmentUrl(uploaded.url);
    } catch (e) {
      Alert.alert("Upload Failed", (e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const todayStr = new Date().toISOString().slice(0, 10);
  const subjects = useMemo(() => {
    const set = new Set<string>();
    for (const hw of data ?? []) set.add(hw.subject_name);
    return ["all", ...Array.from(set)];
  }, [data]);

  const overdueCount = useMemo(
    () => (data ?? []).filter((hw) => hw.submission_status === "pending" && hw.due_date < todayStr).length,
    [data, todayStr]
  );

  const filtered = (data ?? []).filter((hw) => {
    if (subjectFilter !== "all" && hw.subject_name !== subjectFilter) return false;
    if (tab === "pending") return hw.submission_status === "pending";
    if (tab === "submitted") return hw.submission_status !== "pending";
    return true;
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.secondary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Homework & Assignments</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Track due dates and submit your work</Text>
        </View>
      </View>

      <View style={styles.tabs}>
        {(["all", "pending", "submitted"] as const).map((t) => (
          <TouchableOpacity key={t} style={[styles.tabPill, { backgroundColor: palette.surface, borderColor: palette.border }, tab === t && { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => setTab(t)}>
            <Text style={[styles.tabText, { color: palette.textSecondary }, tab === t && { color: colors.white }]}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {subjects.length > 2 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subFilterRow}>
          {subjects.map((sub) => (
            <TouchableOpacity
              key={sub}
              style={[styles.subChip, { backgroundColor: palette.surface, borderColor: palette.border }, subjectFilter === sub && { backgroundColor: palette.secondary, borderColor: palette.secondary }]}
              onPress={() => setSubjectFilter(sub)}
            >
              <Text style={[styles.subChipText, { color: palette.textSecondary }, subjectFilter === sub && { color: colors.white }]}>
                {sub === "all" ? "All Subjects" : sub}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        {overdueCount > 0 ? (
          <View style={styles.overdueBanner}>
            <AlertTriangle size={16} color={colors.error} />
            <Text style={styles.overdueText}>{overdueCount} overdue assignment(s) pending submission!</Text>
          </View>
        ) : null}
        {isLoading ? (
          <SkeletonBox height={110} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : filtered.length === 0 ? (
          <EmptyState title="No homework here" subtitle="All caught up in this category." />
        ) : (
          filtered.map((hw) => {
            const isPending = hw.submission_status === "pending";
            const isOverdue = isPending && hw.due_date < todayStr;
            return (
              <Card key={hw.id} style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Badge label={hw.subject_name} tone="navy" />
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    {isOverdue ? <Badge label="OVERDUE" tone="red" /> : null}
                    <Badge label={hw.submission_status.toUpperCase()} tone={isPending ? "amber" : "green"} />
                  </View>
                </View>
                <Text style={[styles.hwTitle, { color: palette.textPrimary }]}>{hw.title}</Text>
                <Text style={[styles.due, { color: palette.textSecondary }]}>Due: {hw.due_date}</Text>

                {hw.text_answer ? (
                  <View style={styles.ansBox}>
                    <Text style={styles.ansLabel}>Your Submission:</Text>
                    <Text style={styles.ansBody}>{hw.text_answer}</Text>
                  </View>
                ) : null}

                {hw.score !== null ? (
                  <Text style={styles.scoreText}>Score: {hw.score} {hw.feedback ? `· ${hw.feedback}` : ""}</Text>
                ) : null}

                <TouchableOpacity
                  style={[styles.actionBtn, !isPending && { backgroundColor: colors.surfaceAlt }]}
                  onPress={() => {
                    setSelectedHw(hw);
                    setAnswerText(hw.text_answer ?? "");
                  }}
                >
                  {isPending ? <Send size={14} color={colors.white} /> : <CheckCircle2 size={14} color={colors.primary} />}
                  <Text style={[styles.actionText, !isPending && { color: colors.primary }]}>
                    {isPending ? "Submit Homework" : "Update Submission"}
                  </Text>
                </TouchableOpacity>
              </Card>
            );
          })
        )}
      </ScrollView>

      <Modal visible={Boolean(selectedHw)} transparent animationType="slide" onRequestClose={() => setSelectedHw(null)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <BookOpen size={18} color={colors.primary} />
              <Text style={styles.modalTitle} numberOfLines={2}>{selectedHw?.title}</Text>
            </View>
            <Text style={styles.due}>{selectedHw?.subject_name} · Due {selectedHw?.due_date}</Text>
            <TextInput
              style={styles.textArea}
              multiline
              placeholder="Write your solution summary, notebook reference, or answer here…"
              placeholderTextColor={colors.textMuted}
              value={answerText}
              onChangeText={setAnswerText}
            />
            <TouchableOpacity style={styles.attachBtn} onPress={() => { void pickAttachment(); }} disabled={uploading}>
              <Paperclip size={15} color={colors.secondary} />
              <Text style={styles.attachBtnText}>
                {uploading ? "Uploading to R2…" : attachmentUrl ? "Photo Uploaded (R2) ✓" : "Attach Photo / Worksheet (R2)"}
              </Text>
            </TouchableOpacity>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setSelectedHw(null)} style={{ flex: 1 }} />
              <PrimaryButton
                title="Submit"
                loading={submitMut.isPending}
                onPress={() => {
                  if (answerText.trim().length < 3) {
                    Alert.alert("Validation", "Please write at least a brief answer.");
                    return;
                  }
                  submitMut.mutate();
                }}
                style={{ flex: 1 }}
              />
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
  tabs: { flexDirection: "row", gap: 8, paddingHorizontal: spacing.lg, marginBottom: 6 },
  tabPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  tabPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  hwTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  due: { fontSize: 12, color: colors.textSecondary },
  ansBox: { backgroundColor: colors.surfaceAlt, padding: 10, borderRadius: radii.sm },
  ansLabel: { fontSize: 11, fontWeight: "800", color: colors.textSecondary },
  ansBody: { fontSize: 13, color: colors.textPrimary, marginTop: 2 },
  scoreText: { fontSize: 13, fontWeight: "800", color: colors.success },
  actionBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 42, borderRadius: radii.md, backgroundColor: colors.primary, marginTop: 4 },
  actionText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 16, fontWeight: "800", color: colors.textPrimary, flex: 1 },
  textArea: { height: 120, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, padding: 12, textAlignVertical: "top", color: colors.textPrimary, fontSize: 14 },
  subFilterRow: { gap: 8, paddingHorizontal: spacing.lg, paddingBottom: 6 },
  subChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radii.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  subChipActive: { backgroundColor: colors.secondary, borderColor: colors.secondary },
  subChipText: { fontSize: 11, fontWeight: "700", color: colors.textSecondary },
  overdueBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.errorLight, padding: 12, borderRadius: radii.md, borderWidth: 1, borderColor: "#FCA5A5" },
  overdueText: { fontSize: 13, fontWeight: "700", color: "#991B1B", flex: 1 },
  attachBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.secondaryLight, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radii.md },
  attachBtnText: { fontSize: 13, fontWeight: "700", color: colors.secondary },
});
