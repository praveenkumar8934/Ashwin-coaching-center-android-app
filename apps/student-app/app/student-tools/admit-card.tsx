import React from "react";
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, IdCard, Share2 } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { spacing } from "@/theme/tokens";

export default function StudentAdmitCardScreen() {
  const palette = useThemeColors();
  const { data: dash } = useQuery({ queryKey: ["dashboard", "student"], queryFn: api.getStudentDashboard });
  const studentId = dash?.student_id;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["student-admit-card", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.getAdmitCard(studentId!),
  });

  const handleShare = async () => {
    if (!data) return;
    const examLines = data.exams
      .map((e) => `- ${e.exam_date}: ${e.title} (${e.subject_name}) · ${e.room_name}`)
      .join("\n");
    await Share.share({
      message:
        `Ashwin Coaching Center — Exam Admit Card\n` +
        `Name: ${data.student_name}\n` +
        `Roll No: ${data.roll_number} (${data.admission_number})\n` +
        `Class/Batch: ${data.grade_name} · ${data.batch_name}\n` +
        `Center: ${data.exam_center}\n\n` +
        `Scheduled Exams:\n${examLines || "No upcoming exams scheduled."}`,
    });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.secondary} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: palette.textPrimary, flex: 1 }]}>Exam Admit Card</Text>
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
            <Card style={{ gap: 8, paddingVertical: 18 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={[styles.iconCircle, { backgroundColor: palette.primaryLight }]}>
                  <IdCard size={24} color={palette.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 18, fontWeight: "900", color: palette.textPrimary }}>{data.student_name}</Text>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: palette.secondary }}>{data.roll_number}</Text>
                </View>
                <Badge label="VERIFIED" tone="green" />
              </View>
              <Text style={{ fontSize: 13, color: palette.textSecondary }}>
                {data.grade_name} · {data.batch_name}
              </Text>
              <Text style={{ fontSize: 12.5, color: palette.textMuted }}>Center: {data.exam_center}</Text>
            </Card>

            <Card style={{ gap: 8 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: palette.textPrimary }}>Exam Timetable</Text>
              {data.exams.length === 0 ? (
                <EmptyState title="No upcoming exams" subtitle="Scheduled exam dates and rooms will appear here." />
              ) : (
                data.exams.map((ex, idx) => (
                  <View key={ex.id} style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: palette.textPrimary }}>{ex.title} · {ex.subject_name}</Text>
                      <Text style={{ fontSize: 12, color: palette.textSecondary }}>{ex.room_name} · Max {ex.max_marks} marks</Text>
                    </View>
                    <Badge label={ex.exam_date} tone="blue" />
                  </View>
                ))
              )}
            </Card>

            <PrimaryButton title="Share Admit Card" onPress={() => { void handleShare(); }} />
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
  iconCircle: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
});
