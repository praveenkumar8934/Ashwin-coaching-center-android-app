import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCheck,
  CreditCard,
  FileText,
  HelpCircle,
  Megaphone,
  Paperclip,
  Settings,
  Trash2,
} from "lucide-react-native";
import { formatDateIST, isSafeHttpUrl } from "@coachingos/shared-utils";
import type { NotificationItem } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { navigateFromNotification } from "@/services/notifications";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/hooks/useT";
import { useThemeColors } from "@/hooks/useThemeColors";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useIsStudentExploreMode } from "@/components/ExploreBatchModal";
import { HoldToConfirmButton } from "@/components/ui/Motion";
import { colors, radii, spacing } from "@/theme/tokens";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "homework", label: "Homework" },
  { key: "exam", label: "Exams" },
  { key: "result", label: "Results" },
  { key: "fee_reminder", label: "Fees" },
  { key: "announcement", label: "Notices" },
  { key: "timetable", label: "Timetable" },
] as const;

function getCategoryStyle(category: string) {
  const c = category.toLowerCase();
  if (c.includes("homework") || c.includes("assignment")) return { Icon: FileText, bg: colors.primaryLight, fg: colors.primary };
  if (c.includes("material")) return { Icon: BookOpen, bg: colors.secondaryLight, fg: colors.secondary };
  if (c.includes("exam") || c.includes("result")) return { Icon: Award, bg: colors.accentLight, fg: "#92400E" };
  if (c.includes("fee") || c.includes("payment")) return { Icon: CreditCard, bg: colors.errorLight, fg: colors.error };
  if (c.includes("timetable") || c.includes("schedule")) return { Icon: CalendarClock, bg: colors.successLight, fg: colors.success };
  if (c.includes("doubt")) return { Icon: HelpCircle, bg: colors.secondaryLight, fg: colors.secondary };
  if (c.includes("announcement")) return { Icon: Megaphone, bg: colors.primaryLight, fg: colors.primary };
  return { Icon: Bell, bg: colors.surfaceAlt, fg: colors.primary };
}

export default function NotificationsScreen() {
  const t = useT();
  const palette = useThemeColors();
  const qc = useQueryClient();
  const roleCode = useAuthStore((s) => s.user?.role_code);
  const admissionStatus = useAuthStore((s) => s.user?.admission_status);
  const setJoinBatchModalOpen = useAuthStore((s) => s.setJoinBatchModalOpen);
  const isExploreMode = useIsStudentExploreMode();
  const [filter, setFilter] = useState<string>("all");

  const {
    data: pagesData,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["notifications"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.listNotifications({ limit: 30, offset: pageParam }),
    getNextPageParam: (lastPage, allPages) => {
      if (lastPage.items.length < 30) return undefined;
      return allPages.reduce((sum, p) => sum + p.items.length, 0);
    },
    enabled: !isExploreMode,
  });
  const data = useMemo(() => {
    const first = pagesData?.pages[0];
    if (!first) return undefined;
    return {
      unread_count: first.unread_count,
      items: pagesData.pages.flatMap((p) => p.items),
    };
  }, [pagesData]);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["notifications"] });
    void qc.invalidateQueries({ queryKey: ["unread-count"] });
  };

  const markReadMut = useMutation({
    mutationFn: api.markNotificationRead,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ["notifications"] });
      const prev = qc.getQueryData(["notifications"]);
      qc.setQueryData(["notifications"], (old: { pages: Array<{ unread_count: number; items: NotificationItem[] }>; pageParams: unknown[] } | undefined) => {
        if (!old) return old;
        const nowIso = new Date().toISOString();
        return {
          ...old,
          pages: old.pages.map((p, idx) => ({
            ...p,
            unread_count: idx === 0 ? Math.max(0, p.unread_count - 1) : p.unread_count,
            items: p.items.map((n) => (n.id === id && !n.read_at ? { ...n, read_at: nowIso } : n)),
          })),
        };
      });
      return { prev };
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["notifications"], ctx.prev);
    },
    onSettled: invalidate,
  });

  const markAllMut = useMutation({
    mutationFn: api.markAllNotificationsRead,
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: ["notifications"] });
      const prev = qc.getQueryData(["notifications"]);
      const nowIso = new Date().toISOString();
      qc.setQueryData(["notifications"], (old: { pages: Array<{ unread_count: number; items: NotificationItem[] }>; pageParams: unknown[] } | undefined) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((p) => ({
            ...p,
            unread_count: 0,
            items: p.items.map((n) => (n.read_at ? n : { ...n, read_at: nowIso })),
          })),
        };
      });
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["notifications"], ctx.prev);
    },
    onSettled: invalidate,
  });

  const deleteMut = useMutation({
    mutationFn: api.deleteNotification,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ["notifications"] });
      const prev = qc.getQueryData(["notifications"]);
      qc.setQueryData(["notifications"], (old: { pages: Array<{ unread_count: number; items: NotificationItem[] }>; pageParams: unknown[] } | undefined) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((p) => ({
            ...p,
            items: p.items.filter((n) => n.id !== id),
          })),
        };
      });
      return { prev };
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["notifications"], ctx.prev);
    },
    onSettled: invalidate,
  });

  const clearAllMut = useMutation({
    mutationFn: api.clearAllNotifications,
    onSuccess: invalidate,
  });

  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    if (filter === "all") return items;
    if (filter === "unread") return items.filter((n) => !n.read_at);
    return items.filter((n) => n.category.toLowerCase().includes(filter.replace("_reminder", "")));
  }, [data?.items, filter]);

  const handleOpen = (item: NotificationItem) => {
    if (!item.read_at) {
      markReadMut.mutate(item.id);
    }
    navigateFromNotification(item, roleCode, true);
  };

  const confirmClearAll = () => {
    Alert.alert("Clear All Notifications", "Delete all notifications from your inbox?", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear All", style: "destructive", onPress: () => clearAllMut.mutate() },
    ]);
  };

  const listHeader = (
    <View style={{ gap: spacing.md }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={18} color={palette.secondary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>{t("notifications")}</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>{data ? `${data.unread_count} unread` : "Real-time updates"}</Text>
        </View>
        <TouchableOpacity onPress={() => router.push("/notifications/preferences" as never)} style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Settings size={18} color={palette.secondary} />
        </TouchableOpacity>
      </View>

      <View style={styles.actionsRow}>
        {isExploreMode ? null : (
          <>
            {data && data.unread_count > 0 ? (
              <TouchableOpacity style={[styles.actionPill, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={() => markAllMut.mutate()}>
                <CheckCheck size={14} color={palette.secondary} />
                <Text style={[styles.actionText, { color: palette.secondary }]}>Mark all read</Text>
              </TouchableOpacity>
            ) : null}
            {data && data.items.length > 0 ? (
              <HoldToConfirmButton
                compact
                label="Hold to Clear All"
                holdingLabel="Clearing..."
                onConfirm={() => clearAllMut.mutate()}
                icon={<Trash2 size={13} color={colors.error} />}
              />
            ) : null}
          </>
        )}
      </View>

      {!isExploreMode ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {FILTERS.map((f) => (
            <TouchableOpacity
              key={f.key}
              style={[
                styles.filterChip,
                { backgroundColor: palette.surface, borderColor: palette.border },
                filter === f.key && { backgroundColor: palette.primary, borderColor: palette.primary },
              ]}
              onPress={() => setFilter(f.key)}
            >
              <Text style={[styles.filterText, { color: palette.textSecondary }, filter === f.key && styles.filterTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      {isExploreMode ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          {listHeader}
          <Card style={{ gap: 12, padding: 20 }}>
            <EmptyState
              title="Notifications Locked"
              subtitle={
                admissionStatus === "pending_approval"
                  ? "Your batch request is pending Admin approval. Notifications will unlock once approved."
                  : "Join a batch and get Admin approval to receive class updates, homework & announcements."
              }
            />
            {admissionStatus !== "pending_approval" ? (
              <PrimaryButton title="Join a Batch" onPress={() => setJoinBatchModalOpen(true)} />
            ) : null}
          </Card>
        </ScrollView>
      ) : isLoading ? (
        <View style={styles.scroll}>
          {listHeader}
          <SkeletonBox height={88} />
          <SkeletonBox height={88} />
        </View>
      ) : isError ? (
        <View style={styles.scroll}>
          {listHeader}
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        </View>
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.scroll}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={<EmptyState title="All caught up" subtitle="No notifications match this filter right now." />}
          ListFooterComponent={isFetchingNextPage ? <ActivityIndicator style={{ marginVertical: 12 }} color={palette.primary} /> : undefined}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
          }}
          onEndReachedThreshold={0.4}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
          renderItem={({ item }) => {
            const unread = !item.read_at;
            const { Icon, bg, fg } = getCategoryStyle(item.category);
            return (
              <TouchableOpacity activeOpacity={0.82} onPress={() => handleOpen(item)}>
                <Card style={unread ? { ...styles.unreadCard, borderColor: palette.secondary } : undefined}>
                  <View style={styles.cardRow}>
                    <View style={[styles.catIcon, { backgroundColor: bg }]}>
                      <Icon size={18} color={fg} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.rowTop}>
                        <Text style={[styles.rowTitle, { color: palette.textPrimary }]} numberOfLines={2}>{item.title}</Text>
                        {unread ? <View style={[styles.unreadDot, { backgroundColor: palette.secondary }]} /> : null}
                      </View>
                      <Text style={[styles.rowBody, { color: palette.textSecondary }]}>{item.body}</Text>
                      {item.attachment_url ? (
                        <TouchableOpacity
                          style={[styles.attachChip, { backgroundColor: palette.secondaryLight }]}
                          onPress={() => {
                            if (!isSafeHttpUrl(item.attachment_url)) {
                              Alert.alert("Invalid Link", "This attachment URL cannot be opened safely.");
                              return;
                            }
                            void Linking.openURL(item.attachment_url).catch(() => {
                              Alert.alert("Unable to Open", "Could not open the attachment link.");
                            });
                          }}
                        >
                          <Paperclip size={12} color={palette.secondary} />
                          <Text style={[styles.attachText, { color: palette.secondary }]} numberOfLines={1}>Open Attachment</Text>
                        </TouchableOpacity>
                      ) : null}
                      <View style={styles.footerRow}>
                        <Text style={[styles.rowMeta, { color: palette.textMuted }]}>
                          {formatDateIST(item.created_at)}
                          {item.sender_name ? ` · ${item.sender_name}` : ""}
                        </Text>
                        <View style={styles.footerRight}>
                          {item.severity === "urgent" ? <Badge label="URGENT" tone="red" /> : null}
                          <HoldToConfirmButton
                            compact
                            label="Hold Delete"
                            holdingLabel="Deleting..."
                            onConfirm={() => deleteMut.mutate(item.id)}
                            icon={<Trash2 size={12} color={colors.error} />}
                          />
                        </View>
                      </View>
                    </View>
                  </View>
                </Card>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 36 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: radii.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "800", color: colors.primary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 1 },
  actionsRow: { flexDirection: "row", gap: 8 },
  actionPill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.full, paddingHorizontal: 12, paddingVertical: 6 },
  actionText: { fontSize: 12, fontWeight: "700", color: colors.secondary },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterText: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  filterTextActive: { color: colors.white },
  unreadCard: { borderColor: colors.secondary, borderWidth: 1.5 },
  cardRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  catIcon: { width: 38, height: 38, borderRadius: radii.md, alignItems: "center", justifyContent: "center", marginTop: 2 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  rowTitle: { fontSize: 14, fontWeight: "800", color: colors.textPrimary, flex: 1 },
  unreadDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.secondary },
  rowBody: { fontSize: 13, color: colors.textSecondary, marginTop: 4, lineHeight: 19 },
  attachChip: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", marginTop: 8, backgroundColor: colors.secondaryLight, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full },
  attachText: { fontSize: 11, fontWeight: "700", color: colors.secondary },
  footerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10 },
  rowMeta: { fontSize: 11, color: colors.textMuted, flex: 1 },
  footerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
});
