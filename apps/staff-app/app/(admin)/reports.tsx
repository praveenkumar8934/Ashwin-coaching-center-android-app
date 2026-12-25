import React from "react";
import { Alert, RefreshControl, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BarChart3, CalendarCheck, Download, FileCheck2, GraduationCap, IndianRupee } from "lucide-react-native";
import { formatINR } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Card, ErrorState, KpiTile, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, spacing } from "@/theme/tokens";

export default function AdminReportsScreen() {
  const palette = useThemeColors();
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["admin-reports-summary"],
    queryFn: api.getReportsSummary,
  });

  const exportAll = async () => {
    try {
      const csvRes = await api.exportStudentsCsv();
      const summary = data
        ? `Summary\nTotal Students,${data.total_students}\nActive Students,${data.active_students}\nAttendance %,${data.overall_attendance_pct}%\nCollected INR,${data.collected_paise / 100}\nPending INR,${data.pending_paise / 100}\n\n`
        : "";
      await Share.share({ message: summary + csvRes.csv, title: "Ashwin Coaching Center Report" });
    } catch (e) {
      Alert.alert("Export Failed", (e as Error).message);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <ArrowLeft size={20} color={palette.primary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Reports & Analytics</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>Institute performance & CSV/PDF export</Text>
          </View>
          <BarChart3 size={20} color={palette.primary} />
        </View>

        {isLoading ? <SkeletonBox height={160} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : data ? (
          <>
            <View style={styles.grid}>
              <KpiTile label="Total Students" value={String(data.total_students)} hint={`${data.active_students} active`} icon={<GraduationCap size={16} color={colors.primary} />} tone="navy" />
              <KpiTile label="Attendance Avg" value={`${data.overall_attendance_pct}%`} hint="Overall student avg" icon={<CalendarCheck size={16} color={colors.success} />} tone="green" />
            </View>
            <View style={styles.grid}>
              <KpiTile label="Total Collected" value={formatINR(data.collected_paise, { compact: true })} hint="Captured revenue" icon={<IndianRupee size={16} color={colors.success} />} tone="green" />
              <KpiTile label="Pending Dues" value={formatINR(data.pending_paise, { compact: true })} hint="Outstanding fees" icon={<IndianRupee size={16} color={colors.error} />} tone="red" />
            </View>
            <View style={styles.grid}>
              <KpiTile label="Homework" value={String(data.total_homework)} hint={`${data.total_submissions} submissions`} icon={<FileCheck2 size={16} color={colors.secondary} />} tone="blue" />
              <KpiTile label="Exams & Leads" value={String(data.total_exams)} hint={`${data.open_enquiries} open enquiries`} icon={<BarChart3 size={16} color={colors.accent} />} tone="amber" />
            </View>

            <Card style={{ gap: 10 }}>
              <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Export Institute Report</Text>
              <Text style={[styles.sub, { color: palette.textSecondary }]}>Share or save a CSV summary of admissions, attendance, fees & student roster.</Text>
              <PrimaryButton title="Export CSV Report" onPress={exportAll} />
            </Card>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: spacing.lg, gap: 14, paddingBottom: 32 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  grid: { flexDirection: "row", gap: 12 },
  secTitle: { fontSize: 16, fontWeight: "800" },
});
