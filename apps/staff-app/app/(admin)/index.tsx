import React, { useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, NativeScrollEvent, NativeSyntheticEvent, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  BookOpen,
  BookOpenCheck,
  CalendarCheck,
  CalendarHeart,
  CalendarOff,
  Camera,
  Check,
  CheckSquare,
  Clock,
  CreditCard,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  Image as ImageIcon,
  Inbox,
  IndianRupee,
  Layers,
  Megaphone,
  MessageCircle,
  QrCode,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react-native";
import { formatDateIST, formatINR, formatPhoneDisplay } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/hooks/useT";
import { useThemeColors } from "@/hooks/useThemeColors";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { Badge, Card, EmptyState, ErrorState, KpiTile, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { PulseDot, SkeletonHandoff } from "@/components/ui/Motion";
import { NotificationBell } from "@/components/NotificationBell";
import { QrAttendanceScannerModal } from "@/components/QrAttendanceScannerModal";
import { colors, radii, spacing } from "@/theme/tokens";

const CUBE_SIZE = 84;
const CUBE_GAP = 10;
const CUBE_STEP = CUBE_SIZE + CUBE_GAP;

type QuickCubeItem = {
  key: string;
  label: string;
  route?: string;
  onPress?: () => void;
  tint: string;
  bgTint: string;
  icon: (color: string) => React.ReactNode;
  badgeCount?: number;
  highlight?: boolean;
};

function FloatingCubeDock({ items, palette }: { items: QuickCubeItem[]; palette: ReturnType<typeof useThemeColors> }) {
  const totalWidth = items.length * CUBE_STEP;
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollXRef = useRef(totalWidth);
  const pausedRef = useRef(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pauseAutoScroll = () => {
    pausedRef.current = true;
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  };

  const scheduleResume = () => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      pausedRef.current = false;
    }, 2500);
  };

  useEffect(() => {
    scrollXRef.current = totalWidth;
    const initTimer = setTimeout(() => {
      scrollRef.current?.scrollTo({ x: totalWidth, animated: false });
    }, 80);

    const interval = setInterval(() => {
      if (pausedRef.current || AppState.currentState !== "active") return;
      let next = scrollXRef.current - 1.4;
      if (next <= 0) {
        next = totalWidth;
      }
      scrollXRef.current = next;
      scrollRef.current?.scrollTo({ x: next, animated: false });
    }, 32);

    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    };
  }, [totalWidth]);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    scrollXRef.current = x;
    if (pausedRef.current) {
      if (x <= 4) {
        scrollXRef.current = totalWidth;
        scrollRef.current?.scrollTo({ x: totalWidth, animated: false });
      } else if (x >= totalWidth * 2 - 4) {
        scrollXRef.current = totalWidth;
        scrollRef.current?.scrollTo({ x: totalWidth, animated: false });
      }
    }
  };

  const renderCube = (item: QuickCubeItem, copyIdx: number) => (
    <TouchableOpacity
      key={`${item.key}-${copyIdx}`}
      activeOpacity={0.78}
      onPress={() => {
        if (item.onPress) {
          item.onPress();
        } else if (item.route) {
          router.push(item.route as never);
        }
      }}
      style={[
        styles.cubeCard,
        {
          backgroundColor: item.highlight ? palette.primary : palette.surface,
          borderColor: item.highlight ? palette.primary : palette.border,
          borderBottomColor: item.highlight ? "#091830" : palette.border,
        },
      ]}
    >
      {item.badgeCount && item.badgeCount > 0 ? (
        <View style={styles.cubeBadge}>
          <Text style={styles.cubeBadgeText}>{item.badgeCount > 99 ? "99+" : item.badgeCount}</Text>
        </View>
      ) : null}
      <View
        style={[
          styles.cubeIconBox,
          { backgroundColor: item.highlight ? "rgba(255,255,255,0.18)" : item.bgTint },
        ]}
      >
        {item.icon(item.highlight ? colors.white : item.tint)}
      </View>
      <Text
        style={[styles.cubeLabel, { color: item.highlight ? colors.white : palette.textPrimary }]}
        numberOfLines={1}
      >
        {item.label}
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.cubeDockWrap}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onTouchStart={pauseAutoScroll}
        onTouchEnd={scheduleResume}
        onScrollBeginDrag={pauseAutoScroll}
        onScrollEndDrag={scheduleResume}
        onMomentumScrollEnd={scheduleResume}
        contentContainerStyle={styles.cubeScrollContent}
      >
        {items.map((item) => renderCube(item, 0))}
        {items.map((item) => renderCube(item, 1))}
      </ScrollView>
    </View>
  );
}

export default function AdminDashboardScreen() {
  const user = useAuthStore((s) => s.user);
  const t = useT();
  const palette = useThemeColors();
  const { containerStyle } = useResponsiveLayout();
  const qc = useQueryClient();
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
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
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
  const totalPendingRequests = pendingStudentRequests.length + pendingTeacherRequests.length;

  const quickCubes: QuickCubeItem[] = [
    { key: "ai", label: "Admin AI", route: "/(admin)/ai-assistant", tint: colors.white, bgTint: "rgba(255,255,255,0.18)", highlight: true, icon: (c) => <Sparkles size={20} color={c} /> },
    { key: "qr-scan", label: "QR Scan", onPress: () => setScannerOpen(true), tint: "#16A34A", bgTint: "rgba(22,163,74,0.12)", icon: (c) => <Camera size={20} color={c} /> },
    { key: "add-student", label: "+ Student", route: "/(admin)/students/new", tint: "#2563EB", bgTint: "rgba(37,99,235,0.12)", icon: (c) => <UserPlus size={20} color={c} /> },
    { key: "students", label: "Students", route: "/(admin)/students", tint: "#0EA5E9", bgTint: "rgba(14,165,233,0.12)", icon: (c) => <GraduationCap size={20} color={c} /> },
    { key: "teachers", label: "Teachers", route: "/(admin)/teachers", tint: "#7C3AED", bgTint: "rgba(124,58,237,0.12)", icon: (c) => <Users size={20} color={c} /> },
    { key: "staff-att", label: "Staff Attnd", route: "/(admin)/teacher-attendance", tint: "#059669", bgTint: "rgba(5,150,105,0.12)", icon: (c) => <CalendarCheck size={20} color={c} /> },
    { key: "fees", label: "Fees", route: "/(admin)/fees", tint: "#16A34A", bgTint: "rgba(22,163,74,0.12)", icon: (c) => <IndianRupee size={20} color={c} /> },
    { key: "expenses", label: "Expenses", route: "/(admin)/expenses", tint: "#DC2626", bgTint: "rgba(220,38,38,0.12)", icon: (c) => <Wallet size={20} color={c} /> },
    { key: "batches", label: "Batches", route: "/(admin)/batches", tint: "#D97706", bgTint: "rgba(217,119,6,0.12)", icon: (c) => <Layers size={20} color={c} /> },
    { key: "classes", label: "Classes", route: "/(admin)/classes", tint: "#0284C7", bgTint: "rgba(2,132,199,0.12)", icon: (c) => <BookOpen size={20} color={c} /> },
    { key: "timetable", label: "Timetable", route: "/(admin)/timetable", tint: "#4F46E5", bgTint: "rgba(79,70,229,0.12)", icon: (c) => <Clock size={20} color={c} /> },
    { key: "notice", label: "Notice", route: "/(admin)/send-notification", tint: "#EA580C", bgTint: "rgba(234,88,12,0.12)", icon: (c) => <Megaphone size={20} color={c} /> },
    { key: "circulars", label: "Circulars", route: "/(admin)/announcements", tint: "#E11D48", bgTint: "rgba(225,29,72,0.12)", icon: (c) => <BellRing size={20} color={c} /> },
    { key: "requests", label: "Requests", route: "/(admin)/enquiries", tint: "#0D9488", bgTint: "rgba(13,148,136,0.12)", badgeCount: totalPendingRequests, icon: (c) => <Inbox size={20} color={c} /> },
    { key: "leaves", label: "Leaves", route: "/(admin)/leaves", tint: "#B45309", bgTint: "rgba(180,83,9,0.12)", icon: (c) => <CalendarOff size={20} color={c} /> },
    { key: "parents", label: "Parents", route: "/(admin)/parents", tint: "#2563EB", bgTint: "rgba(37,99,235,0.12)", icon: (c) => <UserCheck size={20} color={c} /> },
    { key: "events", label: "Events", route: "/(admin)/events", tint: "#C026D3", bgTint: "rgba(192,38,211,0.12)", icon: (c) => <CalendarHeart size={20} color={c} /> },
    { key: "reports", label: "Reports", route: "/(admin)/reports", tint: "#0891B2", bgTint: "rgba(8,145,178,0.12)", icon: (c) => <BarChart3 size={20} color={c} /> },
    { key: "gallery", label: "Gallery", route: "/(admin)/gallery", tint: "#DB2777", bgTint: "rgba(219,39,119,0.12)", icon: (c) => <ImageIcon size={20} color={c} /> },
    { key: "alerts", label: "Alerts", route: "/(admin)/alerts", tint: "#EF4444", bgTint: "rgba(239,68,68,0.12)", icon: (c) => <AlertTriangle size={20} color={c} /> },
    { key: "audit", label: "Audit Logs", route: "/(admin)/audit-logs", tint: "#64748B", bgTint: "rgba(100,116,139,0.14)", icon: (c) => <History size={20} color={c} /> },
    { key: "access", label: "Access", route: "/(admin)/access-control", tint: "#059669", bgTint: "rgba(5,150,105,0.12)", icon: (c) => <ShieldCheck size={20} color={c} /> },
    { key: "comm", label: "Contacts", route: "/(admin)/communication", tint: "#16A34A", bgTint: "rgba(22,163,74,0.12)", icon: (c) => <MessageCircle size={20} color={c} /> },
    { key: "homework", label: "Homework", route: "/staff-tools/homework", tint: "#2563EB", bgTint: "rgba(37,99,235,0.12)", icon: (c) => <FileText size={20} color={c} /> },
    { key: "materials", label: "Materials", route: "/staff-tools/materials", tint: "#0EA5E9", bgTint: "rgba(14,165,233,0.12)", icon: (c) => <BookOpenCheck size={20} color={c} /> },
    { key: "doubts", label: "Doubts", route: "/staff-tools/doubts", tint: "#DC2626", bgTint: "rgba(220,38,38,0.12)", icon: (c) => <HelpCircle size={20} color={c} /> },
    { key: "syllabus", label: "Syllabus", route: "/staff-tools/syllabus", tint: "#059669", bgTint: "rgba(5,150,105,0.12)", icon: (c) => <CheckSquare size={20} color={c} /> },
    { key: "settings", label: "Settings", route: "/(admin)/settings", tint: "#475569", bgTint: "rgba(71,85,105,0.14)", icon: (c) => <Settings size={20} color={c} /> },
  ];

  const approveStudentMut = useMutation({
    mutationFn: (id: string) => api.convertEnquiry(id, null),
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ["enquiries"] });
      const prev = qc.getQueryData(["enquiries"]);
      qc.setQueryData(["enquiries"], (old: Array<{ id: string }> | undefined) => (old ? old.filter((e) => e.id !== id) : old));
      return { prev };
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["enquiries"] });
      void qc.invalidateQueries({ queryKey: ["students"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Student Approved!", `Enrolled with ID ${res.admission_number}`);
    },
    onError: (e, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["enquiries"], ctx.prev);
      Alert.alert("Error", (e as Error).message);
    },
  });

  const rejectStudentMut = useMutation({
    mutationFn: (id: string) => api.rejectEnquiry(id, "Please contact the Ashwin Coaching office."),
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ["enquiries"] });
      const prev = qc.getQueryData(["enquiries"]);
      qc.setQueryData(["enquiries"], (old: Array<{ id: string }> | undefined) => (old ? old.filter((e) => e.id !== id) : old));
      return { prev };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["enquiries"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Updated", "Student request rejected.");
    },
    onError: (e, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["enquiries"], ctx.prev);
      Alert.alert("Error", (e as Error).message);
    },
  });

  const approveTeacherMut = useMutation({
    mutationFn: (id: string) => api.approveTeacherRequest(id),
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ["teacher-requests"] });
      const prev = qc.getQueryData(["teacher-requests"]);
      qc.setQueryData(["teacher-requests"], (old: Array<{ id: string }> | undefined) => (old ? old.filter((tr) => tr.id !== id) : old));
      return { prev };
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["teacher-requests"] });
      void qc.invalidateQueries({ queryKey: ["teachers"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Teacher Approved!", `Assigned Employee Code ${res.employee_code}`);
    },
    onError: (e, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["teacher-requests"], ctx.prev);
      Alert.alert("Error", (e as Error).message);
    },
  });

  const rejectTeacherMut = useMutation({
    mutationFn: (id: string) => api.rejectTeacherRequest(id),
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ["teacher-requests"] });
      const prev = qc.getQueryData(["teacher-requests"]);
      qc.setQueryData(["teacher-requests"], (old: Array<{ id: string }> | undefined) => (old ? old.filter((tr) => tr.id !== id) : old));
      return { prev };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["teacher-requests"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Updated", "Teacher request rejected.");
    },
    onError: (e, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["teacher-requests"], ctx.prev);
      Alert.alert("Error", (e as Error).message);
    },
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scroll, containerStyle]}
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

            {/* Floating Cube Quick Actions Dock (Left -> Right) */}
            <FloatingCubeDock items={quickCubes} palette={palette} />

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

            {/* Admin QR / ID Quick Check-In */}
            <Card style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <QrCode size={18} color={palette.primary} />
                <Text style={{ fontSize: 14, fontWeight: "800", color: palette.textPrimary }}>QR / ID Quick Check-In (2s)</Text>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput
                  style={{
                    flex: 1,
                    height: 44,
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
                  {atRisk.slice(0, 6).map((st, idx) => (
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
                      {st.parent_phone ? (
                        <TouchableOpacity
                          style={[styles.iconActionBtn, { backgroundColor: palette.successLight, marginLeft: 4 }]}
                          onPress={(e) => {
                            e.stopPropagation();
                            const digits = st.parent_phone!.replace(/\D/g, "");
                            const waNum = digits.length === 10 ? `91${digits}` : digits;
                            const msg = `Dear Parent, this is an attendance & academic alert from Ashwin Coaching Center for ${st.full_name} (${st.batch_name}): ${st.reasons.join(", ")}. Please ensure regular attendance.`;
                            void Linking.openURL(`https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`);
                          }}
                        >
                          <MessageCircle size={15} color={colors.success} />
                        </TouchableOpacity>
                      ) : null}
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
  cubeDockWrap: { marginHorizontal: -spacing.lg },
  cubeScrollContent: { paddingHorizontal: spacing.lg, paddingVertical: 6 },
  cubeCard: {
    width: CUBE_SIZE,
    height: CUBE_SIZE,
    marginRight: CUBE_GAP,
    borderRadius: 18,
    borderWidth: 1,
    borderBottomWidth: 3.5,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    gap: 7,
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  cubeIconBox: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cubeLabel: { fontSize: 11, fontWeight: "800", textAlign: "center" },
  cubeBadge: {
    position: "absolute",
    top: 5,
    right: 5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#EF4444",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    zIndex: 2,
  },
  cubeBadgeText: { color: colors.white, fontSize: 9.5, fontWeight: "900" },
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
