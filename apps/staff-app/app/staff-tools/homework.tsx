import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Plus, Upload } from "lucide-react-native";
import type { HomeworkSubmissionItem } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function ManageHomeworkScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [subject, setSubject] = useState("Physics");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10));
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [reviewHwId, setReviewHwId] = useState<string | null>(null);
  const [gradeSub, setGradeSub] = useState<HomeworkSubmissionItem | null>(null);
  const [score, setScore] = useState("10");
  const [feedback, setFeedback] = useState("Well done!");

  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["manage-homework"], queryFn: api.manageHomework });
  const { data: subs } = useQuery({
    queryKey: ["hw-subs", reviewHwId],
    enabled: Boolean(reviewHwId),
    queryFn: () => api.listHomeworkSubmissions(reviewHwId!),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api.createHomework({
        batch_id: batchId || (batches?.[0]?.id ?? ""),
        subject_name: subject,
        title: attachmentUrl ? `${title.trim()} (${attachmentUrl})` : title.trim(),
        due_date: dueDate,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["manage-homework"] });
      setCreateOpen(false);
      setTitle("");
      setAttachmentUrl(null);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const pickAndUploadHw = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", {
        uri: asset.uri,
        name: asset.fileName ?? `hw-${Date.now()}.jpg`,
        type: asset.mimeType ?? "image/jpeg",
      } as unknown as Blob);
      const uploaded = await api.uploadFile(formData, "homework");
      setAttachmentUrl(uploaded.url);
    } catch (e) {
      Alert.alert("Upload Failed", (e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const gradeMut = useMutation({
    mutationFn: () => api.gradeHomeworkSubmission(gradeSub!.id, { score: Number(score) || 0, feedback }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["hw-subs", reviewHwId] });
      setGradeSub(null);
      Alert.alert("Graded", "Submission marked checked.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}><ArrowLeft size={20} color={palette.primary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Homework & Grading</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Assign homework and review submissions</Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => { if (batches?.[0] && !batchId) setBatchId(batches[0].id); setCreateOpen(true); }}>
          <Plus size={16} color={colors.white} /><Text style={styles.addText}>Assign</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}>
        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? (
          <EmptyState title="No homework assigned" subtitle="Tap Assign to create homework for a batch." />
        ) : (
          data.map((hw) => (
            <Card key={hw.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Badge label={hw.subject_name} tone="navy" />
                <Badge label={`${hw.submission_count} submitted`} tone="blue" />
              </View>
              <Text style={[styles.hwTitle, { color: palette.textPrimary }]}>{hw.title}</Text>
              <Text style={[styles.sub, { color: palette.textSecondary }]}>{hw.batch_name} · Due {hw.due_date}</Text>
              <TouchableOpacity style={[styles.revBtn, { backgroundColor: palette.primaryLight }]} onPress={() => setReviewHwId(hw.id)}>
                <CheckCircle2 size={15} color={palette.primary} />
                <Text style={[styles.revText, { color: palette.primary }]}>Review Submissions</Text>
              </TouchableOpacity>
            </Card>
          ))
        )}
      </ScrollView>

      {/* Create Homework Modal */}
      <Modal visible={createOpen} transparent animationType="slide" onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Assign Homework</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {(batches ?? []).map((b) => (
                <TouchableOpacity key={b.id} style={[styles.chip, { backgroundColor: palette.surfaceAlt }, (batchId || batches?.[0]?.id) === b.id && { backgroundColor: palette.primary }]} onPress={() => setBatchId(b.id)}>
                  <Text style={[styles.chipText, { color: palette.textPrimary }, (batchId || batches?.[0]?.id) === b.id && { color: colors.white }]}>{b.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Subject" placeholderTextColor={palette.textMuted} value={subject} onChangeText={setSubject} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Homework title" placeholderTextColor={palette.textMuted} value={title} onChangeText={setTitle} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Due date (YYYY-MM-DD)" placeholderTextColor={palette.textMuted} value={dueDate} onChangeText={setDueDate} />
            <TouchableOpacity style={[styles.uploadBtn, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]} onPress={() => void pickAndUploadHw()} disabled={uploading}>
              <Upload size={15} color={palette.primary} />
              <Text style={[styles.chipText, { color: palette.primary }]}>{uploading ? "Uploading…" : attachmentUrl ? "Photo Attached (R2) ✓" : "Attach Homework Photo (R2)"}</Text>
            </TouchableOpacity>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setCreateOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Assign" loading={createMut.isPending} onPress={() => createMut.mutate()} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>

      {/* Submissions List Modal */}
      <Modal visible={Boolean(reviewHwId)} transparent animationType="slide" onRequestClose={() => setReviewHwId(null)}>
        <View style={styles.backdrop}>
          <Card style={{ maxHeight: "80%", gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Student Submissions</Text>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              {!subs || subs.length === 0 ? (
                <EmptyState title="No submissions yet" subtitle="Students haven't submitted this homework yet." />
              ) : (
                subs.map((s) => (
                  <View key={s.id} style={[styles.subCard, { backgroundColor: palette.surfaceAlt }]}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text style={[styles.hwTitle, { color: palette.textPrimary }]}>{s.student_name}</Text>
                      <Badge label={s.status.toUpperCase()} tone={s.status === "checked" ? "green" : "amber"} />
                    </View>
                    <Text style={[styles.ans, { color: palette.textPrimary }]}>{s.text_answer}</Text>
                    {s.score !== null ? <Text style={[styles.graded, { color: palette.success }]}>Score: {s.score} · {s.feedback}</Text> : null}
                    <TouchableOpacity style={[styles.gradeBtn, { backgroundColor: palette.primary }]} onPress={() => setGradeSub(s)}>
                      <Text style={styles.gradeText}>{s.status === "checked" ? "Edit Grade" : "Grade Submission"}</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </ScrollView>
            <PrimaryButton title="Close" variant="outline" onPress={() => setReviewHwId(null)} />
          </Card>
        </View>
      </Modal>

      {/* Grade Modal */}
      <Modal visible={Boolean(gradeSub)} transparent animationType="fade" onRequestClose={() => setGradeSub(null)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Grade {gradeSub?.student_name}</Text>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} keyboardType="numeric" placeholder="Score (0-100)" placeholderTextColor={palette.textMuted} value={score} onChangeText={setScore} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Feedback" placeholderTextColor={palette.textMuted} value={feedback} onChangeText={setFeedback} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setGradeSub(null)} style={{ flex: 1 }} />
              <PrimaryButton title="Save Grade" loading={gradeMut.isPending} onPress={() => gradeMut.mutate()} style={{ flex: 1 }} />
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
  hwTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  revBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 38, borderRadius: radii.md, backgroundColor: colors.primaryLight },
  revText: { fontSize: 13, fontWeight: "700", color: colors.primary },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, backgroundColor: colors.surfaceAlt },
  chipActive: { backgroundColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: "700", color: colors.textPrimary },
  uploadBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 42, borderWidth: 1.5, borderRadius: radii.md, borderStyle: "dashed" },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
  subCard: { padding: 12, borderRadius: radii.md, backgroundColor: colors.surfaceAlt, gap: 6 },
  ans: { fontSize: 13, color: colors.textPrimary },
  graded: { fontSize: 12, fontWeight: "700", color: colors.success },
  gradeBtn: { alignSelf: "flex-start", backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full },
  gradeText: { color: colors.white, fontSize: 12, fontWeight: "700" },
});
