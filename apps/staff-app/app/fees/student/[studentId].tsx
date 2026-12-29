import React, { useState } from "react";
import { Alert, Linking, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Banknote, CreditCard, FileText, MessageCircle, Smartphone, Tag } from "lucide-react-native";
import type { FeeInvoiceItem, PaymentMode } from "@coachingos/shared-types";
import { formatDateIST, formatINR, makeIdempotencyKey } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Card, EmptyState, ErrorState, KpiTile, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function StudentFeesScreen() {
  const palette = useThemeColors();
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isStaffCollector = ["owner", "admin", "accountant", "receptionist"].includes(user?.role_code ?? "");

  const [collectInv, setCollectInv] = useState<FeeInvoiceItem | null>(null);
  const [collectRupees, setCollectRupees] = useState("");
  const [collectMode, setCollectMode] = useState<Exclude<PaymentMode, "online">>("cash");
  const [couponInv, setCouponInv] = useState<FeeInvoiceItem | null>(null);
  const [couponCode, setCouponCode] = useState("");
  const [instOpen, setInstOpen] = useState(false);
  const [instRupees, setInstRupees] = useState("12000");
  const [instCount, setInstCount] = useState("3");
  const [instFirstDate, setInstFirstDate] = useState(new Date().toISOString().slice(0, 10));

  const instMut = useMutation({
    mutationFn: () =>
      api.createInstallments({
        student_id: studentId,
        total_amount_paise: Math.round((Number(instRupees) || 0) * 100),
        num_installments: Math.min(6, Math.max(2, Number(instCount) || 3)),
        first_due_date: instFirstDate.trim(),
      }),
    onSuccess: (res) => {
      setInstOpen(false);
      void qc.invalidateQueries({ queryKey: ["student-fees", studentId] });
      Alert.alert("Installments Created", `Created ${res.invoices_created} monthly installment invoice(s).`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const couponMut = useMutation({
    mutationFn: () => api.applyCouponToInvoice({ invoice_id: couponInv!.id, code: couponCode.trim() }),
    onSuccess: (res) => {
      setCouponInv(null);
      setCouponCode("");
      void qc.invalidateQueries({ queryKey: ["student-fees", studentId] });
      Alert.alert("Coupon Applied!", `Discount ${formatINR(res.discount_applied_paise)} applied. New balance: ${formatINR(res.new_balance_paise)}`);
    },
    onError: (e) => Alert.alert("Invalid Coupon", (e as Error).message),
  });

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["student-fees", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.getStudentFees(studentId),
  });

  const payOnlineMut = useMutation({
    mutationFn: async (inv: FeeInvoiceItem) => {
      const order = await api.createOnlineOrder({
        student_id: studentId,
        invoice_id: inv.id,
        amount_paise: inv.balance_paise,
        client_mutation_id: makeIdempotencyKey(`rzp_${inv.id}`),
      });

      if (order.mode === "dev_sandbox" && order.dev_sandbox_payment_id && order.dev_sandbox_signature) {
        return api.verifyOnlineOrder({
          provider_order_id: order.provider_order_id,
          provider_payment_id: order.dev_sandbox_payment_id,
          provider_signature: order.dev_sandbox_signature,
        });
      }
      throw new Error("Live Razorpay checkout requires native Razorpay SDK keys configured on backend.");
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["student-fees", studentId] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      void qc.invalidateQueries({ queryKey: ["collection-report"] });
      Alert.alert(
        "Payment Verified",
        `Receipt ${res.receipt_number ?? ""} issued securely by server.`,
        res.receipt_id
          ? [{ text: "View Receipt", onPress: () => router.push(`/fees/receipt/${res.receipt_id}`) }]
          : [{ text: "OK" }]
      );
    },
    onError: (e) => Alert.alert("Payment Notice", (e as Error).message),
  });

  const collectOfflineMut = useMutation({
    mutationFn: async () => {
      if (!collectInv) throw new Error("No invoice selected");
      const paise = Math.round(Number(collectRupees) * 100);
      if (!Number.isFinite(paise) || paise <= 0) throw new Error("Enter a valid rupee amount.");
      return api.recordOfflinePayment({
        student_id: studentId,
        invoice_id: collectInv.id,
        amount_paise: paise,
        payment_mode: collectMode,
        client_mutation_id: makeIdempotencyKey(`off_${collectInv.id}`),
      });
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["student-fees", studentId] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      void qc.invalidateQueries({ queryKey: ["collection-report"] });
      setCollectInv(null);
      Alert.alert("Collected!", `Receipt ${res.receipt_number} issued.`, [
        { text: "View Receipt", onPress: () => router.push(`/fees/receipt/${res.receipt_id}`) },
      ]);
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
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <ArrowLeft size={20} color={palette.primary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>{data ? data.full_name : "Fees & Receipts"}</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>{data ? `${data.admission_number} · Fee Ledger` : "Loading…"}</Text>
          </View>
        </View>

        {isLoading ? (
          <SkeletonBox height={120} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <View style={styles.grid}>
              <KpiTile
                label="Pending Dues"
                value={formatINR(data.pending_total_paise)}
                icon={<CreditCard size={16} color={data.pending_total_paise > 0 ? colors.error : colors.success} />}
                tone={data.pending_total_paise > 0 ? "red" : "green"}
              />
              <KpiTile
                label="Total Paid"
                value={formatINR(data.paid_total_paise)}
                icon={<Banknote size={16} color={colors.success} />}
                tone="green"
              />
            </View>

            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Invoices</Text>
              {isStaffCollector ? (
                <TouchableOpacity onPress={() => setInstOpen(true)} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.full, backgroundColor: palette.primaryLight }}>
                  <Text style={{ fontSize: 11.5, fontWeight: "700", color: palette.primary }}>+ Installment Plan</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {data.invoices.length === 0 ? (
              <Card><EmptyState title="No invoices" subtitle="Fee invoices will appear here once generated." /></Card>
            ) : (
              data.invoices.map((inv) => {
                const hasBalance = inv.balance_paise > 0 && inv.status !== "paid" && inv.status !== "void";
                return (
                  <Card key={inv.id} style={{ gap: 10 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <View>
                        <Text style={[styles.invTitle, { color: palette.textPrimary }]}>{inv.period_label}</Text>
                        <Text style={[styles.invSub, { color: palette.textSecondary }]}>{inv.invoice_number} · Due {inv.due_date}</Text>
                      </View>
                      <Badge
                        label={inv.status.replace("_", " ").toUpperCase()}
                        tone={inv.status === "paid" ? "green" : inv.status === "overdue" ? "red" : "amber"}
                      />
                    </View>

                    <View style={styles.amtRow}>
                      <Text style={[styles.amtLabel, { color: palette.textSecondary }]}>Total: {formatINR(inv.total_paise)}</Text>
                      <Text style={[styles.amtBal, { color: palette.textPrimary }]}>Balance: {formatINR(inv.balance_paise)}</Text>
                    </View>

                    {hasBalance ? (
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <TouchableOpacity
                          style={[styles.payBtn, { backgroundColor: colors.secondary }]}
                          disabled={payOnlineMut.isPending}
                          onPress={() =>
                            Alert.alert(
                              "Pay via Razorpay UPI",
                              `Proceed to pay ${formatINR(inv.balance_paise)} for ${inv.period_label}?`,
                              [
                                { text: "Cancel", style: "cancel" },
                                { text: "Pay Now", onPress: () => payOnlineMut.mutate(inv) },
                              ]
                            )
                          }
                        >
                          <Smartphone size={15} color={colors.white} />
                          <Text style={styles.payBtnText}>{payOnlineMut.isPending ? "Verifying…" : "Pay UPI / Online"}</Text>
                        </TouchableOpacity>

                        {isStaffCollector ? (
                          <>
                            <TouchableOpacity
                              style={[styles.payBtn, { backgroundColor: colors.primary }]}
                              onPress={() => {
                                setCollectInv(inv);
                                setCollectRupees(String(inv.balance_paise / 100));
                              }}
                            >
                              <Banknote size={15} color={colors.white} />
                              <Text style={styles.payBtnText}>Collect Cash</Text>
                            </TouchableOpacity>
                          </>
                        ) : null}
                      </View>
                    ) : null}
                    {hasBalance && isStaffCollector ? (
                      <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                        <TouchableOpacity
                          style={[styles.payBtn, { backgroundColor: palette.surfaceAlt, borderWidth: 1, borderColor: palette.border }]}
                          onPress={() => setCouponInv(inv)}
                        >
                          <Tag size={14} color={palette.primary} />
                          <Text style={[styles.payBtnText, { color: palette.primary }]}>Apply Coupon</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.payBtn, { backgroundColor: "#16A34A" }]}
                          onPress={() => {
                            const msg = `Dear Parent, fee reminder from Ashwin Coaching Center for ${data.full_name} (${inv.period_label}). Pending Balance: ${formatINR(inv.balance_paise)} (Due: ${inv.due_date}). Please pay at your earliest convenience.`;
                            void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(msg)}`);
                          }}
                        >
                          <MessageCircle size={14} color={colors.white} />
                          <Text style={styles.payBtnText}>WhatsApp Reminder</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </Card>
                );
              })
            )}

            <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Payment History & Digital Receipts</Text>
            <Card>
              {data.payments.length === 0 ? (
                <EmptyState title="No payments yet" subtitle="Completed transactions and receipts appear here." />
              ) : (
                data.payments.map((p, idx) => (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.payRow, idx > 0 && [styles.payBorder, { borderTopColor: palette.border }]]}
                    disabled={!p.receipt_id}
                    onPress={() => p.receipt_id && router.push(`/fees/receipt/${p.receipt_id}`)}
                  >
                    <FileText size={18} color={palette.primary} style={{ marginRight: 10 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.invTitle, { color: palette.textPrimary }]}>{formatINR(p.amount_paise)} · {p.payment_mode.toUpperCase()}</Text>
                      <Text style={[styles.invSub, { color: palette.textSecondary }]}>{p.receipt_number ?? p.payment_reference} · {formatDateIST(p.paid_at)}</Text>
                    </View>
                    {p.receipt_id ? <Badge label="Receipt" tone="blue" /> : null}
                  </TouchableOpacity>
                ))
              )}
            </Card>
          </>
        ) : null}
      </ScrollView>

      {/* Offline Cash / Manual UPI Collection Modal */}
      <Modal visible={Boolean(collectInv)} transparent animationType="slide" onRequestClose={() => setCollectInv(null)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 12 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Collect Offline Fee</Text>
            <Text style={[styles.invSub, { color: palette.textSecondary }]}>{collectInv?.period_label} · Max {formatINR(collectInv?.balance_paise ?? 0)}</Text>
            <TextInput
              style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
              keyboardType="numeric"
              value={collectRupees}
              onChangeText={setCollectRupees}
              placeholder="Amount in ₹"
              placeholderTextColor={palette.textMuted}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["cash", "upi_manual", "cheque"] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => setCollectMode(m)}
                  style={[styles.modeChip, { backgroundColor: palette.surfaceAlt }, collectMode === m && { backgroundColor: palette.primary }]}
                >
                  <Text style={[styles.modeText, { color: palette.textSecondary }, collectMode === m && { color: colors.white }]}>
                    {m.replace("_", " ").toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setCollectInv(null)} style={{ flex: 1 }} />
              <PrimaryButton title="Confirm" loading={collectOfflineMut.isPending} onPress={() => collectOfflineMut.mutate()} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
      <Modal visible={Boolean(couponInv)} transparent animationType="slide" onRequestClose={() => setCouponInv(null)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 12 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Apply Referral / Discount Coupon</Text>
            <Text style={[styles.invSub, { color: palette.textSecondary }]}>
              {couponInv?.period_label} · Balance {couponInv ? formatINR(couponInv.balance_paise) : ""}
            </Text>
            <TextInput
              style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
              placeholder="Enter coupon code (e.g. ASH1234)"
              placeholderTextColor={palette.textMuted}
              autoCapitalize="characters"
              value={couponCode}
              onChangeText={setCouponCode}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setCouponInv(null)} style={{ flex: 1 }} />
              <PrimaryButton
                title="Apply"
                loading={couponMut.isPending}
                onPress={() => {
                  if (!couponCode.trim()) {
                    Alert.alert("Enter Code", "Please enter a coupon code.");
                    return;
                  }
                  couponMut.mutate();
                }}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        </View>
      </Modal>
      <Modal visible={instOpen} transparent animationType="slide" onRequestClose={() => setInstOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Create Fee Installment Plan</Text>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Total Amount (INR)" placeholderTextColor={palette.textMuted} keyboardType="numeric" value={instRupees} onChangeText={setInstRupees} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Installments (2 to 6)" placeholderTextColor={palette.textMuted} keyboardType="numeric" value={instCount} onChangeText={setInstCount} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="First Due Date (YYYY-MM-DD)" placeholderTextColor={palette.textMuted} value={instFirstDate} onChangeText={setInstFirstDate} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setInstOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Create Plan" loading={instMut.isPending} onPress={() => instMut.mutate()} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 36 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  grid: { flexDirection: "row", gap: spacing.md },
  secTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary, marginTop: 4 },
  invTitle: { fontSize: 14, fontWeight: "800", color: colors.textPrimary },
  invSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  amtRow: { flexDirection: "row", justifyContent: "space-between" },
  amtLabel: { fontSize: 13, color: colors.textSecondary, fontWeight: "600" },
  amtBal: { fontSize: 14, color: colors.textPrimary, fontWeight: "800" },
  payBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 42, borderRadius: radii.md },
  payBtnText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  payRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  payBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  input: { height: 48, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, fontSize: 16, fontWeight: "700", color: colors.textPrimary },
  modeChip: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: radii.md, backgroundColor: colors.surfaceAlt },
  modeChipActive: { backgroundColor: colors.primary },
  modeText: { fontSize: 11, fontWeight: "800", color: colors.textSecondary },
});
