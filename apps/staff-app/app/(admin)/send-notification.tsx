import React, { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Send } from "lucide-react-native";
import type { SendNotificationPayload } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { Card, PrimaryButton } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

const AUDIENCES: Array<{ key: SendNotificationPayload["audience_type"]; label: string }> = [
  { key: "all_users", label: "All Users" },
  { key: "all_students", label: "All Students" },
  { key: "all_parents", label: "All Parents" },
  { key: "all_teachers", label: "All Teachers" },
  { key: "batches", label: "Specific Batches" },
];

const CATEGORIES = [
  { key: "announcement", label: "Announcement" },
  { key: "holiday", label: "Holiday" },
  { key: "timetable", label: "Timetable" },
  { key: "exam", label: "Exam Update" },
  { key: "fee_reminder", label: "Fee Reminder" },
  { key: "emergency", label: "Emergency" },
];

export default function SendNotificationScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [audience, setAudience] = useState<SendNotificationPayload["audience_type"]>("all_users");
  const [category, setCategory] = useState("announcement");
  const [severity, setSeverity] = useState<"info" | "warning" | "urgent">("info");
  const [selectedBatches, setSelectedBatches] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");

  const { data: batches } = useQuery({
    queryKey: ["batches"],
    queryFn: api.listBatches,
  });

  const sendMut = useMutation({
    mutationFn: () =>
      api.sendNotification({
        title: title.trim(),
        message: message.trim(),
        notification_type: category,
        severity: category === "emergency" ? "urgent" : severity,
        audience_type: audience,
        batch_ids: audience === "batches" ? selectedBatches : undefined,
        attachment_url: attachmentUrl.trim() || undefined,
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["audit-logs"] });
      Alert.alert("Notifications Sent", `Delivered to ${res.sent_count} recipient(s).`, [
        { text: "OK", onPress: () => router.back() },
      ]);
    },
    onError: (e) => Alert.alert("Could not send", (e as Error).message),
  });

  const toggleBatch = (id: string) => {
    setSelectedBatches((prev) => (prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id]));
  };

  const submit = () => {
    if (!title.trim() || !message.trim()) {
      Alert.alert("Missing Details", "Please enter both a title and a message.");
      return;
    }
    if (audience === "batches" && selectedBatches.length === 0) {
      Alert.alert("Select Batches", "Choose at least one batch to notify.");
      return;
    }
    sendMut.mutate();
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <ArrowLeft size={18} color={palette.primary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Broadcast Notification</Text>
            <Text style={[styles.sub, { color: palette.textMuted }]}>Real-time WebSocket + mobile push delivery</Text>
          </View>
          <Send size={20} color={palette.primary} />
        </View>

        <Card>
          <Text style={[styles.label, { color: palette.textPrimary }]}>Target Audience</Text>
          <View style={styles.chips}>
            {AUDIENCES.map((a) => (
              <TouchableOpacity
                key={a.key}
                style={[styles.chip, { backgroundColor: palette.background, borderColor: palette.border }, audience === a.key && { backgroundColor: palette.primary, borderColor: palette.primary }]}
                onPress={() => setAudience(a.key)}
              >
                <Text style={[styles.chipText, { color: palette.textSecondary }, audience === a.key && styles.chipTextActive]}>{a.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {audience === "batches" && batches ? (
            <>
              <Text style={[styles.label, { color: palette.textPrimary }]}>Select Batches</Text>
              <View style={styles.chips}>
                {batches.map((b) => {
                  const active = selectedBatches.includes(b.id);
                  return (
                    <TouchableOpacity
                      key={b.id}
                      style={[styles.chip, { backgroundColor: palette.background, borderColor: palette.border }, active && { backgroundColor: palette.primary, borderColor: palette.primary }]}
                      onPress={() => toggleBatch(b.id)}
                    >
                      <Text style={[styles.chipText, { color: palette.textSecondary }, active && styles.chipTextActive]}>{b.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          ) : null}

          <Text style={[styles.label, { color: palette.textPrimary }]}>Category</Text>
          <View style={styles.chips}>
            {CATEGORIES.map((c) => (
              <TouchableOpacity
                key={c.key}
                style={[styles.chip, { backgroundColor: palette.background, borderColor: palette.border }, category === c.key && { backgroundColor: palette.primary, borderColor: palette.primary }]}
                onPress={() => setCategory(c.key)}
              >
                <Text style={[styles.chipText, { color: palette.textSecondary }, category === c.key && styles.chipTextActive]}>{c.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.label, { color: palette.textPrimary }]}>Priority</Text>
          <View style={styles.chips}>
            {(["info", "warning", "urgent"] as const).map((lvl) => (
              <TouchableOpacity
                key={lvl}
                style={[styles.chip, { backgroundColor: palette.background, borderColor: palette.border }, severity === lvl && { backgroundColor: palette.primary, borderColor: palette.primary }]}
                onPress={() => setSeverity(lvl)}
              >
                <Text style={[styles.chipText, { color: palette.textSecondary }, severity === lvl && styles.chipTextActive]}>{lvl.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.label, { color: palette.textPrimary }]}>Title</Text>
          <TextInput
            style={[styles.input, { backgroundColor: palette.background, borderColor: palette.border, color: palette.textPrimary }]}
            placeholder="e.g. Sunday Doubt Clearing Session"
            placeholderTextColor={palette.textMuted}
            value={title}
            onChangeText={setTitle}
          />

          <Text style={[styles.label, { color: palette.textPrimary }]}>Message</Text>
          <TextInput
            style={[styles.input, { minHeight: 90, textAlignVertical: "top", backgroundColor: palette.background, borderColor: palette.border, color: palette.textPrimary }]}
            multiline
            placeholder="Write the full notification message..."
            placeholderTextColor={palette.textMuted}
            value={message}
            onChangeText={setMessage}
          />

          <Text style={[styles.label, { color: palette.textPrimary }]}>Attachment URL (Optional)</Text>
          <TextInput
            style={[styles.input, { backgroundColor: palette.background, borderColor: palette.border, color: palette.textPrimary }]}
            placeholder="https://..."
            placeholderTextColor={palette.textMuted}
            autoCapitalize="none"
            value={attachmentUrl}
            onChangeText={setAttachmentUrl}
          />

          <PrimaryButton title="Send Real-Time Notification" onPress={submit} loading={sendMut.isPending} style={{ marginTop: 18 }} />
        </Card>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 40 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: radii.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800", color: colors.primary },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  label: { fontSize: 13, fontWeight: "700", color: colors.textPrimary, marginTop: 12, marginBottom: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
  chipTextActive: { color: colors.white },
  input: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.textPrimary },
});
