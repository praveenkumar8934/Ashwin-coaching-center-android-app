import React, { useState } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ChevronRight, CloudOff, CloudUpload, Layers, QrCode, Trash2 } from "lucide-react-native";
import { api } from "@/services/api";
import { listPendingAttendanceDrafts, removePendingAttendanceDraft } from "@/services/storage/sqlite";
import { syncPendingAttendanceDrafts } from "@/services/sync/attendanceSync";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { HoldToConfirmButton } from "@/components/ui/Motion";
import { QrAttendanceScannerModal } from "@/components/QrAttendanceScannerModal";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function TeacherAttendanceHubScreen() {
  const qc = useQueryClient();
  const palette = useThemeColors();
  const [syncing, setSyncing] = useState(false);
  const [qrInput, setQrInput] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanResult, setScanResult] = useState<{ ok: boolean; text: string; id: number } | null>(null);

  const qrMut = useMutation({
    mutationFn: (payload?: string) => api.qrAttendanceCheckin((payload ?? qrInput).trim()),
    onSuccess: (res) => {
      setQrInput("");
      setScanResult({
        ok: true,
        text: `${res.student_name} (${res.admission_number}) — Marked Present`,
        id: Date.now(),
      });
      void qc.invalidateQueries({ queryKey: ["dashboard", "teacher"] });
      if (!scannerOpen) {
        Alert.alert("Marked Present!", `${res.student_name} (${res.admission_number}) checked in for ${res.attendance_date}.`);
      }
    },
    onError: (e: unknown) => {
      const errObj = e as { message?: string; details?: Array<{ field?: string; message?: string }> };
      const detailMsg = errObj?.details?.map((d) => `${d.field ?? "field"}: ${d.message ?? "invalid"}`).join("\n");
      const msg = detailMsg ? `${errObj.message}\n${detailMsg}` : (errObj?.message ?? "Could not mark attendance.");
      setScanResult({ ok: false, text: msg, id: Date.now() });
      if (!scannerOpen) {
        Alert.alert("Check-in Failed", msg);
      }
    },
  });

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["dashboard", "teacher"],
    queryFn: api.getTeacherDashboard,
  });

  const { data: drafts, refetch: refetchDrafts } = useQuery({
    queryKey: ["pending-attendance-drafts"],
    queryFn: listPendingAttendanceDrafts,
  });

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await syncPendingAttendanceDrafts();
      await refetchDrafts();
      void qc.invalidateQueries({ queryKey: ["dashboard", "teacher"] });
      Alert.alert(
        "Sync Complete",
        `Synced: ${res.synced} · Conflicts: ${res.conflicts} · Failed: ${res.failed}`
      );
    } finally {
      setSyncing(false);
    }
  };

  // Deduplicate batches across multiple subjects
  const uniqueBatches = Array.from(
    new Map((data?.assigned_batches ?? []).map((b) => [b.id, b])).values()
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              void refetch();
              void refetchDrafts();
            }}
            tintColor={palette.primary}
          />
        }
      >
        <Text style={[styles.title, { color: palette.textPrimary }]}>Attendance Register</Text>
        <Text style={[styles.sub, { color: palette.textSecondary }]}>Select an assigned batch for 1-tap attendance marking</Text>

        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <QrCode size={18} color={palette.primary} />
            <Text style={{ fontSize: 14, fontWeight: "800", color: palette.textPrimary }}>QR / ID Quick Check-In (2s)</Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              style={{
                flex: 1,
                height: 42,
                borderWidth: 1,
                borderColor: palette.border,
                borderRadius: radii.md,
                paddingHorizontal: 10,
                color: palette.textPrimary,
                backgroundColor: palette.surfaceAlt,
              }}
              placeholder="Admission No. or QR code (ACC-STU:...)"
              placeholderTextColor={palette.textMuted}
              autoCapitalize="characters"
              value={qrInput}
              onChangeText={setQrInput}
            />
            <PrimaryButton
              title="Mark"
              loading={qrMut.isPending}
              onPress={() => {
                if (!qrInput.trim()) {
                  Alert.alert("Enter ID", "Enter student admission number or QR payload.");
                  return;
                }
                qrMut.mutate(qrInput.trim());
              }}
            />
            <TouchableOpacity
              style={{
                width: 44,
                height: 44,
                borderRadius: radii.md,
                backgroundColor: palette.primaryLight,
                borderWidth: 1,
                borderColor: palette.border,
                alignItems: "center",
                justifyContent: "center",
              }}
              activeOpacity={0.8}
              onPress={() => setScannerOpen(true)}
            >
              <Camera size={20} color={palette.primary} />
            </TouchableOpacity>
          </View>
        </Card>

        <QrAttendanceScannerModal
          visible={scannerOpen}
          onClose={() => {
            setScannerOpen(false);
            setScanResult(null);
          }}
          isSubmitting={qrMut.isPending}
          lastResult={scanResult}
          onScanned={(payload) => {
            setQrInput(payload);
            qrMut.mutate(payload);
          }}
        />

        {drafts && drafts.length > 0 ? (
          <Card style={{ ...styles.offlineCard, backgroundColor: palette.accentLight }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <CloudOff size={18} color="#92400E" />
              <Text style={styles.offlineTitle}>{drafts.length} Offline Draft(s) Queued</Text>
            </View>
            {drafts.map((d) => (
              <View key={d.id} style={styles.draftRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.draftName, { color: palette.textPrimary }]}>{d.batch_name || d.batch_id}</Text>
                  <Text style={styles.draftSub}>
                    {d.attendance_date} · {d.status.toUpperCase()}
                    {d.last_error ? ` — ${d.last_error}` : ""}
                  </Text>
                </View>
                <HoldToConfirmButton
                  compact
                  label="Hold Discard"
                  holdingLabel="Discarding..."
                  onConfirm={async () => {
                    await removePendingAttendanceDraft(d.id);
                    void refetchDrafts();
                  }}
                  icon={<Trash2 size={13} color={palette.error} />}
                />
              </View>
            ))}
            <PrimaryButton title={syncing ? "Syncing…" : "Sync Pending Attendance"} loading={syncing} onPress={handleSync} />
          </Card>
        ) : (
          <View style={[styles.syncedBanner, { backgroundColor: palette.successLight }]}>
            <CloudUpload size={16} color={palette.success} />
            <Text style={[styles.syncedText, { color: palette.success }]}>All attendance records synced with Neon</Text>
          </View>
        )}

        {isLoading ? (
          <SkeletonBox height={120} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : uniqueBatches.length === 0 ? (
          <EmptyState title="No assigned batches" subtitle="Ask an Admin to assign batches to your profile." />
        ) : (
          uniqueBatches.map((b) => (
            <TouchableOpacity key={b.id} activeOpacity={0.82} onPress={() => router.push(`/(teacher)/attendance/${b.id}`)}>
              <Card style={styles.batchCard}>
                <View style={[styles.iconBox, { backgroundColor: palette.primaryLight }]}><Layers size={20} color={palette.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.batchName, { color: palette.textPrimary }]}>{b.name}</Text>
                  <Text style={[styles.batchSub, { color: palette.textSecondary }]}>{b.grade_name} · {b.student_count} active students</Text>
                </View>
                <Badge label="Mark" tone="blue" />
                <ChevronRight size={18} color={palette.textMuted} style={{ marginLeft: 6 }} />
              </Card>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 13, color: colors.textSecondary },
  syncedBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.successLight, padding: 10, borderRadius: radii.md },
  syncedText: { fontSize: 12, fontWeight: "700", color: "#166534" },
  offlineCard: { backgroundColor: colors.accentLight, borderColor: "#FCD34D", gap: 10 },
  offlineTitle: { fontSize: 14, fontWeight: "800", color: "#92400E" },
  draftRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6, borderTopWidth: 1, borderTopColor: "rgba(146,64,14,0.15)" },
  draftName: { fontSize: 13, fontWeight: "700", color: colors.textPrimary },
  draftSub: { fontSize: 11, color: "#92400E", marginTop: 2 },
  batchCard: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  batchName: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  batchSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
});
