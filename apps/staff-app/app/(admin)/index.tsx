import React from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarCheck,
  Check,
  CreditCard,
  GraduationCap,
  IndianRupee,
  Megaphone,
  Plus,
  Sparkles,
  UserPlus,
  Users,
  X,
} from "lucide-react-native";
import { formatDateIST, formatINR, formatPhoneDisplay } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/hooks/useT";
import { useThemeColors } from "@/hooks/useThemeColors";
import { Badge, Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
import { MagneticButton, PulseDot, SkeletonHandoff } from "@/components/ui/Motion";
import { NotificationBell } from "@/components/NotificationBell";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminDashboardScreen() {
  const user = useAuthStore((s) => s.user);
  const t = useT();
  const palette = useThemeColors();
  const qc = useQueryClient();
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["dashboard", "admin"],
    queryFn: api.getAdminDashboard,
    refetchInterval: 45_000,
  });
  const { data: enquiries, refetch: refetchEnquiries } = useQuery({
    queryKey: ["enquiries"],
    queryFn: () => api.listEnquiries(),
    refetchInterval: 45_000,
  });
  const { data: teacherReqs, refetch: refetchTeacherReqs } = useQuery({
    queryKey: ["teacher-requests"],
    queryFn: () => api.listTeacherRequests(),
    refetchInterval: 45_000,
  });
  const { data: atRisk } = useQuery({
    queryKey: ["at-risk-students"],
    queryFn: api.getAtRiskStudents,
  });

  const pendingStudentRequests = (enquiries ?? []).filter((e) => e.status === "pending_approval");
  const pendingTeacherRequests = (teacherReqs ?? []).filter((tr) => tr.status === "pending_approval");

  const approveStudentMut = useMutation({
    mutationFn: (id: string) => api.convertEnquiry(id, null),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["enquiries"] });
      void qc.invalidateQueries({ queryKey: ["students"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Student Approved!", `Enrolled with ID ${res.admission_number}`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const rejectStudentMut = useMutation({
    mutationFn: (id: string) => api.rejectEnquiry(id, "Please contact the Ashwin Coaching office."),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["enquiries"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Updated", "Student request rejected.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const approveTeacherMut = useMutation({
    mutationFn: (id: string) => api.approveTeacherRequest(id),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["teacher-requests"] });
      void qc.invalidateQueries({ queryKey: ["teachers"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Teacher Approved!", `Assigned Employee Code ${res.employee_code}`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const rejectTeacherMut = useMutation({
    mutationFn: (id: string) => api.rejectTeacherRequest(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["teacher-requests"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Updated", "Teacher request rejected.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              void refetch();
              void refetchEnquiries();
              void refetchTeacherReqs();
            }}
            tintColor={palette.primary}
          />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={[styles.greeting, { color: palette.textPrimary }]}>{t("welcome")}, {user?.full_name.split(" ")[0]}</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>{t("adminOverview")} · {user?.role_name}</Text>
          </View>
          <NotificationBell />
        </View>

        {/* Quick Actions — Admin AI, Student, Teacher, Fees, Notice + Live Requests */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow}>
          <MagneticButton style={[styles.quickPill, { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => router.push("/(admin)/ai-assistant")}>
            <Sparkles size={15} color={colors.white} />
            <Text style={[styles.quickText, { color: colors.white }]}>Admin AI</Text>
          </MagneticButton>
          <MagneticButton style={[styles.quickPill, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={() => router.push("/(admin)/students/new")}>
            <Plus size={15} color={palette.primary} />
            <Text style={[styles.quickText, { color: palette.textPrimary }]}>+ Student</Text>
          </MagneticButton>
          <MagneticButton style={[styles.quickPill, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={() => router.push("/(admin)/teachers")}>
            <Users size={15} color={palette.secondary} />
            <Text style={[styles.quickText, { color: palette.textPrimary }]}>Teacher</Text>
          </MagneticButton>
          <MagneticButton style={[styles.quickPill, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={() => router.push("/(admin)/fees")}>
            <IndianRupee size={15} color={palette.success} />
            <Text style={[styles.quickText, { color: palette.textPrimary }]}>Fees</Text>
          </MagneticButton>
          <MagneticButton style={[styles.quickPill, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={() => router.push("/(admin)/send-notification")}>
            <Megaphone size={15} color={palette.accent} />
            <Text style={[styles.quickText, { color: palette.textPrimary }]}>Notice</Text>
          </MagneticButton>
          <MagneticButton style={[styles.quickPill, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={() => router.push("/(admin)/enquiries?tab=students" as never)}>
            <UserPlus size={15} color={palette.secondary} />
            <Text style={[styles.quickText, { color: palette.textPrimary }]}>
              Student Req{pendingStudentRequests.length > 0 ? ` (${pendingStudentRequests.length})` : ""}
            </Text>
          </MagneticButton>
          <MagneticButton style={[styles.quickPill, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={() => router.push("/(admin)/enquiries?tab=teachers" as never)}>
            <Users size={15} color={palette.secondary} />
            <Text style={[styles.quickText, { color: palette.textPrimary }]}>
              Teacher Req{pendingTeacherRequests.length > 0 ? ` (${pendingTeacherRequests.length})` : ""}
            </Text>
          </MagneticButton>
        </ScrollView>

        <SkeletonHandoff
          loading={isLoading}
          skeleton={
            <>
              <SkeletonBox height={100} />
              <SkeletonBox height={100} />
              <SkeletonBox height={160} />
            </>
          }
        >
        {isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            {/* Executive Command Center Hero Card */}
            <View style={styles.heroCard}>
              <View style={styles.heroTop}>
                <View style={styles.heroBadge}>
                  <PulseDot color="#4ADE80" size={7} />
                  <Text style={styles.heroBadgeText}>COMMAND CENTER</Text>
                </View>
                <TouchableOpacity
                  style={styles.heroReqPill}
                  onPress={() => router.push("/(admin)/enquiries" as never)}
                >
                  <Text style={styles.heroReqText}>
                    {pendingStudentRequests.length + pendingTeacherRequests.length} Pending Requests
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.heroMetricsRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroLbl}>Today Attendance</Text>
                  <Text style={styles.heroBig}>{data.today_attendance_pct}%</Text>
                  <Text style={styles.heroHint}>{data.present_today} present · {data.absent_today} absent</Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={{ flex: 1, paddingLeft: 14 }}>
                  <Text style={styles.heroLbl}>Monthly Collection</Text>
                  <Text style={styles.heroBig}>{formatINR(data.monthly_collection_paise, { compact: true })}</Text>
                  <Text style={styles.heroHint}>Due: {formatINR(data.pending_fees_paise, { compact: true })}</Text>
                </View>
              </View>

              <View style={{ marginTop: 12, height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.16)", overflow: "hidden" }}>
                <View style={{ height: 8, borderRadius: 4, width: `${Math.min(100, Math.max(0, data.today_attendance_pct))}%`, backgroundColor: "#FBBF24" }} />
              </View>
            </View>

            <View style={styles.kpiSection}>
              <View style={styles.grid}>
                <KpiTile label="Active Students" value={String(data.active_students)} hint={`of ${data.total_students} total`} icon={<GraduationCap size={16} color={colors.success} />} tone="green" />
                <KpiTile label={t("pendingFees")} value={formatINR(data.pending_fees_paise, { compact: true })} hint="Outstanding dues" icon={<CreditCard size={16} color={colors.error} />} tone="red" />
              </View>
              <View style={styles.grid}>
                <KpiTile label="Today's Absent" value={String(data.absent_today)} hint="Marked absent today" icon={<CalendarCheck size={16} color={colors.error} />} tone="red" />
                <KpiTile label={t("teachers")} value={String(data.total_teachers)} hint={`${data.upcoming_exams} exams · ${data.pending_leave_requests} leaves`} icon={<Users size={16} color={colors.secondary} />} tone="blue" />
              </View>
              <View style={styles.grid}>
                <KpiTile label="Inactive Students" value={String(data.inactive_students ?? Math.max(0, data.total_students - data.active_students))} hint="Left / paused" icon={<GraduationCap size={16} color={colors.accent} />} tone="amber" />
                <KpiTile label="Open Enquiries" value={String(data.open_enquiries)} hint="Leads & admissions" icon={<UserPlus size={16} color={colors.secondary} />} tone="blue" />
              </View>
            </View>

            {/* Real-time Student Requests */}
            <View style={styles.sectionHeader}>
              <View style={styles.reqHeaderLeft}>
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Student Requests</Text>
                <View style={[styles.livePill, { backgroundColor: palette.successLight }]}>
                  <View style={[styles.liveDot, { backgroundColor: palette.success }]} />
                  <Text style={[styles.liveText, { color: palette.success }]}>LIVE · {pendingStudentRequests.length}</Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => router.push("/(admin)/enquiries?tab=students" as never)}>
                <Text style={[styles.viewAll, { color: palette.secondary }]}>View all →</Text>
              </TouchableOpacity>
            </View>
            <Card>
              {pendingStudentRequests.length === 0 ? (
                <EmptyState title="No pending student requests" subtitle="New student sign-up requests appear here in real time." />
              ) : (
                pendingStudentRequests.slice(0, 5).map((req, idx) => (
                  <View key={req.id} style={[styles.reqRow, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{req.student_name}</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}>
                        {[req.target_grade, req.phone ? formatPhoneDisplay(req.phone) : null].filter(Boolean).join(" · ")}
                      </Text>
                      {req.email || req.school_name ? (
                        <Text style={[styles.rowMeta, { color: palette.textMuted }]} numberOfLines={1}>
                          {[req.email, req.school_name].filter(Boolean).join(" · ")}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.reqActions}>
                      <TouchableOpacity
                        style={[styles.iconActionBtn, { backgroundColor: palette.errorLight }]}
                        disabled={rejectStudentMut.isPending || approveStudentMut.isPending}
                        onPress={() =>
                          Alert.alert("Reject Student", `Reject ${req.student_name}'s admission request?`, [
                            { text: "Cancel", style: "cancel" },
                            { text: "Reject", style: "destructive", onPress: () => rejectStudentMut.mutate(req.id) },
                          ])
                        }
                      >
                        <X size={15} color={palette.error} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.iconActionBtn, { backgroundColor: colors.success }]}
                        disabled={rejectStudentMut.isPending || approveStudentMut.isPending}
                        onPress={() =>
                          Alert.alert("Approve Student", `Approve ${req.student_name} for ${req.target_grade}?`, [
                            { text: "Cancel", style: "cancel" },
                            { text: "Accept", onPress: () => approveStudentMut.mutate(req.id) },
                          ])
                        }
                      >
                        <Check size={15} color={colors.white} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </Card>

            {atRisk && atRisk.length > 0 ? (
              <>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Attention Needed ({atRisk.length})</Text>
                </View>
                <Card>
                  {atRisk.slice(0, 4).map((st, idx) => (
                    <TouchableOpacity
                      key={st.student_id}
                      style={[styles.reqRow, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}
                      onPress={() => router.push(`/(admin)/students/${st.student_id}`)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{st.full_name}</Text>
                        <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{st.batch_name} · {st.reasons.join(" · ")}</Text>
                      </View>
                      <Badge label="At Risk" tone="red" />
                    </TouchableOpacity>
                  ))}
                </Card>
              </>
            ) : null}

            {/* Real-time Teacher Requests */}
            <View style={styles.sectionHeader}>
              <View style={styles.reqHeaderLeft}>
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Teacher Requests</Text>
                <View style={[styles.livePill, { backgroundColor: palette.successLight }]}>
                  <View style={[styles.liveDot, { backgroundColor: palette.success }]} />
                  <Text style={[styles.liveText, { color: palette.success }]}>LIVE · {pendingTeacherRequests.length}</Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => router.push("/(admin)/enquiries?tab=teachers" as never)}>
                <Text style={[styles.viewAll, { color: palette.secondary }]}>View all →</Text>
              </TouchableOpacity>
            </View>
            <Card>
              {pendingTeacherRequests.length === 0 ? (
                <EmptyState title="No pending teacher requests" subtitle="New teacher join requests appear here in real time." />
              ) : (
                pendingTeacherRequests.slice(0, 5).map((tr, idx) => (
                  <View key={tr.id} style={[styles.reqRow, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{tr.full_name}</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{tr.subjects} · {tr.designation}</Text>
                      <Text style={[styles.rowMeta, { color: palette.textMuted }]}>{formatPhoneDisplay(tr.phone)}{tr.email ? ` · ${tr.email}` : ""}</Text>
                    </View>
                    <View style={styles.reqActions}>
                      <TouchableOpacity
                        style={[styles.iconActionBtn, { backgroundColor: palette.errorLight }]}
                        disabled={rejectTeacherMut.isPending || approveTeacherMut.isPending}
                        onPress={() =>
                          Alert.alert("Reject Teacher", `Reject ${tr.full_name}'s teacher request?`, [
                            { text: "Cancel", style: "cancel" },
                            { text: "Reject", style: "destructive", onPress: () => rejectTeacherMut.mutate(tr.id) },
                          ])
                        }
                      >
                        <X size={15} color={palette.error} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.iconActionBtn, { backgroundColor: colors.success }]}
                        disabled={rejectTeacherMut.isPending || approveTeacherMut.isPending}
                        onPress={() =>
                          Alert.alert("Approve Teacher", `Grant ${tr.full_name} access to the Teacher Portal?`, [
                            { text: "Cancel", style: "cancel" },
                            { text: "Accept", onPress: () => approveTeacherMut.mutate(tr.id) },
                          ])
                        }
                      >
                        <Check size={15} color={colors.white} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </Card>

            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>{t("recentAdmissions")}</Text>
              <TouchableOpacity onPress={() => router.push("/(admin)/students")}>
                <Text style={[styles.viewAll, { color: palette.secondary }]}>View all →</Text>
              </TouchableOpacity>
            </View>
            <Card>
              {data.recent_admissions.length === 0 ? (
                <EmptyState title="No admissions yet" subtitle="Tap + Add Student to enroll your first student." />
              ) : (
                data.recent_admissions.map((st, idx) => (
                  <TouchableOpacity
                    key={st.id}
                    style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}
                    onPress={() => router.push(`/(admin)/students/${st.id}`)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{st.full_name}</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{st.admission_number} · {st.batch_name}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <Text style={[styles.rowDate, { color: palette.textMuted }]}>{formatDateIST(st.admission_date)}</Text>
                      <Badge label="Open" tone="blue" />
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </Card>
          </>
        ) : null}
        </SkeletonHandoff>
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
  heroCard: { backgroundColor: "#0F2544", borderRadius: 22, padding: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  heroBadge: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.12)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full },
  heroBadgeText: { fontSize: 10, fontWeight: "800", color: colors.white, letterSpacing: 0.8 },
  heroReqPill: { backgroundColor: "rgba(251,191,36,0.2)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full, borderWidth: 1, borderColor: "rgba(251,191,36,0.45)" },
  heroReqText: { fontSize: 11, fontWeight: "800", color: "#FCD34D" },
  heroMetricsRow: { flexDirection: "row", alignItems: "center" },
  heroDivider: { width: 1, height: 52, backgroundColor: "rgba(255,255,255,0.16)" },
  heroLbl: { fontSize: 11.5, fontWeight: "600", color: "rgba(255,255,255,0.72)" },
  heroBig: { fontSize: 26, fontWeight: "900", color: colors.white, marginTop: 2 },
  heroHint: { fontSize: 11, color: "rgba(255,255,255,0.72)", marginTop: 2 },
  kpiSection: { gap: 14, marginVertical: 4 },
  grid: { flexDirection: "row", gap: 14 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.textPrimary },
  viewAll: { fontSize: 13, fontWeight: "700", color: colors.secondary },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  rowMeta: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  rowDate: { fontSize: 11, fontWeight: "600", color: colors.textMuted },
  reqHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  livePill: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: colors.successLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  liveText: { fontSize: 10, fontWeight: "800", color: colors.success },
  reqRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  reqActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconActionBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
});
