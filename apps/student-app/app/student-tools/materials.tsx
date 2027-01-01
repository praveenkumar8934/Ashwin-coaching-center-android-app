import React, { useEffect, useMemo, useState } from "react";
import { Alert, Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Bookmark, Check, Download, ExternalLink, FileText, Video } from "lucide-react-native";
import type { StudyMaterialItem } from "@coachingos/shared-types";
import { formatDateIST, isSafeHttpUrl } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { readCache, writeCache } from "@/services/storage/sqlite";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { LiquidHeart } from "@/components/ui/Motion";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

const SUBJECTS = ["all", "Physics", "Mathematics", "Chemistry", "Biology"] as const;
const TYPES = [
  { key: "all", label: "All Types" },
  { key: "pdf", label: "PDF Notes" },
  { key: "video", label: "Videos" },
  { key: "worksheet", label: "Worksheets" },
  { key: "syllabus", label: "Syllabus" },
  { key: "bookmarked", label: "Bookmarked" },
  { key: "offline", label: "Offline Saved" },
] as const;

export default function StudyMaterialsScreen() {
  const palette = useThemeColors();
  const [subject, setSubject] = useState<string>("all");
  const [matType, setMatType] = useState<string>("all");
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [offlineSaved, setOfflineSaved] = useState<StudyMaterialItem[]>([]);
  const { data: dash } = useQuery({ queryKey: ["dashboard", "student"], queryFn: api.getStudentDashboard });
  const studentId = dash?.student_id;

  useEffect(() => {
    void readCache<string[]>("bookmarked_materials").then((cached) => {
      if (cached?.data) setBookmarks(cached.data);
    });
    void readCache<StudyMaterialItem[]>("offline_materials_list").then((cached) => {
      if (cached?.data) setOfflineSaved(cached.data);
    });
  }, []);

  const toggleOfflineSave = (item: StudyMaterialItem) => {
    const exists = offlineSaved.some((m) => m.id === item.id);
    const next = exists ? offlineSaved.filter((m) => m.id !== item.id) : [item, ...offlineSaved];
    setOfflineSaved(next);
    void writeCache("offline_materials_list", next);
    Alert.alert(exists ? "Removed from Offline" : "Saved Offline", exists ? `${item.title} removed from offline storage.` : `${item.title} is now available offline.`);
  };

  const toggleBookmark = (id: string) => {
    const next = bookmarks.includes(id) ? bookmarks.filter((b) => b !== id) : [...bookmarks, id];
    setBookmarks(next);
    void writeCache("bookmarked_materials", next);
  };

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["study-materials", studentId, subject],
    enabled: Boolean(studentId),
    queryFn: async () => {
      const key = `materials_${studentId}_${subject}`;
      try {
        const fresh = await api.listStudyMaterials(studentId!, subject);
        await writeCache(key, fresh);
        return fresh;
      } catch (e) {
        const cached = await readCache<Awaited<ReturnType<typeof api.listStudyMaterials>>>(key);
        if (cached) return cached.data;
        throw e;
      }
    },
  });

  const filtered = useMemo(() => {
    if (matType === "offline") return offlineSaved;
    const list = data ?? [];
    if (matType === "all") return list;
    if (matType === "bookmarked") return list.filter((m) => bookmarks.includes(m.id));
    return list.filter((m) => m.material_type === matType);
  }, [data, matType, bookmarks, offlineSaved]);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.secondary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Study Materials</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Notes, formula sheets, worksheets & syllabus</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {SUBJECTS.map((s) => (
          <TouchableOpacity key={s} style={[styles.chip, { backgroundColor: palette.surface, borderColor: palette.border }, subject === s && { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => setSubject(s)}>
            <Text style={[styles.chipText, { color: palette.textSecondary }, subject === s && { color: colors.white }]}>{s === "all" ? "All Subjects" : s}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {TYPES.map((tp) => (
          <TouchableOpacity key={tp.key} style={[styles.chip, { backgroundColor: palette.surface, borderColor: palette.border }, matType === tp.key && { backgroundColor: palette.secondary, borderColor: palette.secondary }]} onPress={() => setMatType(tp.key)}>
            <Text style={[styles.chipText, { color: palette.textSecondary }, matType === tp.key && { color: colors.white }]}>{tp.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        {isLoading ? (
          <SkeletonBox height={110} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : filtered.length === 0 ? (
          <EmptyState title="No study materials" subtitle="Notes uploaded by your teachers will appear here." />
        ) : (
          filtered.map((m) => {
            const saved = bookmarks.includes(m.id);
            return (
            <Card key={m.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Badge label={m.subject_name} tone="navy" />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Badge label={m.material_type.toUpperCase()} tone={m.material_type === "video" ? "amber" : "blue"} />
                  <LiquidHeart liked={saved} onToggle={() => { void toggleBookmark(m.id); }} size={19} />
                </View>
              </View>
              <Text style={[styles.mTitle, { color: palette.textPrimary }]}>{m.title}</Text>
              <Text style={[styles.mDesc, { color: palette.textSecondary }]}>{m.description}</Text>
              <View style={styles.footer}>
                <Text style={[styles.date, { color: palette.textMuted }]}>{formatDateIST(m.published_at)}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <TouchableOpacity
                    style={[
                      styles.offlineBtn,
                      {
                        borderColor: palette.border,
                        backgroundColor: offlineSaved.some((o) => o.id === m.id) ? palette.successLight : palette.surfaceAlt,
                      },
                    ]}
                    onPress={() => toggleOfflineSave(m)}
                  >
                    {offlineSaved.some((o) => o.id === m.id) ? (
                      <Check size={13} color={colors.success} />
                    ) : (
                      <Download size={13} color={palette.primary} />
                    )}
                    <Text style={{ fontSize: 11.5, fontWeight: "700", color: offlineSaved.some((o) => o.id === m.id) ? colors.success : palette.primary }}>
                      {offlineSaved.some((o) => o.id === m.id) ? "Saved" : "Offline"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.openBtn}
                    onPress={() => {
                      if (!isSafeHttpUrl(m.resource_url)) {
                        Alert.alert("Invalid Link", "This resource URL cannot be opened safely.");
                        return;
                      }
                      void Linking.openURL(m.resource_url).catch(() => {
                        Alert.alert("Unable to Open", "Could not open this study material link.");
                      });
                    }}
                  >
                    {m.material_type === "video" ? <Video size={14} color={colors.white} /> : <FileText size={14} color={colors.white} />}
                    <Text style={styles.openText}>Open</Text>
                    <ExternalLink size={12} color={colors.white} />
                  </TouchableOpacity>
                </View>
              </View>
            </Card>
          );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  chips: { gap: 8, paddingHorizontal: spacing.lg, paddingVertical: 6 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, height: 34, justifyContent: "center" },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  mTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  mDesc: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  date: { fontSize: 11, color: colors.textMuted },
  openBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.secondary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full },
  offlineBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1 },
  openText: { color: colors.white, fontSize: 12, fontWeight: "700" },
});
