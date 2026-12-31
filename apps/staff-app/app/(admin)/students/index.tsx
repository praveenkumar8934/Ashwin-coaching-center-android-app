import React, { useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ChevronRight, Plus, Search } from "lucide-react-native";
import { getInitials } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { colors, radii, spacing } from "@/theme/tokens";

const STATUS_FILTERS = ["all", "active", "inactive", "suspended"] as const;

export default function AdminStudentsScreen() {
  const palette = useThemeColors();
  const { numColumns, containerStyle } = useResponsiveLayout();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 350);
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>("all");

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
    queryKey: ["students", debouncedSearch, statusFilter],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api.listStudents({
        search: debouncedSearch || undefined,
        status: statusFilter,
        page: pageParam,
      }),
    getNextPageParam: (lastPage, allPages) => (lastPage.length >= 20 ? allPages.length + 1 : undefined),
  });

  const data = pagesData?.pages.flat() ?? [];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.top}>
        <View style={styles.header}>
          <View>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Students</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>{data ? `${data.length} student(s) shown` : "Directory & profiles"}</Text>
          </View>
          <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => router.push("/(admin)/students/new")}>
            <Plus size={18} color={colors.white} />
            <Text style={styles.addText}>Add</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.searchBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Search size={18} color={palette.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: palette.textPrimary }]}
            placeholder="Search name, admission no., grade…"
            placeholderTextColor={palette.textMuted}
            value={search}
            onChangeText={setSearch}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {STATUS_FILTERS.map((st) => {
            const active = st === statusFilter;
            return (
              <TouchableOpacity
                key={st}
                style={[
                  styles.filterPill,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                  active && { backgroundColor: palette.primary, borderColor: palette.primary },
                ]}
                onPress={() => setStatusFilter(st)}
              >
                <Text style={[styles.filterText, { color: palette.textSecondary }, active && { color: colors.white }]}>
                  {st.charAt(0).toUpperCase() + st.slice(1)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {isLoading ? (
        <View style={styles.scroll}>
          <SkeletonBox height={76} />
          <SkeletonBox height={76} />
          <SkeletonBox height={76} />
        </View>
      ) : isError ? (
        <View style={styles.scroll}>
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        </View>
      ) : (
        <FlatList
          key={`students-cols-${numColumns}`}
          numColumns={numColumns}
          columnWrapperStyle={numColumns > 1 ? { gap: 10 } : undefined}
          data={data ?? []}
          keyExtractor={(st) => st.id}
          contentContainerStyle={[styles.scroll, containerStyle]}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={isFetchingNextPage ? <ActivityIndicator style={{ marginVertical: 12 }} color={palette.primary} /> : undefined}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
          ListEmptyComponent={<EmptyState title="No students found" subtitle="Try clearing your search filter or enroll a new student." />}
          renderItem={({ item: st }) => (
            <TouchableOpacity style={numColumns > 1 ? { flex: 1 } : undefined} activeOpacity={0.82} onPress={() => router.push(`/(admin)/students/${st.id}`)}>
              <Card style={styles.studentCard}>
                <View style={[styles.avatar, { backgroundColor: palette.primaryLight }]}>
                  <Text style={[styles.avatarText, { color: palette.primary }]}>{getInitials(st.full_name)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{st.full_name}</Text>
                  <Text style={[styles.meta, { color: palette.textSecondary }]}>{st.admission_number} · {st.grade_name}</Text>
                  <Text style={[styles.batch, { color: palette.textMuted }]}>{st.batch_name}</Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 6 }}>
                  <Badge label={st.status} tone={st.status === "active" ? "green" : st.status === "suspended" ? "red" : "slate"} />
                  <ChevronRight size={16} color={palette.textMuted} />
                </View>
              </Card>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  top: { padding: spacing.lg, paddingBottom: 8, gap: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 22, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, height: 46, paddingHorizontal: 12 },
  searchInput: { flex: 1, fontSize: 14, color: colors.textPrimary },
  filterRow: { gap: 8 },
  filterPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  filterPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterText: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  scroll: { padding: spacing.lg, paddingTop: 8, gap: 10, paddingBottom: 32 },
  studentCard: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 14, fontWeight: "800", color: colors.primary },
  name: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  batch: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
});
