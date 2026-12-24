import React, { useState } from "react";
import { Alert, Modal, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Receipt, X } from "lucide-react-native";
import { formatDateIST, formatINR } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, KpiTile, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

const CATEGORIES = ["Rent", "Salary", "Utilities", "Printing", "Maintenance", "Marketing", "Other"];
const MODES: Array<{ key: "cash" | "upi" | "bank_transfer" | "card"; label: string }> = [
  { key: "cash", label: "Cash" },
  { key: "upi", label: "UPI" },
  { key: "bank_transfer", label: "Bank Transfer" },
  { key: "card", label: "Card" },
];

export default function AdminExpensesScreen() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState("Rent");
  const [description, setDescription] = useState("");
  const [amountRupees, setAmountRupees] = useState("");
  const [paymentMode, setPaymentMode] = useState<"cash" | "upi" | "bank_transfer" | "card">("upi");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["expenses"],
    queryFn: api.listExpenses,
  });

  const createMut = useMutation({
    mutationFn: () =>
      api.createExpense({
        category,
        description: description.trim(),
        amount_paise: Math.round(Number(amountRupees) * 100),
        payment_mode: paymentMode,
      }),
    onSuccess: () => {
      setModalOpen(false);
      setDescription("");
      setAmountRupees("");
      void qc.invalidateQueries({ queryKey: ["expenses"] });
      void qc.invalidateQueries({ queryKey: ["audit-logs"] });
    },
    onError: (e) => Alert.alert("Could not save expense", (e as Error).message),
  });

  const submit = () => {
    const amt = Number(amountRupees);
    if (!description.trim() || Number.isNaN(amt) || amt <= 0) {
      Alert.alert("Invalid Entry", "Enter a description and a positive rupee amount.");
      return;
    }
    createMut.mutate();
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={colors.primary} />}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft size={20} color={colors.primary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Expenses & Cashflow</Text>
            <Text style={styles.sub}>Institute operational outgoings</Text>
          </View>
          <TouchableOpacity style={styles.addBtn} onPress={() => setModalOpen(true)}>
            <Plus size={18} color="#FFF" />
            <Text style={styles.addBtnText}>Log</Text>
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <SkeletonBox height={120} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <View style={styles.grid}>
              <KpiTile
                label="Total Logged Expenses"
                value={formatINR(data.total_paise, { compact: true })}
                hint={`${data.items.length} entries`}
                icon={<Receipt size={16} color={colors.error} />}
                tone="red"
              />
            </View>

            <Text style={styles.sectionTitle}>Expense Ledger</Text>
            {data.items.length === 0 ? (
              <EmptyState title="No expenses recorded" subtitle="Tap Log to record rent, printing, salaries, or utility bills." />
            ) : (
              data.items.map((item) => (
                <Card key={item.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.desc}>{item.description}</Text>
                      <Text style={styles.meta}>
                        {item.category} · {formatDateIST(item.expense_date)}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <Text style={styles.amt}>{formatINR(item.amount_paise)}</Text>
                      <Badge label={item.payment_mode.replace("_", " ").toUpperCase()} tone="navy" />
                    </View>
                  </View>
                </Card>
              ))
            )}
          </>
        ) : null}
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide" transparent>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.sheetTitle}>Log Institute Expense</Text>
              <TouchableOpacity onPress={() => setModalOpen(false)}>
                <X size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

              <Text style={styles.label}>Category</Text>
              <View style={styles.chips}>
                {CATEGORIES.map((c) => (
                  <TouchableOpacity key={c} style={[styles.chip, category === c && styles.chipActive]} onPress={() => setCategory(c)}>
                    <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>

            <Text style={styles.label}>Description</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Monthly classroom electricity bill"
              value={description}
              onChangeText={setDescription}
            />

            <Text style={styles.label}>Amount (INR ₹)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 4500"
              keyboardType="numeric"
              value={amountRupees}
              onChangeText={setAmountRupees}
            />

            <Text style={styles.label}>Payment Mode</Text>
            <View style={styles.chips}>
              {MODES.map((m) => (
                <TouchableOpacity key={m.key} style={[styles.chip, paymentMode === m.key && styles.chipActive]} onPress={() => setPaymentMode(m.key)}>
                  <Text style={[styles.chipText, paymentMode === m.key && styles.chipTextActive]}>{m.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <PrimaryButton title="Save Expense" onPress={submit} loading={createMut.isPending} style={{ marginTop: 16 }} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 40 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  backBtn: { width: 40, height: 40, borderRadius: radii.md, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  title: { fontSize: 20, fontWeight: "800", color: colors.primary },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.md },
  addBtnText: { color: "#FFF", fontWeight: "700", fontSize: 13 },
  grid: { flexDirection: "row", gap: spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: colors.textPrimary },
  card: { marginBottom: 0 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  desc: { fontSize: 15, fontWeight: "700", color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 3 },
  amt: { fontSize: 15, fontWeight: "800", color: colors.error },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.45)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, padding: spacing.lg, paddingBottom: 32 },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: colors.primary },
  label: { fontSize: 13, fontWeight: "700", color: colors.textPrimary, marginTop: 12, marginBottom: 6 },
  input: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.textPrimary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: "600", color: colors.textMuted },
  chipTextActive: { color: "#FFF" },
});
