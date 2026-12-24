import React from "react";
import { RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  CalendarCheck,
  CreditCard,
  GraduationCap,
  IndianRupee,
  Megaphone,
  Plus,
  UserPlus,
  Users,
} from "lucide-react-native";
import { formatDateIST, formatINR } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/hooks/useT";
import { Badge, Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminDashboardScreen() {
  const user = useAuthStore((s) => s.user);
  const t = useT();
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["dashboard", "admin"],
    queryFn: api.getAdminDashboard,
  });

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={colors.primary} />}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>{t("welcome")}, {user?.full_name.split(" ")[0]}</Text>
            <Text style={styles.sub}>{t("adminOverview")} · {user?.role_name}</Text>
          </View>
          <TouchableOpacity style={styles.bellBtn} onPress={() => router.push("/notifications")}>
            <Bell size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* Quick Actions — 100% wired to real Phase 4 routes */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow}>
          <TouchableOpacity style={[styles.quickPill, { backgroundColor: colors.primary }]} onPress={() => router.push("/(admin)/students/new")}>
            <Plus size={15} color={colors.white} />
            <Text style={[styles.quickText, { color: colors.white }]}>Add Student</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickPill} onPress={() => router.push("/(admin)/enquiries")}>
            <UserPlus size={15} color={colors.primary} />
            <Text style={styles.quickText}>Enquiries</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickPill} onPress={() => router.push("/(admin)/teachers")}>
            <Users size={15} color={colors.primary} />
            <Text style={styles.quickText}>Teachers</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickPill} onPress={() => router.push("/(admin)/announcements")}>
            <Megaphone size={15} color={colors.primary} />
            <Text style={styles.quickText}>Broadcast</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickPill} onPress={() => router.push("/(admin)/leaves")}>
            <CalendarCheck size={15} color={colors.primary} />
            <Text style={styles.quickText}>Leaves</Text>
          </TouchableOpacity>
        </ScrollView>

        {isLoading ? (
          <>
            <SkeletonBox height={100} />
            <SkeletonBox height={100} />
            <SkeletonBox height={160} />
          </>
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <View style={styles.grid}>
              <KpiTile label={t("totalStudents")} value={String(data.total_students)} hint={`${data.active_students} active`} icon={<GraduationCap size={16} color={colors.primary} />} tone="navy" />
              <KpiTile label={t("teachers")} value={String(data.total_teachers)} hint={`${data.open_enquiries} open enquiries`} icon={<Users size={16} color={colors.secondary} />} tone="blue" />
            </View>
            <View style={styles.grid}>
              <KpiTile label={t("todayAttendance")} value={`${data.today_attendance_pct}%`} hint={`${data.present_today}P / ${data.absent_today}A`} icon={<CalendarCheck size={16} color={colors.success} />} tone="green" />
              <KpiTile label={t("upcomingExams")} value={String(data.upcoming_exams)} hint={`${data.pending_leave_requests} leave pending`} icon={<UserPlus size={16} color={colors.accent} />} tone="amber" />
            </View>
            <View style={styles.grid}>
              <KpiTile label={t("monthlyCollection")} value={formatINR(data.monthly_collection_paise, { compact: true })} hint="Captured this month" icon={<IndianRupee size={16} color={colors.success} />} tone="green" />
              <KpiTile label={t("pendingFees")} value={formatINR(data.pending_fees_paise, { compact: true })} hint="Outstanding dues" icon={<CreditCard size={16} color={colors.error} />} tone="red" />
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{t("recentAdmissions")}</Text>
              <TouchableOpacity onPress={() => router.push("/(admin)/students")}>
                <Text style={styles.viewAll}>View all →</Text>
              </TouchableOpacity>
            </View>
            <Card>
              {data.recent_admissions.length === 0 ? (
                <EmptyState title="No admissions yet" subtitle="Tap + Add Student to enroll your first student." />
              ) : (
                data.recent_admissions.map((st, idx) => (
                  <TouchableOpacity
                    key={st.id}
                    style={[styles.row, idx > 0 && styles.rowBorder]}
                    onPress={() => router.push(`/(admin)/students/${st.id}`)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{st.full_name}</Text>
                      <Text style={styles.rowSub}>{st.admission_number} · {st.batch_name}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <Text style={styles.rowDate}>{formatDateIST(st.admission_date)}</Text>
                      <Badge label="Open" tone="blue" />
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </Card>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 32 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  greeting: { fontSize: 20, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  bellBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  quickRow: { gap: 8, paddingVertical: 4 },
  quickPill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.full, paddingHorizontal: 14, paddingVertical: 9 },
  quickText: { fontSize: 13, fontWeight: "700", color: colors.primary },
  grid: { flexDirection: "row", gap: spacing.md },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.textPrimary },
  viewAll: { fontSize: 13, fontWeight: "700", color: colors.secondary },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  rowDate: { fontSize: 11, fontWeight: "600", color: colors.textMuted },
});
