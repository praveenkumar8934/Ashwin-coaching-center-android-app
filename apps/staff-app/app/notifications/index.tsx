import React from "react";
import { RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck } from "lucide-react-native";
import { formatDateIST } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { useT } from "@/hooks/useT";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { colors, spacing } from "@/theme/tokens";

export default function NotificationsScreen() {
  const t = useT();
  const qc = useQueryClient();

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.listNotifications(false),
  });

  const markReadMut = useMutation({
    mutationFn: api.markNotificationRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAllMut = useMutation({
    mutationFn: api.markAllNotificationsRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={colors.primary} />}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>{t("notifications")}</Text>
            <Text style={styles.sub}>{data ? `${data.unread_count} unread` : "Updates & alerts"}</Text>
          </View>
          {data && data.unread_count > 0 ? (
            <TouchableOpacity style={styles.markAllBtn} onPress={() => markAllMut.mutate()}>
              <CheckCheck size={16} color={colors.secondary} />
              <Text style={styles.markAllText}>Mark all</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {isLoading ? (
          <>
            <SkeletonBox height={80} />
            <SkeletonBox height={80} />
          </>
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState title="All caught up" subtitle="You have no notifications right now." />
        ) : (
          data.items.map((item) => {
            const unread = !item.read_at;
            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.8}
                onPress={() => unread && markReadMut.mutate(item.id)}
              >
                <Card style={unread ? styles.unreadCard : undefined}>
                  <View style={styles.rowTop}>
                    <Text style={styles.rowTitle}>{item.title}</Text>
                    {unread ? <Badge label="New" tone="blue" /> : null}
                  </View>
                  <Text style={styles.rowBody}>{item.body}</Text>
                  <Text style={styles.rowMeta}>{formatDateIST(item.created_at)} · {item.category}</Text>
                </Card>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 32 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 20, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  markAllBtn: { flexDirection: "row", alignItems: "center", gap: 4, padding: 8 },
  markAllText: { fontSize: 13, fontWeight: "700", color: colors.secondary },
  unreadCard: { borderColor: colors.secondary, borderWidth: 1.5 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  rowTitle: { fontSize: 14, fontWeight: "800", color: colors.textPrimary, flex: 1 },
  rowBody: { fontSize: 13, color: colors.textSecondary, marginTop: 6, lineHeight: 19 },
  rowMeta: { fontSize: 11, color: colors.textMuted, marginTop: 8 },
});
