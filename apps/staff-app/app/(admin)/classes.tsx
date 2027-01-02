import React from "react";
import { Alert, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Award, BellRing, CalendarCheck, ChevronRight, Clock, Layers, UserCheck } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminClassesHub() {
  const palette = useThemeColors();
  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });
  const { data: shortage } = useQuery({ queryKey: ["attendance-shortage"], queryFn: () => api.getAttendanceShortage(75) });

  const notifyAbsentMut = useMutation({
    mutationFn: api.notifyAbsentParents,
    onSuccess: (res) => {
      const first = res.absent_contacts?.[0];
      if (first?.parent_phone) {
        const cleanPhone = first.parent_phone.replace(/[^\d]/g, "");
        Alert.alert(
          "Absent Alerts Sent",
          `Sent push alerts to ${res.notified_count} parent(s). You can also send WhatsApp to ${first.student_name}'s parent.`,
          [
            { text: "OK" },
            {
              text: "WhatsApp Parent",
              onPress: () => void Linking.openURL(`https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(first.whatsapp_text)}`),
            },
          ]
        );
      } else {
        Alert.alert("Absent Alerts Sent", `Notified ${res.notified_count} parent(s) about today's absences.`);
      }
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const CARDS = [
    { title: "Batches & Courses", sub: "Create batches, assign teachers & mark attendance", icon: Layers, href: "/(admin)/batches", tone: colors.primaryLight, fg: colors.primary },
    { title: "Timetable & Schedule", sub: "Weekly batch slots, rooms & substitute teachers", icon: Clock, href: "/(admin)/timetable", tone: colors.secondaryLight, fg: colors.secondary },
    { title: "Exams & Report Cards", sub: "Create tests, enter marks & publish results", icon: Award, href: "/staff-tools/exams", tone: colors.accentLight, fg: "#92400E" },
    { title: "Teacher Attendance", sub: "Mark daily faculty presence, late & leave", icon: UserCheck, href: "/(admin)/teacher-attendance", tone: colors.successLight, fg: colors.success },
  ];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>Classes & Academics</Text>
        <Text style={[styles.sub, { color: palette.textSecondary }]}>Batches, Attendance, Exams & Timetable Control</Text>

        <View style={{ gap: 10, marginTop: 6 }}>
          {CARDS.map((c) => {
            const Icon = c.icon;
            return (
              <TouchableOpacity key={c.href} activeOpacity={0.82} onPress={() => router.push(c.href as never)}>
                <Card style={styles.row}>
                  <View style={[styles.iconBox, { backgroundColor: c.tone }]}><Icon size={20} color={c.fg} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{c.title}</Text>
                    <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{c.sub}</Text>
                  </View>
                  <ChevronRight size={18} color={palette.textMuted} />
                </Card>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.secHeader}>
          <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Quick Batch Attendance</Text>
          <TouchableOpacity
            style={[styles.alertBtn, { backgroundColor: palette.errorLight }]}
            onPress={() => notifyAbsentMut.mutate()}
            disabled={notifyAbsentMut.isPending}
          >
            <BellRing size={13} color={palette.error} />
            <Text style={[styles.alertText, { color: palette.error }]}>Notify Absent Parents</Text>
          </TouchableOpacity>
        </View>

        <Card style={{ gap: 8 }}>
          {!batches || batches.length === 0 ? (
            <EmptyState title="No batches" subtitle="Create a batch to start marking attendance." />
          ) : (
            batches.map((b, idx) => (
              <TouchableOpacity
                key={b.id}
                style={[styles.batchRow, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}
                onPress={() => router.push(`/(teacher)/attendance/${b.id}`)}
              >
                <CalendarCheck size={18} color={palette.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{b.name}</Text>
                  <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{b.grade_name} · {b.student_count} students</Text>
                </View>
                <Badge label="Mark →" tone="blue" />
              </TouchableOpacity>
            ))
          )}
        </Card>

        <Text style={[styles.secTitle, { color: palette.textPrimary, marginTop: 6 }]}>Attendance Shortage (&lt;75%)</Text>
        <Card style={{ gap: 8 }}>
          {!shortage || shortage.length === 0 ? (
            <EmptyState title="No shortage alerts" subtitle="All active students are above 75% attendance." />
          ) : (
            shortage.slice(0, 6).map((s) => (
              <View key={s.student_id} style={styles.shortRow}>
                <AlertTriangle size={16} color={palette.error} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{s.full_name}</Text>
                  <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{s.admission_number} · {s.present}/{s.total} days</Text>
                </View>
                <Badge label={`${s.attendance_pct}%`} tone="red" />
              </View>
            ))
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: spacing.lg, gap: 10, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: "800" },
  sub: { fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14 },
  iconBox: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 15, fontWeight: "800" },
  rowSub: { fontSize: 12, marginTop: 2 },
  secHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8 },
  secTitle: { fontSize: 16, fontWeight: "800" },
  alertBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full },
  alertText: { fontSize: 11, fontWeight: "800" },
  batchRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  shortRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
});
