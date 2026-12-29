import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, Trash2, X } from "lucide-react-native";
import { formatDateIST } from "@coachingos/shared-utils";
import type { NotificationItem } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { navigateFromNotification } from "@/services/notifications";
import { useAuthStore } from "@/store/authStore";
import { useIsStudentExploreMode } from "@/components/ExploreBatchModal";
import { useThemeColors } from "@/hooks/useThemeColors";
import { Badge, EmptyState, PrimaryButton } from "@/components/ui/Primitives";
import { GlidingSegmentedTabs, HoldToConfirmButton } from "@/components/ui/Motion";
import { colors, radii, spacing } from "@/theme/tokens";

export function NotificationBell() {
  const user = useAuthStore((s) => s.user);
  const setJoinBatchModalOpen = useAuthStore((s) => s.setJoinBatchModalOpen);
  const isExploreMode = useIsStudentExploreMode();
  const palette = useThemeColors();
  const qc = useQueryClient();

  const [listOpen, setListOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { data: unreadData } = useQuery({
    queryKey: ["unread-count"],
    queryFn: api.getUnreadNotificationCount,
    enabled: Boolean(user) && !isExploreMode,
    refetchInterval: 60_000,
  });

  const { data: listData, isLoading: listLoading } = useQuery({
    queryKey: ["notifications", "popover", filter],
    queryFn: () =>
      api.listNotifications({
        unread_only: filter === "unread",
        limit: 40,
      }),
    enabled: Boolean(user) && listOpen && !isExploreMode,
  });

  const markReadMut = useMutation({
    mutationFn: api.markNotificationRead,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["unread-count"] });
    },
  });

  const markAllMut = useMutation({
    mutationFn: api.markAllNotificationsRead,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["unread-count"] });
    },
  });

  const deleteMut = useMutation({
    mutationFn: api.deleteNotification,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["unread-count"] });
    },
  });

  const clearAllMut = useMutation({
    mutationFn: api.clearAllNotifications,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["unread-count"] });
    },
  });

  const count = unreadData?.unread_count ?? 0;
  const items = listData?.items ?? [];

  const handleTapNotification = (item: NotificationItem) => {
    if (!item.is_read) {
      markReadMut.mutate(item.id);
    }
    setExpandedId((prev) => (prev === item.id ? null : item.id));
  };

  return (
    <>
      <TouchableOpacity
        style={[styles.btn, { backgroundColor: palette.surface, borderColor: palette.border }]}
        onPress={() => {
          if (isExploreMode) {
            setListOpen(true);
            return;
          }
          setListOpen(true);
        }}
        accessibilityLabel={`Notifications${!isExploreMode && count > 0 ? `, ${count} unread` : ""}`}
        activeOpacity={0.75}
      >
        <Bell size={20} color={palette.secondary} />
        {!isExploreMode && count > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{count > 99 ? "99+" : count}</Text>
          </View>
        ) : null}
      </TouchableOpacity>

      {/* In-place Notification List Popover */}
      <Modal
        visible={listOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setExpandedId(null);
          setListOpen(false);
        }}
      >
        <View style={styles.backdrop}>
          <View style={[styles.popoverCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={styles.popHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={[styles.popTitle, { color: palette.textPrimary }]}>Notifications</Text>
                {count > 0 ? <Badge label={`${count} unread`} tone="amber" /> : null}
              </View>
              <TouchableOpacity
                onPress={() => {
                  setExpandedId(null);
                  setListOpen(false);
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color={palette.textMuted} />
              </TouchableOpacity>
            </View>

            {isExploreMode ? (
              <View style={{ paddingVertical: 20, gap: 12, alignItems: "center" }}>
                <EmptyState
                  title="Notifications Locked"
                  subtitle={
                    user?.admission_status === "pending_approval"
                      ? "Your batch request is pending Admin approval. Notifications will unlock once approved."
                      : "Join a batch and get Admin approval to receive class alerts, homework & announcements."
                  }
                />
                {user?.admission_status !== "pending_approval" ? (
                  <PrimaryButton
                    title="Join a Batch"
                    onPress={() => {
                      setListOpen(false);
                      setJoinBatchModalOpen(true);
                    }}
                    style={{ width: "100%" }}
                  />
                ) : null}
              </View>
            ) : (
            <>
            <View style={{ marginBottom: 10 }}>
              <GlidingSegmentedTabs
                value={filter}
                onChange={setFilter}
                tabs={[
                  { key: "all", label: "All" },
                  { key: "unread", label: `Unread (${count})` },
                ]}
              />
            </View>

            <View style={styles.popActions}>
              {count > 0 ? (
                <TouchableOpacity
                  style={[styles.actionChip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}
                  onPress={() => markAllMut.mutate()}
                >
                  <CheckCheck size={14} color={palette.secondary} />
                  <Text style={[styles.actionChipText, { color: palette.secondary }]}>Mark all read</Text>
                </TouchableOpacity>
              ) : null}
              {items.length > 0 ? (
                <HoldToConfirmButton
                  compact
                  label="Hold Clear All"
                  holdingLabel="Clearing..."
                  onConfirm={() => clearAllMut.mutate()}
                  icon={<Trash2 size={12} color={palette.error} />}
                />
              ) : null}
            </View>

            <ScrollView style={styles.listScroll} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
              {listLoading ? (
                <ActivityIndicator color={palette.primary} style={{ marginVertical: 28 }} />
              ) : items.length === 0 ? (
                <EmptyState
                  title={filter === "unread" ? "All caught up!" : "No notifications"}
                  subtitle="Updates from teachers and admin appear here."
                />
              ) : (
                items.map((item) => {
                  const isExpanded = expandedId === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      activeOpacity={0.82}
                      onPress={() => handleTapNotification(item)}
                      style={[
                        styles.itemRow,
                        {
                          backgroundColor: item.is_read ? palette.background : palette.primaryLight,
                          borderColor: item.is_read ? palette.border : palette.secondary,
                        },
                      ]}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
                        {!item.is_read ? <View style={[styles.unreadDot, { backgroundColor: palette.secondary }]} /> : null}
                        <Text style={[styles.itemTitle, { color: palette.textPrimary, flex: 1 }]} numberOfLines={isExpanded ? undefined : 1}>
                          {item.title}
                        </Text>
                        <Badge
                          label={item.category.replace("_", " ").toUpperCase()}
                          tone={item.severity === "urgent" ? "red" : "blue"}
                        />
                      </View>
                      <Text style={[styles.itemBody, { color: palette.textSecondary }]} numberOfLines={isExpanded ? undefined : 2}>
                        {item.body}
                      </Text>
                      {isExpanded && item.entity_type ? (
                        <TouchableOpacity
                          style={[styles.inlineOpenBtn, { borderColor: palette.secondary, backgroundColor: palette.surface }]}
                          onPress={() => {
                            setExpandedId(null);
                            setListOpen(false);
                            navigateFromNotification(item, user?.role_code);
                          }}
                        >
                          <Text style={[styles.inlineOpenText, { color: palette.secondary }]}>Open Section →</Text>
                        </TouchableOpacity>
                      ) : null}
                      <View style={styles.itemFooter}>
                        <Text style={[styles.itemMeta, { color: palette.textMuted }]}>
                          {formatDateIST(item.created_at)}
                          {item.sender_name ? ` · ${item.sender_name}` : ""}
                        </Text>
                        <HoldToConfirmButton
                          compact
                          label="Hold Delete"
                          holdingLabel="Deleting..."
                          onConfirm={() => deleteMut.mutate(item.id)}
                          icon={<Trash2 size={11} color={palette.error} />}
                        />
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
            </>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.error,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: colors.white,
  },
  badgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: "800",
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(9, 13, 22, 0.62)",
    justifyContent: "center",
    padding: spacing.lg,
  },
  popoverCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: spacing.lg,
    maxHeight: "82%",
  },
  popHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  popTitle: {
    fontSize: 18,
    fontWeight: "800",
  },
  popActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 10,
  },
  actionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  actionChipText: {
    fontSize: 12,
    fontWeight: "700",
  },
  listScroll: {
    maxHeight: 380,
  },
  itemRow: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  itemBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  itemFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  itemMeta: {
    fontSize: 11,
    fontWeight: "600",
  },
  inlineOpenBtn: {
    alignSelf: "flex-start",
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  inlineOpenText: {
    fontSize: 12,
    fontWeight: "700",
  },
});
