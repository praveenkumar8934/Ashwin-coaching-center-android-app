import React, { useState } from "react";
import { Alert, Linking, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, BellRing, CreditCard, IndianRupee, Layers, Plus, RotateCcw, Smartphone, Tag, Trash2, X } from "lucide-react-native";
import { formatDateIST, formatINR } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, KpiTile, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { HoldToConfirmButton } from "@/components/ui/Motion";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminFeesReportScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();

  const [structModal, setStructModal] = useState(false);
  const [stTitle, setStTitle] = useState("Monthly Tuition Fee");
  const [stGrade, setStGrade] = useState("Class 10");
  const [stAmount, setStAmount] = useState("3500");
  const [stFreq, setStFreq] = useState<"monthly" | "quarterly" | "yearly" | "one_time">("monthly");

  const [batchModal, setBatchModal] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [periodLabel, setPeriodLabel] = useState("Monthly Fee");
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [batchAmount, setBatchAmount] = useState("3500");
  const [discount, setDiscount] = useState("0");
  const [couponModal, setCouponModal] = useState(false);
  const [cpCode, setCpCode] = useState("");
  const [cpPct, setCpPct] = useState("10");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["collection-report"],
    queryFn: api.getCollectionReport,
  });
  const { data: structures } = useQuery({ queryKey: ["fee-structures"], queryFn: api.listFeeStructures });
  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });
  const { data: coupons } = useQuery({ queryKey: ["admin-coupons"], queryFn: api.listCoupons });

  const createCouponMut = useMutation({
    mutationFn: () => api.createCoupon({ code: cpCode.trim().toUpperCase(), discount_percent: Math.min(90, Math.max(1, Number(cpPct) || 10)) }),
    onSuccess: () => {
      setCouponModal(false);
      setCpCode("");
      void qc.invalidateQueries({ queryKey: ["admin-coupons"] });
      Alert.alert("Coupon Created", "Discount coupon is now active.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const createStructMut = useMutation({
    mutationFn: () =>
      api.createFeeStructure({
        title: stTitle.trim(),
        grade_name: stGrade.trim(),
        frequency: stFreq,
        amount_paise: Math.round((Number(stAmount) || 0) * 100),
      }),
    onSuccess: () => {
      setStructModal(false);
      void qc.invalidateQueries({ queryKey: ["fee-structures"] });
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const delStructMut = useMutation({
    mutationFn: api.deleteFeeStructure,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["fee-structures"] }),
  });

  const assignBatchMut = useMutation({
    mutationFn: () =>
      api.assignBatchFee({
        batch_id: batchId || (batches?.[0]?.id ?? ""),
        period_label: periodLabel.trim(),
        due_date: dueDate.trim(),
        amount_paise: Math.round((Number(batchAmount) || 0) * 100),
        discount_paise: Math.round((Number(discount) || 0) * 100),
      }),
    onSuccess: (res) => {
      setBatchModal(false);
      void qc.invalidateQueries({ queryKey: ["collection-report"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Invoices Issued", `Generated ${res.invoices_created} invoice(s) for the batch.`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const reminderMut = useMutation({
    mutationFn: () => api.sendFeeDueReminders(3, false),
    onSuccess: (res) => {
      const first = res.due_contacts?.[0];
      if (first?.parent_phone) {
        const cleanPhone = first.parent_phone.replace(/[^\d]/g, "");
        Alert.alert(
          "Reminders Sent",
          `Sent push/email reminders to ${res.reminders_sent} recipient(s).`,
          [
            { text: "OK" },
            {
              text: "WhatsApp First Due",
              onPress: () => void Linking.openURL(`https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(first.whatsapp_text)}`),
            },
          ]
        );
      } else {
        Alert.alert("Reminders Sent", `Sent fee due alerts to ${res.reminders_sent} student(s).`);
      }
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const refundMut = useMutation({
    mutationFn: (paymentId: string) => api.refundPayment({ payment_id: paymentId, reason: "Admin refund" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["collection-report"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Refunded", "Payment marked as refunded and invoice balance updated.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Fees & Collections</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>Structures, Batch Billing, Reminders & Receipts</Text>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actionRow}>
          <TouchableOpacity style={[styles.actionChip, { backgroundColor: palette.primary }]} onPress={() => { if (batches?.[0] && !batchId) setBatchId(batches[0].id); setBatchModal(true); }}>
            <Layers size={14} color={colors.white} />
            <Text style={[styles.actionText, { color: colors.white }]}>Assign Batch Fee</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionChip, { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border }]} onPress={() => setStructModal(true)}>
            <Plus size={14} color={palette.primary} />
            <Text style={[styles.actionText, { color: palette.textPrimary }]}>Fee Structure</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionChip, { backgroundColor: palette.accentLight }]} onPress={() => reminderMut.mutate()}>
            <BellRing size={14} color="#92400E" />
            <Text style={[styles.actionText, { color: "#92400E" }]}>Send Due Reminders</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionChip, { backgroundColor: palette.primaryLight }]} onPress={() => setCouponModal(true)}>
            <Tag size={14} color={palette.primary} />
            <Text style={[styles.actionText, { color: palette.primary }]}>New Coupon</Text>
          </TouchableOpacity>
        </ScrollView>

        {isLoading ? (
          <SkeletonBox height={140} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <View style={styles.grid}>
              <KpiTile label="Total Collected" value={formatINR(data.total_collected_paise, { compact: true })} icon={<IndianRupee size={16} color={colors.success} />} tone="green" />
              <KpiTile label="Pending Dues" value={formatINR(data.pending_dues_paise, { compact: true })} icon={<CreditCard size={16} color={colors.error} />} tone="red" />
            </View>
            <View style={styles.grid}>
              <KpiTile label="Online (UPI/Card)" value={formatINR(data.online_total_paise, { compact: true })} icon={<Smartphone size={16} color={colors.secondary} />} tone="blue" />
              <KpiTile label="Offline (Cash/Bank)" value={formatINR(data.offline_total_paise, { compact: true })} icon={<Banknote size={16} color={colors.primary} />} tone="navy" />
            </View>

            {coupons && coupons.length > 0 ? (
              <>
                <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Referral & Discount Coupons</Text>
                <Card style={{ gap: 8 }}>
                  {coupons.slice(0, 6).map((cp, idx) => (
                    <View key={cp.id} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{cp.code}</Text>
                        <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{cp.discount_percent}% OFF · Used {cp.used_count} time(s)</Text>
                      </View>
                      <Badge label={cp.is_active ? "ACTIVE" : "OFF"} tone={cp.is_active ? "green" : "red"} />
                    </View>
                  ))}
                </Card>
              </>
            ) : null}

            <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Fee Structures</Text>
            <Card style={{ gap: 8 }}>
              {!structures || structures.length === 0 ? (
                <EmptyState title="No fee structures" subtitle="Create monthly, quarterly, or yearly fee templates." />
              ) : (
                structures.map((fs, idx) => (
                  <View key={fs.id} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{fs.title}</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{fs.grade_name} · {fs.frequency.toUpperCase()} · {formatINR(fs.amount_paise)}</Text>
                    </View>
                    <HoldToConfirmButton compact label="Delete" holdingLabel="..." onConfirm={() => delStructMut.mutate(fs.id)} icon={<Trash2 size={11} color={palette.error} />} />
                  </View>
                ))
              )}
            </Card>

            <View style={styles.secRow}>
              <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Recent Captured Payments</Text>
              <TouchableOpacity onPress={() => router.push("/(admin)/people" as never)}>
                <Text style={[styles.link, { color: palette.secondary }]}>Collect via Student →</Text>
              </TouchableOpacity>
            </View>

            <Card>
              {data.recent_payments.length === 0 ? (
                <EmptyState title="No payments yet" subtitle="Captured online and offline payments appear here." />
              ) : (
                data.recent_payments.map((p, idx) => (
                  <View key={p.id} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                    <TouchableOpacity
                      style={{ flex: 1 }}
                      onPress={() => router.push(p.receipt_id ? `/fees/receipt/${p.receipt_id}` : `/fees/student/${p.student_id}`)}
                    >
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{p.student_name}</Text>
                      <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{p.receipt_number ?? p.payment_reference} · {formatDateIST(p.paid_at)}</Text>
                    </TouchableOpacity>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <Text style={[styles.amt, { color: palette.textPrimary }]}>{formatINR(p.amount_paise)}</Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Badge label={p.payment_mode.toUpperCase()} tone={p.payment_mode === "online" ? "blue" : "green"} />
                        <TouchableOpacity
                          onPress={() =>
                            Alert.alert("Refund Payment", `Refund ${formatINR(p.amount_paise)} for ${p.student_name}?`, [
                              { text: "Cancel", style: "cancel" },
                              { text: "Refund", style: "destructive", onPress: () => refundMut.mutate(p.id) },
                            ])
                          }
                        >
                          <RotateCcw size={14} color={palette.error} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </Card>
          </>
        ) : null}
      </ScrollView>

      {/* Fee Structure Modal */}
      <Modal visible={structModal} transparent animationType="slide" onRequestClose={() => setStructModal(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>New Fee Structure</Text>
              <TouchableOpacity onPress={() => setStructModal(false)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Title (e.g., Class 10 Tuition)" value={stTitle} onChangeText={setStTitle} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Grade / Course" value={stGrade} onChangeText={setStGrade} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Amount (₹)" keyboardType="numeric" value={stAmount} onChangeText={setStAmount} />
            <View style={{ flexDirection: "row", gap: 6 }}>
              {(["monthly", "quarterly", "yearly", "one_time"] as const).map((f) => (
                <TouchableOpacity key={f} style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, stFreq === f && { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => setStFreq(f)}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: stFreq === f ? colors.white : palette.textPrimary }}>{f.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <PrimaryButton title="Save Structure" loading={createStructMut.isPending} onPress={() => createStructMut.mutate()} />
          </Card>
        </View>
      </Modal>

      {/* Assign Batch Fee Modal */}
      <Modal visible={batchModal} transparent animationType="slide" onRequestClose={() => setBatchModal(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Assign Batch Fee</Text>
              <TouchableOpacity onPress={() => setBatchModal(false)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {(batches ?? []).map((b) => (
                <TouchableOpacity key={b.id} style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, (batchId || batches?.[0]?.id) === b.id && { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => setBatchId(b.id)}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: (batchId || batches?.[0]?.id) === b.id ? colors.white : palette.textPrimary }}>{b.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Period Label (e.g., Jan 2027 Fee)" value={periodLabel} onChangeText={setPeriodLabel} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Amount (₹)" keyboardType="numeric" value={batchAmount} onChangeText={setBatchAmount} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Discount / Scholarship (₹)" keyboardType="numeric" value={discount} onChangeText={setDiscount} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Due Date (YYYY-MM-DD)" value={dueDate} onChangeText={setDueDate} />
            <PrimaryButton title="Issue Batch Invoices" loading={assignBatchMut.isPending} onPress={() => assignBatchMut.mutate()} />
          </Card>
        </View>
      </Modal>
      <Modal visible={couponModal} transparent animationType="slide" onRequestClose={() => setCouponModal(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Create Discount Coupon</Text>
              <TouchableOpacity onPress={() => setCouponModal(false)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Coupon Code (e.g., MERIT20)" placeholderTextColor={palette.textMuted} autoCapitalize="characters" value={cpCode} onChangeText={setCpCode} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Discount % (e.g., 15)" placeholderTextColor={palette.textMuted} keyboardType="numeric" value={cpPct} onChangeText={setCpPct} />
            <PrimaryButton title="Create Coupon" loading={createCouponMut.isPending} onPress={() => createCouponMut.mutate()} />
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 22, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  actionRow: { gap: 8, paddingVertical: 4 },
  actionChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, paddingVertical: 9, borderRadius: radii.full },
  actionText: { fontSize: 12, fontWeight: "700" },
  grid: { flexDirection: "row", gap: 12 },
  secRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  secTitle: { fontSize: 15, fontWeight: "800" },
  link: { fontSize: 12, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  rowTitle: { fontSize: 14, fontWeight: "700" },
  rowSub: { fontSize: 11, marginTop: 2 },
  amt: { fontSize: 14, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  input: { height: 46, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1 },
});
