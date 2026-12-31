import React, { useState } from "react";
import { ActivityIndicator, Alert, FlatList, Modal, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Download, GraduationCap, Plus, Search, Upload, UserCheck, Users } from "lucide-react-native";
import { formatPhoneDisplay, getInitials } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { GlidingSegmentedTabs } from "@/components/ui/Motion";
import { useThemeColors } from "@/hooks/useThemeColors";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminPeopleHub() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"students" | "parents" | "teachers">("students");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 350);
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState("Aarav Sharma,Class 10\nDiya Verma,Class 12");
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [nextGrade, setNextGrade] = useState("Class 11");

  const {
    data: stPages,
    isLoading: stLoading,
    isError: stErr,
    error: stError,
    refetch: refetchSt,
    isRefetching: stRef,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["students", debouncedSearch],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api.listStudents({ search: debouncedSearch || undefined, page: pageParam }),
    getNextPageParam: (lastPage, allPages) => (lastPage.length >= 20 ? allPages.length + 1 : undefined),
  });
  const students = stPages?.pages.flat() ?? [];

  const { data: parents, isLoading: pLoading, refetch: refetchP, isRefetching: pRef } = useQuery({
    queryKey: ["admin-parents"],
    queryFn: api.listParents,
    enabled: tab === "parents",
  });

  const { data: teachers, isLoading: tLoading, refetch: refetchT, isRefetching: tRef } = useQuery({
    queryKey: ["teachers"],
    queryFn: api.listTeachers,
    enabled: tab === "teachers",
  });

  const importMut = useMutation({
    mutationFn: () => api.importStudentsCsv({ csv_text: csvText }),
    onSuccess: (res) => {
      setImportOpen(false);
      void qc.invalidateQueries({ queryKey: ["students"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Import Complete", `Imported ${res.imported_count} student(s).`);
    },
    onError: (e) => Alert.alert("Import Error", (e as Error).message),
  });

  const promoteMut = useMutation({
    mutationFn: () => api.promoteStudents({ student_ids: (students ?? []).map((s) => s.id), next_grade_name: nextGrade.trim() }),
    onSuccess: (res) => {
      setPromoteOpen(false);
      void qc.invalidateQueries({ queryKey: ["students"] });
      Alert.alert("Promoted", `Promoted ${res.promoted_count} student(s) to ${nextGrade}.`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const handleExportCsv = async () => {
    try {
      const res = await api.exportStudentsCsv();
      await Share.share({ message: res.csv, title: `Students Export (${res.count})` });
    } catch (e) {
      Alert.alert("Export Error", (e as Error).message);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>People Directory</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Manage Students, Parents & Teachers</Text>
        </View>
        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: palette.primary }]}
          onPress={() => {
            if (tab === "students") router.push("/(admin)/students/new");
            else if (tab === "parents") router.push("/(admin)/parents" as never);
            else router.push("/(admin)/teachers");
          }}
        >
          <Plus size={16} color={colors.white} />
          <Text style={styles.addText}>{tab === "students" ? "Student" : tab === "parents" ? "Parent" : "Teacher"}</Text>
        </TouchableOpacity>
      </View>

      <View style={{ paddingHorizontal: spacing.lg, marginBottom: 10 }}>
        <GlidingSegmentedTabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "students", label: "Students" },
            { key: "parents", label: "Parents" },
            { key: "teachers", label: "Teachers" },
          ]}
        />
      </View>

      {tab === "students" ? (
        <>
          <View style={styles.searchWrap}>
            <View style={[styles.searchBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <Search size={16} color={palette.textMuted} />
              <TextInput
                style={[styles.searchInput, { color: palette.textPrimary }]}
                placeholder="Search student name or admission no..."
                placeholderTextColor={palette.textMuted}
                value={search}
                onChangeText={setSearch}
              />
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 42 }} contentContainerStyle={styles.toolRow}>
            <TouchableOpacity style={[styles.toolChip, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={() => setImportOpen(true)}>
              <Upload size={13} color={palette.secondary} />
              <Text style={[styles.toolText, { color: palette.textPrimary }]}>Import CSV</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.toolChip, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={handleExportCsv}>
              <Download size={13} color={palette.secondary} />
              <Text style={[styles.toolText, { color: palette.textPrimary }]}>Export CSV</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.toolChip, { backgroundColor: palette.surface, borderColor: palette.border }]} onPress={() => setPromoteOpen(true)}>
              <ArrowUpRight size={13} color={palette.success} />
              <Text style={[styles.toolText, { color: palette.textPrimary }]}>Promote Class</Text>
            </TouchableOpacity>
          </ScrollView>

          {stLoading ? (
            <View style={styles.scroll}><SkeletonBox height={100} /></View>
          ) : stErr ? (
            <View style={styles.scroll}><ErrorState message={(stError as Error).message} onRetry={refetchSt} /></View>
          ) : (
            <FlatList
              data={students ?? []}
              keyExtractor={(s) => s.id}
              contentContainerStyle={styles.scroll}
              initialNumToRender={12}
              maxToRenderPerBatch={10}
              windowSize={5}
              removeClippedSubviews
              onEndReached={() => {
                if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
              }}
              onEndReachedThreshold={0.4}
              ListFooterComponent={isFetchingNextPage ? <ActivityIndicator style={{ marginVertical: 12 }} color={palette.primary} /> : undefined}
              refreshControl={<RefreshControl refreshing={stRef} onRefresh={() => { void refetchSt(); }} tintColor={palette.primary} />}
              ListEmptyComponent={<EmptyState title="No students found" subtitle="Tap + Student to enroll or adjust your search." />}
              renderItem={({ item: s }) => (
                <TouchableOpacity activeOpacity={0.82} onPress={() => router.push(`/(admin)/students/${s.id}`)}>
                  <Card style={styles.rowCard}>
                    <View style={[styles.avatar, { backgroundColor: palette.primaryLight }]}>
                      <GraduationCap size={18} color={palette.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.name, { color: palette.textPrimary }]}>{s.full_name}</Text>
                      <Text style={[styles.meta, { color: palette.textSecondary }]}>{s.admission_number} · {s.grade_name} · {s.batch_name}</Text>
                    </View>
                    <Badge label={s.status.toUpperCase()} tone={s.status === "active" ? "green" : "red"} />
                  </Card>
                </TouchableOpacity>
              )}
            />
          )}
        </>
      ) : tab === "parents" ? (
        pLoading ? (
          <View style={styles.scroll}><SkeletonBox height={100} /></View>
        ) : (
          <FlatList
            data={parents ?? []}
            keyExtractor={(p) => p.id}
            contentContainerStyle={styles.scroll}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={5}
            removeClippedSubviews
            refreshControl={<RefreshControl refreshing={pRef} onRefresh={() => { void refetchP(); }} tintColor={palette.primary} />}
            ListHeaderComponent={
              <TouchableOpacity style={[styles.bannerBtn, { backgroundColor: palette.primaryLight, borderColor: palette.secondary }]} onPress={() => router.push("/(admin)/parents" as never)}>
                <UserCheck size={16} color={palette.primary} />
                <Text style={[styles.bannerText, { color: palette.primary }]}>Open Full Parent & Child Linking Console →</Text>
              </TouchableOpacity>
            }
            ListEmptyComponent={<EmptyState title="No parents linked" subtitle="Tap + Parent to add a guardian and link children." />}
            renderItem={({ item: p }) => (
              <Card style={styles.rowCard}>
                <View style={[styles.avatar, { backgroundColor: palette.secondaryLight }]}>
                  <Text style={{ fontWeight: "800", color: palette.secondary }}>{getInitials(p.full_name)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{p.full_name}</Text>
                  <Text style={[styles.meta, { color: palette.textSecondary }]}>{formatPhoneDisplay(p.phone)} · {p.children.length} child(ren)</Text>
                  {p.children.length > 0 ? (
                    <Text style={[styles.meta, { color: palette.textMuted }]} numberOfLines={1}>
                      {p.children.map((c) => `${c.full_name} (${c.grade_name})`).join(", ")}
                    </Text>
                  ) : null}
                </View>
                <Badge label={p.login_status.toUpperCase()} tone={p.login_status === "active" ? "green" : "red"} />
              </Card>
            )}
          />
        )
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={tRef} onRefresh={() => { void refetchT(); }} tintColor={palette.primary} />}
        >
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 4 }}>
            <TouchableOpacity style={[styles.bannerBtn, { flex: 1, backgroundColor: palette.primaryLight, borderColor: palette.secondary }]} onPress={() => router.push("/(admin)/teachers")}>
              <Users size={15} color={palette.primary} />
              <Text style={[styles.bannerText, { color: palette.primary }]}>Manage Teachers</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.bannerBtn, { flex: 1, backgroundColor: palette.successLight, borderColor: colors.success }]} onPress={() => router.push("/(admin)/teacher-attendance" as never)}>
              <UserCheck size={15} color={colors.success} />
              <Text style={[styles.bannerText, { color: colors.success }]}>Teacher Attendance</Text>
            </TouchableOpacity>
          </View>
          {tLoading ? <SkeletonBox height={100} /> : !teachers || teachers.length === 0 ? (
            <EmptyState title="No teachers yet" subtitle="Tap + Teacher to add faculty." />
          ) : (
            teachers.map((t) => (
              <TouchableOpacity key={t.id} activeOpacity={0.82} onPress={() => router.push("/(admin)/teachers")}>
                <Card style={styles.rowCard}>
                  <View style={[styles.avatar, { backgroundColor: palette.secondaryLight }]}>
                    <Text style={{ fontWeight: "800", color: palette.secondary }}>{getInitials(t.full_name)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.name, { color: palette.textPrimary }]}>{t.full_name}</Text>
                    <Text style={[styles.meta, { color: palette.textSecondary }]}>{t.employee_code} · {t.designation} · {t.assigned_batches_count} batches</Text>
                  </View>
                  <Badge label={t.status.toUpperCase()} tone={t.status === "active" ? "green" : "red"} />
                </Card>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      )}

      {/* CSV Import Modal */}
      <Modal visible={importOpen} transparent animationType="slide" onRequestClose={() => setImportOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Import Students (CSV / Excel Paste)</Text>
            <Text style={[styles.meta, { color: palette.textSecondary }]}>Format: FullName,GradeName (one student per line)</Text>
            <TextInput
              style={[styles.textArea, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
              multiline
              value={csvText}
              onChangeText={setCsvText}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setImportOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Import" loading={importMut.isPending} onPress={() => importMut.mutate()} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>

      {/* Bulk Promote Modal */}
      <Modal visible={promoteOpen} transparent animationType="slide" onRequestClose={() => setPromoteOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Promote Listed Students</Text>
            <Text style={[styles.meta, { color: palette.textSecondary }]}>Promote {(students ?? []).length} visible student(s) to:</Text>
            <TextInput
              style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
              value={nextGrade}
              onChangeText={setNextGrade}
              placeholder="e.g., Class 11"
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setPromoteOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Promote All" loading={promoteMut.isPending} onPress={() => promoteMut.mutate()} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 10 },
  title: { fontSize: 22, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 13, fontWeight: "700" },
  searchWrap: { paddingHorizontal: spacing.lg, marginBottom: 8 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: 12, height: 44 },
  searchInput: { flex: 1, fontSize: 14 },
  toolRow: { gap: 8, paddingHorizontal: spacing.lg, alignItems: "center", marginBottom: 4 },
  toolChip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1 },
  toolText: { fontSize: 12, fontWeight: "700" },
  scroll: { padding: spacing.lg, gap: 10, paddingBottom: 32 },
  rowCard: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 15, fontWeight: "800" },
  meta: { fontSize: 12, marginTop: 2 },
  bannerBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, padding: 12, borderRadius: radii.md, borderWidth: 1, marginBottom: 6 },
  bannerText: { fontSize: 12, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  textArea: { height: 110, borderWidth: 1.5, borderRadius: radii.md, padding: 12, textAlignVertical: "top" },
  input: { height: 46, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
});
