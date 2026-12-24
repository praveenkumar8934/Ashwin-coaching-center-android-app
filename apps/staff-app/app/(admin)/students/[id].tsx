import React, { useState } from "react";
import { Alert, Modal, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarCheck, CreditCard, GraduationCap, IdCard, Phone, Receipt, UserCheck, X } from "lucide-react-native";
import { formatDateIST, formatINR, formatPhoneDisplay, getInitials } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, ErrorState, KpiTile, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

export default function StudentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const [showIdCard, setShowIdCard] = useState(false);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [periodLabel, setPeriodLabel] = useState("Monthly Tuition Fee");
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [amountRupees, setAmountRupees] = useState("3500");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["student", id],
    queryFn: () => api.getStudentDetail(id),
    enabled: Boolean(id),
  });

  const { data: idCard } = useQuery({
    queryKey: ["student-id-card", id],
    queryFn: () => api.getStudentIdCard(id),
    enabled: showIdCard && Boolean(id),
  });

  const statusMut = useMutation({
    mutationFn: (nextStatus: "active" | "inactive" | "suspended") => api.updateStudentStatus(id, nextStatus),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["student", id] });
      void qc.invalidateQueries({ queryKey: ["students"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const invoiceMut = useMutation({
    mutationFn: () =>
      api.createFeeInvoice({
        student_id: id,
        period_label: periodLabel.trim(),
        due_date: dueDate.trim(),
        total_paise: Math.round(Number(amountRupees) * 100),
      }),
    onSuccess: () => {
      setShowInvoiceModal(false);
      void qc.invalidateQueries({ queryKey: ["student", id] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Invoice Created", "Fee invoice has been generated for this student.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const confirmToggleStatus = () => {
    if (!data) return;
    const next = data.status === "active" ? "inactive" : "active";
    Alert.alert(
      `${next === "active" ? "Activate" : "Deactivate"} Student`,
      `Change ${data.full_name}'s status to ${next}?`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Confirm", onPress: () => statusMut.mutate(next) },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft size={20} color={colors.primary} />
          </TouchableOpacity>
          <Text style={styles.title}>Student Profile</Text>
          <TouchableOpacity style={styles.idBtn} onPress={() => setShowIdCard(true)}>
            <IdCard size={18} color={colors.primary} />
            <Text style={styles.idBtnText}>ID Card</Text>
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <>
            <SkeletonBox height={130} />
            <SkeletonBox height={90} />
          </>
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <Card style={styles.heroCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{getInitials(data.full_name)}</Text>
              </View>
              <Text style={styles.name}>{data.full_name}</Text>
              <Text style={styles.admNo}>{data.admission_number} · {data.grade_name}</Text>
              <Text style={styles.batch}>{data.batch_name} · Admitted {formatDateIST(data.admission_date)}</Text>
              <View style={{ marginTop: 10 }}>
                <Badge label={data.status.toUpperCase()} tone={data.status === "active" ? "green" : "red"} />
              </View>
            </Card>

            <View style={styles.grid}>
              <KpiTile label="Attendance" value={`${data.attendance_pct}%`} hint={`${data.total_attendance_days} days logged`} icon={<CalendarCheck size={16} color={colors.success} />} tone="green" />
              <TouchableOpacity style={{ flex: 1 }} activeOpacity={0.82} onPress={() => router.push(`/fees/student/${data.id}`)}>
                <KpiTile label="Pending Fees" value={formatINR(data.pending_fee_paise)} hint="Tap to collect / view" icon={<CreditCard size={16} color={data.pending_fee_paise > 0 ? colors.error : colors.success} />} tone={data.pending_fee_paise > 0 ? "red" : "green"} />
              </TouchableOpacity>
            </View>

            <Text style={styles.sectionTitle}>Parent / Guardian</Text>
            <Card>
              {data.guardians.length === 0 ? (
                <Text style={styles.muted}>No guardian linked yet.</Text>
              ) : (
                data.guardians.map((g) => (
                  <View key={g.id} style={styles.row}>
                    <UserCheck size={18} color={colors.secondary} style={{ marginRight: 10 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{g.full_name} ({g.relationship})</Text>
                      <Text style={styles.rowSub}><Phone size={11} color={colors.textMuted} /> {formatPhoneDisplay(g.phone)}</Text>
                    </View>
                  </View>
                ))
              )}
            </Card>

            <Text style={styles.sectionTitle}>Recent Results</Text>
            <Card>
              {data.recent_results.length === 0 ? (
                <Text style={styles.muted}>No exam results recorded yet.</Text>
              ) : (
                data.recent_results.map((r, idx) => (
                  <View key={`${r.exam_title}-${r.subject_name}`} style={[styles.row, idx > 0 && styles.rowBorder]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{r.exam_title}</Text>
                      <Text style={styles.rowSub}>{r.subject_name}</Text>
                    </View>
                    <Badge label={r.is_absent ? "Absent" : `${r.marks_obtained}/${r.max_marks}`} tone={r.is_absent ? "red" : "green"} />
                  </View>
                ))
              )}
            </Card>

            <PrimaryButton
              title="Generate Fee Invoice"
              onPress={() => setShowInvoiceModal(true)}
              style={{ marginTop: 6 }}
            />

            <PrimaryButton
              title={data.status === "active" ? "Deactivate Student" : "Activate Student"}
              variant={data.status === "active" ? "outline" : "primary"}
              onPress={confirmToggleStatus}
              loading={statusMut.isPending}
              style={{ marginTop: 6 }}
            />
          </>
        ) : null}
      </ScrollView>

      {/* Generate Fee Invoice Modal */}
      <Modal visible={showInvoiceModal} transparent animationType="slide" onRequestClose={() => setShowInvoiceModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.invoiceSheet}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Receipt size={18} color={colors.primary} />
                <Text style={styles.invoiceTitle}>Generate Fee Invoice</Text>
              </View>
              <TouchableOpacity onPress={() => setShowInvoiceModal(false)}>
                <X size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={styles.inputLabel}>Period / Fee Label</Text>
            <TextInput style={styles.input} value={periodLabel} onChangeText={setPeriodLabel} placeholder="e.g. January 2027 Tuition" />
            <Text style={styles.inputLabel}>Amount (INR ₹)</Text>
            <TextInput style={styles.input} value={amountRupees} onChangeText={setAmountRupees} keyboardType="numeric" placeholder="3500" />
            <Text style={styles.inputLabel}>Due Date (YYYY-MM-DD)</Text>
            <TextInput style={styles.input} value={dueDate} onChangeText={setDueDate} placeholder="2027-01-10" />
            <PrimaryButton
              title="Issue Invoice"
              onPress={() => {
                const amt = Number(amountRupees);
                if (!periodLabel.trim() || Number.isNaN(amt) || amt <= 0) {
                  Alert.alert("Invalid Input", "Enter a valid fee label and positive amount.");
                  return;
                }
                invoiceMut.mutate();
              }}
              loading={invoiceMut.isPending}
              style={{ marginTop: 16 }}
            />
          </View>
        </View>
      </Modal>

      {/* Digital Student ID Card Modal */}
      <Modal visible={showIdCard} transparent animationType="slide" onRequestClose={() => setShowIdCard(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.idCardShell}>
            <View style={styles.idCardHeader}>
              <GraduationCap size={26} color={colors.white} />
              <View>
                <Text style={styles.idInst}>{idCard?.institute_name ?? "Ashwin Coaching Center"}</Text>
                <Text style={styles.idLabel}>OFFICIAL STUDENT ID CARD</Text>
              </View>
            </View>
            <View style={styles.idBody}>
              <View style={styles.idAvatar}>
                <Text style={styles.idAvatarText}>{getInitials(idCard?.student_name ?? data?.full_name ?? "")}</Text>
              </View>
              <Text style={styles.idName}>{idCard?.student_name ?? data?.full_name}</Text>
              <Text style={styles.idAdm}>{idCard?.admission_number ?? data?.admission_number}</Text>
              <Text style={styles.idInfo}>{idCard?.grade_name ?? data?.grade_name} · {idCard?.batch_name ?? data?.batch_name}</Text>
              <View style={styles.qrBox}>
                <Text style={styles.qrText}>{idCard?.qr_payload ?? "Loading…"}</Text>
              </View>
            </View>
            <PrimaryButton title="Close ID Card" onPress={() => setShowIdCard(false)} style={{ margin: 16 }} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 36 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  idBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.primaryLight, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full },
  idBtnText: { fontSize: 12, fontWeight: "800", color: colors.primary },
  heroCard: { alignItems: "center", paddingVertical: 22 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  avatarText: { fontSize: 22, fontWeight: "800", color: colors.white },
  name: { fontSize: 20, fontWeight: "800", color: colors.textPrimary },
  admNo: { fontSize: 13, fontWeight: "600", color: colors.secondary, marginTop: 2 },
  batch: { fontSize: 12, color: colors.textSecondary, marginTop: 4 },
  grid: { flexDirection: "row", gap: spacing.md },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary, marginTop: 4 },
  muted: { fontSize: 13, color: colors.textMuted },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.6)", justifyContent: "center", padding: 20 },
  idCardShell: { backgroundColor: colors.surface, borderRadius: radii.xl, overflow: "hidden" },
  idCardHeader: { backgroundColor: colors.primary, padding: 18, flexDirection: "row", alignItems: "center", gap: 12 },
  idInst: { fontSize: 16, fontWeight: "800", color: colors.white },
  idLabel: { fontSize: 10, letterSpacing: 1.2, color: "rgba(255,255,255,0.75)", marginTop: 2 },
  idBody: { alignItems: "center", padding: 22, gap: 6 },
  idAvatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  idAvatarText: { fontSize: 24, fontWeight: "800", color: colors.primary },
  idName: { fontSize: 20, fontWeight: "800", color: colors.textPrimary },
  idAdm: { fontSize: 14, fontWeight: "700", color: colors.secondary },
  idInfo: { fontSize: 13, color: colors.textSecondary },
  qrBox: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radii.md, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border },
  qrText: { fontSize: 11, fontWeight: "700", color: colors.textSecondary },
  invoiceSheet: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.lg },
  invoiceTitle: { fontSize: 17, fontWeight: "800", color: colors.primary },
  inputLabel: { fontSize: 12, fontWeight: "700", color: colors.textSecondary, marginTop: 10, marginBottom: 4 },
  input: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.textPrimary },
});
