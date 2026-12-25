import React, { useState } from "react";
import { Alert, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarCheck, CreditCard, Edit3, GraduationCap, IdCard, Phone, Receipt, Trash2, UserCheck, X } from "lucide-react-native";
import { formatDateIST, formatINR, formatPhoneDisplay, getInitials } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, ErrorState, KpiTile, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { HoldToConfirmButton } from "@/components/ui/Motion";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function StudentDetailScreen() {
  const palette = useThemeColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const [showIdCard, setShowIdCard] = useState(false);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editName, setEditName] = useState("");
  const [editGrade, setEditGrade] = useState("");
  const [editBatchId, setEditBatchId] = useState<string | null>(null);
  const [periodLabel, setPeriodLabel] = useState("Monthly Tuition Fee");
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [amountRupees, setAmountRupees] = useState("3500");

  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });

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

  const updateMut = useMutation({
    mutationFn: () =>
      api.updateStudent(id, {
        full_name: editName.trim(),
        grade_name: editGrade.trim(),
        batch_id: editBatchId ?? "",
      }),
    onSuccess: () => {
      setShowEditModal(false);
      void qc.invalidateQueries({ queryKey: ["student", id] });
      void qc.invalidateQueries({ queryKey: ["students"] });
      void qc.invalidateQueries({ queryKey: ["batches"] });
      Alert.alert("Updated", "Student profile & batch assignment saved.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const deleteMut = useMutation({
    mutationFn: () => api.deleteStudent(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["students"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Deleted", "Student record removed.");
      router.back();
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
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <ArrowLeft size={20} color={palette.primary} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Student Profile</Text>
          <TouchableOpacity style={[styles.idBtn, { backgroundColor: palette.primaryLight }]} onPress={() => setShowIdCard(true)}>
            <IdCard size={18} color={palette.primary} />
            <Text style={[styles.idBtnText, { color: palette.primary }]}>ID Card</Text>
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
              <View style={[styles.avatar, { backgroundColor: palette.primary }]}>
                <Text style={styles.avatarText}>{getInitials(data.full_name)}</Text>
              </View>
              <Text style={[styles.name, { color: palette.textPrimary }]}>{data.full_name}</Text>
              <Text style={[styles.admNo, { color: palette.secondary }]}>{data.admission_number} · {data.grade_name}</Text>
              <Text style={[styles.batch, { color: palette.textSecondary }]}>{data.batch_name} · Admitted {formatDateIST(data.admission_date)}</Text>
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

            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Parent / Guardian</Text>
            <Card>
              {data.guardians.length === 0 ? (
                <Text style={[styles.muted, { color: palette.textMuted }]}>No guardian linked yet.</Text>
              ) : (
                data.guardians.map((g) => (
                  <View key={g.id} style={styles.row}>
                    <UserCheck size={18} color={palette.secondary} style={{ marginRight: 10 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{g.full_name} ({g.relationship})</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}><Phone size={11} color={palette.textMuted} /> {formatPhoneDisplay(g.phone)}</Text>
                    </View>
                  </View>
                ))
              )}
            </Card>

            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Recent Results</Text>
            <Card>
              {data.recent_results.length === 0 ? (
                <Text style={[styles.muted, { color: palette.textMuted }]}>No exam results recorded yet.</Text>
              ) : (
                data.recent_results.map((r, idx) => (
                  <View key={`${r.exam_title}-${r.subject_name}`} style={[styles.row, idx > 0 && [styles.rowBorder, { borderTopColor: palette.border }]]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{r.exam_title}</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{r.subject_name}</Text>
                    </View>
                    <Badge label={r.is_absent ? "Absent" : `${r.marks_obtained}/${r.max_marks}`} tone={r.is_absent ? "red" : "green"} />
                  </View>
                ))
              )}
            </Card>

            <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
              <PrimaryButton
                title="Edit & Batch"
                variant="outline"
                onPress={() => {
                  setEditName(data.full_name);
                  setEditGrade(data.grade_name);
                  setEditBatchId(data.batch_id ?? null);
                  setShowEditModal(true);
                }}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Fee Invoice"
                onPress={() => setShowInvoiceModal(true)}
                style={{ flex: 1 }}
              />
            </View>

            <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
              <PrimaryButton
                title={data.status === "active" ? "Deactivate" : "Activate"}
                variant={data.status === "active" ? "outline" : "primary"}
                onPress={confirmToggleStatus}
                loading={statusMut.isPending}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Fee Ledger"
                variant="outline"
                onPress={() => router.push(`/fees/student/${data.id}`)}
                style={{ flex: 1 }}
              />
            </View>

            <View style={{ marginTop: 8, alignItems: "center" }}>
              <HoldToConfirmButton
                label="Hold to Delete Student"
                holdingLabel="Deleting..."
                onConfirm={() => deleteMut.mutate()}
                icon={<Trash2 size={14} color={palette.error} />}
              />
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* Edit Student & Batch Modal */}
      <Modal visible={showEditModal} transparent animationType="slide" onRequestClose={() => setShowEditModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.invoiceSheet, { backgroundColor: palette.surface }]}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Edit3 size={18} color={palette.primary} />
                <Text style={[styles.invoiceTitle, { color: palette.textPrimary }]}>Edit Student & Batch</Text>
              </View>
              <TouchableOpacity onPress={() => setShowEditModal(false)}>
                <X size={20} color={palette.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.inputLabel, { color: palette.textSecondary }]}>Full Name</Text>
            <TextInput style={[styles.input, { backgroundColor: palette.background, borderColor: palette.border, color: palette.textPrimary }]} value={editName} onChangeText={setEditName} />
            <Text style={[styles.inputLabel, { color: palette.textSecondary }]}>Grade / Class</Text>
            <TextInput style={[styles.input, { backgroundColor: palette.background, borderColor: palette.border, color: palette.textPrimary }]} value={editGrade} onChangeText={setEditGrade} />
            <Text style={[styles.inputLabel, { color: palette.textSecondary }]}>Assign Batch</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 6 }}>
              <TouchableOpacity
                onPress={() => setEditBatchId(null)}
                style={[styles.batchChip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, !editBatchId && { backgroundColor: palette.primary, borderColor: palette.primary }]}
              >
                <Text style={{ fontSize: 12, fontWeight: "700", color: !editBatchId ? colors.white : palette.textPrimary }}>Unassigned</Text>
              </TouchableOpacity>
              {(batches ?? []).map((b) => {
                const active = editBatchId === b.id;
                return (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() => setEditBatchId(b.id)}
                    style={[styles.batchChip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, active && { backgroundColor: palette.primary, borderColor: palette.primary }]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "700", color: active ? colors.white : palette.textPrimary }}>{b.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <PrimaryButton
              title="Save Changes"
              onPress={() => updateMut.mutate()}
              loading={updateMut.isPending}
              style={{ marginTop: 14 }}
            />
          </View>
        </View>
      </Modal>

      {/* Generate Fee Invoice Modal */}
      <Modal visible={showInvoiceModal} transparent animationType="slide" onRequestClose={() => setShowInvoiceModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.invoiceSheet, { backgroundColor: palette.surface }]}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Receipt size={18} color={palette.primary} />
                <Text style={[styles.invoiceTitle, { color: palette.textPrimary }]}>Generate Fee Invoice</Text>
              </View>
              <TouchableOpacity onPress={() => setShowInvoiceModal(false)}>
                <X size={20} color={palette.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.inputLabel, { color: palette.textSecondary }]}>Period / Fee Label</Text>
            <TextInput style={[styles.input, { backgroundColor: palette.background, borderColor: palette.border, color: palette.textPrimary }]} value={periodLabel} onChangeText={setPeriodLabel} placeholder="e.g. January 2027 Tuition" placeholderTextColor={palette.textMuted} />
            <Text style={[styles.inputLabel, { color: palette.textSecondary }]}>Amount (INR ₹)</Text>
            <TextInput style={[styles.input, { backgroundColor: palette.background, borderColor: palette.border, color: palette.textPrimary }]} value={amountRupees} onChangeText={setAmountRupees} keyboardType="numeric" placeholder="3500" placeholderTextColor={palette.textMuted} />
            <Text style={[styles.inputLabel, { color: palette.textSecondary }]}>Due Date (YYYY-MM-DD)</Text>
            <TextInput style={[styles.input, { backgroundColor: palette.background, borderColor: palette.border, color: palette.textPrimary }]} value={dueDate} onChangeText={setDueDate} placeholder="2027-01-10" placeholderTextColor={palette.textMuted} />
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
          <View style={[styles.idCardShell, { backgroundColor: palette.surface }]}>
            <View style={[styles.idCardHeader, { backgroundColor: palette.primary }]}>
              <GraduationCap size={26} color={colors.white} />
              <View>
                <Text style={styles.idInst}>{idCard?.institute_name ?? "Ashwin Coaching Center"}</Text>
                <Text style={styles.idLabel}>OFFICIAL STUDENT ID CARD</Text>
              </View>
            </View>
            <View style={styles.idBody}>
              <View style={[styles.idAvatar, { backgroundColor: palette.primaryLight }]}>
                <Text style={[styles.idAvatarText, { color: palette.primary }]}>{getInitials(idCard?.student_name ?? data?.full_name ?? "")}</Text>
              </View>
              <Text style={[styles.idName, { color: palette.textPrimary }]}>{idCard?.student_name ?? data?.full_name}</Text>
              <Text style={[styles.idAdm, { color: palette.secondary }]}>{idCard?.admission_number ?? data?.admission_number}</Text>
              <Text style={[styles.idInfo, { color: palette.textSecondary }]}>{idCard?.grade_name ?? data?.grade_name} · {idCard?.batch_name ?? data?.batch_name}</Text>
              <View style={[styles.qrBox, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
                <Text style={[styles.qrText, { color: palette.textSecondary }]}>{idCard?.qr_payload ?? "Loading…"}</Text>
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
  batchChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1 },
  inputLabel: { fontSize: 12, fontWeight: "700", color: colors.textSecondary, marginTop: 10, marginBottom: 4 },
  input: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.textPrimary },
});
