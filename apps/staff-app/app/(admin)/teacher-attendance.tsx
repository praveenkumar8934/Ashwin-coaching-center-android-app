import React, { useEffect, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react-native";
import { formatINR } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function TeacherAttendanceScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);
  const [statuses, setStatuses] = useState<Record<string, string>>({});

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["teacher-attendance", today],
    queryFn: () => api.getTeacherAttendance(today),
  });
  const { data: payroll } = useQuery({
    queryKey: ["teacher-payroll"],
    queryFn: api.getTeacherPayroll,
  });

  useEffect(() => {
    if (!data) return;
    const init: Record<string, string> = {};
    for (const item of data.items) init[item.teacher_staff_id] = item.status;
    setStatuses(init);
  }, [data]);

  const saveMut = useMutation({
    mutationFn: () =>
      api.markTeacherAttendance({
        attendance_date: today,
        records: Object.entries(statuses).map(([teacher_staff_id, status]) => ({ teacher_staff_id, status })),
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["teacher-attendance", today] });
      Alert.alert("Saved", `Marked attendance for ${res.saved} teacher(s).`);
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
          <Text style={[styles.title, { color: palette.textPrimary }]}>Teacher Attendance</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>{today}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.items.length === 0 ? (
          <EmptyState title="No teachers found" subtitle="Add teachers to mark daily faculty attendance." />
        ) : (
          data.items.map((t) => {
            const current = statuses[t.teacher_staff_id] ?? "present";
            return (
              <Card key={t.teacher_staff_id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{t.full_name}</Text>
                  <Text style={[styles.sub, { color: palette.textSecondary }]}>{t.designation}</Text>
                </View>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  {(["present", "absent", "late", "leave"] as const).map((st) => {
                    const active = current === st;
                    return (
                      <TouchableOpacity
                        key={st}
                        onPress={() => setStatuses((p) => ({ ...p, [t.teacher_staff_id]: st }))}
                        style={[styles.pill, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, active && { backgroundColor: st === "present" ? colors.success : st === "absent" ? colors.error : colors.accent, borderColor: "transparent" }]}
                      >
                        <Text style={{ fontSize: 11, fontWeight: "800", color: active ? colors.white : palette.textSecondary }}>{st[0].toUpperCase()}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </Card>
            );
          })
        )}

        {payroll && payroll.length > 0 ? (
          <>
            <Text style={[styles.title, { color: palette.textPrimary, fontSize: 16, marginTop: 10 }]}>Monthly Payroll & Leave Summary</Text>
            {payroll.map((p) => (
              <Card key={p.teacher_staff_id} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{p.full_name}</Text>
                  <Badge label={formatINR(p.net_payable_paise)} tone="green" />
                </View>
                <Text style={[styles.sub, { color: palette.textSecondary }]}>
                  Present: {p.present_days}d · Leave: {p.leave_days}d · Absent: {p.absent_days}d
                </Text>
              </Card>
            ))}
          </>
        ) : null}
      </ScrollView>

      {data && data.items.length > 0 ? (
        <View style={[styles.footer, { backgroundColor: palette.surface, borderTopColor: palette.border }]}>
          <PrimaryButton title="Save Teacher Attendance" loading={saveMut.isPending} onPress={() => saveMut.mutate()} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  scroll: { padding: spacing.lg, gap: 10, paddingBottom: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
  name: { fontSize: 14, fontWeight: "800" },
  pill: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  footer: { padding: spacing.lg, borderTopWidth: 1 },
});
