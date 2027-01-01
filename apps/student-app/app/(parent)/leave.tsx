import React, { useState } from "react";
import { Alert, KeyboardAvoidingView, Linking, Modal, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Phone, Plus } from "lucide-react-native";
import { formatPhoneDisplay, sanitizePhoneForTel } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function ParentLeaveAndSupportScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const activeChildId = useAuthStore((s) => s.activeChildId) ?? user?.linked_children?.[0]?.id;
  const activeChild = user?.linked_children?.find((c) => c.id === activeChildId);

  const [open, setOpen] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [reason, setReason] = useState("");

  const { data: cfg } = useQuery({ queryKey: ["app-config"], queryFn: api.getAppConfig });
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["my-leaves"], queryFn: api.listMyLeaves });

  const submitMut = useMutation({
    mutationFn: api.createLeaveRequest,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["my-leaves"] });
      setOpen(false);
      setReason("");
      Alert.alert("Leave Submitted", `Leave request submitted for ${activeChild?.full_name ?? "your child"}.`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const supportPhone = cfg?.support_phone ?? "+919820000000";

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        <View style={styles.header}>
          <View>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Leave & Contact</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>{activeChild ? `For ${activeChild.full_name}` : "Submit child leave & reach office"}</Text>
          </View>
          {activeChildId ? (
            <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => setOpen(true)}>
              <Plus size={16} color={colors.white} />
              <Text style={styles.addText}>Request</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <Card style={{ ...styles.supportCard, backgroundColor: palette.primaryLight, borderColor: palette.border }}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.supTitle, { color: palette.textPrimary }]}>Contact Ashwin Coaching Center</Text>
            <Text style={[styles.supPhone, { color: palette.textSecondary }]}>{formatPhoneDisplay(supportPhone)}</Text>
          </View>
          <TouchableOpacity
            style={[styles.callBtn, { backgroundColor: palette.success }]}
            onPress={() => {
              const dial = sanitizePhoneForTel(supportPhone);
              if (!dial) return;
              void Linking.openURL(`tel:${dial}`).catch(() => {
                Alert.alert("Unable to Call", "Could not open the phone dialer.");
              });
            }}
          >
            <Phone size={16} color={colors.white} />
            <Text style={styles.callText}>Call</Text>
          </TouchableOpacity>
        </Card>

        <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Submitted Leave Requests</Text>
        {isLoading ? (
          <SkeletonBox height={90} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !data || data.length === 0 ? (
          <EmptyState title="No leave requests" subtitle="Tap Request to submit a leave application for your child." />
        ) : (
          data.map((lr) => (
            <Card key={lr.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.dates, { color: palette.textPrimary }]}>{lr.student_name ?? "Student"} · {lr.from_date} → {lr.to_date}</Text>
                <Badge label={lr.status} tone={lr.status === "approved" ? "green" : lr.status === "rejected" ? "red" : "amber"} />
              </View>
              <Text style={[styles.reason, { color: palette.textSecondary }]}>{lr.reason}</Text>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }} keyboardShouldPersistTaps="handled">
            <Card style={{ gap: 12 }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Leave Request ({activeChild?.full_name})</Text>
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={fromDate} onChangeText={setFromDate} placeholder="From (YYYY-MM-DD)" placeholderTextColor={palette.textMuted} />
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={toDate} onChangeText={setToDate} placeholder="To (YYYY-MM-DD)" placeholderTextColor={palette.textMuted} />
              <TextInput style={[styles.input, { height: 84, textAlignVertical: "top", paddingTop: 10, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={reason} onChangeText={setReason} multiline placeholder="Reason…" placeholderTextColor={palette.textMuted} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
                <PrimaryButton
                  title="Submit"
                  loading={submitMut.isPending}
                  onPress={() => {
                    if (!reason.trim()) {
                      Alert.alert("Missing Reason", "Please enter a reason for leave.");
                      return;
                    }
                    submitMut.mutate({ from_date: fromDate.trim(), to_date: toDate.trim(), reason: reason.trim(), student_id: activeChildId });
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
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 22, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  supportCard: { flexDirection: "row", alignItems: "center", backgroundColor: colors.primaryLight, borderColor: "#BFDBFE" },
  supTitle: { fontSize: 14, fontWeight: "800", color: colors.primary },
  supPhone: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  callBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radii.full },
  callText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  secTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary, marginTop: 4 },
  dates: { fontSize: 13, fontWeight: "800", color: colors.textPrimary, flex: 1 },
  reason: { fontSize: 13, color: colors.textSecondary },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
