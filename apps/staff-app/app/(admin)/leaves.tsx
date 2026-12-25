import React from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, X } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function LeaveApprovalsScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["leaves"], queryFn: () => api.listLeaves() });

  const reviewMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) => api.reviewLeave(id, status),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["leaves"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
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
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}><ArrowLeft size={20} color={palette.primary} /></TouchableOpacity>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Leave Approvals</Text>
        </View>

        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? <EmptyState title="No leave requests" subtitle="Pending student and staff leave requests appear here." /> : (
          data.map((lr) => (
            <Card key={lr.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.name, { color: palette.textPrimary }]}>{lr.student_name ?? lr.applicant_name}</Text>
                <Badge label={lr.status} tone={lr.status === "approved" ? "green" : lr.status === "rejected" ? "red" : "amber"} />
              </View>
              <Text style={[styles.sub, { color: palette.textSecondary }]}>Requested by {lr.applicant_name} · {lr.from_date} to {lr.to_date}</Text>
              <Text style={[styles.reason, { color: palette.textPrimary }]}>{lr.reason}</Text>

              {lr.status === "pending" ? (
                <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
                  <TouchableOpacity style={[styles.actBtn, { backgroundColor: colors.success }]} onPress={() => reviewMut.mutate({ id: lr.id, status: "approved" })}>
                    <Check size={15} color={colors.white} />
                    <Text style={styles.actText}>Approve</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.actBtn, { backgroundColor: colors.error }]} onPress={() => reviewMut.mutate({ id: lr.id, status: "rejected" })}>
                    <X size={15} color={colors.white} />
                    <Text style={styles.actText}>Reject</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </Card>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  name: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary },
  reason: { fontSize: 13, color: colors.textPrimary },
  actBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, borderRadius: radii.md },
  actText: { color: colors.white, fontSize: 13, fontWeight: "700" },
});
