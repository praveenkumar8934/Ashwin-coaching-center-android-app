import React, { useEffect, useState } from "react";
import { Alert, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2 } from "lucide-react-native";
import { CoachingApiError } from "@coachingos/api-client";
import type { AttendanceStatus } from "@coachingos/shared-types";
import { makeIdempotencyKey } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { savePendingAttendanceDraft } from "@/services/storage/sqlite";
import { Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

function isoDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export default function MarkBatchAttendanceScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  const qc = useQueryClient();
  const [selectedDate, setSelectedDate] = useState(isoDateOffset(0));
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>({});

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["batch-roster", batchId, selectedDate],
    queryFn: () => api.getBatchRoster(batchId, selectedDate),
    enabled: Boolean(batchId),
  });

  useEffect(() => {
    if (!data) return;
    const initial: Record<string, AttendanceStatus> = {};
    for (const s of data.students) {
      // Default unmarked students to "present" for rapid 1-tap exception marking
      initial[s.student_id] = s.status ?? "present";
    }
    setStatuses(initial);
  }, [data]);

  const submitMut = useMutation({
    mutationFn: async () => {
      if (!data) throw new Error("Roster not loaded");
      const records = data.students.map((s) => ({
        student_id: s.student_id,
        status: statuses[s.student_id] ?? "present",
      }));
      const mutationId = makeIdempotencyKey(`att_${batchId}_${selectedDate}`);

      try {
        return await api.markBatchAttendance(batchId, {
          attendance_date: selectedDate,
          base_version: data.current_version,
          client_mutation_id: mutationId,
          records,
        });
      } catch (err) {
        if (err instanceof CoachingApiError && err.code === "NETWORK_ERROR") {
          await savePendingAttendanceDraft({
            client_mutation_id: mutationId,
            batch_id: batchId,
            batch_name: data.batch.name,
            attendance_date: selectedDate,
            records,
            base_version: data.current_version,
          });
          void qc.invalidateQueries({ queryKey: ["pending-attendance-drafts"] });
          return null;
        }
        throw err;
      }
    },
    onSuccess: (res) => {
      if (!res) {
        Alert.alert(
          "Saved Offline",
          "No connection right now. Your attendance draft was saved to SQLite and can be synced when online.",
          [{ text: "OK", onPress: () => router.back() }]
        );
        return;
      }
      void qc.invalidateQueries({ queryKey: ["batch-roster", batchId, selectedDate] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "teacher"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert(
        "Attendance Saved",
        `Present: ${res.present_count} · Absent: ${res.absent_count} · Late: ${res.late_count}\nParent alerts sent: ${res.alerts_created}`,
        [{ text: "Done", onPress: () => router.back() }]
      );
    },
    onError: (err) => {
      if (err instanceof CoachingApiError && err.status === 409) {
        Alert.alert("Sync Conflict Detected", err.message, [
          { text: "Reload Server Data", onPress: () => { void refetch(); } },
        ]);
      } else {
        Alert.alert("Error", (err as Error).message);
      }
    },
  });

  const counts = Object.values(statuses).reduce(
    (acc, st) => {
      if (st === "present") acc.present += 1;
      else if (st === "absent") acc.absent += 1;
      else if (st === "late") acc.late += 1;
      return acc;
    },
    { present: 0, absent: 0, late: 0 }
  );

  const markAllPresent = () => {
    if (!data) return;
    const next: Record<string, AttendanceStatus> = {};
    for (const s of data.students) next[s.student_id] = "present";
    setStatuses(next);
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={20} color={colors.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{data?.batch.name ?? "Mark Attendance"}</Text>
          <Text style={styles.sub}>{selectedDate} · Server v{data?.current_version ?? 0}</Text>
        </View>
        <TouchableOpacity style={styles.allBtn} onPress={markAllPresent}>
          <CheckCircle2 size={14} color={colors.success} />
          <Text style={styles.allText}>All P</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.dateBar}>
        {[
          { label: "Today", date: isoDateOffset(0) },
          { label: "Yesterday", date: isoDateOffset(1) },
        ].map((d) => {
          const active = selectedDate === d.date;
          return (
            <TouchableOpacity
              key={d.date}
              style={[styles.datePill, active && styles.datePillActive]}
              onPress={() => setSelectedDate(d.date)}
            >
              <Text style={[styles.dateText, active && { color: colors.white }]}>{d.label} ({d.date.slice(5)})</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.summaryBar}>
        <Text style={[styles.sumItem, { color: colors.success }]}>Present: {counts.present}</Text>
        <Text style={[styles.sumItem, { color: colors.error }]}>Absent: {counts.absent}</Text>
        <Text style={[styles.sumItem, { color: "#B45309" }]}>Late: {counts.late}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {isLoading ? (
          <>
            <SkeletonBox height={72} />
            <SkeletonBox height={72} />
          </>
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !data || data.students.length === 0 ? (
          <EmptyState title="No active students" subtitle="Enroll students in this batch to mark attendance." />
        ) : (
          data.students.map((st) => {
            const current = statuses[st.student_id] ?? "present";
            return (
              <Card key={st.student_id} style={styles.studentRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stName}>{st.full_name}</Text>
                  <Text style={styles.stAdm}>{st.admission_number}</Text>
                </View>
                <View style={styles.btnGroup}>
                  {(
                    [
                      { code: "present", label: "P", activeBg: colors.success },
                      { code: "absent", label: "A", activeBg: colors.error },
                      { code: "late", label: "L", activeBg: colors.accent },
                    ] as const
                  ).map((opt) => {
                    const isSelected = current === opt.code;
                    return (
                      <TouchableOpacity
                        key={opt.code}
                        onPress={() => setStatuses((prev) => ({ ...prev, [st.student_id]: opt.code }))}
                        style={[
                          styles.tapBtn,
                          isSelected && { backgroundColor: opt.activeBg, borderColor: opt.activeBg },
                        ]}
                      >
                        <Text style={[styles.tapText, isSelected && { color: colors.white }]}>{opt.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      {data && data.students.length > 0 ? (
        <View style={styles.footer}>
          <PrimaryButton
            title={submitMut.isPending ? "Submitting…" : "Submit Attendance"}
            loading={submitMut.isPending}
            onPress={() => submitMut.mutate()}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 17, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  allBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.successLight, paddingHorizontal: 10, paddingVertical: 7, borderRadius: radii.full },
  allText: { fontSize: 12, fontWeight: "800", color: "#166534" },
  dateBar: { flexDirection: "row", gap: 8, paddingHorizontal: spacing.lg, marginBottom: 8 },
  datePill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  datePillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dateText: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  summaryBar: { flexDirection: "row", justifyContent: "space-around", paddingVertical: 8, marginHorizontal: spacing.lg, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border },
  sumItem: { fontSize: 12, fontWeight: "800" },
  scroll: { padding: spacing.lg, gap: 10, paddingBottom: 24 },
  studentRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
  stName: { fontSize: 14, fontWeight: "800", color: colors.textPrimary },
  stAdm: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  btnGroup: { flexDirection: "row", gap: 8 },
  tapBtn: { width: 44, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  tapText: { fontSize: 14, fontWeight: "800", color: colors.textSecondary },
  footer: { padding: spacing.lg, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
});
