import React from "react";
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Award, Share2 } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function StudentReportCardScreen() {
  const palette = useThemeColors();
  const { data: dash } = useQuery({ queryKey: ["dashboard", "student"], queryFn: api.getStudentDashboard });
  const studentId = dash?.student_id;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["student-report-card", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.getReportCard(studentId!),
  });

  const handleShare = async () => {
    if (!data) return;
    const lines = data.subjects
      .map((s) => `- ${s.subject_name} (${s.exam_title}): ${s.is_absent ? "Absent" : `${s.marks_obtained}/${s.max_marks} (${s.percentage}%)`}`)
      .join("\n");
    await Share.share({
      message:
        `Ashwin Coaching Center — Term Report Card\n` +
        `Student: ${data.student_name} (${data.admission_number})\n` +
        `Class/Batch: ${data.grade_name} · ${data.batch_name}\n` +
        `Overall: ${data.total_obtained}/${data.total_max} (${data.overall_pct}%) · Grade: ${data.grade}\n\n` +
        `Subjects:\n${lines || "No exams published yet."}`,
    });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.secondary} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: palette.textPrimary, flex: 1 }]}>Term Report Card</Text>
        {data ? (
          <TouchableOpacity onPress={() => { void handleShare(); }} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Share2 size={18} color={palette.primary} />
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {isLoading ? (
          <SkeletonBox height={260} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <>
            <Card style={{ alignItems: "center", gap: 8, paddingVertical: 20 }}>
              <View style={[styles.awardCircle, { backgroundColor: palette.primaryLight }]}>
                <Award size={30} color={palette.primary} />
              </View>
              <Text style={{ fontSize: 20, fontWeight: "900", color: palette.textPrimary }}>{data.student_name}</Text>
              <Text style={{ fontSize: 13, color: palette.textSecondary }}>{data.admission_number} · {data.batch_name}</Text>
              <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
                <Badge label={`${data.overall_pct}% OVERALL`} tone="blue" />
                <Badge label={`GRADE ${data.grade}`} tone="green" />
              </View>
              <Text style={{ fontSize: 13, fontWeight: "700", color: palette.textSecondary, marginTop: 4 }}>
                Total Score: {data.total_obtained} / {data.total_max}
              </Text>
            </Card>

            <Card style={{ gap: 8 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: palette.textPrimary }}>Subject-Wise Marks</Text>
              {data.subjects.length === 0 ? (
                <EmptyState title="No published results yet" subtitle="Published exam scores will appear here." />
              ) : (
                data.subjects.map((s, idx) => (
                  <View key={`${s.exam_title}-${idx}`} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: palette.textPrimary }}>{s.subject_name}</Text>
                      <Text style={{ fontSize: 12, color: palette.textSecondary }}>{s.exam_title} · {s.exam_date}</Text>
                    </View>
                    <Badge label={s.is_absent ? "Absent" : `${s.marks_obtained}/${s.max_marks} (${s.percentage}%)`} tone={s.is_absent ? "red" : "green"} />
                  </View>
                ))
              )}
            </Card>

            <PrimaryButton title="Share Report Card" onPress={() => { void handleShare(); }} />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  scroll: { padding: spacing.lg, gap: 14, paddingBottom: 32 },
  awardCircle: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
});
