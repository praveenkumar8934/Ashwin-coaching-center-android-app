import React from "react";
import { RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ShieldCheck } from "lucide-react-native";
import { formatDateIST } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminAuditLogsScreen() {
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["audit-logs"],
    queryFn: api.listAuditLogs,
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
            <Text style={styles.title}>Security & Audit Trail</Text>
            <Text style={styles.sub}>Recent sensitive admin & staff actions</Text>
          </View>
          <View style={styles.shield}>
            <ShieldCheck size={18} color={colors.primary} />
          </View>
        </View>

        {isLoading ? (
          <>
            <SkeletonBox height={80} />
            <SkeletonBox height={80} />
          </>
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !data || data.length === 0 ? (
          <EmptyState title="No audit logs yet" subtitle="Sensitive actions like fee collection, exam publishing, and expense logging appear here." />
        ) : (
          data.map((log) => (
            <Card key={log.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Badge label={log.action.replace(/_/g, " ").toUpperCase()} tone="navy" />
                <Text style={styles.date}>{formatDateIST(log.created_at)}</Text>
              </View>
              <Text style={styles.entity}>
                {log.entity_type}{log.entity_id ? ` · ID: ${log.entity_id.slice(0, 8)}...` : ""}
              </Text>
              <Text style={styles.actor}>Actor Role: {log.actor_role.toUpperCase()}</Text>
            </Card>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 40 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  backBtn: { width: 40, height: 40, borderRadius: radii.md, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  shield: { width: 38, height: 38, borderRadius: radii.md, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "800", color: colors.primary },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  card: { gap: 4 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  date: { fontSize: 11, color: colors.textMuted, fontWeight: "600" },
  entity: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  actor: { fontSize: 12, color: colors.secondary, fontWeight: "600" },
  detail: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
