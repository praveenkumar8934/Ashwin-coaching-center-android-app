import React from "react";
import { RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Banknote, CreditCard, IndianRupee, Smartphone } from "lucide-react-native";
import { formatDateIST, formatINR } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, KpiTile, SkeletonBox } from "@/components/ui/Primitives";
import { colors, spacing } from "@/theme/tokens";

export default function AdminFeesReportScreen() {
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["collection-report"],
    queryFn: api.getCollectionReport,
  });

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
            <Text style={styles.title}>Fees & Collections</Text>
            <Text style={styles.sub}>Online UPI vs Offline Counter Summary</Text>
          </View>
        </View>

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

            <View style={styles.secRow}>
              <Text style={styles.secTitle}>Recent Captured Payments</Text>
              <TouchableOpacity onPress={() => router.push("/(admin)/students")}>
                <Text style={styles.link}>Collect via Student →</Text>
              </TouchableOpacity>
            </View>

            <Card>
              {data.recent_payments.length === 0 ? (
                <EmptyState title="No payments yet" subtitle="Captured online and offline payments appear here." />
              ) : (
                data.recent_payments.map((p, idx) => (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.row, idx > 0 && styles.rowBorder]}
                    onPress={() => router.push(p.receipt_id ? `/fees/receipt/${p.receipt_id}` : `/fees/student/${p.student_id}`)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{p.student_name}</Text>
                      <Text style={styles.rowSub}>{p.receipt_number ?? p.payment_reference} · {formatDateIST(p.paid_at)}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <Text style={styles.amt}>{formatINR(p.amount_paise)}</Text>
                      <Badge label={p.payment_mode.toUpperCase()} tone={p.payment_mode === "online" ? "blue" : "green"} />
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
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  grid: { flexDirection: "row", gap: spacing.md },
  secRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  secTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  link: { fontSize: 12, fontWeight: "700", color: colors.secondary },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  amt: { fontSize: 14, fontWeight: "800", color: colors.textPrimary },
});
