import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function TeacherLeaveScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [reason, setReason] = useState("");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["my-leaves"],
    queryFn: api.listMyLeaves,
  });

  const submitMut = useMutation({
    mutationFn: api.createLeaveRequest,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["my-leaves"] });
      setOpen(false);
      setReason("");
      Alert.alert("Submitted", "Your leave request has been sent to Admin.");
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
          <View>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Leave Requests</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>Track and submit faculty leave applications</Text>
          </View>
          <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => setOpen(true)}>
            <Plus size={16} color={colors.white} />
            <Text style={styles.addText}>Apply</Text>
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <SkeletonBox height={100} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !data || data.length === 0 ? (
          <EmptyState title="No leave requests" subtitle="Tap Apply if you need time off." />
        ) : (
          data.map((lr) => (
            <Card key={lr.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.dates, { color: palette.textPrimary }]}>{lr.from_date} → {lr.to_date}</Text>
                <Badge label={lr.status} tone={lr.status === "approved" ? "green" : lr.status === "rejected" ? "red" : "amber"} />
              </View>
              <Text style={[styles.reason, { color: palette.textSecondary }]}>{lr.reason}</Text>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 12 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Apply for Leave</Text>
            <Text style={[styles.label, { color: palette.textSecondary }]}>From Date (YYYY-MM-DD)</Text>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={fromDate} onChangeText={setFromDate} placeholder="2026-12-24" placeholderTextColor={palette.textMuted} />
            <Text style={[styles.label, { color: palette.textSecondary }]}>To Date (YYYY-MM-DD)</Text>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={toDate} onChangeText={setToDate} placeholder="2026-12-24" placeholderTextColor={palette.textMuted} />
            <Text style={[styles.label, { color: palette.textSecondary }]}>Reason</Text>
            <TextInput style={[styles.input, { height: 84, textAlignVertical: "top", paddingTop: 10, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={reason} onChangeText={setReason} multiline placeholder="Reason for leave…" placeholderTextColor={palette.textMuted} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Submit" loading={submitMut.isPending} onPress={() => submitMut.mutate({ from_date: fromDate, to_date: toDate, reason })} style={{ flex: 1 }} />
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
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 22, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  dates: { fontSize: 14, fontWeight: "800", color: colors.textPrimary },
  reason: { fontSize: 13, color: colors.textSecondary },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  label: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
