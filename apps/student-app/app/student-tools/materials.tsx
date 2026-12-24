import React, { useState } from "react";
import { Linking, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, FileText, Video } from "lucide-react-native";
import { formatDateIST } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { readCache, writeCache } from "@/services/storage/sqlite";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

const SUBJECTS = ["all", "Physics", "Mathematics"] as const;

export default function StudyMaterialsScreen() {
  const [subject, setSubject] = useState<(typeof SUBJECTS)[number]>("all");
  const { data: dash } = useQuery({ queryKey: ["dashboard", "student"], queryFn: api.getStudentDashboard });
  const studentId = dash?.student_id;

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

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={20} color={colors.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Study Materials</Text>
          <Text style={styles.sub}>Notes, formula sheets, worksheets & syllabus</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {SUBJECTS.map((s) => (
          <TouchableOpacity key={s} style={[styles.chip, subject === s && styles.chipActive]} onPress={() => setSubject(s)}>
            <Text style={[styles.chipText, subject === s && { color: colors.white }]}>{s === "all" ? "All Subjects" : s}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={colors.primary} />}
      >
        {isLoading ? (
          <SkeletonBox height={110} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !data || data.length === 0 ? (
          <EmptyState title="No study materials" subtitle="Notes uploaded by your teachers will appear here." />
        ) : (
          data.map((m) => (
            <Card key={m.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Badge label={m.subject_name} tone="navy" />
                <Badge label={m.material_type.toUpperCase()} tone={m.material_type === "video" ? "amber" : "blue"} />
              </View>
              <Text style={styles.mTitle}>{m.title}</Text>
              <Text style={styles.mDesc}>{m.description}</Text>
              <View style={styles.footer}>
                <Text style={styles.date}>{formatDateIST(m.published_at)}</Text>
                <TouchableOpacity style={styles.openBtn} onPress={() => Linking.openURL(m.resource_url)}>
                  {m.material_type === "video" ? <Video size={14} color={colors.white} /> : <FileText size={14} color={colors.white} />}
                  <Text style={styles.openText}>Open Material</Text>
                  <ExternalLink size={12} color={colors.white} />
                </TouchableOpacity>
              </View>
            </Card>
          ))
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
  openText: { color: colors.white, fontSize: 12, fontWeight: "700" },
});
