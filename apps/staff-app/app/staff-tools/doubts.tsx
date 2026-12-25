import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageSquareReply } from "lucide-react-native";
import type { ManagedDoubtItem } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function DoubtsInboxScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [activeDoubt, setActiveDoubt] = useState<ManagedDoubtItem | null>(null);
  const [answer, setAnswer] = useState("");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["manage-doubts"], queryFn: api.manageDoubts });

  const replyMut = useMutation({
    mutationFn: () => api.answerDoubt(activeDoubt!.id, answer.trim()),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["manage-doubts"] });
      setActiveDoubt(null);
      setAnswer("");
      Alert.alert("Reply Sent", "Student has been notified.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}><ArrowLeft size={20} color={palette.primary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Student Doubts Inbox</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Answer questions from assigned students</Text>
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
              {d.answer ? <Text style={[styles.ansText, { color: palette.success }]}>Reply: {d.answer}</Text> : null}
              <TouchableOpacity
                style={[styles.replyBtn, { backgroundColor: palette.primary }]}
                onPress={() => {
                  setActiveDoubt(d);
                  setAnswer(d.answer ?? "");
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
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Reply to {activeDoubt?.student_name}</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>{activeDoubt?.question}</Text>
            <TextInput
              style={[styles.textArea, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
              multiline
              placeholder="Write a clear explanation…"
              placeholderTextColor={palette.textMuted}
              value={answer}
              onChangeText={setAnswer}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setActiveDoubt(null)} style={{ flex: 1 }} />
              <PrimaryButton title="Send Answer" loading={replyMut.isPending} onPress={() => replyMut.mutate()} style={{ flex: 1 }} />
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
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  qText: { fontSize: 14, fontWeight: "800", color: colors.textPrimary },
  ansText: { fontSize: 13, color: colors.success, fontWeight: "600" },
  replyBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 38, borderRadius: radii.md, backgroundColor: colors.primary },
  replyText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 17, fontWeight: "800", color: colors.textPrimary },
  textArea: { height: 110, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, padding: 12, textAlignVertical: "top", color: colors.textPrimary },
});
