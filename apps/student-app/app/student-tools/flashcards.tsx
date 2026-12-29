import React, { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, RotateCw } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function FlashcardsScreen() {
  const palette = useThemeColors();
  const [subject, setSubject] = useState("all");
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const { data: dash } = useQuery({ queryKey: ["dashboard", "student"], queryFn: api.getStudentDashboard });
  const studentId = dash?.student_id;

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["student-flashcards", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.listFlashcards(studentId!),
  });

  const subjects = useMemo(() => {
    const s = new Set<string>(["all"]);
    (data ?? []).forEach((fc) => s.add(fc.subject_name));
    return Array.from(s);
  }, [data]);

  const cards = useMemo(() => {
    const list = data ?? [];
    return subject === "all" ? list : list.filter((c) => c.subject_name === subject);
  }, [data, subject]);

  const current = cards[idx] ?? cards[0];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.secondary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Formula Flashcards</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Tap a card to flip & revise</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 46 }} contentContainerStyle={styles.chips}>
        {subjects.map((s) => (
          <TouchableOpacity
            key={s}
            style={[styles.chip, { backgroundColor: palette.surface, borderColor: palette.border }, subject === s && { backgroundColor: palette.primary, borderColor: palette.primary }]}
            onPress={() => { setSubject(s); setIdx(0); setFlipped(false); }}
          >
            <Text style={[styles.chipText, { color: palette.textSecondary }, subject === s && { color: colors.white }]}>
              {s === "all" ? "All Subjects" : s}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}>
        {isLoading ? (
          <SkeletonBox height={240} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !current ? (
          <EmptyState title="No flashcards yet" subtitle="Formula flashcards added by your teachers will appear here." />
        ) : (
          <>
            <TouchableOpacity activeOpacity={0.9} onPress={() => setFlipped((f) => !f)}>
              <Card style={{ ...styles.flashCard, backgroundColor: flipped ? palette.primary : palette.surface }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", width: "100%" }}>
                  <Badge label={current.subject_name} tone={flipped ? "amber" : "navy"} />
                  <Text style={{ fontSize: 12, fontWeight: "700", color: flipped ? "rgba(255,255,255,0.8)" : palette.textMuted }}>
                    {idx + 1} / {cards.length}
                  </Text>
                </View>
                <Text style={[styles.cardText, { color: flipped ? colors.white : palette.textPrimary }]}>
                  {flipped ? current.back_text : current.front_text}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <RotateCw size={14} color={flipped ? "rgba(255,255,255,0.8)" : palette.secondary} />
                  <Text style={{ fontSize: 12, fontWeight: "700", color: flipped ? "rgba(255,255,255,0.8)" : palette.secondary }}>
                    {flipped ? "Tap to see Question / Formula" : "Tap to reveal Answer"}
                  </Text>
                </View>
              </Card>
            </TouchableOpacity>

            <View style={{ flexDirection: "row", gap: 12 }}>
              <TouchableOpacity
                style={[styles.navBtn, { backgroundColor: palette.surface, borderColor: palette.border, opacity: idx <= 0 ? 0.5 : 1 }]}
                disabled={idx <= 0}
                onPress={() => { setIdx((i) => Math.max(0, i - 1)); setFlipped(false); }}
              >
                <ChevronLeft size={18} color={palette.primary} />
                <Text style={[styles.navText, { color: palette.primary }]}>Previous</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.navBtn, { backgroundColor: palette.primary, borderColor: palette.primary, opacity: idx >= cards.length - 1 ? 0.5 : 1 }]}
                disabled={idx >= cards.length - 1}
                onPress={() => { setIdx((i) => Math.min(cards.length - 1, i + 1)); setFlipped(false); }}
              >
                <Text style={[styles.navText, { color: colors.white }]}>Next</Text>
                <ChevronRight size={18} color={colors.white} />
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  chips: { gap: 8, paddingHorizontal: spacing.lg, paddingVertical: 6 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1, height: 34, justifyContent: "center" },
  chipText: { fontSize: 12, fontWeight: "700" },
  scroll: { padding: spacing.lg, gap: 14 },
  flashCard: { minHeight: 240, padding: 22, justifyContent: "space-between", alignItems: "center", gap: 16 },
  cardText: { fontSize: 18, fontWeight: "800", textAlign: "center", lineHeight: 26 },
  navBtn: { flex: 1, height: 46, borderRadius: radii.md, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  navText: { fontSize: 14, fontWeight: "700" },
});
